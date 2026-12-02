package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;
import com.unprompted.model.User;
import com.unprompted.service.CommunityService;
import com.unprompted.service.UserService;
import com.unprompted.service.VisitorState;
import com.unprompted.util.Json;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/** {@code GET /api/me} and {@code PUT /api/me}: the visitor's profile plus a few stats. */
public class ProfileHandler {

    public ApiResponse get(ApiRequest request) {
        return ApiResponse.ok(profileJson(request.visitor()));
    }

    public ApiResponse update(ApiRequest request) throws UnpromptedException, IOException {
        VisitorState visitor = request.writableVisitor();
        UserService users = visitor.users();
        CommunityService community = visitor.community();
        Map<String, Object> body = request.jsonBody();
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
        return ApiResponse.ok(profileJson(visitor));
    }

    private Map<String, Object> profileJson(VisitorState visitor) {
        User user = visitor.users().getUser();
        Map<String, Object> json = user.toJson(); // name, handle, initials, joinedAt
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("saved", visitor.library().count());
        stats.put("posts", visitor.community().countPostsBy(user.getHandle()));
        stats.put("votesReceived", visitor.community().votesReceivedBy(user.getHandle()));
        json.put("stats", stats);
        return json;
    }
}
