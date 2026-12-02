package com.unprompted.web;

import com.unprompted.App;
import com.unprompted.service.HealthService;

import java.util.LinkedHashMap;
import java.util.Map;

/** {@code GET /api/health}: is the server up, and did each source work last time? */
public class HealthHandler {

    private final HealthService health;

    public HealthHandler(HealthService health) {
        this.health = health;
    }

    public ApiResponse get(ApiRequest request) {
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("ok", true);
        json.put("version", App.VERSION);
        json.put("sources", health.toJson());
        return ApiResponse.ok(json);
    }
}
