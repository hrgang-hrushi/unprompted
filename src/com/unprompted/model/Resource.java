package com.unprompted.model;

import com.unprompted.exception.InvalidInputException;
import com.unprompted.util.Json;
import com.unprompted.util.Text;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * One human-written thing a vibe coder can learn from: a news story, a tutorial, an official
 * docs page, a Q&amp;A discussion or a code repository.
 *
 * <p>This class is <b>abstract</b>: you can never have "just a Resource", only one of the five
 * concrete kinds. It holds everything they share and leaves the type-specific parts to the
 * subclasses.</p>
 *
 * CONCEPT: Inheritance — NewsArticle, Tutorial, Documentation, Discussion and Repository all
 * extend this class and inherit its fields, getters and toJson().
 * CONCEPT: Polymorphism — toJson() is written once here but calls getType(), getTypeLabel()
 * and describeMeta(), which every subclass answers differently (the "template method" pattern).
 */
public abstract class Resource {

    // CONCEPT: Classes & Objects — private fields (encapsulation) reached through getters/setters.
    private String id;
    private String title;
    private String url;
    private String source;
    private String summary;
    private String author;
    private Instant publishedAt;
    private ArrayList<String> tags;
    private int score;
    private String image; // a cover picture for the card (http/https URL), or null if we don't know one

    protected Resource(String id, String title, String url, String source, String summary,
                       String author, Instant publishedAt, ArrayList<String> tags, int score) {
        this.id = id;
        this.title = Text.orEmpty(title);
        this.url = Text.orEmpty(url);
        this.source = Text.orEmpty(source);
        this.summary = Text.orEmpty(summary);
        this.author = Text.orEmpty(author);
        this.publishedAt = publishedAt;
        this.tags = tags == null ? new ArrayList<>() : tags;
        this.score = score;
    }

    // ------------------------------------------------------------ abstract (polymorphic) parts

    /** Machine name of the kind: "news", "tutorial", "documentation", "discussion" or "repository". */
    public abstract String getType();

    /** Name shown to people, e.g. "AI News" or "Tutorial". */
    public abstract String getTypeLabel();

    /** The extra facts only this kind has (stars for a repo, answers for a discussion, ...). */
    public abstract Map<String, Object> describeMeta();

    // ------------------------------------------------------------ shared behaviour

    /**
     * Builds the JSON object for this resource (the shared "Resource" shape in CONTRACT.md).
     * Returns a Map that {@link Json#write(Object)} turns into text.
     */
    public Map<String, Object> toJson() {
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("id", id);
        // CONCEPT: Polymorphism — Java calls the getType() of the real object (Tutorial, Repository...).
        json.put("type", getType());
        json.put("typeLabel", getTypeLabel());
        json.put("title", title);
        json.put("url", url);
        json.put("source", source);
        json.put("summary", summary);
        json.put("image", image); // always present: null when there is no picture
        json.put("author", author);
        json.put("publishedAt", publishedAt);
        json.put("tags", new ArrayList<>(tags));
        json.put("score", score);
        json.put("meta", describeMeta());
        return json;
    }

    /**
     * Rebuilds the right subclass from JSON (from a seed file, data/library.json or a POST body).
     *
     * CONCEPT: Polymorphism — the method's return type is Resource, but the object it returns is
     * a NewsArticle, Tutorial, ... chosen by the "type" field.
     *
     * @throws InvalidInputException if the type is unknown or the title/url is missing
     */
    public static Resource fromJson(Map<String, Object> json) throws InvalidInputException {
        if (json == null) {
            throw new InvalidInputException("The resource is missing.", "Send the resource object you want to save.");
        }
        String type = Json.requireString(json, "type", "");
        String title = Text.collapseWhitespace(Json.requireString(json, "title", ""));
        String url = Json.requireString(json, "url", "").trim();
        if (title.isEmpty()) {
            throw new InvalidInputException("The resource needs a title.", "Every saved item must have a title.");
        }
        if (!Text.isHttpUrl(url)) {
            throw new InvalidInputException("The resource link must start with http:// or https://.",
                    "Check the url field of the resource.");
        }
        String id = Json.getString(json, "id", "");
        if (id.isBlank()) {
            id = type + "-" + Integer.toHexString(Text.normalizeUrl(url).hashCode());
        }
        String source = Json.requireString(json, "source", "");
        String summary = Json.requireString(json, "summary", "");
        String author = Json.requireString(json, "author", "");
        Instant publishedAt = Json.getInstant(json, "publishedAt");
        ArrayList<String> tags = Json.requireStringList(json, "tags");
        int score = Json.getInt(json, "score", 0);
        Map<String, Object> meta = Json.asObject(json.get("meta"));
        String image = Json.requireString(json, "image", null);

        Resource resource = build(type, id, title, url, source, summary, author, publishedAt, tags, score, meta);
        resource.setImage(image);
        return resource;
    }

    /** Creates the subclass that matches the type name. */
    private static Resource build(String type, String id, String title, String url, String source, String summary,
                                  String author, Instant publishedAt, ArrayList<String> tags, int score,
                                  Map<String, Object> meta) throws InvalidInputException {
        switch (type) {
            case "news":
                return new NewsArticle(id, title, url, source, summary, author, publishedAt, tags, score,
                        Json.getInt(meta, "comments", 0));
            case "tutorial":
                return new Tutorial(id, title, url, source, summary, author, publishedAt, tags, score,
                        Json.getInt(meta, "readingMinutes", 5), Json.getString(meta, "level", "Beginner"));
            case "documentation":
                return new Documentation(id, title, url, source, summary, author, publishedAt, tags, score,
                        Json.getString(meta, "framework", ""), Json.getBoolean(meta, "official", true));
            case "discussion":
                return new Discussion(id, title, url, source, summary, author, publishedAt, tags, score,
                        Json.getInt(meta, "answers", 0), Json.getBoolean(meta, "answered", false));
            case "repository":
                // For a repository the score IS the star count, so prefer meta.stars when present.
                return new Repository(id, title, url, source, summary, author, publishedAt, tags,
                        Json.getInt(meta, "stars", score),
                        Json.getString(meta, "language", ""), Json.getInt(meta, "forks", 0));
            default:
                throw new InvalidInputException("Unknown resource type \"" + type + "\".",
                        "Use one of: news, tutorial, documentation, discussion, repository.");
        }
    }

    // ------------------------------------------------------------ equality

    /**
     * Two resources are "the same" when they point at the same page, even if the link is
     * spelled a little differently (www., trailing slash, #fragment). Used to de-duplicate
     * search results and to stop saving the same link twice.
     */
    @Override
    public boolean equals(Object other) {
        if (this == other) {
            return true;
        }
        if (!(other instanceof Resource)) {
            return false;
        }
        return getNormalizedUrl().equals(((Resource) other).getNormalizedUrl());
    }

    @Override
    public int hashCode() {
        return getNormalizedUrl().hashCode();
    }

    @Override
    public String toString() {
        return getTypeLabel() + ": " + title + " (" + url + ")";
    }

    public String getNormalizedUrl() {
        return Text.normalizeUrl(url);
    }

    // ------------------------------------------------------------ getters & setters

    public String getId() {
        return id;
    }

    public void setId(String id) {
        this.id = id;
    }

    public String getTitle() {
        return title;
    }

    public void setTitle(String title) {
        this.title = Text.orEmpty(title);
    }

    public String getUrl() {
        return url;
    }

    public void setUrl(String url) {
        this.url = Text.orEmpty(url);
    }

    public String getSource() {
        return source;
    }

    public void setSource(String source) {
        this.source = Text.orEmpty(source);
    }

    public String getSummary() {
        return summary;
    }

    public void setSummary(String summary) {
        this.summary = Text.orEmpty(summary);
    }

    public String getAuthor() {
        return author;
    }

    public void setAuthor(String author) {
        this.author = Text.orEmpty(author);
    }

    public Instant getPublishedAt() {
        return publishedAt;
    }

    public void setPublishedAt(Instant publishedAt) {
        this.publishedAt = publishedAt;
    }

    public ArrayList<String> getTags() {
        return tags;
    }

    public void setTags(ArrayList<String> tags) {
        this.tags = tags == null ? new ArrayList<>() : tags;
    }

    public int getScore() {
        return score;
    }

    public String getImage() {
        return image;
    }

    /**
     * Sets the cover picture. Only plain http(s) addresses are kept (anything else, such as a
     * "data:" or "javascript:" URL, becomes null) because the browser loads it directly.
     */
    public void setImage(String image) {
        this.image = Text.isHttpUrl(image) && image.length() <= 2000 ? image.trim() : null;
    }

    public void setScore(int score) {
        this.score = score;
    }
}
