package com.unprompted.source;

import com.unprompted.exception.SourceUnavailableException;
import com.unprompted.model.NewsArticle;
import com.unprompted.model.Resource;
import com.unprompted.util.Http;
import com.unprompted.util.Json;
import com.unprompted.util.Text;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Map;

/**
 * Hacker News stories, through the free Algolia search API (hn.algolia.com).
 * Every result becomes a {@link NewsArticle} (score = points).
 */
public class HackerNewsSource implements ContentSource {

    private static final String BASE = "https://hn.algolia.com/api/v1/";

    /** Words that make a story count as "AI news". Any one of them is enough. */
    private static final String AI_WORDS =
            "AI LLM LLMs GPT ChatGPT Claude OpenAI Anthropic Gemini DeepMind Llama Mistral DeepSeek MCP agents agentic Copilot";

    @Override
    public String getName() {
        return "Hacker News";
    }

    /** Best-matching stories for any query (used by Search). */
    @Override
    public ArrayList<Resource> search(String query, int limit) throws SourceUnavailableException {
        String url = BASE + "search?tags=story&hitsPerPage=" + limit
                + "&query=" + Http.encode(query)
                + "&numericFilters=" + Http.encode("points>=5");
        ArrayList<Resource> results = new ArrayList<>();
        for (NewsArticle article : fetch(url)) {
            results.add(article); // CONCEPT: Polymorphism — a NewsArticle can go in a list of Resources.
        }
        return results;
    }

    /**
     * The newest well-liked AI stories from the last few days (used by the AI News page).
     *
     * @param minPoints only stories with at least this many points
     * @param days      how far back to look
     */
    public ArrayList<NewsArticle> latestAiStories(int minPoints, int days, int limit) throws SourceUnavailableException {
        long since = Instant.now().getEpochSecond() - days * 86400L;
        String url = BASE + "search_by_date?tags=story&hitsPerPage=" + limit
                + "&query=" + Http.encode(AI_WORDS)
                + "&optionalWords=" + Http.encode(AI_WORDS) // any one word is enough to match
                + "&restrictSearchableAttributes=title"
                + "&numericFilters=" + Http.encode("points>=" + minPoints + ",created_at_i>" + since);
        return fetch(url);
    }

    private ArrayList<NewsArticle> fetch(String url) throws SourceUnavailableException {
        Map<String, Object> root = Json.asObject(Http.getJson(url, getName(), null));
        ArrayList<NewsArticle> articles = new ArrayList<>();
        for (Object item : Json.asList(root == null ? null : root.get("hits"))) {
            Map<String, Object> hit = Json.asObject(item);
            String title = Text.unescapeHtml(Json.getString(hit, "title", ""));
            if (Text.isBlank(title)) {
                continue;
            }
            String objectId = Json.getString(hit, "objectID", "");
            String link = Json.getString(hit, "url", "");
            if (!Text.isHttpUrl(link)) {
                // "Ask HN" posts have no outside link: point at the discussion itself.
                link = "https://news.ycombinator.com/item?id=" + objectId;
            }
            String summary = Text.truncate(Text.htmlToText(Json.getString(hit, "story_text", "")), 280);
            articles.add(new NewsArticle("hn-" + objectId, title, link, getName(), summary,
                    Json.getString(hit, "author", ""), Json.getInstant(hit, "created_at"), new ArrayList<>(),
                    Json.getInt(hit, "points", 0), Json.getInt(hit, "num_comments", 0)));
        }
        return articles;
    }
}
