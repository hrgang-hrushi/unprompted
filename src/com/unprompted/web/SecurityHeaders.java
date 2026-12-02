package com.unprompted.web;

import com.sun.net.httpserver.Headers;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The browser security headers the public demo adds to every response.
 *
 * <p>The most important one is the Content-Security-Policy (CSP): a list that tells the browser
 * where scripts, styles, images and fonts may come from. Everything must come from our own
 * server, except pictures (any https:// address, because news stories bring their own cover
 * images). The only inline script, in index.html, is allowed by its SHA-256 hash, so the hash is
 * computed from the file while the server starts: if someone edits that script, the policy
 * follows.</p>
 */
public final class SecurityHeaders {

    private static final Pattern INLINE_SCRIPT = Pattern.compile("(?is)<script(?![^>]*\\bsrc\\s*=)[^>]*>(.*?)</script>");

    private SecurityHeaders() {
    }

    /** Builds the Content-Security-Policy for the page in {@code indexHtml}. */
    public static String contentSecurityPolicy(Path indexHtml) {
        StringBuilder scripts = new StringBuilder("script-src 'self'");
        try {
            String html = Files.readString(indexHtml, StandardCharsets.UTF_8);
            Matcher matcher = INLINE_SCRIPT.matcher(html);
            while (matcher.find()) {
                scripts.append(" 'sha256-").append(sha256Base64(matcher.group(1))).append("'");
            }
        } catch (IOException ex) {
            // No index.html (e.g. in a test): only our own script files are allowed.
        }
        return "default-src 'self'; " + scripts
                + "; style-src 'self'; style-src-attr 'unsafe-inline'" // the UI sets style="..." on some elements
                + "; img-src 'self' https: data:; font-src 'self'; connect-src 'self'"
                + "; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
    }

    /** Adds the headers that every public response carries. */
    public static void apply(Headers headers, String csp) {
        headers.set("X-Content-Type-Options", "nosniff");
        headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
        headers.set("X-Frame-Options", "DENY");
        headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
        headers.set("Content-Security-Policy", csp);
    }

    public static String sha256Base64(String text) {
        try {
            byte[] hash = MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8));
            return Base64.getEncoder().encodeToString(hash);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex); // SHA-256 exists in every Java
        }
    }
}
