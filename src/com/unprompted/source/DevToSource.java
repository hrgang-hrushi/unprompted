package com.unprompted.source;

import com.unprompted.exception.SourceUnavailableException;
import com.unprompted.model.NewsArticle;
import com.unprompted.model.Resource;
import com.unprompted.model.Tutorial;
import com.unprompted.util.Http;
import com.unprompted.util.Json;
import com.unprompted.util.Text;

import java.util.ArrayList;
import java.util.Map;

/**
 * Articles written by developers on DEV Community (dev.to). Search results become
 * {@link Tutorial}s; the AI News page uses the top "ai" articles as {@link NewsArticle}s.
 *
 * <p>dev.to has no public full-text search, so we search by <i>tag</i>: each keyword in the
 * query ("react hooks" → "react", "hooks") is tried as a tag, and articles that match more of
 * the words are kept first.</p>
 */
public class DevToSource implements ContentSource {

    private static final String BASE = "https://dev.to/api/articles";

    @Override
    public String getName() {
        return "DEV Community";
    }

    @Override
    public ArrayList<Resource> search(String query, int limit) throws SourceUnavailableException {
        ArrayList<String> words = Text.keywords(query);
        // CONCEPT: Collections — an ArrayList collects articles from up to two tag lookups.
        ArrayList<Map<String, Object>> found = new ArrayList<>();
        int tagsTried = 0;
        SourceUnavailableException lastError = null;
        for (String word : words) {
            String tag = word.replaceAll("[^a-z0-9]", "");
            if (tag.length() < 2 || tagsTried == 2) {
                continue;
            }
            tagsTried++;
            try {
                found.addAll(fetch(BASE + "?per_page=30&top=365&tag=" + Http.encode(tag)));
            } catch (SourceUnavailableException ex) {
                lastError = ex; // try the next tag; only give up if every lookup failed
            }
        }
        if (found.isEmpty() && lastError != null) {
            throw lastError;
        }

        // Keep the articles that mention the most query words, most-liked first.
        ArrayList<Tutorial> tutorials = new ArrayList<>();
        ArrayList<Integer> matchCounts = new ArrayList<>();
        for (Map<String, Object> article : found) {
            Tutorial tutorial = toTutorial(article);
            if (tutorials.contains(tutorial)) {
                continue; // the same article can carry both tags
            }
            String haystack = tutorial.getTitle() + " " + tutorial.getSummary() + " " + String.join(" ", tutorial.getTags());
            int matches = 0;
            for (String word : words) {
                if (Text.containsWord(haystack, word)) {
                    matches++;
                }
            }
            tutorials.add(tutorial);
            matchCounts.add(matches);
        }
        ArrayList<Resource> results = new ArrayList<>();
        for (int wanted = words.size(); wanted >= 1 && results.size() < limit; wanted--) {
            for (int i = 0; i < tutorials.size() && results.size() < limit; i++) {
                if (matchCounts.get(i) == wanted) {
                    results.add(tutorials.get(i));
                }
            }
        }
        return results;
    }

    /** The most-liked "ai" articles of the past week, shaped as news items. */
    public ArrayList<NewsArticle> topAiArticles(int limit) throws SourceUnavailableException {
        ArrayList<NewsArticle> news = new ArrayList<>();
        for (Map<String, Object> article : fetch(BASE + "?tag=ai&top=7&per_page=" + limit)) {
            NewsArticle item = new NewsArticle("devto-" + Json.getString(article, "id", ""), title(article),
                    Json.getString(article, "url", ""), getName(), summary(article), author(article),
                    Json.getInstant(article, "published_at"), tags(article),
                    Json.getInt(article, "positive_reactions_count", 0), Json.getInt(article, "comments_count", 0));
            item.setImage(image(article));
            news.add(item);
        }
        return news;
    }

    private ArrayList<Map<String, Object>> fetch(String url) throws SourceUnavailableException {
        ArrayList<Map<String, Object>> articles = new ArrayList<>();
        for (Object item : Json.asList(Http.getJson(url, getName(), null))) {
            Map<String, Object> article = Json.asObject(item);
            if (article != null && Text.isHttpUrl(Json.getString(article, "url", ""))) {
                articles.add(article);
            }
        }
        return articles;
    }

    private Tutorial toTutorial(Map<String, Object> article) {
        ArrayList<String> tags = tags(article);
        int minutes = Json.getInt(article, "reading_time_minutes", 5);
        Tutorial tutorial = new Tutorial("devto-" + Json.getString(article, "id", ""), title(article),
                Json.getString(article, "url", ""), getName(), summary(article), author(article),
                Json.getInstant(article, "published_at"), tags,
                Json.getInt(article, "positive_reactions_count", 0), minutes, guessLevel(title(article), tags, minutes));
        tutorial.setImage(image(article));
        return tutorial;
    }

    /**
     * A simple rule of thumb: anything tagged or titled like a beginner tutorial
     * ("beginner", "tutorial", "getting started") → Beginner; long reads → Advanced.
     */
    public static String guessLevel(String title, ArrayList<String> tags, int minutes) {
        String lowerTitle = title.toLowerCase();
        if (tags.contains("beginners") || tags.contains("beginner") || tags.contains("tutorial")
                || tags.contains("gettingstarted") || lowerTitle.contains("beginner")
                || lowerTitle.contains("tutorial") || lowerTitle.contains("getting started")) {
            return "Beginner";
        }
        if (minutes >= 15 || tags.contains("advanced") || tags.contains("architecture")) {
            return "Advanced";
        }
        return "Intermediate";
    }

    /** DEV already gives us a picture: the article's cover image, or its generated social card. */
    private static String image(Map<String, Object> article) {
        String cover = Json.getString(article, "cover_image", null);
        return Text.isHttpUrl(cover) ? cover : Json.getString(article, "social_image", null);
    }

    private static String title(Map<String, Object> article) {
        return Text.unescapeHtml(Json.getString(article, "title", "")).trim();
    }

    private static String summary(Map<String, Object> article) {
        return Text.collapseWhitespace(Text.unescapeHtml(Json.getString(article, "description", "")));
    }

    private static String author(Map<String, Object> article) {
        return Json.getString(Json.asObject(article.get("user")), "name", "");
    }

    /** dev.to sends tag_list as an array in lists but as "a, b, c" text on single articles. */
    private static ArrayList<String> tags(Map<String, Object> article) {
        Object raw = article.get("tag_list");
        ArrayList<String> tags = new ArrayList<>();
        if (raw instanceof String) {
            for (String tag : ((String) raw).split(",")) {
                if (!tag.isBlank()) {
                    tags.add(tag.trim());
                }
            }
        } else {
            tags = Json.getStringList(article, "tag_list");
        }
        return tags;
    }
}
