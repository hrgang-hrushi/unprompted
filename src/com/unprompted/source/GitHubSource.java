package com.unprompted.source;

import com.unprompted.exception.SourceUnavailableException;
import com.unprompted.model.Repository;
import com.unprompted.model.Resource;
import com.unprompted.util.Http;
import com.unprompted.util.Json;
import com.unprompted.util.Text;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.Map;

/**
 * Public code repositories from the GitHub search API. Results become {@link Repository}s.
 *
 * <p>Without a login GitHub allows only 10 searches a minute, so answers are cached for
 * 10 minutes. If GitHub refuses (rate limit) but we searched the same thing earlier, the older
 * answer is used instead of failing.</p>
 */
public class GitHubSource implements ContentSource {

    private static final long CACHE_MILLIS = 10 * 60 * 1000L;

    /** One remembered answer and when we got it. */
    private static class CacheEntry {
        final ArrayList<Resource> results;
        final long fetchedAtMillis;

        CacheEntry(ArrayList<Resource> results, long fetchedAtMillis) {
            this.results = results;
            this.fetchedAtMillis = fetchedAtMillis;
        }
    }

    // CONCEPT: Collections — a HashMap from "query|limit" to the cached answer.
    private final HashMap<String, CacheEntry> cache = new HashMap<>();

    @Override
    public String getName() {
        return "GitHub";
    }

    @Override
    public ArrayList<Resource> search(String query, int limit) throws SourceUnavailableException {
        String key = query.trim().toLowerCase() + "|" + limit;
        CacheEntry cached;
        synchronized (cache) {
            cached = cache.get(key);
        }
        if (cached != null && System.currentTimeMillis() - cached.fetchedAtMillis < CACHE_MILLIS) {
            return new ArrayList<>(cached.results);
        }
        try {
            ArrayList<Resource> fresh = fetch(query, limit);
            synchronized (cache) {
                cache.put(key, new CacheEntry(fresh, System.currentTimeMillis()));
            }
            return new ArrayList<>(fresh);
        } catch (SourceUnavailableException ex) {
            if (cached != null) {
                return new ArrayList<>(cached.results); // stale is better than nothing
            }
            throw ex;
        }
    }

    private ArrayList<Resource> fetch(String query, int limit) throws SourceUnavailableException {
        String url = "https://api.github.com/search/repositories?per_page=" + limit + "&q=" + Http.encode(query);
        Map<String, Object> root = Json.asObject(Http.getJson(url, getName(), "application/vnd.github+json"));
        ArrayList<Resource> repos = new ArrayList<>();
        for (Object item : Json.asList(root == null ? null : root.get("items"))) {
            Map<String, Object> repo = Json.asObject(item);
            String link = Json.getString(repo, "html_url", "");
            if (repo == null || !Text.isHttpUrl(link)) {
                continue;
            }
            String fullName = Json.getString(repo, "full_name", "");
            Repository repository = new Repository("gh-" + Json.getString(repo, "id", ""),
                    fullName, link, getName(),
                    Text.collapseWhitespace(Text.unescapeHtml(Json.getString(repo, "description", ""))),
                    Json.getString(Json.asObject(repo.get("owner")), "login", ""),
                    Json.getInstant(repo, "pushed_at"), Json.getStringList(repo, "topics"),
                    Json.getInt(repo, "stargazers_count", 0), Json.getString(repo, "language", ""),
                    Json.getInt(repo, "forks_count", 0));
            // GitHub makes a social preview card for every public repository at this address.
            repository.setImage("https://opengraph.githubassets.com/1/" + fullName);
            repos.add(repository);
        }
        return repos;
    }
}
