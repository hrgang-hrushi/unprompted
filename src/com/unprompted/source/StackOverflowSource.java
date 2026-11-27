package com.unprompted.source;

import com.unprompted.exception.SourceUnavailableException;
import com.unprompted.model.Discussion;
import com.unprompted.model.Resource;
import com.unprompted.util.Http;
import com.unprompted.util.Json;
import com.unprompted.util.Text;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Map;

/**
 * Questions and human answers from Stack Overflow, through the Stack Exchange API.
 * The API always answers gzip-compressed (handled in {@link Http}) and HTML-escapes titles
 * ("List&amp;lt;V&amp;gt;"), which we turn back into normal text. Results become {@link Discussion}s.
 */
public class StackOverflowSource implements ContentSource {

    @Override
    public String getName() {
        return "Stack Overflow";
    }

    @Override
    public ArrayList<Resource> search(String query, int limit) throws SourceUnavailableException {
        String url = "https://api.stackexchange.com/2.3/search/advanced?order=desc&sort=relevance"
                + "&site=stackoverflow&filter=default&pagesize=" + limit + "&q=" + Http.encode(query);
        Map<String, Object> root = Json.asObject(Http.getJson(url, getName(), null));
        ArrayList<Resource> results = new ArrayList<>();
        for (Object item : Json.asList(root == null ? null : root.get("items"))) {
            Map<String, Object> question = Json.asObject(item);
            String link = Json.getString(question, "link", "");
            if (question == null || !Text.isHttpUrl(link)) {
                continue;
            }
            int answers = Json.getInt(question, "answer_count", 0);
            boolean answered = Json.getBoolean(question, "is_answered", false);
            boolean accepted = question.get("accepted_answer_id") != null;
            long created = Json.getLong(question, "creation_date", 0);
            ArrayList<String> tags = Json.getStringList(question, "tags");
            results.add(new Discussion("so-" + Json.getString(question, "question_id", ""),
                    Text.unescapeHtml(Json.getString(question, "title", "")), link, getName(),
                    describe(answers, accepted, tags),
                    Text.unescapeHtml(Json.getString(Json.asObject(question.get("owner")), "display_name", "")),
                    created > 0 ? Instant.ofEpochSecond(created) : null, tags,
                    Json.getInt(question, "score", 0), answers, answered));
        }
        return results;
    }

    /** The default API filter has no question body, so we write a short, honest summary instead. */
    private static String describe(int answers, boolean accepted, ArrayList<String> tags) {
        StringBuilder sb = new StringBuilder("Stack Overflow question with ");
        sb.append(answers).append(answers == 1 ? " human answer" : " human answers");
        if (accepted) {
            sb.append(", including an accepted solution");
        }
        if (!tags.isEmpty()) {
            sb.append(". Tagged ").append(String.join(", ", tags.subList(0, Math.min(4, tags.size()))));
        }
        return sb.append('.').toString();
    }
}
