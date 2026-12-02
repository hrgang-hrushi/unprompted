package com.unprompted.web;

import com.unprompted.exception.RateLimitedException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.DistillService;
import com.unprompted.util.Json;

import java.io.IOException;
import java.util.Map;
import java.util.concurrent.Semaphore;

/** {@code POST /api/distill} with body {@code { "url": "https://..." }}. */
public class DistillHandler {

    private final DistillService distill;
    private final Semaphore slots; // null = no limit (your own computer)

    public DistillHandler(DistillService distill) {
        this(distill, 0);
    }

    /**
     * @param maxConcurrent how many downloads may run at the same moment; 0 means no limit.
     *                      The public demo uses 4, so a crowd can't make the small server fetch dozens of pages at once.
     */
    public DistillHandler(DistillService distill, int maxConcurrent) {
        this.distill = distill;
        this.slots = maxConcurrent > 0 ? new Semaphore(maxConcurrent) : null;
    }

    public ApiResponse distill(ApiRequest request) throws UnpromptedException, IOException {
        Map<String, Object> body = request.jsonBody();
        String url = Json.requireString(body, "url", "");
        // CONCEPT: Threads — a Semaphore is a counter of free "slots"; tryAcquire never waits.
        if (slots != null && !slots.tryAcquire()) {
            throw new RateLimitedException("The server is busy distilling other pages.", "Try again in a few seconds.", 5);
        }
        try {
            return ApiResponse.ok(distill.distill(url));
        } finally {
            if (slots != null) {
                slots.release();
            }
        }
    }
}
