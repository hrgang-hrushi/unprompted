package com.unprompted.service;

import com.unprompted.exception.ContentExtractionException;
import com.unprompted.exception.InvalidInputException;
import com.unprompted.exception.SourceUnavailableException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.util.Http;
import com.unprompted.util.Text;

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
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.zip.GZIPInputStream;

/**
 * "Online Data Collection": downloads a web page and turns it into a clean reading view —
 * title, description, outline, key points, paragraphs, code blocks and links — with no ads,
 * menus or scripts.
 *
 * <p>HTML is parsed with regular expressions and a simple tag scanner (no libraries).</p>
 *
 * <p><b>Safety:</b> because the server fetches whatever URL it is given, it refuses anything
 * that is not http(s) or that points at this computer or a private network (localhost,
 * 192.168.x.x, 10.x.x.x, ...). Each redirect is checked again, there are at most 3, downloads
 * stop at 2 MB and everything times out after 8 seconds.</p>
 */
public class DistillService {

    private static final int MAX_BYTES = 2 * 1024 * 1024;
    private static final int MAX_REDIRECTS = 3;
    private static final Duration TIMEOUT = Duration.ofSeconds(8);
    private static final int WORDS_PER_MINUTE = 230;

    /** Section headings whose content is boilerplate, not the article itself. */
    private static final String[] SKIPPED_SECTIONS = {
        "references", "external links", "notes", "further reading", "citations", "bibliography",
        "sources", "footnotes", "navigation menu", "contents", "see also", "share this", "related articles",
    };

    // Regular expressions, in plain English. The {0,N} limits stop a broken page (say, a "<a"
    // that is never closed) from making the search re-scan the whole page again and again.

    /** A whole &lt;meta ...&gt; tag. */
    private static final Pattern META_TAG = Pattern.compile("(?is)<meta\\b[^>]*>");
    /** One attribute inside a tag: name="value", name='value' or name=value. Groups 3/4/5 hold the value. */
    private static final Pattern ATTRIBUTE = Pattern.compile("(?s)([a-zA-Z_:][-a-zA-Z0-9_:.]*)\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s\"'>]+))");
    /** The text between &lt;title&gt; and &lt;/title&gt;. */
    private static final Pattern TITLE_TAG = Pattern.compile("(?is)<title\\b[^>]*>(.{0,2000}?)</title>");
    /** The text of the first &lt;h1&gt; heading. */
    private static final Pattern H1_TAG = Pattern.compile("(?is)<h1\\b[^>]*>(.{0,2000}?)</h1>");
    /** Any opening or closing tag. Group 1 is "/" for closing tags, group 2 is the tag name. */
    private static final Pattern TAG = Pattern.compile("(?s)<(/?)([a-zA-Z][a-zA-Z0-9]*)\\b([^>]*)>");
    /** A link: group 1 holds its attributes (href=...), group 2 the clickable text. */
    private static final Pattern LINK = Pattern.compile("(?is)<a\\b([^>]*)>(.{0,3000}?)</a\\s*>");
    /** Wikipedia-style markers such as [1], [a], [edit] or [citation needed]. */
    private static final Pattern CITATION = Pattern.compile("\\[\\s*(edit|\\d+|[a-z]|citation needed|note \\d+)\\s*\\]", Pattern.CASE_INSENSITIVE);

    private final HttpClient client = HttpClient.newBuilder()
            .connectTimeout(TIMEOUT)
            .followRedirects(HttpClient.Redirect.NEVER) // we follow redirects ourselves, checking each one
            .build();

    /** One piece of the reading view: a heading, paragraph, list item, quote or code block. */
    public static class Block {
        private final String kind; // h2 | h3 | p | code | li | quote
        private final String text;

        public Block(String kind, String text) {
            this.kind = kind;
            this.text = text;
        }

        public String getKind() {
            return kind;
        }

        public String getText() {
            return text;
        }

        public Map<String, Object> toJson() {
            Map<String, Object> json = new LinkedHashMap<>();
            json.put("kind", kind);
            json.put("text", text);
            return json;
        }
    }

    /** A downloaded page: its final address (after redirects) and its HTML. */
    private static class Page {
        final URI url;
        final String html;

        Page(URI url, String html) {
            this.url = url;
            this.html = html;
        }
    }

    // ================================================================== public entry point

    /** The JSON answer for {@code POST /api/distill}. */
    public Map<String, Object> distill(String rawUrl) throws UnpromptedException {
        URI uri = checkUrl(rawUrl);
        Page page = download(uri);
        return extract(page.html, page.url.toString());
    }

    // ================================================================== URL safety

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
     * IPv4-compatible ::a.b.c.d, NAT64 64:ff9b::a.b.c.d, and 6to4 2002:aabb:ccdd::.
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
        return null;
    }

    // ================================================================== downloading

    private Page download(URI start) throws UnpromptedException {
        URI current = start;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            HttpRequest request = HttpRequest.newBuilder(current)
                    .timeout(TIMEOUT)
                    .header("User-Agent", Http.USER_AGENT)
                    .header("Accept", "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5")
                    .header("Accept-Encoding", "gzip")
                    .GET()
                    .build();
            HttpResponse<InputStream> response;
            // CONCEPT: Exception Handling — low-level network errors become friendly messages.
            try {
                response = client.send(request, HttpResponse.BodyHandlers.ofInputStream());
            } catch (HttpTimeoutException ex) {
                throw new SourceUnavailableException("That site took longer than 8 seconds to answer.",
                        "Try again in a moment, or try a different page.", ex);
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
            if (status >= 400) {
                closeQuietly(response.body());
                if (status >= 500) {
                    throw new SourceUnavailableException("That site is having trouble right now (HTTP " + status + ").",
                            "Try again later.");
                }
                throw new ContentExtractionException("That page answered with HTTP " + status
                        + (status == 404 ? " (not found)" : status == 403 ? " (access denied)" : "") + ".",
                        "Check the link, or open it in your browser to see what's wrong.");
            }

            String contentType = response.headers().firstValue("Content-Type").orElse("").toLowerCase(Locale.ROOT);
            if (!contentType.isEmpty() && !contentType.contains("html")) {
                closeQuietly(response.body());
                throw new ContentExtractionException("That link is " + describeType(contentType) + ", not a web page.",
                        "Distill works on articles and documentation pages. Open this one directly instead.");
            }
            byte[] bytes = readCapped(response);
            String html = new String(bytes, pickCharset(contentType, bytes));
            if (contentType.isEmpty() && !html.trim().startsWith("<")) {
                throw new ContentExtractionException("That link doesn't look like a web page.",
                        "Distill works on articles and documentation pages.");
            }
            return new Page(current, html);
        }
        throw new ContentExtractionException("That link redirected too many times.",
                "Open it in your browser and copy the final address.");
    }

    /** Reads at most 2 MB; anything after that is ignored (articles are much smaller). */
    private static byte[] readCapped(HttpResponse<InputStream> response) throws SourceUnavailableException {
        boolean gzip = response.headers().firstValue("Content-Encoding").orElse("").equalsIgnoreCase("gzip");
        // CONCEPT: Exception Handling — try-with-resources closes the network stream for us.
        try (InputStream raw = response.body();
             InputStream in = gzip ? new GZIPInputStream(raw) : raw) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[16384];
            int read;
            while (out.size() < MAX_BYTES && (read = in.read(buffer, 0, Math.min(buffer.length, MAX_BYTES - out.size()))) != -1) {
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

    private static String describeType(String contentType) {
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
    private static Charset pickCharset(String contentType, byte[] bytes) {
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

    // ================================================================== extraction

    /**
     * Turns raw HTML into the distill JSON. Public (and network-free) so the tests can run it
     * on a fixture string.
     *
     * @throws ContentExtractionException if no readable text is found
     */
    public Map<String, Object> extract(String html, String pageUrl) throws ContentExtractionException {
        HashMap<String, String> meta = readMetaTags(html);

        String title = firstNonBlank(meta.get("og:title"), meta.get("twitter:title"), matchGroup(TITLE_TAG, html));
        title = Text.collapseWhitespace(Text.unescapeHtml(Text.htmlToText(title)));
        String siteName = Text.collapseWhitespace(Text.unescapeHtml(firstNonBlank(meta.get("og:site_name"), Text.domainOf(pageUrl))));
        String description = Text.collapseWhitespace(Text.unescapeHtml(firstNonBlank(meta.get("description"),
                meta.get("og:description"), meta.get("twitter:description"))));
        String author = Text.collapseWhitespace(Text.unescapeHtml(firstNonBlank(meta.get("author"),
                Text.isHttpUrl(meta.get("article:author")) ? "" : meta.get("article:author"))));

        // "Java (programming language) - Wikipedia": prefer the page's own <h1> and use the
        // rest as the site name when the page doesn't declare one.
        String h1 = Text.htmlToText(matchGroup(H1_TAG, html));
        if (h1.length() >= 3 && title.startsWith(h1) && title.length() > h1.length()) {
            String rest = title.substring(h1.length()).replaceFirst("^\\s*[-|–—:·]\\s*", "").trim();
            if (Text.isBlank(meta.get("og:site_name")) && !rest.isEmpty() && rest.length() <= 40) {
                siteName = rest;
            }
            title = h1;
        }

        String content = mainContent(removeClutter(html));
        ArrayList<Block> blocks = scanBlocks(content, title);

        // CONCEPT: Collections — ArrayLists collect the outline, the words and the key points.
        ArrayList<String> headings = new ArrayList<>();
        int wordCount = 0;
        int textBlocks = 0;
        for (Block block : blocks) {
            if (block.getKind().equals("h2") || block.getKind().equals("h3")) {
                if (headings.size() < 40) {
                    headings.add(block.getText());
                }
            }
            if (!block.getKind().equals("code")) {
                wordCount += countWords(block.getText());
            }
            if (block.getKind().equals("p") || block.getKind().equals("li") || block.getKind().equals("quote")) {
                textBlocks++;
            }
        }
        if (textBlocks == 0) {
            throw new ContentExtractionException("We couldn't find readable text on that page.",
                    "It may build its content with JavaScript. Open the original link instead.");
        }
        if (title.isEmpty()) {
            title = headings.isEmpty() ? siteName : headings.get(0);
        }

        ArrayList<String> keyPoints = keyPoints(blocks);
        if (description.isEmpty() && !keyPoints.isEmpty()) {
            description = keyPoints.get(0);
        }

        ArrayList<Map<String, Object>> blockJson = new ArrayList<>();
        for (Block block : blocks) {
            blockJson.add(block.toJson());
        }

        Map<String, Object> json = new LinkedHashMap<>();
        json.put("url", pageUrl);
        json.put("title", title);
        json.put("siteName", siteName);
        json.put("description", Text.truncate(description, 400));
        json.put("author", author);
        json.put("readingMinutes", Math.max(1, Math.round(wordCount / (float) WORDS_PER_MINUTE)));
        json.put("wordCount", wordCount);
        json.put("headings", headings);
        json.put("keyPoints", keyPoints);
        json.put("blocks", blockJson);
        json.put("links", extractLinks(content, pageUrl));
        json.put("fetchedAt", Instant.now());
        return json;
    }

    /** Collects &lt;meta name/property="..." content="..."&gt; into a map (first value wins). */
    private static HashMap<String, String> readMetaTags(String html) {
        HashMap<String, String> meta = new HashMap<>();
        Matcher tags = META_TAG.matcher(html);
        while (tags.find()) {
            HashMap<String, String> attributes = readAttributes(tags.group());
            String key = firstNonBlank(attributes.get("property"), attributes.get("name"), attributes.get("itemprop"));
            String value = attributes.get("content");
            if (!key.isEmpty() && value != null) {
                meta.putIfAbsent(key.toLowerCase(Locale.ROOT), value);
            }
        }
        return meta;
    }

    private static HashMap<String, String> readAttributes(String tag) {
        HashMap<String, String> attributes = new HashMap<>();
        Matcher m = ATTRIBUTE.matcher(tag);
        while (m.find()) {
            String value = m.group(3) != null ? m.group(3) : m.group(4) != null ? m.group(4) : m.group(5);
            attributes.putIfAbsent(m.group(1).toLowerCase(Locale.ROOT), value);
        }
        return attributes;
    }

    /**
     * Deletes scripts, styles, menus, footers, forms and other non-article parts.
     *
     * <p>This uses indexOf() instead of one big regular expression per tag: each tag is found
     * once, its matching closing tag is found by counting nested tags of the same name, and
     * the scan moves forward only. If a closing tag is missing, that tag is left alone (no
     * re-scanning), so even a huge, broken page is processed in a single pass per tag.</p>
     */
    static String removeClutter(String html) {
        String cleaned = stripComments(html);
        String[] clutter = {"script", "style", "noscript", "template", "svg", "iframe", "nav", "footer",
                            "aside", "form", "button", "select", "textarea", "canvas", "head"};
        for (String tag : clutter) {
            cleaned = stripElements(cleaned, tag, null, " ");
        }
        // Wikipedia-style noise: info boxes and navigation tables, [1] citation markers, [edit] links.
        cleaned = stripElements(cleaned, "table", new String[] {"infobox", "navbox", "sidebar", "metadata", "ambox"}, " ");
        cleaned = stripElements(cleaned, "sup", new String[] {"reference"}, "");
        cleaned = stripElements(cleaned, "span", new String[] {"mw-editsection"}, "");
        return cleaned;
    }

    /** Removes every &lt;!-- comment --&gt;. An unclosed comment is left as it is. */
    private static String stripComments(String html) {
        StringBuilder out = new StringBuilder(html.length());
        int copied = 0;
        while (true) {
            int start = html.indexOf("<!--", copied);
            if (start < 0) {
                break;
            }
            int end = html.indexOf("-->", start + 4);
            if (end < 0) {
                break;
            }
            out.append(html, copied, start).append(' ');
            copied = end + 3;
        }
        out.append(html, copied, html.length());
        return out.toString();
    }

    /**
     * Removes each &lt;tag&gt;...&lt;/tag&gt; element (including nested ones of the same name).
     *
     * @param classWords if not null, only elements whose class attribute contains one of these words
     * @param replacement what to put where the element was (" " keeps words apart)
     */
    static String stripElements(String html, String tag, String[] classWords, String replacement) {
        String lower = lowerSameLength(html);
        StringBuilder out = new StringBuilder(html.length());
        int copied = 0; // everything before this position is already in "out"
        int search = 0; // where to look for the next opening tag
        while (true) {
            int start = findOpenTag(lower, tag, search);
            if (start < 0) {
                break;
            }
            int tagEnd = lower.indexOf('>', start);
            if (tagEnd < 0) {
                break;
            }
            if (classWords != null && !hasClass(lower.substring(start, tagEnd), classWords)) {
                search = tagEnd + 1; // not one of the elements we want to remove
                continue;
            }
            int end = findMatchingClose(lower, tag, tagEnd + 1);
            if (end < 0) {
                break; // never closed: leave the rest of the page alone
            }
            out.append(html, copied, start).append(replacement);
            copied = end;
            search = end;
        }
        out.append(html, copied, html.length());
        return out.toString();
    }

    /** Lower-cases one character at a time, so every position in the copy matches the original. */
    private static String lowerSameLength(String s) {
        char[] chars = s.toCharArray();
        for (int i = 0; i < chars.length; i++) {
            chars[i] = Character.toLowerCase(chars[i]);
        }
        return new String(chars);
    }

    /** Position of the next "&lt;tag" that really is that tag (so "&lt;nav" doesn't match "&lt;navbar"), or -1. */
    private static int findOpenTag(String lower, String tag, int from) {
        String open = "<" + tag;
        int at = lower.indexOf(open, from);
        while (at >= 0) {
            int after = at + open.length();
            if (after >= lower.length()) {
                return -1;
            }
            char c = lower.charAt(after);
            if (c == '>' || c == '/' || Character.isWhitespace(c)) {
                return at;
            }
            at = lower.indexOf(open, at + 1);
        }
        return -1;
    }

    /**
     * Finds the "&lt;/tag&gt;" that closes an element whose opening tag ended just before
     * {@code from}, counting nested elements with the same name. Returns the position just
     * after it, or -1 if the element is never closed.
     */
    private static int findMatchingClose(String lower, String tag, int from) {
        String close = "</" + tag;
        int depth = 1;
        int pos = from;
        int nextOpen = findOpenTag(lower, tag, pos);
        while (depth > 0) {
            int nextClose = lower.indexOf(close, pos);
            if (nextClose < 0) {
                return -1;
            }
            if (nextOpen >= 0 && nextOpen < nextClose) {
                depth++; // a nested element of the same kind opens first
                pos = nextOpen + 1;
                nextOpen = findOpenTag(lower, tag, pos);
            } else {
                depth--;
                int gt = lower.indexOf('>', nextClose);
                if (gt < 0) {
                    return -1;
                }
                pos = gt + 1;
            }
        }
        return pos;
    }

    /** True when an opening tag's class="..." contains one of the words. */
    private static boolean hasClass(String openTagLower, String[] words) {
        String classValue = readAttributes(openTagLower + ">").get("class");
        if (classValue == null) {
            return false;
        }
        for (String word : words) {
            if (classValue.contains(word)) {
                return true;
            }
        }
        return false;
    }

    /** An opening tag carrying one of the attributes many sites use for the article text itself. */
    private static final Pattern ARTICLE_BODY = Pattern.compile(
            "(?i)<[a-z]+\\b[^>]*(id=\"mw-content-text\"|itemprop=\"articleBody\"|role=\"main\""
            + "|class=\"[^\"]*\\b(post-content|entry-content|article-body|article-content|markdown-body)\\b[^\"]*\")[^>]*>");

    /**
     * Picks the most "article-like" part of the page: &lt;main&gt;, else &lt;article&gt;, else
     * &lt;body&gt;. If that part contains a well-known "article body" marker (like Wikipedia's
     * mw-content-text), everything before the marker (menus, language pickers) is dropped.
     */
    static String mainContent(String html) {
        String region = pickContainer(html);
        Matcher body = ARTICLE_BODY.matcher(region);
        if (body.find() && Text.htmlToText(region.substring(body.start())).length() > 200) {
            return region.substring(body.start());
        }
        return region;
    }

    private static String pickContainer(String html) {
        String[] containers = {"main", "article", "body"};
        for (String tag : containers) {
            // The first <main ...> (or <article ...>, <body ...>) opening tag.
            Matcher open = Pattern.compile("(?i)<" + tag + "\\b[^>]*>").matcher(html);
            if (open.find()) {
                int end = lowerSameLength(html).lastIndexOf("</" + tag);
                if (end > open.end()) {
                    String inner = html.substring(open.end(), end);
                    // A <main> that only holds a few words is probably a wrapper; keep looking.
                    if (Text.htmlToText(inner).length() > 200 || tag.equals("body")) {
                        return inner;
                    }
                }
            }
        }
        return html;
    }

    /**
     * Walks through the HTML tag by tag and collects text into blocks. Opening a heading,
     * paragraph, list item, quote or &lt;pre&gt; starts a new block; closing it ends the block.
     *
     * <p>How it works: the TAG pattern finds each tag in order. The text between two tags is
     * added to {@code buffer} when we are inside a block. Whenever a block tag opens or closes,
     * {@link #flush} turns the buffer into a Block (if it is worth keeping) and empties it.</p>
     *
     * <p>The state it remembers while walking:</p>
     * <ul>
     *   <li>{@code kind} — the kind of block we are inside ("p", "li", "h2", ...) or null;</li>
     *   <li>{@code inPre} — inside a &lt;pre&gt; code block: keep line breaks, ignore inner tags;</li>
     *   <li>{@code quoteDepth} — how many &lt;blockquote&gt;s we are inside (paragraphs there become quotes);</li>
     *   <li>{@code skipping} — inside a boring section such as "References" (its blocks are dropped);</li>
     *   <li>{@code linkChars} / {@code anchorStart} — how much of the block is link text, to spot menus.</li>
     * </ul>
     */
    static ArrayList<Block> scanBlocks(String html, String pageTitle) {
        ArrayList<Block> blocks = new ArrayList<>();
        StringBuilder buffer = new StringBuilder();
        String kind = null;     // the kind of block we are inside, or null
        boolean inPre = false;
        int quoteDepth = 0;
        boolean skipping = false; // inside a "References"-style section
        int linkChars = 0;        // how much of the current block is link text
        int anchorStart = -1;
        int last = 0;

        Matcher tag = TAG.matcher(html);
        while (tag.find()) {
            if (kind != null) {
                buffer.append(html, last, tag.start());
            }
            last = tag.end();
            boolean closing = !tag.group(1).isEmpty();
            String name = tag.group(2).toLowerCase(Locale.ROOT);

            if (inPre && !name.equals("pre")) {
                if (name.equals("br")) {
                    buffer.append('\n');
                }
                continue; // ignore <code>/<span> highlighting tags inside code blocks
            }
            if (name.equals("br")) {
                buffer.append(' ');
                continue;
            }
            if (name.equals("a")) {
                if (!closing) {
                    anchorStart = buffer.length();
                } else if (anchorStart >= 0) {
                    linkChars += buffer.length() - anchorStart;
                    anchorStart = -1;
                }
                continue;
            }
            String blockKind = blockKindFor(name, quoteDepth);
            if (blockKind == null) {
                if (!closing && (name.equals("td") || name.equals("th") || name.equals("div"))) {
                    buffer.append(' ');
                }
                continue; // an inline tag like <a>, <strong>, <code>: its text stays in the block
            }

            skipping = flush(blocks, buffer, kind, linkChars, pageTitle, skipping);
            linkChars = 0;
            anchorStart = -1;
            if (closing) {
                if (name.equals("blockquote")) {
                    quoteDepth = Math.max(0, quoteDepth - 1);
                }
                if (name.equals("pre")) {
                    inPre = false;
                }
                kind = quoteDepth > 0 ? "quote" : null;
            } else {
                if (name.equals("blockquote")) {
                    quoteDepth++;
                }
                if (name.equals("pre")) {
                    inPre = true;
                }
                kind = blockKind;
            }
            if (blocks.size() >= 400) {
                return blocks;
            }
        }
        if (kind != null) {
            buffer.append(html.substring(last));
        }
        flush(blocks, buffer, kind, linkChars, pageTitle, skipping);
        return blocks;
    }

    /** Which block kind an HTML tag starts, or null for inline tags. */
    private static String blockKindFor(String tag, int quoteDepth) {
        switch (tag) {
            case "h1":
            case "h2":
                return "h2";
            case "h3":
            case "h4":
            case "h5":
            case "h6":
                return "h3";
            case "p":
            case "dd":
            case "figcaption":
                return quoteDepth > 0 ? "quote" : "p";
            case "li":
                return "li";
            case "blockquote":
                return "quote";
            case "pre":
                return "code";
            default:
                return null;
        }
    }

    /**
     * Turns the collected text into a Block (if it is worth keeping) and empties the buffer.
     * It cleans the text (entities, [1] markers, spaces), then drops what isn't content:
     * empty text, tiny fragments, menu-like link lists, repeats, and boring sections.
     *
     * @return whether we are now inside a section to skip (like "References")
     */
    private static boolean flush(ArrayList<Block> blocks, StringBuilder buffer, String kind, int linkChars,
                                 String pageTitle, boolean skipping) {
        String raw = buffer.toString();
        // A short list item that is nothing but a link is a menu entry, not content.
        boolean menuLike = kind != null && kind.equals("li") && raw.length() > 0 && linkChars >= raw.trim().length() * 0.9;
        buffer.setLength(0);
        if (kind == null) {
            return skipping;
        }
        String text;
        if (kind.equals("code")) {
            text = Text.unescapeHtml(raw).replaceAll("[ \\t]+\\n", "\n").replaceAll("^\\n+|\\s+$", "");
            if (text.length() > 6000) {
                text = text.substring(0, 6000) + "\n…";
            }
        } else {
            text = Text.collapseWhitespace(CITATION.matcher(Text.unescapeHtml(raw)).replaceAll(""));
        }
        if (text.isEmpty()) {
            return skipping;
        }

        boolean heading = kind.equals("h2") || kind.equals("h3");
        if (heading) {
            text = text.replaceAll("[\\s¶§#🔗]+$", ""); // permalink symbols after headings
            if (text.isEmpty()) {
                return skipping;
            }
            boolean boring = false;
            for (String section : SKIPPED_SECTIONS) {
                if (text.equalsIgnoreCase(section)) {
                    boring = true;
                }
            }
            if (boring) {
                return true; // drop this heading and everything under it, until the next heading
            }
            skipping = false;
            if (text.equalsIgnoreCase(pageTitle) && blocks.isEmpty()) {
                return false; // the page's own title repeated as <h1>
            }
        }
        if (skipping) {
            return true;
        }
        if ((kind.equals("p") || kind.equals("quote")) && text.length() < 20) {
            return false; // tiny fragments like "Share" or "Next"
        }
        if (kind.equals("li") && (text.length() < 3 || (menuLike && countWords(text) < 6))) {
            return false;
        }
        if (!blocks.isEmpty()) {
            Block previous = blocks.get(blocks.size() - 1);
            if (previous.getText().equals(text)) {
                return false; // the same text twice in a row
            }
        }
        blocks.add(new Block(kind, heading ? Text.truncate(text, 160) : text));
        return false;
    }

    /** First sentences of the first substantial paragraphs (3–5 when the page has enough text). */
    static ArrayList<String> keyPoints(ArrayList<Block> blocks) {
        ArrayList<String> points = new ArrayList<>();
        for (Block block : blocks) {
            if (points.size() >= 5) {
                break;
            }
            if (block.getKind().equals("p") && countWords(block.getText()) >= 12) {
                String sentence = Text.truncate(firstSentence(block.getText()), 240);
                if (sentence.length() >= 30 && !points.contains(sentence)) {
                    points.add(sentence);
                }
            }
        }
        // Not enough paragraphs? Use the longer list items too.
        for (Block block : blocks) {
            if (points.size() >= 3) {
                break;
            }
            if (block.getKind().equals("li") && countWords(block.getText()) >= 6) {
                String sentence = Text.truncate(firstSentence(block.getText()), 240);
                if (!points.contains(sentence)) {
                    points.add(sentence);
                }
            }
        }
        return points;
    }

    /** "Java is a language. It was made in 1995." → "Java is a language." (knows about "e.g." and "Mr."). */
    static String firstSentence(String text) {
        // A sentence ends at . ! or ? followed by a space and a capital letter, digit or opening quote.
        Matcher end = Pattern.compile("[.!?](?=\\s+[\"'“(]?[A-Z0-9])").matcher(text);
        while (end.find()) {
            String before = text.substring(0, end.start());
            String lastWord = before.substring(before.lastIndexOf(' ') + 1).toLowerCase(Locale.ROOT);
            boolean abbreviation = lastWord.matches("(e\\.g|i\\.e|etc|vs|mr|mrs|ms|dr|st|no|fig|approx|inc|ltd|jr|sr|[a-z])");
            if (!abbreviation && end.end() >= 20) {
                return text.substring(0, end.end()).trim();
            }
        }
        return text.trim();
    }

    /** Every outgoing http(s) link in the content (up to 50), with relative links made absolute. */
    private static ArrayList<Map<String, Object>> extractLinks(String content, String pageUrl) {
        ArrayList<Map<String, Object>> links = new ArrayList<>();
        ArrayList<String> seen = new ArrayList<>();
        URI base;
        try {
            base = new URI(pageUrl);
        } catch (URISyntaxException ex) {
            return links;
        }
        String self = Text.normalizeUrl(pageUrl);
        Matcher m = LINK.matcher(content);
        while (m.find() && links.size() < 50) {
            String href = readAttributes(m.group(1)).get("href");
            String text = Text.htmlToText(m.group(2));
            if (href == null || text.length() < 2 || href.startsWith("#") || href.startsWith("javascript:")) {
                continue;
            }
            String absolute;
            try {
                absolute = base.resolve(new URI(Text.unescapeHtml(href).trim().replace(" ", "%20"))).toString();
            } catch (URISyntaxException | IllegalArgumentException ex) {
                continue; // a broken href: skip it
            }
            String normalized = Text.normalizeUrl(absolute.replaceAll("#.*$", ""));
            if (!Text.isHttpUrl(absolute) || normalized.equals(self) || seen.contains(normalized)
                    || absolute.contains("action=edit")) {
                continue;
            }
            seen.add(normalized);
            Map<String, Object> link = new LinkedHashMap<>();
            link.put("text", Text.truncate(CITATION.matcher(text).replaceAll("").trim(), 120));
            link.put("url", absolute);
            links.add(link);
        }
        return links;
    }

    static int countWords(String text) {
        String trimmed = text.trim();
        return trimmed.isEmpty() ? 0 : trimmed.split("\\s+").length;
    }

    private static String firstNonBlank(String... values) {
        for (String value : values) {
            if (!Text.isBlank(value)) {
                return value.trim();
            }
        }
        return "";
    }

    private static String matchGroup(Pattern pattern, String text) {
        Matcher m = pattern.matcher(text);
        return m.find() ? m.group(1) : "";
    }
}
