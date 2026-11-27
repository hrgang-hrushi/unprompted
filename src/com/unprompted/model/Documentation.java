package com.unprompted.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A page of documentation, ideally the official docs written by the people who made the tool.
 * Official docs get a ranking boost in search, because they are the most reliable source.
 *
 * CONCEPT: Inheritance — adds the framework name and an "official" flag.
 */
public class Documentation extends Resource {

    private String framework;
    private boolean official;

    public Documentation(String id, String title, String url, String source, String summary, String author,
                         Instant publishedAt, ArrayList<String> tags, int score, String framework, boolean official) {
        super(id, title, url, source, summary, author, publishedAt, tags, score);
        this.framework = framework == null ? "" : framework;
        this.official = official;
    }

    @Override
    public String getType() {
        return "documentation";
    }

    @Override
    public String getTypeLabel() {
        return "Documentation";
    }

    @Override
    public Map<String, Object> describeMeta() {
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("framework", framework);
        meta.put("official", official);
        return meta;
    }

    public String getFramework() {
        return framework;
    }

    public void setFramework(String framework) {
        this.framework = framework == null ? "" : framework;
    }

    public boolean isOfficial() {
        return official;
    }

    public void setOfficial(boolean official) {
        this.official = official;
    }
}
