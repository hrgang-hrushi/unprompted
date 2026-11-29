package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.SearchService;

/** {@code GET /api/search} and {@code GET /api/search/suggest}. */
public class SearchHandler {

    private final SearchService search;

    public SearchHandler(SearchService search) {
        this.search = search;
    }

    public ApiResponse search(ApiRequest request) throws UnpromptedException {
        return ApiResponse.ok(search.search(request.query("q", ""),
                request.query("type", "all").trim().toLowerCase(),
                request.query("sort", "relevance").trim().toLowerCase()));
    }

    public ApiResponse suggest(ApiRequest request) {
        return ApiResponse.ok(search.suggest(request.query("q", ""), request.visitor().library().titles()));
    }
}
