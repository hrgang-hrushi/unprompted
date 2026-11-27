package com.unprompted.model;

import com.unprompted.exception.InvalidInputException;
import com.unprompted.util.Json;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * The person using this copy of Unprompted (there is one local user, no login).
 *
 * <p>The setters <b>validate</b> their input and throw {@link InvalidInputException} when it
 * isn't allowed, so a User object can never hold a bad handle.</p>
 *
 * CONCEPT: Classes &amp; Objects — encapsulation: fields are private and only change through
 * setters that check the new value first.
 */
public class User {

    private static final int MAX_NAME = 40;

    private String name;
    private String handle;
    private Instant joinedAt;

    public User(String name, String handle, Instant joinedAt) throws InvalidInputException {
        this.name = checkName(name);
        this.handle = checkHandle(handle);
        this.joinedAt = joinedAt == null ? Instant.now() : joinedAt;
    }

    /** "Maya Chen" → "MC", "guest" → "G". */
    public String getInitials() {
        String[] words = name.trim().split("\\s+");
        StringBuilder initials = new StringBuilder();
        initials.appendCodePoint(words[0].codePointAt(0));
        if (words.length > 1) {
            initials.appendCodePoint(words[words.length - 1].codePointAt(0));
        }
        return initials.toString().toUpperCase();
    }

    /**
     * Checks a display name: 1–40 characters after trimming.
     *
     * @return the cleaned-up name
     */
    public static String checkName(String name) throws InvalidInputException {
        String trimmed = name == null ? "" : name.trim().replaceAll("\\s+", " ");
        if (trimmed.isEmpty()) {
            throw new InvalidInputException("Your name can't be empty.", "Type the name you'd like others to see.");
        }
        if (trimmed.length() > MAX_NAME) {
            throw new InvalidInputException("Your name is too long (max " + MAX_NAME + " characters).",
                    "Try a shorter version, like your first name and last initial.");
        }
        return trimmed;
    }

    /**
     * Checks a handle: 3–20 characters, only lower-case letters, digits and underscores.
     *
     * @return the handle (trimmed)
     */
    public static String checkHandle(String handle) throws InvalidInputException {
        String trimmed = handle == null ? "" : handle.trim();
        if (trimmed.length() < 3 || trimmed.length() > 20) {
            throw new InvalidInputException("Your handle must be 3–20 characters long.",
                    "Use lower-case letters, numbers and underscores, e.g. maya_builds.");
        }
        if (!trimmed.matches("[a-z0-9_]+")) {
            throw new InvalidInputException("Your handle can only use lower-case letters, numbers and underscores.",
                    "Try something like " + suggestHandle(trimmed) + ".");
        }
        return trimmed;
    }

    private static String suggestHandle(String raw) {
        String cleaned = raw.toLowerCase().replaceAll("[^a-z0-9_]+", "_").replaceAll("^_+|_+$", "");
        if (cleaned.length() < 3) {
            cleaned = "coder_" + cleaned;
        }
        return cleaned.length() > 20 ? cleaned.substring(0, 20) : cleaned;
    }

    /** JSON for files and for the "author" snapshot on posts. */
    public Map<String, Object> toJson() {
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("name", name);
        json.put("handle", handle);
        json.put("initials", getInitials());
        json.put("joinedAt", joinedAt);
        return json;
    }

    /** Rebuilds a User from data/user.json. */
    public static User fromJson(Map<String, Object> json) throws InvalidInputException {
        return new User(Json.getString(json, "name", ""), Json.getString(json, "handle", ""),
                Json.getInstant(json, "joinedAt"));
    }

    /** A copy of this user, so a post keeps the author's details as they were when posted. */
    public User copy() {
        try {
            return new User(name, handle, joinedAt);
        } catch (InvalidInputException ex) {
            // Can't happen: this user's fields were already validated.
            throw new IllegalStateException(ex);
        }
    }

    public String getName() {
        return name;
    }

    public void setName(String name) throws InvalidInputException {
        this.name = checkName(name);
    }

    public String getHandle() {
        return handle;
    }

    public void setHandle(String handle) throws InvalidInputException {
        this.handle = checkHandle(handle);
    }

    public Instant getJoinedAt() {
        return joinedAt;
    }
}
