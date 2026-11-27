package com.unprompted.exception;

/**
 * Thrown when the user sends something we can't accept (blank search, bad handle, unsafe URL, ...).
 * Maps to HTTP 400 with error code "INVALID_INPUT".
 */
// CONCEPT: Inheritance — this subclass reuses everything in UnpromptedException and only fixes the code + status.
public class InvalidInputException extends UnpromptedException {
    private static final long serialVersionUID = 1L;

    public InvalidInputException(String message, String hint) {
        super("INVALID_INPUT", message, hint, 400);
    }

    public InvalidInputException(String message, String hint, Throwable cause) {
        super("INVALID_INPUT", message, hint, 400, cause);
    }
}
