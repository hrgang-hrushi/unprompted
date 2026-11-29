package com.unprompted.web;

import com.sun.net.httpserver.HttpContext;
import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import com.unprompted.exception.NotFoundException;
import com.unprompted.exception.RateLimitedException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.SessionStore;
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
    private SessionStore sessions;   // who is the visitor? (see SessionStore)
    private PublicGuard guard;       // null on your own computer; set for the public demo

    public WebServer(Path webRoot) {
        this.webRoot = webRoot;
    }

    /** Tells the server how to find the visitor of each request. Without it, handlers that need a visitor can't run. */
    public void setSessionStore(SessionStore sessions) {
        this.sessions = sessions;
    }

    /** Switches on the public-demo protections (headers, cookies, rate limits, Origin check). */
    public void setPublicGuard(PublicGuard guard) {
        this.guard = guard;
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
        start(InetAddress.getLoopbackAddress(), port);
    }

    /** Starts listening on a specific address (the public demo binds 0.0.0.0 inside its container). */
    public void start(InetAddress bindAddress, int port) throws IOException {
        server = HttpServer.create(new InetSocketAddress(bindAddress, port), 0);
        HttpContext apiContext = server.createContext("/api/", this::handleApi);
        HttpContext pageContext = server.createContext("/", new StaticFileHandler(webRoot));
        if (guard != null) {
            apiContext.getFilters().add(guard.filter());
            pageContext.getFilters().add(guard.filter());
        }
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
            if (guard != null) {
                // Public demo: the container is only reachable through our Worker, so no Host
                // allowlist; instead: rate limits and the Origin check.
                guard.checkApi(exchange, method, path);
            } else if (!isLocalHost(exchange.getRequestHeaders().getFirst("Host"))) {
                // Blocks "DNS rebinding": a web page on another site pretending to be localhost.
                throw new UnpromptedException("INVALID_INPUT", "This app only answers requests made to localhost.",
                        "Open it at http://localhost:" + getPort() + " instead.", 403);
            }
            ApiResponse response = dispatch(method, path, exchange);
            status = response.getStatus();
            sendJson(exchange, status, response.getBody());
        } catch (UnpromptedException ex) {
            // Expected problems: a friendly message the UI can show as-is.
            status = ex.getHttpStatus();
            if (ex instanceof RateLimitedException) {
                exchange.getResponseHeaders().set("Retry-After", String.valueOf(((RateLimitedException) ex).getRetryAfterSeconds()));
            }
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
                return route.handler.handle(new ApiRequest(exchange, params, sessions));
            }
        }
        if (pathExists) {
            throw new UnpromptedException("INVALID_INPUT", method + " isn't supported on " + path + ".",
                    "Check the HTTP method in docs/CONTRACT.md.", 405);
        }
        throw new NotFoundException("There's no API endpoint at " + path + ".", "Check the address in docs/CONTRACT.md.");
    }

    /** True when the Host header is localhost, 127.0.0.1 or [::1] (with any port). */
    static boolean isLocalHost(String hostHeader) {
        if (hostHeader == null) {
            return false;
        }
        String host = hostHeader.trim().toLowerCase();
        if (host.startsWith("[")) {
            int close = host.indexOf(']');
            host = close < 0 ? host : host.substring(0, close + 1);
        } else if (host.indexOf(':') >= 0) {
            host = host.substring(0, host.indexOf(':'));
        }
        return host.equals("localhost") || host.equals("127.0.0.1") || host.equals("[::1]");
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
