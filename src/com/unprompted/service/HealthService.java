package com.unprompted.service;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Remembers whether each outside source worked the last time we called it, for
 * {@code GET /api/health}. Status is "up", "down" or "unknown" (not called yet).
 */
public class HealthService {

    // CONCEPT: Collections — a LinkedHashMap keeps the sources in the order they were registered.
    private final LinkedHashMap<String, String> statuses = new LinkedHashMap<>();

    /** Adds a source with status "unknown". */
    public synchronized void register(String sourceName) {
        statuses.putIfAbsent(sourceName, "unknown");
    }

    /** Records the result of the latest call to a source. */
    public synchronized void record(String sourceName, boolean worked) {
        statuses.put(sourceName, worked ? "up" : "down");
    }

    public synchronized String statusOf(String sourceName) {
        return statuses.getOrDefault(sourceName, "unknown");
    }

    /** The "sources" array for the health endpoint. */
    public synchronized ArrayList<Map<String, Object>> toJson() {
        ArrayList<Map<String, Object>> list = new ArrayList<>();
        for (Map.Entry<String, String> entry : statuses.entrySet()) {
            Map<String, Object> source = new LinkedHashMap<>();
            source.put("name", entry.getKey());
            source.put("status", entry.getValue());
            list.add(source);
        }
        return list;
    }
}
