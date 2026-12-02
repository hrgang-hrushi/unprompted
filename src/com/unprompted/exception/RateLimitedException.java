package com.unprompted.exception;

/**
 * Thrown when a visitor sends too many requests (public demo only).
 * Maps to HTTP 429 with error code "RATE_LIMITED" and a {@code Retry-After} header.
 */
// CONCEPT: Inheritance — like the other exceptions, it only fixes the code and status;
// it adds one extra field, the number of seconds to wait.
public class RateLimitedException extends UnpromptedException {
    private static final long serialVersionUID = 1L;
    private final int retryAfterSeconds;

    public RateLimitedException(String message, String hint, int retryAfterSeconds) {
        super("RATE_LIMITED", message, hint, 429);
        this.retryAfterSeconds = Math.max(1, retryAfterSeconds);
    }

    public int getRetryAfterSeconds() {
        return retryAfterSeconds;
    }
}
