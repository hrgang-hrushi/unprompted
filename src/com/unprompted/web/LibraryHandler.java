package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * {@code GET/POST /api/library}, {@code PATCH/DELETE /api/library/{id}}.
 * The library is the visitor's own: {@code request.visitor().library()}.
 */
public class LibraryHandler {

    public ApiResponse list(ApiRequest request) {
        return ApiResponse.ok(request.visitor().library().list());
    }

    public ApiResponse add(ApiRequest request) throws UnpromptedException, IOException {
        return ApiResponse.created(request.writableVisitor().library().add(request.jsonBody()).toJson());
    }

    public ApiResponse update(ApiRequest request) throws UnpromptedException, IOException {
        return ApiResponse.ok(request.writableVisitor().library().update(request.pathParam("id"), request.jsonBody()).toJson());
    }

    public ApiResponse delete(ApiRequest request) throws UnpromptedException, IOException {
        request.writableVisitor().library().delete(request.pathParam("id"));
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("deleted", true);
        return ApiResponse.ok(json);
    }
}
