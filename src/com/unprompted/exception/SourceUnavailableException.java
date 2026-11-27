package com.unprompted.exception;

/**
 * Thrown when an outside website or API (Hacker News, GitHub, ...) can't be reached or answers with an error.
 * Maps to HTTP 502 with error code "SOURCE_UNAVAILABLE".
 */
// CONCEPT: Inheritance — this subclass reuses everything in UnpromptedException and only fixes the code + status.
public class SourceUnavailableException extends UnpromptedException {
    private static final long serialVersionUID = 1L;

    public SourceUnavailableException(String message, String hint) {
        super("SOURCE_UNAVAILABLE", message, hint, 502);
    }

    public SourceUnavailableException(String message, String hint, Throwable cause) {
        super("SOURCE_UNAVAILABLE", message, hint, 502, cause);
    }
}
