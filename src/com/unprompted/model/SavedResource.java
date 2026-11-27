package com.unprompted.model;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * An item in the user's library: a {@link Resource} plus the user's own notes about it.
 *
 * CONCEPT: Composition — a SavedResource HAS-A Resource (it holds one in a field) instead of
 * extending it. That way any of the five Resource kinds can be saved without new code.
 */
public class SavedResource {

    private String id;
    private Resource resource;
    private Instant savedAt;
    private String collection;
    private String note;
    private String status; // to-read | in-progress | done

    public SavedResource(String id, Resource resource, Instant savedAt, String collection, String note, String status) {
        this.id = id;
        this.resource = resource;
        this.savedAt = savedAt == null ? Instant.now() : savedAt;
        this.collection = collection == null || collection.isBlank() ? "Inbox" : collection;
        this.note = note == null ? "" : note;
        this.status = status == null ? "to-read" : status;
    }

    public Map<String, Object> toJson() {
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("id", id);
        // CONCEPT: Polymorphism — resource.toJson() produces the right "meta" for whatever kind it is.
        json.put("resource", resource.toJson());
        json.put("savedAt", savedAt);
        json.put("collection", collection);
        json.put("note", note);
        json.put("status", status);
        return json;
    }

    public String getId() {
        return id;
    }

    public Resource getResource() {
        return resource;
    }

    public Instant getSavedAt() {
        return savedAt;
    }

    public String getCollection() {
        return collection;
    }

    public void setCollection(String collection) {
        this.collection = collection;
    }

    public String getNote() {
        return note;
    }

    public void setNote(String note) {
        this.note = note;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }
}
