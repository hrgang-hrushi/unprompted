package com.unprompted.service;

import com.unprompted.util.JsonStore;

import java.io.IOException;

/**
 * Everything that belongs to ONE visitor: their profile, their library and their view of the
 * community board.
 *
 * <p>This class adds no new logic. It just bundles the three services we already have, so the
 * public demo can create one bundle per visitor. On your own computer there is exactly one
 * VisitorState (backed by the files in data/); in the public demo there is one per browser,
 * and each is backed by a memory-only store, so nothing is ever written to disk.</p>
 *
 * CONCEPT: Composition — a VisitorState HAS a UserService, a LibraryService and a CommunityService.
 */
public class VisitorState {

    public static final int MAX_LIBRARY_ITEMS = 200;
    public static final int MAX_POSTS = 20;

    private final UserService users;
    private final LibraryService library;
    private final CommunityService community;
    private long lastSeenMillis;

    public VisitorState(JsonStore store) throws IOException {
        this.users = new UserService(store);
        this.library = new LibraryService(store);
        this.community = new CommunityService(store, users);
        users.load();
        library.load();
        community.load();
    }

    /** A visitor of the public demo: in-memory only, with the per-visitor size limits switched on. */
    public static VisitorState forPublicDemo(JsonStore memoryStore) throws IOException {
        VisitorState state = new VisitorState(memoryStore);
        state.library.setMaxItems(MAX_LIBRARY_ITEMS);
        state.community.setMaxNewPosts(MAX_POSTS);
        return state;
    }

    public UserService users() {
        return users;
    }

    public LibraryService library() {
        return library;
    }

    public CommunityService community() {
        return community;
    }

    long getLastSeenMillis() {
        return lastSeenMillis;
    }

    void setLastSeenMillis(long millis) {
        this.lastSeenMillis = millis;
    }
}
