package com.unprompted.exception;

/**
 * Thrown when a page was downloaded but we couldn't turn it into readable text (PDF, image, empty page, ...).
 * Maps to HTTP 422 with error code "EXTRACTION_FAILED".
 */
// CONCEPT: Inheritance — this subclass reuses everything in UnpromptedException and only fixes the code + status.
public class ContentExtractionException extends UnpromptedException {
    private static final long serialVersionUID = 1L;

    public ContentExtractionException(String message, String hint) {
        super("EXTRACTION_FAILED", message, hint, 422);
    }

    public ContentExtractionException(String message, String hint, Throwable cause) {
        super("EXTRACTION_FAILED", message, hint, 422, cause);
    }
}
