package com.unprompted.service;

import com.unprompted.exception.InvalidInputException;
import com.unprompted.exception.SourceUnavailableException;
import com.unprompted.model.NewsArticle;
import com.unprompted.model.Resource;
import com.unprompted.source.DevToSource;
import com.unprompted.source.HackerNewsSource;
import com.unprompted.util.Json;
import com.unprompted.util.JsonStore;
import com.unprompted.util.Text;

import java.io.IOException;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Builds the AI News feed from Hacker News and DEV Community.
 *
 * <ul>
 *   <li>Results are cached in memory for 10 minutes so the page loads instantly.</li>
 *   <li>If one source fails, the other one's stories are still shown, plus a warning.</li>
 *   <li>If both fail, stories from {@code seed/news.json} are shown with {@code offline: true}.</li>
 * </ul>
 */
public class NewsService {

    private static final long CACHE_MILLIS = 10 * 60 * 1000L;

    // CONCEPT: Collections — each topic maps to the list of words that put a story in that topic.
    private static final LinkedHashMap<String, ArrayList<String>> TOPICS = new LinkedHashMap<>();

    static {
        TOPICS.put("models", words("gpt claude gemini llama model release mistral deepseek llm"));
        TOPICS.put("agents", words("agent agentic mcp autonomous"));
        TOPICS.put("tools", words("copilot cursor ide tool sdk framework"));
        TOPICS.put("research", words("paper research benchmark arxiv study"));
        TOPICS.put("policy", words("regulation regulators policy law safety copyright lawsuit court congress senate ftc antitrust privacy ban"));
    }

    private final HackerNewsSource hackerNews;
    private final DevToSource devTo;
    private final JsonStore store;
    private final HealthService health;
    private final PageMetaService pageMeta;

    // The cache: the last successful list and when we got it.
    private ArrayList<NewsArticle> cachedItems;
    private ArrayList<String> cachedWarnings;
    private Instant cachedAt;

    /** How many stories at the top of each answer get a picture/summary, and how long we may wait for them. */
    private static final int ENRICH_COUNT = 12;
    private static final long ENRICH_BUDGET_MILLIS = 2500;

    public NewsService(HackerNewsSource hackerNews, DevToSource devTo, JsonStore store, HealthService health,
                       PageMetaService pageMeta) {
        this.pageMeta = pageMeta;
        this.hackerNews = hackerNews;
        this.devTo = devTo;
        this.store = store;
        this.health = health;
    }

    private static ArrayList<String> words(String spaceSeparated) {
        ArrayList<String> list = new ArrayList<>();
        for (String word : spaceSeparated.split(" ")) {
            list.add(word);
        }
        return list;
    }

    /**
     * The JSON answer for {@code GET /api/news}.
     *
     * @param topic   all | models | agents | tools | research | policy
     * @param limit   1–100
     * @param refresh true to skip the cache
     */
    public synchronized Map<String, Object> getNews(String topic, int limit, boolean refresh) throws InvalidInputException {
        if (!topic.equals("all") && !TOPICS.containsKey(topic)) {
            throw new InvalidInputException("Unknown news topic \"" + topic + "\".",
                    "Use one of: all, models, agents, tools, research, policy.");
        }
        if (limit < 1 || limit > 100) {
            throw new InvalidInputException("limit must be between 1 and 100.", "Try limit=30.");
        }

        ArrayList<NewsArticle> all;
        ArrayList<String> warnings;
        Instant fetchedAt;
        boolean offline = false;

        boolean cacheFresh = cachedAt != null && Duration.between(cachedAt, Instant.now()).toMillis() < CACHE_MILLIS;
        if (cacheFresh && !refresh) {
            all = cachedItems;
            warnings = new ArrayList<>(cachedWarnings);
            fetchedAt = cachedAt;
        } else {
            warnings = new ArrayList<>();
            all = fetchLive(warnings);
            if (!all.isEmpty()) {
                cachedItems = all;
                cachedWarnings = new ArrayList<>(warnings);
                cachedAt = Instant.now();
                fetchedAt = cachedAt;
            } else if (cachedItems != null) {
                // Both sources failed, but we still have an older live list: use it.
                all = cachedItems;
                fetchedAt = cachedAt;
                warnings.add("Showing the stories we fetched earlier — live sources aren't answering right now.");
            } else {
                all = loadSeed();
                fetchedAt = Instant.now();
                offline = true;
                warnings.add("You're seeing saved highlights because the live news sources couldn't be reached.");
            }
        }

        ArrayList<NewsArticle> chosen = new ArrayList<>();
        for (NewsArticle article : all) {
            if (chosen.size() >= limit) {
                break;
            }
            if (topic.equals("all") || article.getTags().contains(topic)) {
                chosen.add(article);
            }
        }
        // Cover pictures and missing summaries for the top stories (never waits longer than the budget).
        if (!offline) {
            pageMeta.enrich(chosen, ENRICH_COUNT, ENRICH_BUDGET_MILLIS);
        }
        ArrayList<Map<String, Object>> items = new ArrayList<>();
        for (NewsArticle article : chosen) {
            items.add(article.toJson());
        }

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("items", items);
        result.put("fetchedAt", fetchedAt);
        result.put("offline", offline);
        result.put("warnings", warnings);
        return result;
    }

    /** Calls both live sources. Failures become warnings; the returned list may be empty. */
    private ArrayList<NewsArticle> fetchLive(ArrayList<String> warnings) {
        ArrayList<NewsArticle> merged = new ArrayList<>();
        // CONCEPT: Exception Handling — each source gets its own try/catch, so one failure
        // can't stop the other source from being shown.
        try {
            merged.addAll(hackerNews.latestAiStories(20, 4, 60));
            health.record(hackerNews.getName(), true);
        } catch (SourceUnavailableException ex) {
            health.record(hackerNews.getName(), false);
            warnings.add(ex.getMessage());
        }
        try {
            for (NewsArticle article : devTo.topAiArticles(20)) {
                if (!merged.contains(article)) { // equals() compares normalised URLs
                    merged.add(article);
                }
            }
            health.record(devTo.getName(), true);
        } catch (SourceUnavailableException ex) {
            health.record(devTo.getName(), false);
            warnings.add(ex.getMessage());
        }
        tagTopics(merged);
        sortByHotness(merged, Instant.now());
        return merged;
    }

    /** Loads seed/news.json (used when everything is offline). */
    private ArrayList<NewsArticle> loadSeed() {
        ArrayList<NewsArticle> seed = new ArrayList<>();
        try {
            for (Object item : Json.asList(store.loadSeed("news.json"))) {
                Resource resource = Resource.fromJson(Json.asObject(item));
                if (resource instanceof NewsArticle) {
                    seed.add((NewsArticle) resource);
                }
            }
        } catch (IOException | InvalidInputException | IllegalArgumentException ex) {
            System.err.println("[news] Couldn't read seed/news.json: " + ex.getMessage());
        }
        tagTopics(seed);
        sortByHotness(seed, Instant.now());
        return seed;
    }

    /** Adds topic names ("models", "agents", ...) to each story's tags based on its title. */
    static void tagTopics(ArrayList<NewsArticle> articles) {
        for (NewsArticle article : articles) {
            String text = article.getTitle() + " " + article.getSummary();
            for (Map.Entry<String, ArrayList<String>> topic : TOPICS.entrySet()) {
                if (article.getTags().contains(topic.getKey())) {
                    continue;
                }
                for (String word : topic.getValue()) {
                    if (Text.containsWord(text, word)) {
                        article.getTags().add(topic.getKey());
                        break;
                    }
                }
            }
        }
    }

    /**
     * Sorts like the Hacker News front page: points divided by age, so a new story with
     * many points beats an old one with a few more.
     */
    static void sortByHotness(ArrayList<NewsArticle> articles, Instant now) {
        HashMap<NewsArticle, Double> scores = new HashMap<>();
        for (NewsArticle article : articles) {
            double hours = article.getPublishedAt() == null ? 72
                    : Math.max(0, Duration.between(article.getPublishedAt(), now).toMinutes() / 60.0);
            scores.put(article, (article.getScore() + 1) / Math.pow(hours + 2, 1.5));
        }
        articles.sort((a, b) -> Double.compare(scores.get(b), scores.get(a)));
    }
}
