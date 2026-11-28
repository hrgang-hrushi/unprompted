package com.unprompted.service;

import com.unprompted.exception.InvalidInputException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.model.User;
import com.unprompted.util.Json;
import com.unprompted.util.JsonStore;

import java.io.IOException;
import java.time.Instant;
import java.util.Map;

/**
 * Keeps the one local user profile in {@code data/user.json}. The first time the app runs
 * the user is "Guest Coder" (@guest).
 */
public class UserService {

    private static final String FILE = "user.json";

    private final JsonStore store;
    private User user;

    public UserService(JsonStore store) {
        this.store = store;
    }

    /** Loads data/user.json, or creates the default guest user. */
    public synchronized void load() throws IOException {
        Map<String, Object> json = Json.asObject(store.load(FILE));
        if (json != null) {
            try {
                user = User.fromJson(json);
                return;
            } catch (InvalidInputException ex) {
                System.err.println("[user] user.json had an invalid profile (" + ex.getMessage() + "); using the guest profile.");
            }
        }
        try {
            user = new User("Guest Coder", "guest", Instant.now());
        } catch (InvalidInputException ex) {
            throw new IllegalStateException(ex); // the default values are always valid
        }
        store.save(FILE, user.toJson());
    }

    public synchronized User getUser() {
        return user;
    }

    /**
     * Updates name and/or handle ({@code PUT /api/me}). Both are validated before either changes.
     *
     * @return the updated user
     */
    public synchronized User update(Map<String, Object> body) throws UnpromptedException {
        String name = User.checkName(Json.requireString(body, "name", user.getName()));
        String handle = User.checkHandle(Json.requireString(body, "handle", user.getHandle()));
        String oldName = user.getName();
        String oldHandle = user.getHandle();
        user.setName(name);
        user.setHandle(handle);
        try {
            store.save(FILE, user.toJson());
        } catch (IOException ex) {
            user.setName(oldName); // undo, so memory and disk stay the same
            user.setHandle(oldHandle);
            throw new UnpromptedException("INTERNAL", "Your profile couldn't be saved to disk.",
                    "Check that the data folder isn't read-only.", 500, ex);
        }
        return user;
    }
}
