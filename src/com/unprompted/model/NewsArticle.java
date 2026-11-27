package com.unprompted.model;

import com.unprompted.util.Text;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * An AI news story, usually from Hacker News (score = points) or DEV Community.
 *
 * CONCEPT: Inheritance — a NewsArticle IS-A Resource and adds one field: the comment count.
 */
public class NewsArticle extends Resource {

    private int commentCount;

    public NewsArticle(String id, String title, String url, String source, String summary, String author,
                       Instant publishedAt, ArrayList<String> tags, int score, int commentCount) {
        super(id, title, url, source, summary, author, publishedAt, tags, score);
        this.commentCount = Math.max(0, commentCount);
    }

    // CONCEPT: Polymorphism — each subclass overrides these three methods with its own answer.
    @Override
    public String getType() {
        return "news";
    }

    @Override
    public String getTypeLabel() {
        return "AI News";
    }

    @Override
    public Map<String, Object> describeMeta() {
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("comments", commentCount);
        meta.put("domain", getDomain());
        return meta;
    }

    /** The website the story links to, e.g. "anthropic.com". */
    public String getDomain() {
        return Text.domainOf(getUrl());
    }

    public int getCommentCount() {
        return commentCount;
    }

    public void setCommentCount(int commentCount) {
        this.commentCount = Math.max(0, commentCount);
    }
}
