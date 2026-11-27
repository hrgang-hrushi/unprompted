package com.unprompted.model;

import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * A question with human answers, e.g. from Stack Overflow (score = votes).
 *
 * CONCEPT: Inheritance — adds how many answers there are and whether one solved the question.
 */
public class Discussion extends Resource {

    private int answerCount;
    private boolean answered;

    public Discussion(String id, String title, String url, String source, String summary, String author,
                      Instant publishedAt, ArrayList<String> tags, int score, int answerCount, boolean answered) {
        super(id, title, url, source, summary, author, publishedAt, tags, score);
        this.answerCount = Math.max(0, answerCount);
        this.answered = answered;
    }

    @Override
    public String getType() {
        return "discussion";
    }

    @Override
    public String getTypeLabel() {
        return "Discussion";
    }

    @Override
    public Map<String, Object> describeMeta() {
        Map<String, Object> meta = new LinkedHashMap<>();
        meta.put("answers", answerCount);
        meta.put("answered", answered);
        return meta;
    }

    public int getAnswerCount() {
        return answerCount;
    }

    public void setAnswerCount(int answerCount) {
        this.answerCount = Math.max(0, answerCount);
    }

    public boolean isAnswered() {
        return answered;
    }

    public void setAnswered(boolean answered) {
        this.answered = answered;
    }
}
