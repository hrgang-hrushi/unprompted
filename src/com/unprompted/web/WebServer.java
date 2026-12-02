package com.unprompted.web;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import com.unprompted.exception.NotFoundException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.util.Json;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * The HTTP server. Requests under {@code /api/} go to the matching {@link ApiHandler};
 * everything else is a static file from {@code web/}.
 *
 * <p>This is also the one place where errors become responses:</p>
 * <ul>
 *   <li>an {@link UnpromptedException} → its status and the error envelope
 *       {@code { "error": { "code", "message", "hint" } }}</li>
 *   <li>anything unexpected → 500 {@code INTERNAL} with a generic message; the stack trace is
 *       printed to the console (stderr), never sent to the browser.</li>
 * </ul>
 */
public class WebServer {

    /** One API route: an HTTP method, a path pattern like "/api/library/{id}", and its handler. */
    private static class Route {
        final String method;
        final String[] parts;
        final ApiHandler handler;

        Route(String method, String pattern, ApiHandler handler) {
            this.method = method;
            this.parts = pattern.split("/");
            this.handler = handler;
        }

        /** Returns the {name} values if the path fits this pattern, or null if it doesn't. */
        HashMap<String, String> match(String path) {
            String[] given = path.split("/");
            if (given.length != parts.length) {
                return null;
            }
            HashMap<String, String> params = new HashMap<>();
            for (int i = 0; i < parts.length; i++) {
                if (parts[i].startsWith("{") && parts[i].endsWith("}")) {
                    if (given[i].isEmpty()) {
                        return null;
                    }
                    params.put(parts[i].substring(1, parts[i].length() - 1), given[i]);
                } else if (!parts[i].equals(given[i])) {
                    return null;
                }
            }
            return params;
        }
    }

    // CONCEPT: Collections — the routing table is an ArrayList searched in order.
    private final ArrayList<Route> routes = new ArrayList<>();
    private final Path webRoot;
    private HttpServer server;
    private ExecutorService workers;

    public WebServer(Path webRoot) {
        this.webRoot = webRoot;
    }

    /** Registers an endpoint, e.g. {@code route("GET", "/api/news", news::list)}. */
    public void route(String method, String pattern, ApiHandler handler) {
        routes.add(new Route(method, pattern, handler));
    }

    /**
     * Starts listening on the port.
     *
     * @throws IOException if the port is already in use (BindException)
     */
    public void start(int port) throws IOException {
        // Loopback only: other computers on the Wi-Fi can't reach this app.
        server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), 0);
        server.createContext("/api/", this::handleApi);
        StaticFileHandler staticFiles = new StaticFileHandler(webRoot);
        server.createContext("/", exchange -> {
            if (!hasLocalHost(exchange)) {
                exchange.sendResponseHeaders(403, -1);
                exchange.close();
                return;
            }
            staticFiles.handle(exchange);
        });
        workers = Executors.newFixedThreadPool(16);
        server.setExecutor(workers);
        server.start();
    }

    /** The port actually in use (useful when started with port 0 = "pick any free port"). */
    public int getPort() {
        return server.getAddress().getPort();
    }

    public void stop() {
        if (server != null) {
            server.stop(0);
        }
        if (workers != null) {
            workers.shutdown(); // let the worker threads end so the program can exit
        }
    }

    private void handleApi(HttpExchange exchange) throws IOException {
        long start = System.currentTimeMillis();
        String method = exchange.getRequestMethod();
        String path = exchange.getRequestURI().getPath();
        if (path.length() > 1 && path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        int status = 500;
        // CONCEPT: Exception Handling — try / catch (several kinds) / finally, all in one place.
        try {
            if (!hasLocalHost(exchange)) {
                // Blocks "DNS rebinding": a web page on another site pretending to be localhost.
                throw new UnpromptedException("INVALID_INPUT", "This app only answers requests made to localhost.",
                        "Open it at http://localhost:" + getPort() + " instead.", 403);
            }
            if (!method.equals("GET") && !method.equals("HEAD") && !isSameOrigin(exchange)) {
                throw new UnpromptedException("INVALID_INPUT", "Cross-origin changes are blocked.",
                        "Open the app directly in your browser.", 403);
            }
            ApiResponse response = dispatch(method, path, exchange);
            status = response.getStatus();
            sendJson(exchange, status, response.getBody());
        } catch (UnpromptedException ex) {
            // Expected problems: a friendly message the UI can show as-is.
            status = ex.getHttpStatus();
            sendJson(exchange, status, errorEnvelope(ex.getCode(), ex.getMessage(), ex.getHint()));
        } catch (Throwable ex) {
            // Bugs and surprises (even errors like StackOverflowError): log the details for us,
            // send a generic message to the user, so no request is ever left without an answer.
            status = 500;
            System.err.println("[server] Unexpected error on " + method + " " + path + ":");
            ex.printStackTrace();
            try {
                sendJson(exchange, 500, errorEnvelope("INTERNAL", "Something went wrong on our side.",
                        "Try again. If it keeps happening, restart the app."));
            } catch (IOException | RuntimeException sendFailed) {
                // The connection is already broken (or headers were sent); nothing more we can do.
            }
        } finally {
            exchange.close();
            System.out.println("[api] " + method + " " + path + " -> " + status
                    + " (" + (System.currentTimeMillis() - start) + " ms)");
        }
    }

    private ApiResponse dispatch(String method, String path, HttpExchange exchange) throws UnpromptedException, IOException {
        boolean pathExists = false;
        for (Route route : routes) {
            HashMap<String, String> params = route.match(path);
            if (params == null) {
                continue;
            }
            pathExists = true;
            if (route.method.equals(method)) {
                return route.handler.handle(new ApiRequest(exchange, params));
            }
        }
        if (pathExists) {
            throw new UnpromptedException("INVALID_INPUT", method + " isn't supported on " + path + ".",
                    "Check the HTTP method in docs/CONTRACT.md.", 405);
        }
        throw new NotFoundException("There's no API endpoint at " + path + ".", "Check the address in docs/CONTRACT.md.");
    }

    private static boolean hasLocalHost(HttpExchange exchange) {
        java.util.List<String> hosts = exchange.getRequestHeaders().get("Host");
        return hosts != null && hosts.size() == 1 && isLocalHost(hosts.get(0));
    }

    private static boolean isSameOrigin(HttpExchange exchange) {
        java.util.List<String> origins = exchange.getRequestHeaders().get("Origin");
        String host = exchange.getRequestHeaders().getFirst("Host");
        String expected = "http://" + (host.endsWith(":80") ? host.substring(0, host.length() - 3) : host);
        return !"cross-site".equalsIgnoreCase(exchange.getRequestHeaders().getFirst("Sec-Fetch-Site"))
                && (origins == null || (origins.size() == 1 && expected.equalsIgnoreCase(origins.get(0))));
    }

    /** True when the Host header has a loopback authority. */
    static boolean isLocalHost(String hostHeader) {
        if (hostHeader == null) {
            return false;
        }
        return hostHeader.matches("(?i)(localhost|127\\.0\\.0\\.1|\\[::1\\])(:[0-9]{1,5})?");
    }

    static Map<String, Object> errorEnvelope(String code, String message, String hint) {
        Map<String, Object> error = new LinkedHashMap<>();
        error.put("code", code);
        error.put("message", message);
        error.put("hint", hint);
        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("error", error);
        return envelope;
    }

    private static void sendJson(HttpExchange exchange, int status, Object body) throws IOException {
        byte[] bytes = Json.write(body).getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
        exchange.getResponseHeaders().set("Cache-Control", "no-store");
        // No CORS header on purpose: only our own pages (same origin) may read these answers.
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }
}
