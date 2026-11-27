package com.unprompted.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A code repository on GitHub. Its score is its star count.
 *
 * CONCEPT: Inheritance — adds the main programming language and the fork count.
 */
public class Repository extends Resource {

    private String language;
    private int forks;

    public Repository(String id, String title, String url, String source, String summary, String author,
                      Instant publishedAt, ArrayList<String> tags, int stars, String language, int forks) {
        super(id, title, url, source, summary, author, publishedAt, tags, stars);
        this.language = language == null ? "" : language;
        this.forks = Math.max(0, forks);
    }

    @Override
    public String getType() {
        return "repository";
    }

    @Override
    public String getTypeLabel() {
        return "Repository";
    }

    @Override
    public Map<String, Object> describeMeta() {
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("stars", getStars());
        meta.put("language", language);
        meta.put("forks", forks);
        return meta;
    }

    /** Stars are stored in the shared score field; this getter just gives it a clearer name. */
    public int getStars() {
        return getScore();
    }

    public String getLanguage() {
        return language;
    }

    public void setLanguage(String language) {
        this.language = language == null ? "" : language;
    }

    public int getForks() {
        return forks;
    }

    public void setForks(int forks) {
        this.forks = Math.max(0, forks);
    }
}
