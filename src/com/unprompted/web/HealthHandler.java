package com.unprompted.web;

import com.unprompted.App;
import com.unprompted.service.HealthService;

import java.util.LinkedHashMap;
import java.util.Map;

/** {@code GET /api/health}: is the server up, and did each source work last time? */
public class HealthHandler {

    private final HealthService health;
    private final boolean publicMode;

    public HealthHandler(HealthService health) {
        this(health, false);
    }

    /** In public mode the answer also says so ({@code "publicMode": true}): the page then keeps the visitor's data in the browser. */
    public HealthHandler(HealthService health, boolean publicMode) {
        this.health = health;
        this.publicMode = publicMode;
    }

    public ApiResponse get(ApiRequest request) {
        Map<String, Object> json = new LinkedHashMap<>();
        json.put("ok", true);
        json.put("version", App.VERSION);
        json.put("sources", health.toJson());
        if (publicMode) {
            json.put("publicMode", true);
        }
        return ApiResponse.ok(json);
    }
}
