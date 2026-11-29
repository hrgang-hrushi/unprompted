package com.unprompted.web;

import com.sun.net.httpserver.Filter;
import com.sun.net.httpserver.Headers;
import com.sun.net.httpserver.HttpExchange;
import com.unprompted.exception.RateLimitedException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.service.SessionStore;

import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.file.Path;
import java.util.Locale;
import java.util.function.LongSupplier;

/**
 * Everything extra that the public demo ({@code PUBLIC_MODE=true}) does around each request:
 *
 * <ol>
 *   <li>adds the security headers (see {@link SecurityHeaders}),</li>
 *   <li>gives every browser an anonymous session cookie {@code up_sid},</li>
 *   <li>limits how fast one visitor (IP address) may call the API,</li>
 *   <li>refuses writes that come from another website (Origin check).</li>
 * </ol>
 *
 * <p>In the demo the Java server sits behind a hosting platform (Vercel) that sets the headers
 * {@code X-Forwarded-Host}, {@code X-Forwarded-Proto} and a client-IP header (see CLIENT_IP_HEADER below)
 * and overwrites any copies a visitor tried to send. That is why this class trusts those headers. When the
 * app runs on your own computer none of this code is used.</p>
 */
public class PublicGuard {

    public static final String COOKIE_NAME = "up_sid";
    /** The exchange attribute that holds the visitor's session id for the rest of the request. */
    public static final String SESSION_ATTRIBUTE = "unprompted.sessionId";

    private static final int THIRTY_DAYS_SECONDS = 30 * 24 * 60 * 60;
    private static final int MAX_TRACKED_IPS = 10_000;

    private final SessionStore sessions;
    private final String csp;
    // One limiter per kind of request; each keeps one bucket per client IP.
    private final RateLimiter allApi;
    private final RateLimiter search;
    private final RateLimiter distill;
    private final RateLimiter writes;

    public PublicGuard(SessionStore sessions, Path webRoot) {
        this(sessions, webRoot, System::currentTimeMillis);
    }

    public PublicGuard(SessionStore sessions, Path webRoot, LongSupplier clock) {
        this.sessions = sessions;
        this.csp = SecurityHeaders.contentSecurityPolicy(webRoot.resolve("index.html"));
        this.allApi = new RateLimiter(120, MAX_TRACKED_IPS, clock);
        this.search = new RateLimiter(20, MAX_TRACKED_IPS, clock);
        this.distill = new RateLimiter(6, MAX_TRACKED_IPS, clock);
        this.writes = new RateLimiter(10, MAX_TRACKED_IPS, clock);
    }

    public String getContentSecurityPolicy() {
        return csp;
    }

    /** A filter runs before the handler of a URL path: here it adds the headers and the cookie. */
    public Filter filter() {
        return new Filter() {
            @Override
            public void doFilter(HttpExchange exchange, Chain chain) throws IOException {
                SecurityHeaders.apply(exchange.getResponseHeaders(), csp);
                establishSession(exchange);
                chain.doFilter(exchange);
            }

            @Override
            public String description() {
                return "Unprompted public-demo headers and session cookie";
            }
        };
    }

    /** Reads the cookie; hands out a new one on the first visit to the page or the API. */
    private void establishSession(HttpExchange exchange) {
        String id = sessions.idFromCookieValue(readCookie(exchange.getRequestHeaders(), COOKIE_NAME));
        if (id == null) {
            String path = exchange.getRequestURI().getPath();
            boolean needsCookie = path.equals("/") || path.equals("/index.html")
                    || (path.startsWith("/api/") && !path.equals("/api/health")); // the health probe stays cookie-free
            if (needsCookie) {
                String value = sessions.newCookieValue();
                id = sessions.idFromCookieValue(value);
                boolean https = "https".equalsIgnoreCase(firstValue(exchange.getRequestHeaders().getFirst("X-Forwarded-Proto")));
                exchange.getResponseHeaders().add("Set-Cookie", COOKIE_NAME + "=" + value + "; Path=/; Max-Age="
                        + THIRTY_DAYS_SECONDS + "; HttpOnly; SameSite=Lax" + (https ? "; Secure" : ""));
            }
        }
        if (id != null) {
            exchange.setAttribute(SESSION_ATTRIBUTE, id);
        }
    }

    /**
     * Refuses requests from other websites and from visitors who are too fast.
     *
     * @throws RateLimitedException  429 when a limit is used up
     * @throws UnpromptedException   403 when a write comes from another website
     */
    public void checkApi(HttpExchange exchange, String method, String path) throws UnpromptedException {
        if (path.equals("/api/health")) {
            return; // cheap, public and never limited: the Worker uses it to see that the container is up
        }
        checkOrigin(method, exchange.getRequestHeaders());
        String ip = clientIp(exchange);
        boolean isWrite = !method.equals("GET") && !method.equals("HEAD");
        take(allApi, ip, "You're sending requests very quickly.");
        if (path.equals("/api/search")) {
            take(search, ip, "That's a lot of searches in a minute.");
        }
        if (path.equals("/api/distill")) {
            take(distill, ip, "That's a lot of pages to distill in a minute.");
        }
        if (isWrite) {
            take(writes, ip, "That's a lot of changes in a minute.");
        }
    }

    private static void take(RateLimiter limiter, String ip, String message) throws RateLimitedException {
        int wait = limiter.tryAcquire(ip);
        if (wait > 0) {
            throw new RateLimitedException(message + " This demo shares one small server.",
                    "Wait " + wait + " seconds and try again.", wait);
        }
    }

    /**
     * Browsers attach an Origin header to writes. If it names a different website than the one
     * the page was loaded from, a stranger's page is trying to act in the visitor's name: refuse.
     * Requests without Origin (curl, the tests) are fine; they can't ride on a visitor's browser.
     */
    public static void checkOrigin(String method, Headers headers) throws UnpromptedException {
        if (method.equals("GET") || method.equals("HEAD")) {
            return;
        }
        String host = firstValue(headers.getFirst("X-Forwarded-Host"));
        if (host == null || host.isEmpty()) {
            host = headers.getFirst("Host");
        }
        String scheme = "https".equalsIgnoreCase(firstValue(headers.getFirst("X-Forwarded-Proto"))) ? "https" : "http";
        String expected = host == null ? null : normalizeOrigin(scheme + "://" + host.trim());

        String origin = headers.getFirst("Origin");
        String claimed = null;
        if (origin != null) {
            claimed = normalizeOrigin(origin.trim()); // "null" (a sandboxed page) stays unmatched
        } else if (headers.getFirst("Referer") != null) {
            claimed = originOfUrl(headers.getFirst("Referer"));
        }
        String fetchSite = headers.getFirst("Sec-Fetch-Site");
        boolean otherSite = fetchSite != null && (fetchSite.equalsIgnoreCase("cross-site") || fetchSite.equalsIgnoreCase("same-site"));
        boolean originOk = (origin == null && claimed == null) || (claimed != null && claimed.equals(expected));
        if (!originOk || otherSite) {
            throw new UnpromptedException("FORBIDDEN", "This request came from a different website.",
                    "Use the app at its own address.", 403);
        }
    }

    private static String originOfUrl(String url) {
        try {
            URI uri = new URI(url.trim());
            if (uri.getScheme() == null || uri.getAuthority() == null) {
                return "invalid";
            }
            return normalizeOrigin(uri.getScheme() + "://" + uri.getAuthority());
        } catch (URISyntaxException ex) {
            return "invalid";
        }
    }

    /** Lower-case, and without the default port, so "https://a.com:443" equals "https://a.com". */
    private static String normalizeOrigin(String origin) {
        String lower = origin.toLowerCase(Locale.ROOT);
        if (lower.startsWith("http://") && lower.endsWith(":80")) {
            return lower.substring(0, lower.length() - 3);
        }
        if (lower.startsWith("https://") && lower.endsWith(":443")) {
            return lower.substring(0, lower.length() - 4);
        }
        return lower;
    }

    /**
     * The one request header we trust for the visitor's IP address. It must be a header that the
     * hosting platform in front of this server always overwrites, otherwise a visitor could fake it
     * and escape the rate limits. Set the CLIENT_IP_HEADER environment variable to change it
     * (on Vercel: x-vercel-forwarded-for). Default: X-Client-IP.
     */
    private static final String CLIENT_IP_HEADER = readClientIpHeader();

    private static String readClientIpHeader() {
        String configured = System.getenv("CLIENT_IP_HEADER");
        return (configured == null || configured.trim().isEmpty()) ? "X-Client-IP" : configured.trim();
    }

    /** The visitor's IP from the trusted header, else the socket's address (the proxy's, so one shared bucket). */
    public static String clientIp(HttpExchange exchange) {
        String value = firstValue(exchange.getRequestHeaders().getFirst(CLIENT_IP_HEADER));
        if (value != null && !value.isEmpty() && value.length() <= 64) {
            return value;
        }
        InetSocketAddress remote = exchange.getRemoteAddress();
        return remote == null ? "unknown" : remote.getAddress().getHostAddress();
    }

    /** "a, b" → "a"; null stays null. */
    private static String firstValue(String header) {
        if (header == null) {
            return null;
        }
        int comma = header.indexOf(',');
        return (comma < 0 ? header : header.substring(0, comma)).trim();
    }

    /** Finds one cookie by name in the (possibly repeated) Cookie header. */
    static String readCookie(Headers headers, String name) {
        java.util.List<String> lines = headers.get("Cookie");
        if (lines == null) {
            return null;
        }
        for (String line : lines) {
            for (String part : line.split(";")) {
                String trimmed = part.trim();
                if (trimmed.startsWith(name + "=")) {
                    String value = trimmed.substring(name.length() + 1);
                    // Some clients (Java's own CookieManager) send the value in "quotes"; browsers don't.
                    if (value.length() >= 2 && value.startsWith("\"") && value.endsWith("\"")) {
                        value = value.substring(1, value.length() - 1);
                    }
                    return value;
                }
            }
        }
        return null;
    }
}
