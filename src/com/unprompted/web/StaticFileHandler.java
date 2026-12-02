package com.unprompted.web;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;

import java.io.IOException;
import java.io.OutputStream;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.InvalidPathException;
import java.nio.file.Path;
import java.util.HashMap;
import java.util.Locale;

/**
 * Serves the frontend files in {@code web/} (HTML, CSS, JavaScript, fonts, images).
 *
 * <p>It sends the right Content-Type for each file extension, serves index.html for "/", and
 * refuses any path that tries to escape the web folder (like {@code /../data/user.json}).</p>
 */
public class StaticFileHandler implements HttpHandler {

    // CONCEPT: Collections — a HashMap from file extension to MIME type.
    private static final HashMap<String, String> MIME_TYPES = new HashMap<>();

    static {
        MIME_TYPES.put("html", "text/html; charset=utf-8");
        MIME_TYPES.put("htm", "text/html; charset=utf-8");
        MIME_TYPES.put("css", "text/css; charset=utf-8");
        MIME_TYPES.put("js", "text/javascript; charset=utf-8");
        MIME_TYPES.put("mjs", "text/javascript; charset=utf-8");
        MIME_TYPES.put("json", "application/json; charset=utf-8");
        MIME_TYPES.put("svg", "image/svg+xml");
        MIME_TYPES.put("png", "image/png");
        MIME_TYPES.put("jpg", "image/jpeg");
        MIME_TYPES.put("jpeg", "image/jpeg");
        MIME_TYPES.put("gif", "image/gif");
        MIME_TYPES.put("webp", "image/webp");
        MIME_TYPES.put("ico", "image/x-icon");
        MIME_TYPES.put("woff2", "font/woff2");
        MIME_TYPES.put("woff", "font/woff");
        MIME_TYPES.put("ttf", "font/ttf");
        MIME_TYPES.put("txt", "text/plain; charset=utf-8");
        MIME_TYPES.put("map", "application/json; charset=utf-8");
        MIME_TYPES.put("webmanifest", "application/manifest+json");
    }

    private final Path root;

    public StaticFileHandler(Path webRoot) {
        this.root = webRoot.toAbsolutePath().normalize();
    }

    @Override
    public void handle(HttpExchange exchange) throws IOException {
        try {
            String method = exchange.getRequestMethod();
            if (!method.equals("GET") && !method.equals("HEAD")) {
                sendText(exchange, 405, "Method not allowed");
                return;
            }
            String rawPath = exchange.getRequestURI().getRawPath();
            String path;
            try {
                path = URLDecoder.decode(rawPath.replace("+", "%2B"), StandardCharsets.UTF_8);
            } catch (IllegalArgumentException ex) {
                sendText(exchange, 400, "Bad path");
                return;
            }
            if (path.equals("/") || path.isEmpty()) {
                path = "/index.html";
            }
            if (path.indexOf('\0') >= 0 || path.contains("\\")) {
                sendText(exchange, 400, "Bad path");
                return;
            }

            // Resolve inside web/ and make sure the result is STILL inside web/ (no "../" tricks).
            Path file;
            try {
                file = root.resolve(path.substring(1)).normalize();
            } catch (InvalidPathException ex) {
                sendText(exchange, 400, "Bad path");
                return;
            }
            if (!file.startsWith(root)) {
                sendText(exchange, 403, "Forbidden");
                return;
            }
            if (Files.isDirectory(file)) {
                file = file.resolve("index.html");
            }
            if (!Files.isRegularFile(file)) {
                if (path.equals("/index.html")) {
                    sendText(exchange, 200, "Unprompted API is running. The web UI (web/index.html) hasn't been added yet.");
                } else {
                    sendText(exchange, 404, "Not found: " + path);
                }
                return;
            }

            Path realFile = file.toRealPath();
            if (!realFile.startsWith(root.toRealPath())) {
                sendText(exchange, 403, "Forbidden");
                return;
            }
            long size = Files.size(realFile);
            exchange.getResponseHeaders().set("Content-Type", mimeTypeOf(file));
            exchange.getResponseHeaders().set("Cache-Control", "no-cache");
            exchange.getResponseHeaders().set("X-Content-Type-Options", "nosniff");
            exchange.getResponseHeaders().set("X-Frame-Options", "DENY");
            exchange.getResponseHeaders().set("Content-Security-Policy", "frame-ancestors 'none'");
            exchange.getResponseHeaders().set("Content-Length", Long.toString(size));
            if (method.equals("HEAD") || size == 0) {
                exchange.sendResponseHeaders(200, -1);
                return;
            }
            exchange.sendResponseHeaders(200, size);
            try (OutputStream out = exchange.getResponseBody()) {
                Files.copy(realFile, out);
            }
        } finally {
            // CONCEPT: Exception Handling — finally runs whether we returned early, succeeded or failed.
            exchange.close();
        }
    }

    static String mimeTypeOf(Path file) {
        String name = file.getFileName().toString();
        int dot = name.lastIndexOf('.');
        String extension = dot < 0 ? "" : name.substring(dot + 1).toLowerCase(Locale.ROOT);
        return MIME_TYPES.getOrDefault(extension, "application/octet-stream");
    }

    private static void sendText(HttpExchange exchange, int status, String text) throws IOException {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "text/plain; charset=utf-8");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }
}
