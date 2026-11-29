package com.unprompted.service;

import com.unprompted.exception.InvalidInputException;
import com.unprompted.exception.SourceUnavailableException;
import com.unprompted.model.Documentation;
import com.unprompted.model.NewsArticle;
import com.unprompted.model.Resource;
import com.unprompted.source.ContentSource;
import com.unprompted.source.DocsSource;
import com.unprompted.util.Json;
import com.unprompted.util.JsonStore;
import com.unprompted.util.Text;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Searches every {@link ContentSource} at once, then merges, de-duplicates, ranks and
 * filters the results for {@code GET /api/search}.
 *
 * <p>The golden rule: <b>one failing source never fails the search</b>. Its error becomes a
 * line in {@code warnings} and the other sources' results are still returned. If every online
 * source fails, results from {@code seed/search.json} are used and {@code offline} is true.</p>
 */
public class SearchService {

    public static final String[] TYPES = {"news", "tutorial", "documentation", "discussion", "repository"};
    private static final int PER_SOURCE_LIMIT = 10;
    private static final int MAX_ITEMS = 60;
    private static final long WAIT_SECONDS = 8;
    private static final long CACHE_MILLIS = 5 * 60 * 1000L;

    // CONCEPT: Polymorphism — the list's element type is the interface; each element is a
    // different class (HackerNewsSource, GitHubSource, ...) with its own search().
    private final ArrayList<ContentSource> sources;
    private final JsonStore store;
    private final HealthService health;
    private final LibraryService library;
    private final PageMetaService pageMeta;
    private final ExecutorService pool;

    /** Recent merged answers, so switching tabs/sorts doesn't call every API again. */
    private final HashMap<String, CachedSearch> cache = new HashMap<>();

    private static class CachedSearch {
        final ArrayList<Resource> results;
        final ArrayList<String> warnings;
        final boolean offline;
        final long atMillis;

        CachedSearch(ArrayList<Resource> results, ArrayList<String> warnings, boolean offline, long atMillis) {
            this.results = results;
            this.warnings = warnings;
            this.offline = offline;
            this.atMillis = atMillis;
        }
    }

    private static final String[] POPULAR_QUERIES = {
        "react hooks", "react server components", "react state management", "javascript promises",
        "async await", "typescript generics", "css grid", "css flexbox", "html accessibility",
        "fetch api", "node express api", "next.js routing", "python list comprehension",
        "python virtual environments", "django models", "fastapi tutorial", "flask rest api",
        "java arraylist", "java exceptions", "java inheritance", "java interfaces", "java streams",
        "spring boot rest api", "git rebase", "git merge conflicts", "github actions",
        "docker compose", "kubernetes basics", "sql joins", "postgres indexes", "sqlite",
        "rest api design", "authentication jwt", "oauth", "web security owasp", "unit testing",
        "jest testing", "pytest", "junit 5", "test driven development", "code review checklist",
        "prompt engineering", "llm evaluation", "rag retrieval augmented generation",
        "mcp server", "ai agents", "openai api", "claude api", "vector database", "embeddings",
        "tailwind css", "vue composition api", "svelte", "rust ownership", "go concurrency",
        "regex", "big o notation", "data structures", "design patterns", "clean code",
    };

    public SearchService(ArrayList<ContentSource> sources, JsonStore store, HealthService health, LibraryService library,
                         PageMetaService pageMeta) {
        this.pageMeta = pageMeta;
        this.sources = sources;
        this.store = store;
        this.health = health;
        this.library = library;
        // Daemon threads, so the pool never keeps the program alive on its own.
        this.pool = Executors.newFixedThreadPool(Math.max(2, sources.size()), runnable -> {
            Thread thread = new Thread(runnable, "search-worker");
            thread.setDaemon(true);
            return thread;
        });
        for (ContentSource source : sources) {
            health.register(source.getName());
        }
    }

    /**
     * The JSON answer for {@code GET /api/search}.
     *
     * @param query the words to search for (required)
     * @param type  all | news | tutorial | documentation | discussion | repository
     * @param sort  relevance | recent | popular
     */
    public Map<String, Object> search(String query, String type, String sort) throws InvalidInputException {
        long start = System.currentTimeMillis();
        String q = query == null ? "" : Text.collapseWhitespace(query);
        if (q.isEmpty()) {
            throw new InvalidInputException("Type something to search for.",
                    "Try a topic like \"react hooks\" or \"java exceptions\".");
        }
        if (q.length() > 200) {
            throw new InvalidInputException("That search is too long (max 200 characters).", "Try a few key words instead.");
        }
        if (!type.equals("all") && !isKnownType(type)) {
            throw new InvalidInputException("Unknown type \"" + type + "\".",
                    "Use all, news, tutorial, documentation, discussion or repository.");
        }
        if (!sort.equals("relevance") && !sort.equals("recent") && !sort.equals("popular")) {
            throw new InvalidInputException("Unknown sort \"" + sort + "\".", "Use relevance, recent or popular.");
        }

        CachedSearch answer = gather(q);
        ArrayList<Resource> results = new ArrayList<>(answer.results);
        sortResults(results, sort, q, Instant.now());

        // Count every type BEFORE filtering, so the tabs can show "Tutorials (10)" etc.
        Map<String, Object> counts = new LinkedHashMap<>();
        counts.put("all", results.size());
        for (String t : TYPES) {
            counts.put(t, 0);
        }
        ArrayList<Resource> shown = new ArrayList<>();
        for (Resource resource : results) {
            counts.put(resource.getType(), (Integer) counts.get(resource.getType()) + 1);
            if ((type.equals("all") || resource.getType().equals(type)) && shown.size() < MAX_ITEMS) {
                shown.add(resource);
            }
        }
        // Cover pictures for the top news stories (other kinds already have one, or have only
        // a generic site logo). Waits at most 1.5 seconds; the rest fills in for next time.
        ArrayList<Resource> news = new ArrayList<>();
        int newsInTop12 = 0;
        for (int i = 0; i < shown.size(); i++) {
            if (shown.get(i) instanceof NewsArticle) {
                news.add(shown.get(i));
                if (i < 12) {
                    newsInTop12++;
                }
            }
        }
        if (!answer.offline) {
            pageMeta.enrich(news, newsInTop12, 1500);
        }
        ArrayList<Map<String, Object>> items = new ArrayList<>();
        for (Resource resource : shown) {
            items.add(resource.toJson()); // CONCEPT: Polymorphism — each kind writes its own "meta".
        }

        Map<String, Object> json = new LinkedHashMap<>();
        json.put("query", q);
        json.put("items", items);
        json.put("counts", counts);
        json.put("tookMs", System.currentTimeMillis() - start);
        json.put("offline", answer.offline);
        json.put("warnings", new ArrayList<>(answer.warnings));
        return json;
    }

    private static boolean isKnownType(String type) {
        for (String t : TYPES) {
            if (t.equals(type)) {
                return true;
            }
        }
        return false;
    }

    /** Runs every source in parallel (or reuses a recent answer) and de-duplicates the results. */
    private CachedSearch gather(String q) {
        String key = q.toLowerCase(Locale.ROOT);
        synchronized (cache) {
            CachedSearch cached = cache.get(key);
            if (cached != null && System.currentTimeMillis() - cached.atMillis < CACHE_MILLIS) {
                return cached;
            }
        }

        // Start all searches at once…
        ArrayList<Future<ArrayList<Resource>>> futures = new ArrayList<>();
        for (ContentSource source : sources) {
            futures.add(pool.submit(() -> source.search(q, PER_SOURCE_LIMIT)));
        }

        // …then collect each answer, turning every kind of failure into a friendly warning.
        ArrayList<Resource> merged = new ArrayList<>();
        ArrayList<String> warnings = new ArrayList<>();
        int onlineSources = 0;
        int onlineFailures = 0;
        long deadline = System.currentTimeMillis() + WAIT_SECONDS * 1000;
        for (int i = 0; i < sources.size(); i++) {
            ContentSource source = sources.get(i);
            boolean online = !(source instanceof DocsSource);
            if (online) {
                onlineSources++;
            }
            // CONCEPT: Exception Handling — try/catch per source with a friendly message for each case.
            try {
                long waitMillis = Math.max(1, deadline - System.currentTimeMillis());
                ArrayList<Resource> found = futures.get(i).get(waitMillis, TimeUnit.MILLISECONDS);
                addWithoutDuplicates(merged, found);
                health.record(source.getName(), true);
            } catch (ExecutionException ex) {
                Throwable cause = ex.getCause();
                if (cause instanceof SourceUnavailableException) {
                    warnings.add(cause.getMessage());
                } else {
                    warnings.add(source.getName() + " had an unexpected problem.");
                    System.err.println("[search] " + source.getName() + " failed unexpectedly:");
                    cause.printStackTrace();
                }
                health.record(source.getName(), false);
                if (online) {
                    onlineFailures++;
                }
            } catch (TimeoutException ex) {
                futures.get(i).cancel(true);
                warnings.add(source.getName() + " didn't respond in time.");
                health.record(source.getName(), false);
                if (online) {
                    onlineFailures++;
                }
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                warnings.add(source.getName() + " was cancelled.");
                if (online) {
                    onlineFailures++;
                }
            }
        }

        boolean offline = onlineSources > 0 && onlineFailures == onlineSources;
        if (offline) {
            warnings.add(0, "You're seeing saved highlights because the online sources couldn't be reached.");
            addWithoutDuplicates(merged, seedMatches(q));
        }

        CachedSearch answer = new CachedSearch(merged, warnings, offline, System.currentTimeMillis());
        if (!offline) { // don't remember an offline answer: next time we may be back online
            synchronized (cache) {
                if (cache.size() > 200) {
                    cache.clear();
                }
                cache.put(key, answer);
            }
        }
        return answer;
    }

    /** Adds each item unless an equal one (same normalised URL) is already in the list. */
    public static void addWithoutDuplicates(ArrayList<Resource> into, List<Resource> items) {
        for (Resource resource : items) {
            // CONCEPT: Collections — ArrayList.contains() uses our Resource.equals() (same page = same item).
            if (!into.contains(resource)) {
                into.add(resource);
            }
        }
    }

    /** Seed resources that match the query; if none match, all of them (better than nothing). */
    private ArrayList<Resource> seedMatches(String q) {
        ArrayList<Resource> all = new ArrayList<>();
        try {
            for (Object item : Json.asList(store.loadSeed("search.json"))) {
                all.add(Resource.fromJson(Json.asObject(item)));
            }
        } catch (IOException | InvalidInputException | IllegalArgumentException ex) {
            System.err.println("[search] Couldn't read seed/search.json: " + ex.getMessage());
        }
        ArrayList<String> words = Text.keywords(q);
        ArrayList<Resource> matches = new ArrayList<>();
        for (Resource resource : all) {
            String text = resource.getTitle() + " " + resource.getSummary() + " " + String.join(" ", resource.getTags());
            for (String word : words) {
                if (Text.containsWord(text, word)) {
                    matches.add(resource);
                    break;
                }
            }
        }
        return matches.isEmpty() ? all : matches;
    }

    // ------------------------------------------------------------------ ranking

    /** Sorts in place: relevance (best match), recent (newest first) or popular (highest score). */
    public static void sortResults(ArrayList<Resource> results, String sort, String query, Instant now) {
        if (sort.equals("recent")) {
            results.sort((a, b) -> {
                if (a.getPublishedAt() == null && b.getPublishedAt() == null) {
                    return 0;
                }
                if (a.getPublishedAt() == null) {
                    return 1; // undated items go last
                }
                if (b.getPublishedAt() == null) {
                    return -1;
                }
                return b.getPublishedAt().compareTo(a.getPublishedAt());
            });
        } else if (sort.equals("popular")) {
            results.sort((a, b) -> Integer.compare(b.getScore(), a.getScore()));
        } else {
            HashMap<Resource, Double> scores = new HashMap<>();
            for (Resource resource : results) {
                scores.put(resource, relevance(resource, query, now));
            }
            results.sort((a, b) -> Double.compare(scores.get(b), scores.get(a)));
        }
    }

    /**
     * A relevance score (higher = better). It adds up:
     * <ol>
     *   <li>how many query words are in the title (most important), plus bonuses for all words / the exact phrase,</li>
     *   <li>how many are in the summary or tags,</li>
     *   <li>popularity (points / stars / votes — on a log scale so huge numbers don't dominate),</li>
     *   <li>recency (newer is a little better),</li>
     *   <li>a boost for official documentation, the most reliable kind of source.</li>
     * </ol>
     */
    public static double relevance(Resource resource, String query, Instant now) {
        ArrayList<String> words = Text.keywords(query);
        String title = resource.getTitle();
        String rest = resource.getSummary() + " " + String.join(" ", resource.getTags());

        int titleHits = 0;
        int restHits = 0;
        for (String word : words) {
            if (Text.containsWord(title, word)) {
                titleHits++;
            } else if (Text.containsWord(rest, word)) {
                restHits++;
            }
        }
        double wordCount = Math.max(1, words.size());
        double score = 40.0 * titleHits / wordCount + 15.0 * restHits / wordCount;
        if (words.size() > 1 && titleHits == words.size()) {
            score += 10; // every word is in the title
        }
        if (words.size() > 1 && title.toLowerCase(Locale.ROOT).contains(query.trim().toLowerCase(Locale.ROOT))) {
            score += 10; // ...and even in the same order
        }
        score += Math.min(25, 6 * Math.log10(Math.max(0, resource.getScore()) + 1));
        if (resource.getPublishedAt() != null) {
            double days = Math.max(0, Duration.between(resource.getPublishedAt(), now).toHours() / 24.0);
            score += 10 * Math.exp(-days / 180);
        }
        // CONCEPT: Polymorphism — instanceof checks the real class of the object at run time.
        if (resource instanceof Documentation && ((Documentation) resource).isOfficial()) {
            score += 30; // docs have no date or votes, so the boost also makes up for that
        }
        return score;
    }

    // ------------------------------------------------------------------ suggestions

    /** Up to 8 quick suggestions for the search box: popular topics + titles in the library. No network. */
    public Map<String, Object> suggest(String prefix) {
        return suggest(prefix, library.titles());
    }

    /** Same, but with the titles of a specific visitor's library (the public demo has one library per visitor). */
    public Map<String, Object> suggest(String prefix, java.util.List<String> libraryTitles) {
        ArrayList<String> suggestions = new ArrayList<>();
        String p = prefix == null ? "" : prefix.trim().toLowerCase(Locale.ROOT);
        if (!p.isEmpty()) {
            ArrayList<String> candidates = new ArrayList<>();
            for (String popular : POPULAR_QUERIES) {
                candidates.add(popular);
            }
            candidates.addAll(libraryTitles);
            // Pass 1: starts with the text. Pass 2: any word starts with it.
            for (String candidate : candidates) {
                if (suggestions.size() < 8 && candidate.toLowerCase(Locale.ROOT).startsWith(p) && !suggestions.contains(candidate)) {
                    suggestions.add(candidate);
                }
            }
            for (String candidate : candidates) {
                String lower = candidate.toLowerCase(Locale.ROOT);
                if (suggestions.size() < 8 && !suggestions.contains(candidate)
                        && lower.contains(" " + p)) {
                    suggestions.add(candidate);
                }
            }
        }
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("suggestions", suggestions);
        return json;
    }
}
