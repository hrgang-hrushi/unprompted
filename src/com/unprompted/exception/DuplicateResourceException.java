package com.unprompted.exception;

/**
 * Thrown when the user tries to save a link that is already in their library.
 * Maps to HTTP 409 with error code "DUPLICATE".
 */
// CONCEPT: Inheritance — this subclass reuses everything in UnpromptedException and only fixes the code + status.
public class DuplicateResourceException extends UnpromptedException {
    private static final long serialVersionUID = 1L;

    public DuplicateResourceException(String message, String hint) {
        super("DUPLICATE", message, hint, 409);
    }

    public DuplicateResourceException(String message, String hint, Throwable cause) {
        super("DUPLICATE", message, hint, 409, cause);
    }
}
