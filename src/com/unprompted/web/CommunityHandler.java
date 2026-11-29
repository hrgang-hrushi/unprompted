package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.CommunityService;

import java.io.IOException;

/** {@code GET/POST /api/community} and {@code POST /api/community/{id}/vote}. */
public class CommunityHandler {

    public ApiResponse list(ApiRequest request) throws UnpromptedException {
        return ApiResponse.ok(request.visitor().community().list(request.query("sort", "top").trim().toLowerCase(), request.query("tag", "")));
    }

    public ApiResponse create(ApiRequest request) throws UnpromptedException, IOException {
        CommunityService community = request.writableVisitor().community();
        return ApiResponse.created(community.create(request.jsonBody()));
    }

    public ApiResponse vote(ApiRequest request) throws UnpromptedException, IOException {
        return ApiResponse.ok(request.writableVisitor().community().toggleVote(request.pathParam("id")));
    }
}
