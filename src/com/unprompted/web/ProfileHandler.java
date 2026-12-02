package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;
import com.unprompted.model.User;
import com.unprompted.service.CommunityService;
import com.unprompted.service.LibraryService;
import com.unprompted.service.UserService;
import com.unprompted.util.Json;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/** {@code GET /api/me} and {@code PUT /api/me}: the profile plus a few stats. */
public class ProfileHandler {

    private final UserService users;
    private final LibraryService library;
    private final CommunityService community;

    public ProfileHandler(UserService users, LibraryService library, CommunityService community) {
        this.users = users;
        this.library = library;
        this.community = community;
    }

    public ApiResponse get(ApiRequest request) {
        synchronized (community) {
            return ApiResponse.ok(profileJson(users.getUser()));
        }
    }

    public ApiResponse update(ApiRequest request) throws UnpromptedException, IOException {
        Map<String, Object> body = request.jsonBody();
        synchronized (community) {
            return ApiResponse.ok(profileJson(updateProfile(body)));
        }
    }

    private User updateProfile(Map<String, Object> body) throws UnpromptedException {
        String oldHandle = users.getUser().getHandle();
        // Check the handle isn't someone else's before changing anything.
        community.checkHandleAvailable(Json.requireString(body, "handle", oldHandle).trim(), oldHandle);
        String oldName = users.getUser().getName();
        User updated = users.update(body);
        try {
            community.renameUser(oldHandle, updated); // keep "my posts" and "my votes" pointing at me
        } catch (UnpromptedException ex) {
            // The community board couldn't be saved: put the old name and handle back too.
            Map<String, Object> undo = new LinkedHashMap<>();
            undo.put("name", oldName);
            undo.put("handle", oldHandle);
            users.update(undo);
            throw ex;
        }
        return updated;
    }

    private Map<String, Object> profileJson(User user) {
        Map<String, Object> json = user.toJson(); // name, handle, initials, joinedAt
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("saved", library.count());
        stats.put("posts", community.countPostsBy(user.getHandle()));
        stats.put("votesReceived", community.votesReceivedBy(user.getHandle()));
        json.put("stats", stats);
        return json;
    }
}
