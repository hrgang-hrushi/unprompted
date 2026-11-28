package com.unprompted.util;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.Locale;

/**
 * Small text helpers shared by the sources and services: HTML unescaping, tag stripping,
 * whitespace cleanup, truncation, slugs and URL normalisation.
 */
public final class Text {

    // CONCEPT: Collections — a HashMap gives instant lookup from entity name to character.
    private static final HashMap<String, String> ENTITIES = new HashMap<>();

    static {
        String[][] pairs = {
            {"amp", "&"}, {"lt", "<"}, {"gt", ">"}, {"quot", "\""}, {"apos", "'"},
            {"nbsp", " "}, {"hellip", "…"}, {"mdash", "—"}, {"ndash", "–"},
            {"lsquo", "‘"}, {"rsquo", "’"}, {"ldquo", "“"}, {"rdquo", "”"},
            {"laquo", "«"}, {"raquo", "»"}, {"copy", "©"}, {"reg", "®"}, {"trade", "™"},
            {"middot", "·"}, {"bull", "•"}, {"times", "×"}, {"deg", "°"}, {"euro", "€"},
            {"pound", "£"}, {"cent", "¢"}, {"sect", "§"}, {"para", "¶"}, {"rarr", "→"},
            {"larr", "←"}, {"uarr", "↑"}, {"darr", "↓"}, {"harr", "↔"}, {"thinsp", " "},
            {"ensp", " "}, {"emsp", " "}, {"zwj", ""}, {"zwnj", ""}, {"shy", ""},
            {"eacute", "é"}, {"egrave", "è"}, {"aacute", "á"}, {"agrave", "à"}, {"ouml", "ö"},
            {"uuml", "ü"}, {"auml", "ä"}, {"ntilde", "ñ"}, {"ccedil", "ç"}, {"iacute", "í"},
            {"oacute", "ó"}, {"uacute", "ú"}, {"szlig", "ß"}, {"minus", "−"}, {"le", "≤"}, {"ge", "≥"},
        };
        for (String[] pair : pairs) {
            ENTITIES.put(pair[0], pair[1]);
        }
    }

    private Text() {
        // utility class: no objects needed
    }

    /** True when the string is null or only whitespace. */
    public static boolean isBlank(String s) {
        return s == null || s.trim().isEmpty();
    }

    /** Returns s, or "" when s is null. */
    public static String orEmpty(String s) {
        return s == null ? "" : s;
    }

    /**
     * Turns HTML entities back into characters: {@code &amp;lt;} → {@code <},
     * {@code &amp;#39;} → {@code '}, {@code &amp;#x2014;} → {@code —}.
     * Unknown entities are left as they are.
     */
    public static String unescapeHtml(String s) {
        if (s == null || s.indexOf('&') < 0) {
            return s;
        }
        StringBuilder out = new StringBuilder(s.length());
        int i = 0;
        while (i < s.length()) {
            char c = s.charAt(i);
            int semi = c == '&' ? s.indexOf(';', i) : -1;
            if (semi > i + 1 && semi - i <= 10) {
                String name = s.substring(i + 1, semi);
                String replacement = decodeEntity(name);
                if (replacement != null) {
                    out.append(replacement);
                    i = semi + 1;
                    continue;
                }
            }
            out.append(c);
            i++;
        }
        return out.toString();
    }

    private static String decodeEntity(String name) {
        if (name.startsWith("#")) {
            try {
                int code = name.length() > 1 && (name.charAt(1) == 'x' || name.charAt(1) == 'X')
                        ? Integer.parseInt(name.substring(2), 16)
                        : Integer.parseInt(name.substring(1));
                if (code <= 0 || code > 0x10FFFF) {
                    return null;
                }
                return new String(Character.toChars(code));
            } catch (NumberFormatException ex) {
                return null;
            }
        }
        return ENTITIES.get(name);
    }

    /** Removes HTML tags, unescapes entities and collapses whitespace: "&lt;b&gt;Hi&lt;/b&gt; there" → "Hi there". */
    public static String htmlToText(String html) {
        if (html == null) {
            return "";
        }
        String noTags = html.replaceAll("(?s)<!--.*?-->", " ")
                // Paragraph-like tags become spaces, opening or closing: Hacker News separates
                // paragraphs with a bare <p> and no </p>, which would glue "systems.Earlier".
                .replaceAll("(?i)<br\\s*/?>|</?(p|li|div|h[1-6]|tr|td|blockquote|pre)\\b[^>]*>", " ")
                .replaceAll("(?s)<[^>]*>", "");
        return collapseWhitespace(unescapeHtml(noTags));
    }

    /** Replaces runs of spaces/newlines/tabs with one space and trims the ends. */
    public static String collapseWhitespace(String s) {
        if (s == null) {
            return "";
        }
        return s.replaceAll("[\\s\\u00A0]+", " ").trim();
    }

    /** Shortens text to at most max characters, cutting at a word boundary and adding "…". */
    public static String truncate(String s, int max) {
        if (s == null || s.length() <= max) {
            return s == null ? "" : s;
        }
        int cut = s.lastIndexOf(' ', max - 1);
        if (cut < max / 2) {
            cut = max - 1;
        }
        return s.substring(0, cut).trim() + "…";
    }

    /** "React Server Components!" → "react-server-components". */
    public static String slug(String s) {
        if (s == null) {
            return "";
        }
        String slug = s.toLowerCase(Locale.ROOT)
                .replaceAll("[^a-z0-9]+", "-")
                .replaceAll("^-+|-+$", "");
        return slug.length() > 60 ? slug.substring(0, 60) : slug;
    }

    /** True when the text is an absolute http:// or https:// URL with a host. */
    public static boolean isHttpUrl(String s) {
        if (isBlank(s)) {
            return false;
        }
        try {
            URI uri = new URI(s.trim());
            String scheme = uri.getScheme();
            return scheme != null
                    && (scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"))
                    && uri.getHost() != null;
        } catch (URISyntaxException ex) {
            return false;
        }
    }

    /**
     * Makes two spellings of the same link compare equal, so we can spot duplicates:
     * lower-case scheme and host, drop "www.", the #fragment and a trailing slash.
     * "HTTPS://www.Example.com/Docs/#intro" → "https://example.com/Docs".
     */
    public static String normalizeUrl(String url) {
        if (url == null) {
            return "";
        }
        String trimmed = url.trim();
        try {
            URI uri = new URI(trimmed);
            if (uri.getHost() == null) {
                return trimmed.toLowerCase(Locale.ROOT);
            }
            String host = uri.getHost().toLowerCase(Locale.ROOT);
            if (host.startsWith("www.")) {
                host = host.substring(4);
            }
            String scheme = uri.getScheme() == null ? "https" : uri.getScheme().toLowerCase(Locale.ROOT);
            String path = uri.getRawPath() == null ? "" : uri.getRawPath();
            while (path.endsWith("/")) {
                path = path.substring(0, path.length() - 1);
            }
            String query = uri.getRawQuery() == null ? "" : "?" + uri.getRawQuery();
            int port = uri.getPort();
            String portPart = (port == -1 || port == 80 || port == 443) ? "" : ":" + port;
            return scheme + "://" + host + portPart + path + query;
        } catch (URISyntaxException ex) {
            return trimmed.toLowerCase(Locale.ROOT);
        }
    }

    /** "https://www.anthropic.com/news/x" → "anthropic.com" (empty string if it can't tell). */
    public static String domainOf(String url) {
        if (url == null) {
            return "";
        }
        try {
            String host = new URI(url.trim()).getHost();
            if (host == null) {
                return "";
            }
            host = host.toLowerCase(Locale.ROOT);
            return host.startsWith("www.") ? host.substring(4) : host;
        } catch (URISyntaxException ex) {
            return "";
        }
    }

    /** Splits a search query into lower-case words, dropping very common words like "the". */
    public static ArrayList<String> keywords(String query) {
        ArrayList<String> words = new ArrayList<>();
        if (query == null) {
            return words;
        }
        for (String word : query.toLowerCase(Locale.ROOT).split("[^a-z0-9+#.]+")) {
            word = word.replaceAll("^\\.+|\\.+$", "");
            if (word.length() >= 2 && !STOP_WORDS.contains(word) && !words.contains(word)) {
                words.add(word);
            }
        }
        // A one-letter query like "c" is still a real query.
        if (words.isEmpty() && !isBlank(query)) {
            words.add(query.trim().toLowerCase(Locale.ROOT));
        }
        return words;
    }

    private static final ArrayList<String> STOP_WORDS = new ArrayList<>(java.util.List.of(
            "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "how",
            "what", "why", "is", "are", "do", "does", "i", "my", "me", "can", "use", "using",
            "vs", "best", "way", "from", "into", "it", "be"));

    /** Returns true if the text contains the word as a whole word (case-insensitive). */
    public static boolean containsWord(String text, String word) {
        if (text == null || word == null || word.isEmpty()) {
            return false;
        }
        String lower = text.toLowerCase(Locale.ROOT);
        String w = word.toLowerCase(Locale.ROOT);
        int from = 0;
        while (true) {
            int at = lower.indexOf(w, from);
            if (at < 0) {
                return false;
            }
            boolean startOk = at == 0 || !Character.isLetterOrDigit(lower.charAt(at - 1));
            int end = at + w.length();
            // A plain plural also counts: "agent" matches "agents".
            if (end < lower.length() && lower.charAt(end) == 's') {
                boolean pluralEnds = end + 1 >= lower.length() || !Character.isLetterOrDigit(lower.charAt(end + 1));
                if (startOk && pluralEnds) {
                    return true;
                }
            }
            boolean endOk = end >= lower.length() || !Character.isLetterOrDigit(lower.charAt(end));
            if (startOk && endOk) {
                return true;
            }
            from = at + 1;
        }
    }
}
