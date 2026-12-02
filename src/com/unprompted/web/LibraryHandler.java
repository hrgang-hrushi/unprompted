package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.LibraryService;

import java.io.IOException;
import java.util.LinkedHashMap;
import java.util.Map;

/** {@code GET/POST /api/library}, {@code PATCH/DELETE /api/library/{id}}. */
public class LibraryHandler {

    private final LibraryService library;

    public LibraryHandler(LibraryService library) {
        this.library = library;
    }

    public ApiResponse list(ApiRequest request) {
        return ApiResponse.ok(library.list());
    }

    public ApiResponse add(ApiRequest request) throws UnpromptedException, IOException {
        return ApiResponse.created(library.add(request.jsonBody()).toJson());
    }

    public ApiResponse update(ApiRequest request) throws UnpromptedException, IOException {
        return ApiResponse.ok(library.update(request.pathParam("id"), request.jsonBody()).toJson());
    }

    public ApiResponse delete(ApiRequest request) throws UnpromptedException {
        library.delete(request.pathParam("id"));
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("deleted", true);
        return ApiResponse.ok(json);
    }
}
