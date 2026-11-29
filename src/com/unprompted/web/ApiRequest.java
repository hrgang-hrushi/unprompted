package com.unprompted.web;

import com.sun.net.httpserver.HttpExchange;
import com.unprompted.exception.InvalidInputException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.SessionStore;
import com.unprompted.service.VisitorState;
import com.unprompted.util.Json;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/**
 * One incoming API request, with easy access to query parameters ({@code ?q=react}),
 * path parameters ({@code /api/library/{id}}) and the JSON body.
 */
public class ApiRequest {

    /** Request bodies larger than this are refused. */
    public static final int MAX_BODY_BYTES = 64 * 1024;

    private final HttpExchange exchange;
    private final HashMap<String, String> query;
    private final HashMap<String, String> pathParams;
    private final SessionStore sessions;

    public ApiRequest(HttpExchange exchange, HashMap<String, String> pathParams) {
        this(exchange, pathParams, null);
    }

    public ApiRequest(HttpExchange exchange, HashMap<String, String> pathParams, SessionStore sessions) {
        this.exchange = exchange;
        this.pathParams = pathParams;
        this.sessions = sessions;
        this.query = parseQuery(exchange.getRequestURI().getRawQuery());
    }

    private String sessionId() {
        return (String) exchange.getAttribute(PublicGuard.SESSION_ATTRIBUTE); // null on your own computer
    }

    /** The visitor's data for a read-only request (a visitor who never wrote anything sees an empty library). */
    public VisitorState visitor() {
        return sessions.peek(sessionId());
    }

    /** The visitor's data for a request that changes something: created on first use. */
    public VisitorState writableVisitor() throws IOException {
        return sessions.getOrCreate(sessionId());
    }

    public String getMethod() {
        return exchange.getRequestMethod();
    }

    /** A query parameter, or the fallback when it is missing or empty. */
    public String query(String name, String fallback) {
        String value = query.get(name);
        return value == null || value.isEmpty() ? fallback : value;
    }

    /** A whole-number query parameter. */
    public int queryInt(String name, int fallback) throws InvalidInputException {
        String value = query.get(name);
        if (value == null || value.isBlank()) {
            return fallback;
        }
        try {
            return Integer.parseInt(value.trim());
        } catch (NumberFormatException ex) {
            throw new InvalidInputException("\"" + name + "\" must be a whole number.", "For example " + name + "=" + fallback + ".");
        }
    }

    /** A value from the path, e.g. the {id} in /api/library/{id}. */
    public String pathParam(String name) {
        return pathParams.get(name);
    }

    /**
     * Reads the body as a JSON object (at most 64 KB).
     *
     * @throws UnpromptedException 415 if the Content-Type isn't application/json;
     *                              400 if the body is missing, too big, or not a JSON object
     */
    public Map<String, Object> jsonBody() throws UnpromptedException, IOException {
        String contentType = exchange.getRequestHeaders().getFirst("Content-Type");
        if (contentType == null || !contentType.trim().toLowerCase().startsWith("application/json")) {
            throw new UnpromptedException("INVALID_INPUT", "The request body must be sent as JSON.",
                    "Set the header Content-Type: application/json.", 415);
        }
        byte[] bytes = readBody();
        String text = new String(bytes, StandardCharsets.UTF_8).trim();
        if (text.isEmpty()) {
            throw new InvalidInputException("The request body is empty.", "Send a JSON object.");
        }
        Object parsed;
        // CONCEPT: Exception Handling — a parser error is translated into a message for the user.
        try {
            parsed = Json.parse(text);
        } catch (IllegalArgumentException ex) {
            throw new InvalidInputException("The request body isn't valid JSON: " + ex.getMessage() + ".",
                    "Check for a missing quote, comma or bracket.");
        }
        Map<String, Object> object = Json.asObject(parsed);
        if (object == null) {
            throw new InvalidInputException("The request body must be a JSON object { ... }.", "Wrap the fields in curly braces.");
        }
        return object;
    }

    private byte[] readBody() throws InvalidInputException, IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (InputStream in = exchange.getRequestBody()) {
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                out.write(buffer, 0, read);
                if (out.size() > MAX_BODY_BYTES) {
                    throw new InvalidInputException("The request is too large (max 64 KB).", "Send less text.");
                }
            }
        }
        return out.toByteArray();
    }

    private static HashMap<String, String> parseQuery(String rawQuery) {
        HashMap<String, String> params = new HashMap<>();
        if (rawQuery == null || rawQuery.isEmpty()) {
            return params;
        }
        for (String pair : rawQuery.split("&")) {
            int eq = pair.indexOf('=');
            String key = eq < 0 ? pair : pair.substring(0, eq);
            String value = eq < 0 ? "" : pair.substring(eq + 1);
            try {
                params.putIfAbsent(URLDecoder.decode(key, StandardCharsets.UTF_8), URLDecoder.decode(value, StandardCharsets.UTF_8));
            } catch (IllegalArgumentException ex) {
                // a broken %-escape: ignore that one parameter
            }
        }
        return params;
    }
}
