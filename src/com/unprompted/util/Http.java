package com.unprompted.util;

import com.unprompted.exception.SourceUnavailableException;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.zip.GZIPInputStream;

/**
 * Helper for calling outside JSON APIs with {@link HttpClient}.
 *
 * <p>Every call uses a 6 second timeout and the User-Agent "Unprompted-StudentProject/1.0",
 * understands gzip-compressed answers (Stack Exchange always compresses), and turns every
 * kind of network failure into one friendly {@link SourceUnavailableException}.</p>
 */
public final class Http {

    public static final String USER_AGENT = "Unprompted-StudentProject/1.0";
    public static final Duration TIMEOUT = Duration.ofSeconds(6);
    private static final int MAX_JSON_BYTES = 8 * 1024 * 1024;

    // One shared client: it is thread-safe and reuses connections.
    private static final HttpClient CLIENT = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NORMAL)
            .build();

    private Http() {
    }

    /** URL-encodes one query-string value: "react hooks" → "react+hooks". */
    public static String encode(String value) {
        return URLEncoder.encode(value == null ? "" : value, StandardCharsets.UTF_8);
    }

    /**
     * GETs a URL and parses the JSON answer.
     *
     * @param url        the full URL to call
     * @param sourceName a friendly name for error messages, e.g. "GitHub"
     * @param accept     the Accept header to send (null → application/json)
     * @return the parsed JSON (a Map or a List)
     * @throws SourceUnavailableException if the site is down, slow, rate-limiting us or sends bad JSON
     */
    public static Object getJson(String url, String sourceName, String accept) throws SourceUnavailableException {
        HttpRequest request = HttpRequest.newBuilder(URI.create(url))
                .timeout(TIMEOUT)
                .header("User-Agent", USER_AGENT)
                .header("Accept", accept == null ? "application/json" : accept)
                .header("Accept-Encoding", "gzip")
                .GET()
                .build();

        // CONCEPT: Exception Handling — several low-level failures are caught here and
        // re-thrown as ONE friendly, high-level exception the rest of the app understands.
        try {
            HttpResponse<InputStream> response = CLIENT.send(request, HttpResponse.BodyHandlers.ofInputStream());
            int status = response.statusCode();
            if (status < 200 || status >= 300) {
                response.body().close();
            }
            if (status == 403 || status == 429) {
                throw new SourceUnavailableException(sourceName + " is limiting how often we can ask right now.",
                        "Results from other sources are still shown. Try again in a few minutes.");
            }
            if (status < 200 || status >= 300) {
                throw new SourceUnavailableException(sourceName + " answered with an error (HTTP " + status + ").",
                        "Results from other sources are still shown. Try again in a minute.");
            }
            return Json.parse(readBody(response));
        } catch (HttpTimeoutException ex) {
            throw new SourceUnavailableException(sourceName + " took too long to answer.",
                    "Results from other sources are still shown. Try again in a minute.", ex);
        } catch (IOException ex) {
            throw new SourceUnavailableException("Couldn't reach " + sourceName + " right now.",
                    "Check your internet connection. Results from other sources are still shown.", ex);
        } catch (IllegalArgumentException ex) {
            throw new SourceUnavailableException(sourceName + " sent an answer we couldn't read.",
                    "Results from other sources are still shown.", ex);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt(); // keep the "interrupted" flag for whoever is waiting on us
            throw new SourceUnavailableException("The request to " + sourceName + " was cancelled.",
                    "Try again.", ex);
        }
    }

    /** Limits the decoded response size, including when the server compressed it. */
    private static String readBody(HttpResponse<InputStream> response) throws IOException {
        String encoding = response.headers().firstValue("Content-Encoding").orElse("");
        // CONCEPT: Exception Handling — try-with-resources closes the stream even if reading fails.
        try (InputStream raw = response.body();
             InputStream in = encoding.equalsIgnoreCase("gzip") ? new GZIPInputStream(raw) : raw) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int read;
            while ((read = in.read(buffer)) != -1) {
                if (read > MAX_JSON_BYTES - out.size()) {
                    throw new IllegalArgumentException("Upstream JSON exceeds the size limit");
                }
                out.write(buffer, 0, read);
            }
            return out.toString(StandardCharsets.UTF_8);
        }
    }
}
