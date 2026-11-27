package com.unprompted.exception;

/**
 * Thrown when the thing being looked up (a saved item, a post, a route) doesn't exist.
 * Maps to HTTP 404 with error code "NOT_FOUND".
 */
// CONCEPT: Inheritance — this subclass reuses everything in UnpromptedException and only fixes the code + status.
public class NotFoundException extends UnpromptedException {
    private static final long serialVersionUID = 1L;

    public NotFoundException(String message, String hint) {
        super("NOT_FOUND", message, hint, 404);
    }

    public NotFoundException(String message, String hint, Throwable cause) {
        super("NOT_FOUND", message, hint, 404, cause);
    }
}
