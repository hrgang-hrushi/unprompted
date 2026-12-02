package com.unprompted.util;

import com.unprompted.exception.ContentExtractionException;
import com.unprompted.exception.InvalidInputException;
import com.unprompted.exception.SourceUnavailableException;
import com.unprompted.exception.UnpromptedException;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.Inet4Address;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.UnknownHostException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

/**
 * Downloads web pages that a <i>user</i> chose (Distill) or that a news story links to
 * (cover images), safely.
 *
 * <p>Because the server fetches addresses it was given, it must not be tricked into reading
 * this computer or the local network. So every address — and every redirect — is checked:
 * only http(s), never localhost or a private IP. At most 3 redirects are followed, the
 * download stops after a size limit, and every request has a timeout.</p>
 *
 * <p>Used by {@code DistillService} (whole articles) and {@code PageMetaService} (just the
 * page header, for og:image and og:description).</p>
 */
public final class SafeFetcher {

    public static final int MAX_REDIRECTS = 3;

    private static final HttpClient CLIENT = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(8))
            .followRedirects(HttpClient.Redirect.NEVER) // we follow redirects ourselves, checking each one
            .build();

    private SafeFetcher() {
    }

    /** The result of a download: final address (after redirects), status, type and the (capped) body. */
    public static class FetchedPage {
        private final URI url;
        private final int status;
        private final String contentType;
        private final byte[] body;

        FetchedPage(URI url, int status, String contentType, byte[] body) {
            this.url = url;
            this.status = status;
            this.contentType = contentType;
            this.body = body;
        }

        public URI getUrl() {
            return url;
        }

        public int getStatus() {
            return status;
        }

        /** Lower-case Content-Type header, or "" if the server didn't send one. */
        public String getContentType() {
            return contentType;
        }

        /** True when the server says this is HTML (or doesn't say what it is). */
        public boolean looksLikeHtml() {
            return contentType.isEmpty() || contentType.contains("html");
        }

        /** The body as text, using the page's declared character set (UTF-8 if none). */
        public String getText() {
            return new String(body, pickCharset(contentType, body));
        }
    }

    /**
     * GETs a page, following up to 3 redirects and checking that each address is safe.
     * The body is only downloaded for successful HTML answers, and at most maxBytes of it.
     *
     * @return the page; check {@link FetchedPage#getStatus()} and {@link FetchedPage#looksLikeHtml()}
     * @throws InvalidInputException      if an address (or a redirect) is unsafe
     * @throws SourceUnavailableException if the site can't be reached or is too slow
     * @throws ContentExtractionException if it redirects too often or to a broken address
     */
    public static FetchedPage fetch(URI start, Duration timeout, int maxBytes) throws UnpromptedException {
        URI current = checkUrl(start.toString());
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            HttpRequest request = HttpRequest.newBuilder(current)
                    .timeout(timeout)
                    .header("User-Agent", Http.USER_AGENT)
                    .header("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5")
                    .header("Accept-Encoding", "gzip")
                    .GET()
                    .build();
            HttpResponse<InputStream> response;
            // CONCEPT: Exception Handling — low-level network errors become friendly messages.
            try {
                response = CLIENT.send(request, HttpResponse.BodyHandlers.ofInputStream());
            } catch (HttpTimeoutException ex) {
                throw new SourceUnavailableException("That site took longer than " + timeout.getSeconds()
                        + " seconds to answer.", "Try again in a moment, or try a different page.", ex);
            } catch (IOException ex) {
                throw new SourceUnavailableException("We couldn't reach that site.",
                        "Check the link and your internet connection.", ex);
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                throw new SourceUnavailableException("The download was cancelled.", "Try again.", ex);
            }

            int status = response.statusCode();
            if (status >= 300 && status < 400 && response.headers().firstValue("Location").isPresent()) {
                closeQuietly(response.body());
                String location = response.headers().firstValue("Location").get();
                try {
                    URI next = current.resolve(new URI(location.trim().replace(" ", "%20")));
                    current = checkUrl(next.toString()); // a redirect must be safe too
                } catch (URISyntaxException ex) {
                    throw new ContentExtractionException("That site redirected us to a broken address.",
                            "Open the link in your browser and copy the final address.", ex);
                }
                continue;
            }
            String contentType = response.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT);
            FetchedPage page = new FetchedPage(current, status, contentType, new byte[0]);
            if (status >= 300 || !page.looksLikeHtml()) {
                closeQuietly(response.body()); // an error page or a PDF/image: don't download it
                return page;
            }
            return new FetchedPage(current, status, contentType, readCapped(response, maxBytes));
        }
        throw new ContentExtractionException("That link redirected too many times.",
                "Open it in your browser and copy the final address.");
    }


    /**
     * Makes sure a URL is safe for the server to fetch.
     *
     * @throws InvalidInputException if it isn't http(s), or it points at a local/private address
     */
    public static URI checkUrl(String rawUrl) throws InvalidInputException {
        if (Text.isBlank(rawUrl)) {
            throw new InvalidInputException("Paste a link to distill.", "For example https://docs.python.org/3/tutorial/");
        }
        URI uri;
        try {
            uri = new URI(rawUrl.trim());
        } catch (URISyntaxException ex) {
            throw new InvalidInputException("That doesn't look like a web address.",
                    "Copy the full link from your browser's address bar, starting with https://");
        }
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
        if (!scheme.equals("http") && !scheme.equals("https")) {
            throw new InvalidInputException("Only http:// and https:// links can be distilled.",
                    "Copy the full link from your browser's address bar, starting with https://");
        }
        String host = uri.getHost();
        if (host == null || host.isBlank()) {
            throw new InvalidInputException("That link has no website name in it.", "Check the link and try again.");
        }
        String lowerHost = host.toLowerCase(Locale.ROOT);
        if (lowerHost.equals("localhost") || lowerHost.endsWith(".localhost") || lowerHost.endsWith(".local")
                || lowerHost.endsWith(".internal")) {
            throw new InvalidInputException("Links to this computer or a private network can't be distilled.",
                    "Use a public web page instead.");
        }
        // Known limitation (a "time-of-check / time-of-use" gap): HttpClient looks the host up
        // again when it connects, so a DNS server that changes its answer between our check
        // and the connection ("DNS rebinding") could still sneak through. Fixing that fully
        // needs connecting to the exact IP we checked, which HttpClient doesn't support.
        try {
            // Look up every IP address of the host and refuse if ANY is private.
            for (InetAddress address : InetAddress.getAllByName(host)) {
                if (isPrivateAddress(address)) {
                    throw new InvalidInputException("Links to this computer or a private network can't be distilled.",
                            "Use a public web page instead.");
                }
            }
        } catch (UnknownHostException ex) {
            throw new InvalidInputException("We couldn't find the website \"" + host + "\".",
                    "Check the spelling of the link, or your internet connection.");
        }
        return uri;
    }

    /** True for loopback (127.x), private (10.x, 172.16–31.x, 192.168.x), link-local (169.254.x) and similar. */
    public static boolean isPrivateAddress(InetAddress address) {
        if (address.isLoopbackAddress() || address.isAnyLocalAddress() || address.isLinkLocalAddress()
                || address.isSiteLocalAddress() || address.isMulticastAddress()) {
            return true;
        }
        byte[] b = address.getAddress();
        if (address instanceof Inet4Address) {
            int first = b[0] & 0xff;
            int second = b[1] & 0xff;
            return first == 0                                   // "this network"
                    || (first == 100 && second >= 64 && second <= 127) // carrier-grade NAT
                    || (first == 192 && second == 0 && (b[2] & 0xff) == 0)
                    || (first == 198 && (second == 18 || second == 19)) // benchmarking
                    || first >= 240;                            // reserved + broadcast
        }
        if (address instanceof Inet6Address) {
            if ((b[0] & 0xfe) == 0xfc) {
                return true; // fc00::/7 unique-local addresses
            }
            if ((b[0] & 0xff) == 0xfe && (b[1] & 0xc0) == 0x80) {
                return true; // fe80::/10 link-local (also caught by isLinkLocalAddress above)
            }
            // Some IPv6 addresses carry an IPv4 address inside them. Pull it out and check it too,
            // otherwise "::127.0.0.1" or "64:ff9b::a00:1" (= 10.0.0.1) would slip through.
            byte[] embedded = embeddedIpv4(b);
            if (embedded != null) {
                try {
                    return isPrivateAddress(InetAddress.getByAddress(embedded));
                } catch (UnknownHostException ex) {
                    return true; // can't happen for 4 bytes; refuse to be safe
                }
            }
        }
        return false;
    }

    /**
     * Returns the IPv4 address hidden inside an IPv6 address, or null if there is none:
     * IPv4-compatible ::a.b.c.d, NAT64 64:ff9b::a.b.c.d, 6to4 2002:aabb:ccdd:: and Teredo 2001:0::/32.
     * (IPv4-mapped ::ffff:a.b.c.d is already turned into an Inet4Address by Java.)
     */
    private static byte[] embeddedIpv4(byte[] b) {
        boolean firstTwelveZero = true;
        for (int i = 0; i < 12; i++) {
            if (b[i] != 0) {
                firstTwelveZero = false;
            }
        }
        if (firstTwelveZero) {
            // "::" and "::1" are already caught above (any-local / loopback).
            return new byte[] {b[12], b[13], b[14], b[15]};
        }
        boolean nat64 = (b[0] & 0xff) == 0x00 && (b[1] & 0xff) == 0x64 && (b[2] & 0xff) == 0xff && (b[3] & 0xff) == 0x9b;
        for (int i = 4; i < 12 && nat64; i++) {
            if (b[i] != 0) {
                nat64 = false;
            }
        }
        if (nat64) {
            return new byte[] {b[12], b[13], b[14], b[15]};
        }
        if ((b[0] & 0xff) == 0x20 && (b[1] & 0xff) == 0x02) { // 6to4: 2002:AABB:CCDD::/48
            return new byte[] {b[2], b[3], b[4], b[5]};
        }
        if ((b[0] & 0xff) == 0x20 && b[1] == 0x01 && b[2] == 0 && b[3] == 0) { // Teredo 2001:0::/32
            // The Teredo server's IPv4 address sits in bytes 4-7, the client's (bit-flipped) in bytes 12-15.
            // The client part is what a tunnel would deliver to, so that is the one we check.
            return new byte[] {(byte) ~b[12], (byte) ~b[13], (byte) ~b[14], (byte) ~b[15]};
        }
        return null;
    }

    /** Reads at most maxBytes of the body; anything after that is ignored. */
    private static byte[] readCapped(HttpResponse<InputStream> response, int maxBytes) throws SourceUnavailableException {
        boolean gzip = response.headers().firstValue("Content-Encoding").orElse("").equalsIgnoreCase("gzip");
        // CONCEPT: Exception Handling — try-with-resources closes the network stream for us.
        try (InputStream raw = response.body();
             InputStream in = gzip ? new GZIPInputStream(raw) : raw) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int read;
            while (out.size() < maxBytes && (read = in.read(buffer, 0, Math.min(buffer.length, maxBytes - out.size()))) != -1) {
                out.write(buffer, 0, read);
            }
            return out.toByteArray();
        } catch (IOException ex) {
            throw new SourceUnavailableException("The download from that site was interrupted.", "Try again.", ex);
        }
    }

    private static void closeQuietly(InputStream in) {
        try {
            in.close();
        } catch (IOException ignored) {
            // nothing useful to do: we are throwing the body away anyway
        }
    }

    /** "application/pdf" → "a PDF", "image/png" → "an image", ... for friendly error messages. */
    public static String describeType(String contentType) {
        if (contentType.contains("pdf")) {
            return "a PDF";
        }
        if (contentType.startsWith("image/")) {
            return "an image";
        }
        if (contentType.startsWith("video/") || contentType.startsWith("audio/")) {
            return "a video or audio file";
        }
        if (contentType.contains("json") || contentType.contains("xml")) {
            return "data (" + contentType.split(";")[0].trim() + ")";
        }
        if (contentType.startsWith("text/plain")) {
            return "a plain text file";
        }
        return "a file (" + contentType.split(";")[0].trim() + ")";
    }

    /** Uses the charset from the Content-Type header or a &lt;meta charset&gt; tag; UTF-8 otherwise. */
    static Charset pickCharset(String contentType, byte[] bytes) {
        String declared = null;
        // "text/html; charset=utf-8" → "utf-8"
        Matcher header = Pattern.compile("charset=([\\w.:-]+)").matcher(contentType);
        if (header.find()) {
            declared = header.group(1);
        } else {
            String head = new String(bytes, 0, Math.min(bytes.length, 4096), StandardCharsets.ISO_8859_1);
            // <meta charset="utf-8"> or <meta http-equiv=... content="text/html; charset=utf-8">
            Matcher meta = Pattern.compile("(?i)<meta[^>]+charset=[\"']?([\\w.:-]+)").matcher(head);
            if (meta.find()) {
                declared = meta.group(1);
            }
        }
        try {
            if (declared != null && Charset.isSupported(declared)) {
                return Charset.forName(declared);
            }
        } catch (IllegalArgumentException ignored) {
            // an unknown or badly spelled charset name: fall back to UTF-8
        }
        return StandardCharsets.UTF_8;
    }

}
