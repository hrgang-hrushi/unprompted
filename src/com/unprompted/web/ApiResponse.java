package com.unprompted.web;

/** What an API handler sends back: an HTTP status and a body that becomes JSON. */
public class ApiResponse {

    private final int status;
    private final Object body;

    public ApiResponse(int status, Object body) {
        this.status = status;
        this.body = body;
    }

    /** 200 OK */
    public static ApiResponse ok(Object body) {
        return new ApiResponse(200, body);
    }

    /** 201 Created */
    public static ApiResponse created(Object body) {
        return new ApiResponse(201, body);
    }

    public int getStatus() {
        return status;
    }

    public Object getBody() {
        return body;
    }
}
