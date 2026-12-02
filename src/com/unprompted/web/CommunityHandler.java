package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.CommunityService;

import java.io.IOException;

/** {@code GET/POST /api/community} and {@code POST /api/community/{id}/vote}. */
public class CommunityHandler {

    private final CommunityService community;

    public CommunityHandler(CommunityService community) {
        this.community = community;
    }

    public ApiResponse list(ApiRequest request) throws UnpromptedException {
        return ApiResponse.ok(community.list(request.query("sort", "top").trim().toLowerCase(), request.query("tag", "")));
    }

    public ApiResponse create(ApiRequest request) throws UnpromptedException, IOException {
        return ApiResponse.created(community.create(request.jsonBody()));
    }

    public ApiResponse vote(ApiRequest request) throws UnpromptedException {
        return ApiResponse.ok(community.toggleVote(request.pathParam("id")));
    }
}
