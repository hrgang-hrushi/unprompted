package com.unprompted.web;

import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.DistillService;
import com.unprompted.util.Json;

import java.io.IOException;
import java.util.Map;

/** {@code POST /api/distill} with body {@code { "url": "https://..." }}. */
public class DistillHandler {

    private final DistillService distill;

    public DistillHandler(DistillService distill) {
        this.distill = distill;
    }

    public ApiResponse distill(ApiRequest request) throws UnpromptedException, IOException {
        Map<String, Object> body = request.jsonBody();
        return ApiResponse.ok(distill.distill(Json.requireString(body, "url", "")));
    }
}
