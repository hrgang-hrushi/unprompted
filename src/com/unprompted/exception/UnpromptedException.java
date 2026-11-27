package com.unprompted.exception;

/**
 * Base class for every "expected" problem in Unprompted.
 *
 * <p>Each exception carries three things the web layer needs to build a friendly
 * error envelope: a machine-readable {@code code} (like "NOT_FOUND"), a human hint
 * that tells the user what to do next, and the HTTP status to send.</p>
 *
 * CONCEPT: Exception Handling — a custom exception hierarchy. Catching
 * UnpromptedException catches all five subclasses at once.
 * CONCEPT: Inheritance — the subclasses only choose their code and status; the
 * fields and getters live here once.
 */
public class UnpromptedException extends Exception {
    private static final long serialVersionUID = 1L;

    private final String code;
    private final String hint;
    private final int httpStatus;

    public UnpromptedException(String code, String message, String hint, int httpStatus) {
        super(message);
        this.code = code;
        this.hint = hint == null ? "" : hint;
        this.httpStatus = httpStatus;
    }

    public UnpromptedException(String code, String message, String hint, int httpStatus, Throwable cause) {
        super(message, cause);
        this.code = code;
        this.hint = hint == null ? "" : hint;
        this.httpStatus = httpStatus;
    }

    public String getCode() {
        return code;
    }

    public String getHint() {
        return hint;
    }

    public int getHttpStatus() {
        return httpStatus;
    }
}
