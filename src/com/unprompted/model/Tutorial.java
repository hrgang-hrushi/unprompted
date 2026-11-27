package com.unprompted.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A step-by-step article written by a person, e.g. from DEV Community (score = reactions).
 *
 * CONCEPT: Inheritance — adds reading time and a difficulty level to the shared Resource fields.
 */
public class Tutorial extends Resource {

    private int readingMinutes;
    private String level; // Beginner | Intermediate | Advanced

    public Tutorial(String id, String title, String url, String source, String summary, String author,
                    Instant publishedAt, ArrayList<String> tags, int score, int readingMinutes, String level) {
        super(id, title, url, source, summary, author, publishedAt, tags, score);
        this.readingMinutes = Math.max(1, readingMinutes);
        this.level = normalizeLevel(level);
    }

    @Override
    public String getType() {
        return "tutorial";
    }

    @Override
    public String getTypeLabel() {
        return "Tutorial";
    }

    @Override
    public Map<String, Object> describeMeta() {
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("readingMinutes", readingMinutes);
        meta.put("level", level);
        return meta;
    }

    /** Only three levels are allowed; anything else becomes "Intermediate". */
    private static String normalizeLevel(String level) {
        if ("Beginner".equalsIgnoreCase(level)) {
            return "Beginner";
        }
        if ("Advanced".equalsIgnoreCase(level)) {
            return "Advanced";
        }
        return "Intermediate";
    }

    public int getReadingMinutes() {
        return readingMinutes;
    }

    public void setReadingMinutes(int readingMinutes) {
        this.readingMinutes = Math.max(1, readingMinutes);
    }

    public String getLevel() {
        return level;
    }

    public void setLevel(String level) {
        this.level = normalizeLevel(level);
    }
}
