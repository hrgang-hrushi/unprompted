package com.unprompted.service;

import com.unprompted.exception.DuplicateResourceException;
import com.unprompted.exception.InvalidInputException;
import com.unprompted.exception.NotFoundException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.model.Resource;
import com.unprompted.model.SavedResource;
import com.unprompted.util.Json;
import com.unprompted.util.JsonStore;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

/**
 * The user's personal reading library: save, organise into collections, take notes, track
 * progress, delete. Everything is kept in an ArrayList and written to {@code data/library.json}
 * after each change.
 */
public class LibraryService {

    private static final String FILE = "library.json";
    public static final String DEFAULT_COLLECTION = "Inbox";
    private static final String[] STATUSES = {"to-read", "in-progress", "done"};

    private final JsonStore store;
    private int maxItems = Integer.MAX_VALUE; // the public demo lowers this (see setMaxItems)

    // CONCEPT: Collections — the whole library is an ArrayList of SavedResource objects, newest first.
    private final ArrayList<SavedResource> items = new ArrayList<>();

    public LibraryService(JsonStore store) {
        this.store = store;
    }

    /** Limits how many items can be saved (the public demo allows 200 per visitor). */
    public synchronized void setMaxItems(int maxItems) {
        this.maxItems = maxItems;
    }

    /** Reads data/library.json (if there is one). Broken entries are skipped with a log line. */
    public synchronized void load() throws IOException {
        items.clear();
        for (Object entry : Json.asList(store.load(FILE))) {
            Map<String, Object> json = Json.asObject(entry);
            if (json == null) {
                System.err.println("[library] Skipping a saved item that isn't a JSON object.");
                continue;
            }
            try {
                Resource resource = Resource.fromJson(Json.asObject(json.get("resource")));
                items.add(new SavedResource(Json.getString(json, "id", newId()), resource,
                        Json.getInstant(json, "savedAt"), Json.getString(json, "collection", DEFAULT_COLLECTION),
                        Json.getString(json, "note", ""), Json.getString(json, "status", "to-read")));
            } catch (InvalidInputException ex) {
                System.err.println("[library] Skipping a broken saved item: " + ex.getMessage());
            }
        }
    }

    /** The JSON for {@code GET /api/library}. */
    public synchronized Map<String, Object> list() {
        ArrayList<Map<String, Object>> itemJson = new ArrayList<>();
        for (SavedResource saved : items) {
            itemJson.add(saved.toJson());
        }
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("items", itemJson);
        json.put("collections", collections());
        return json;
    }

    /** Each collection with how many items it holds. "Inbox" is always listed first. */
    private ArrayList<Map<String, Object>> collections() {
        // CONCEPT: Collections — a LinkedHashMap counts per name and remembers first-seen order.
        LinkedHashMap<String, Integer> counts = new LinkedHashMap<>();
        counts.put(DEFAULT_COLLECTION, 0);
        for (SavedResource saved : items) {
            counts.put(saved.getCollection(), counts.getOrDefault(saved.getCollection(), 0) + 1);
        }
        ArrayList<Map<String, Object>> result = new ArrayList<>();
        for (Map.Entry<String, Integer> entry : counts.entrySet()) {
            Map<String, Object> collection = new LinkedHashMap<>();
            collection.put("name", entry.getKey());
            collection.put("count", entry.getValue());
            result.add(collection);
        }
        return result;
    }

    /**
     * Saves a resource ({@code POST /api/library}).
     *
     * @throws DuplicateResourceException if a resource with the same URL is already saved
     */
    public synchronized SavedResource add(Map<String, Object> body) throws UnpromptedException {
        Object rawResource = body.get("resource");
        if (rawResource != null && Json.asObject(rawResource) == null) {
            throw new InvalidInputException("\"resource\" must be an object.", "Send the resource exactly as the search API returned it.");
        }
        Resource resource = Resource.fromJson(Json.asObject(rawResource));
        String collection = checkCollection(Json.requireString(body, "collection", DEFAULT_COLLECTION));
        String note = checkNote(Json.requireString(body, "note", ""));
        // Optional: "Undo delete" sends these back so the item is restored exactly as it was.
        String status = checkStatus(Json.requireString(body, "status", "to-read"));
        Instant savedAt = checkSavedAt(Json.requireString(body, "savedAt", null));

        for (SavedResource saved : items) {
            // CONCEPT: Exception Handling — a duplicate is an expected problem, so we throw our own exception.
            if (saved.getResource().equals(resource)) {
                throw new DuplicateResourceException("\"" + saved.getResource().getTitle() + "\" is already in your library.",
                        "It's in your \"" + saved.getCollection() + "\" collection.");
            }
        }
        if (items.size() >= maxItems) {
            throw new InvalidInputException("Your library is full (" + maxItems + " items).",
                    "Delete something you've finished with before saving more.");
        }
        SavedResource saved = new SavedResource(newId(), resource, savedAt, collection, note, status);
        // Keep the list newest-first: a restored item goes back to its old place, not the top.
        int index = 0;
        while (index < items.size() && items.get(index).getSavedAt().isAfter(savedAt)) {
            index++;
        }
        items.add(index, saved);
        try {
            persist();
        } catch (UnpromptedException ex) {
            items.remove(saved); // undo, so memory and disk stay the same
            throw ex;
        }
        return saved;
    }

    /** Changes the collection, note and/or status of a saved item ({@code PATCH /api/library/{id}}). */
    public synchronized SavedResource update(String id, Map<String, Object> body) throws UnpromptedException {
        SavedResource saved = find(id);
        // Validate everything first, so a bad field changes nothing at all.
        String collection = body.containsKey("collection") ? checkCollection(Json.requireString(body, "collection", "")) : null;
        String note = body.containsKey("note") ? checkNote(Json.requireString(body, "note", "")) : null;
        String status = body.containsKey("status") ? checkStatus(Json.requireString(body, "status", "")) : null;
        String oldCollection = saved.getCollection();
        String oldNote = saved.getNote();
        String oldStatus = saved.getStatus();
        if (collection != null) {
            saved.setCollection(collection);
        }
        if (note != null) {
            saved.setNote(note);
        }
        if (status != null) {
            saved.setStatus(status);
        }
        try {
            persist();
        } catch (UnpromptedException ex) {
            saved.setCollection(oldCollection); // undo the change if it couldn't be saved
            saved.setNote(oldNote);
            saved.setStatus(oldStatus);
            throw ex;
        }
        return saved;
    }

    /** Removes a saved item ({@code DELETE /api/library/{id}}). */
    public synchronized void delete(String id) throws UnpromptedException {
        SavedResource saved = find(id);
        int index = items.indexOf(saved);
        items.remove(index);
        try {
            persist();
        } catch (UnpromptedException ex) {
            items.add(index, saved); // put it back where it was
            throw ex;
        }
    }

    public synchronized int count() {
        return items.size();
    }

    /** Titles of saved items (used for search suggestions). */
    public synchronized ArrayList<String> titles() {
        ArrayList<String> titles = new ArrayList<>();
        for (SavedResource saved : items) {
            titles.add(saved.getResource().getTitle());
        }
        return titles;
    }

    private SavedResource find(String id) throws NotFoundException {
        for (SavedResource saved : items) {
            if (saved.getId().equals(id)) {
                return saved;
            }
        }
        throw new NotFoundException("That saved item doesn't exist (maybe it was deleted).", "Refresh your library.");
    }

    private static String checkCollection(String name) throws InvalidInputException {
        String trimmed = name == null ? "" : name.trim().replaceAll("\\s+", " ");
        if (trimmed.isEmpty() || trimmed.length() > 40) {
            throw new InvalidInputException("A collection name must be 1–40 characters.", "Try something short like \"Java project\".");
        }
        return trimmed;
    }

    private static String checkNote(String note) throws InvalidInputException {
        String value = note == null ? "" : note;
        if (value.length() > 2000) {
            throw new InvalidInputException("Notes can be at most 2000 characters.", "Shorten the note a little.");
        }
        return value;
    }

    private static String checkStatus(String status) throws InvalidInputException {
        for (String allowed : STATUSES) {
            if (allowed.equals(status)) {
                return status;
            }
        }
        throw new InvalidInputException("Unknown status \"" + status + "\".", "Use to-read, in-progress or done.");
    }

    /**
     * Checks an optional savedAt time like "2026-11-26T14:03:00Z".
     *
     * @return the parsed time, or now when none was given
     * @throws InvalidInputException if it can't be read or is in the future
     */
    private static Instant checkSavedAt(String value) throws InvalidInputException {
        if (value == null || value.isBlank()) {
            return Instant.now();
        }
        Instant savedAt;
        try {
            savedAt = Instant.parse(value.trim());
        } catch (java.time.format.DateTimeParseException ex) {
            throw new InvalidInputException("savedAt must be a time like 2026-11-26T14:03:00Z.",
                    "Leave it out to use the current time.");
        }
        // A minute of slack allows for a computer clock that is slightly off.
        if (savedAt.isAfter(Instant.now().plusSeconds(60))) {
            throw new InvalidInputException("savedAt can't be in the future.", "Leave it out to use the current time.");
        }
        return savedAt;
    }

    private static String newId() {
        return "lib-" + UUID.randomUUID().toString().substring(0, 8);
    }

    /** Writes the library to disk, turning a disk error into a friendly message. */
    private void persist() throws UnpromptedException {
        ArrayList<Map<String, Object>> json = new ArrayList<>();
        for (SavedResource saved : items) {
            json.add(saved.toJson());
        }
        try {
            store.save(FILE, json);
        } catch (IOException ex) {
            throw new UnpromptedException("INTERNAL", "Your library couldn't be saved to disk.",
                    "Check that the data folder exists and isn't read-only.", 500, ex);
        }
    }
}
