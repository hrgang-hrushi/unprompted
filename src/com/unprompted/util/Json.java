package com.unprompted.util;

import com.unprompted.exception.InvalidInputException;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * A small, hand-written JSON parser and writer (the JDK has none built in).
 *
 * <p>Parsing turns JSON text into plain Java objects:</p>
 * <ul>
 *   <li>object  → {@code LinkedHashMap<String, Object>} (keeps key order)</li>
 *   <li>array   → {@code ArrayList<Object>}</li>
 *   <li>string  → {@code String}</li>
 *   <li>number  → {@code Long} (whole numbers) or {@code Double}</li>
 *   <li>true/false → {@code Boolean}, null → {@code null}</li>
 * </ul>
 * Writing goes the other way and also accepts {@link Instant} (written as an ISO-8601 string).
 *
 * <p>The parser is a classic "recursive descent" parser: one method per kind of value,
 * and objects/arrays call {@link #readValue()} again for their children.</p>
 */
public class Json {

    /** Deeper nesting than this is refused, so a hostile "[[[[[[..." can't crash the parser. */
    public static final int MAX_DEPTH = 100;

    private final String text;
    private int pos;
    private int depth; // how many objects/arrays we are currently inside

    private Json(String text) {
        this.text = text;
        this.pos = 0;
    }

    // ------------------------------------------------------------------ parsing

    /**
     * Parses a complete JSON document.
     *
     * @throws IllegalArgumentException if the text isn't valid JSON (the message says where)
     */
    public static Object parse(String text) {
        if (text == null) {
            throw new IllegalArgumentException("JSON text is null");
        }
        Json parser = new Json(text);
        parser.skipWhitespace();
        Object value = parser.readValue();
        parser.skipWhitespace();
        if (parser.pos != text.length()) {
            throw parser.error("Unexpected extra text after the JSON value");
        }
        return value;
    }

    private Object readValue() {
        skipWhitespace();
        if (pos >= text.length()) {
            throw error("Unexpected end of JSON");
        }
        char c = text.charAt(pos);
        switch (c) {
            case '{':
                return readObject();
            case '[':
                return readArray();
            case '"':
                return readString();
            case 't':
                expectWord("true");
                return Boolean.TRUE;
            case 'f':
                expectWord("false");
                return Boolean.FALSE;
            case 'n':
                expectWord("null");
                return null;
            default:
                if (c == '-' || (c >= '0' && c <= '9')) {
                    return readNumber();
                }
                throw error("Unexpected character '" + c + "'");
        }
    }

    private Map<String, Object> readObject() {
        Map<String, Object> map = new LinkedHashMap<>();
        pos++; // skip '{'
        enter();
        skipWhitespace();
        if (peek() == '}') {
            pos++;
            depth--;
            return map;
        }
        while (true) {
            skipWhitespace();
            if (peek() != '"') {
                throw error("Expected a \"quoted\" key");
            }
            String key = readString();
            skipWhitespace();
            if (peek() != ':') {
                throw error("Expected ':' after key \"" + key + "\"");
            }
            pos++;
            map.put(key, readValue());
            skipWhitespace();
            char c = peek();
            pos++;
            if (c == '}') {
                depth--;
                return map;
            }
            if (c != ',') {
                throw error("Expected ',' or '}' in object");
            }
        }
    }

    private List<Object> readArray() {
        List<Object> list = new ArrayList<>();
        pos++; // skip '['
        enter();
        skipWhitespace();
        if (peek() == ']') {
            pos++;
            depth--;
            return list;
        }
        while (true) {
            list.add(readValue());
            skipWhitespace();
            char c = peek();
            pos++;
            if (c == ']') {
                depth--;
                return list;
            }
            if (c != ',') {
                throw error("Expected ',' or ']' in array");
            }
        }
    }

    private String readString() {
        pos++; // skip opening quote
        StringBuilder sb = new StringBuilder();
        while (true) {
            if (pos >= text.length()) {
                throw error("Unterminated string");
            }
            char c = text.charAt(pos++);
            if (c == '"') {
                return sb.toString();
            }
            if (c != '\\') {
                sb.append(c);
                continue;
            }
            if (pos >= text.length()) {
                throw error("Unterminated escape");
            }
            char e = text.charAt(pos++);
            switch (e) {
                case '"': sb.append('"'); break;
                case '\\': sb.append('\\'); break;
                case '/': sb.append('/'); break;
                case 'b': sb.append('\b'); break;
                case 'f': sb.append('\f'); break;
                case 'n': sb.append('\n'); break;
                case 'r': sb.append('\r'); break;
                case 't': sb.append('\t'); break;
                case 'u':
                    if (pos + 4 > text.length()) {
                        throw error("Bad \\u escape");
                    }
                    try {
                        // Surrogate pairs (emoji) arrive as two \\u escapes; appending both chars rebuilds them.
                        sb.append((char) Integer.parseInt(text.substring(pos, pos + 4), 16));
                    } catch (NumberFormatException ex) {
                        throw error("Bad \\u escape");
                    }
                    pos += 4;
                    break;
                default:
                    throw error("Unknown escape \\" + e);
            }
        }
    }

    private Number readNumber() {
        int start = pos;
        if (peek() == '-') {
            pos++;
        }
        boolean isDecimal = false;
        while (pos < text.length()) {
            char c = text.charAt(pos);
            if (c >= '0' && c <= '9') {
                pos++;
            } else if (c == '.' || c == 'e' || c == 'E' || c == '+' || c == '-') {
                isDecimal = true;
                pos++;
            } else {
                break;
            }
        }
        String number = text.substring(start, pos);
        try {
            if (!isDecimal) {
                return Long.parseLong(number);
            }
            return Double.parseDouble(number);
        } catch (NumberFormatException ex) {
            // Very large whole numbers don't fit in a long; fall back to double.
            try {
                return Double.parseDouble(number);
            } catch (NumberFormatException again) {
                throw error("Bad number '" + number + "'");
            }
        }
    }

    /** Called when an object or array starts; refuses nesting deeper than MAX_DEPTH. */
    private void enter() {
        depth++;
        if (depth > MAX_DEPTH) {
            throw error("Too deeply nested (more than " + MAX_DEPTH + " levels)");
        }
    }

    private void expectWord(String word) {
        if (!text.startsWith(word, pos)) {
            throw error("Expected '" + word + "'");
        }
        pos += word.length();
    }

    private char peek() {
        if (pos >= text.length()) {
            throw error("Unexpected end of JSON");
        }
        return text.charAt(pos);
    }

    private void skipWhitespace() {
        while (pos < text.length() && Character.isWhitespace(text.charAt(pos))) {
            pos++;
        }
    }

    private IllegalArgumentException error(String message) {
        return new IllegalArgumentException(message + " (at character " + pos + ")");
    }

    // ------------------------------------------------------------------ writing

    /** Turns a Java value (Map, List, String, Number, Boolean, Instant or null) into JSON text. */
    public static String write(Object value) {
        StringBuilder sb = new StringBuilder();
        writeValue(sb, value, -1, 0);
        return sb.toString();
    }

    /** Same as {@link #write(Object)} but indented with two spaces, for files people may open. */
    public static String writePretty(Object value) {
        StringBuilder sb = new StringBuilder();
        writeValue(sb, value, 2, 0);
        return sb.toString();
    }

    private static void writeValue(StringBuilder sb, Object value, int indent, int depth) {
        if (value == null) {
            sb.append("null");
        } else if (value instanceof String) {
            writeString(sb, (String) value);
        } else if (value instanceof Boolean) {
            sb.append(value.toString());
        } else if (value instanceof Double || value instanceof Float) {
            double d = ((Number) value).doubleValue();
            if (Double.isNaN(d) || Double.isInfinite(d)) {
                sb.append("null"); // JSON has no NaN/Infinity
            } else if (d == Math.rint(d) && Math.abs(d) < 1e15) {
                sb.append((long) d);
            } else {
                sb.append(d);
            }
        } else if (value instanceof Number) {
            sb.append(value.toString());
        } else if (value instanceof Instant) {
            // Whole seconds, like "2026-11-26T14:03:00Z" (easier to read, and every browser parses it).
            writeString(sb, ((Instant) value).truncatedTo(ChronoUnit.SECONDS).toString());
        } else if (value instanceof Map) {
            Map<?, ?> map = (Map<?, ?>) value;
            if (map.isEmpty()) {
                sb.append("{}");
                return;
            }
            sb.append('{');
            boolean first = true;
            for (Map.Entry<?, ?> entry : map.entrySet()) {
                if (!first) {
                    sb.append(',');
                }
                first = false;
                newline(sb, indent, depth + 1);
                writeString(sb, String.valueOf(entry.getKey()));
                sb.append(indent >= 0 ? ": " : ":");
                writeValue(sb, entry.getValue(), indent, depth + 1);
            }
            newline(sb, indent, depth);
            sb.append('}');
        } else if (value instanceof List) {
            List<?> list = (List<?>) value;
            if (list.isEmpty()) {
                sb.append("[]");
                return;
            }
            sb.append('[');
            for (int i = 0; i < list.size(); i++) {
                if (i > 0) {
                    sb.append(',');
                }
                newline(sb, indent, depth + 1);
                writeValue(sb, list.get(i), indent, depth + 1);
            }
            newline(sb, indent, depth);
            sb.append(']');
        } else {
            // Anything else (an enum, say) is written as its text.
            writeString(sb, value.toString());
        }
    }

    private static void newline(StringBuilder sb, int indent, int depth) {
        if (indent < 0) {
            return;
        }
        sb.append('\n');
        for (int i = 0; i < indent * depth; i++) {
            sb.append(' ');
        }
    }

    private static void writeString(StringBuilder sb, String s) {
        sb.append('"');
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"': sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                case '\b': sb.append("\\b"); break;
                case '\f': sb.append("\\f"); break;
                default:
                    // Control characters and the two JavaScript line separators must be escaped.
                    if (c < 0x20 || c == (char) 0x2028 || c == (char) 0x2029) {
                        sb.append(String.format("\\u%04x", (int) c));
                    } else {
                        sb.append(c);
                    }
            }
        }
        sb.append('"');
    }

    // ------------------------------------------------------------------ reading helpers

    /** Casts a parsed value to a JSON object, or returns null if it isn't one. */
    @SuppressWarnings("unchecked")
    public static Map<String, Object> asObject(Object value) {
        if (value instanceof Map) {
            return (Map<String, Object>) value;
        }
        return null;
    }

    /** Casts a parsed value to a JSON array, or returns an empty list if it isn't one. */
    @SuppressWarnings("unchecked")
    public static List<Object> asList(Object value) {
        if (value instanceof List) {
            return (List<Object>) value;
        }
        return new ArrayList<>();
    }

    /** Reads a string field; numbers/booleans are converted to text; missing → fallback. */
    public static String getString(Map<String, Object> map, String key, String fallback) {
        if (map == null) {
            return fallback;
        }
        Object value = map.get(key);
        if (value == null) {
            return fallback;
        }
        if (value instanceof Long || value instanceof Double || value instanceof Boolean) {
            return Json.write(value);
        }
        if (value instanceof String) {
            return (String) value;
        }
        return fallback;
    }

    /**
     * Reads a text field from a request body, strictly: missing or null → fallback, but a value
     * of the wrong type (a number, a list, ...) is an error instead of being quietly ignored.
     *
     * @throws InvalidInputException if the field is present but isn't a string
     */
    public static String requireString(Map<String, Object> map, String key, String fallback) throws InvalidInputException {
        Object value = map == null ? null : map.get(key);
        if (value == null) {
            return fallback;
        }
        if (!(value instanceof String)) {
            throw new InvalidInputException("\"" + key + "\" must be text.", "Send it as a string, e.g. \"" + key + "\": \"...\".");
        }
        return (String) value;
    }

    /**
     * Reads a list of strings from a request body, strictly: missing or null → empty list, but
     * anything else that isn't a list of strings is an error.
     *
     * @throws InvalidInputException if the field isn't an array of strings
     */
    public static ArrayList<String> requireStringList(Map<String, Object> map, String key) throws InvalidInputException {
        ArrayList<String> result = new ArrayList<>();
        Object value = map == null ? null : map.get(key);
        if (value == null) {
            return result;
        }
        if (!(value instanceof List)) {
            throw new InvalidInputException("\"" + key + "\" must be a list.", "Send it like \"" + key + "\": [\"java\", \"testing\"].");
        }
        for (Object item : (List<?>) value) {
            if (!(item instanceof String)) {
                throw new InvalidInputException("Every item in \"" + key + "\" must be text.", "Send it like [\"java\", \"testing\"].");
            }
            result.add((String) item);
        }
        return result;
    }

    /** Reads a whole-number field; missing or not a number → fallback. */
    public static int getInt(Map<String, Object> map, String key, int fallback) {
        if (map == null) {
            return fallback;
        }
        Object value = map.get(key);
        if (value instanceof Number) {
            return (int) Math.max(Integer.MIN_VALUE, Math.min(Integer.MAX_VALUE, ((Number) value).longValue()));
        }
        return fallback;
    }

    /** Reads a long field (used for Unix timestamps); missing → fallback. */
    public static long getLong(Map<String, Object> map, String key, long fallback) {
        if (map == null) {
            return fallback;
        }
        Object value = map.get(key);
        if (value instanceof Number) {
            return ((Number) value).longValue();
        }
        return fallback;
    }

    /** Reads a boolean field; missing → fallback. */
    public static boolean getBoolean(Map<String, Object> map, String key, boolean fallback) {
        if (map == null) {
            return fallback;
        }
        Object value = map.get(key);
        if (value instanceof Boolean) {
            return (Boolean) value;
        }
        return fallback;
    }

    /** Reads an array of strings, skipping anything that isn't a string. */
    public static ArrayList<String> getStringList(Map<String, Object> map, String key) {
        ArrayList<String> result = new ArrayList<>();
        if (map == null) {
            return result;
        }
        for (Object item : asList(map.get(key))) {
            if (item instanceof String) {
                result.add((String) item);
            }
        }
        return result;
    }

    /** Reads an ISO-8601 time like "2026-11-26T14:03:00Z"; missing or malformed → null. */
    public static Instant getInstant(Map<String, Object> map, String key) {
        String value = getString(map, key, null);
        if (value == null || value.isBlank()) {
            return null;
        }
        try {
            return Instant.parse(value);
        } catch (java.time.format.DateTimeParseException ex) {
            try {
                // Some APIs send "+00:00" offsets instead of "Z".
                return java.time.OffsetDateTime.parse(value).toInstant();
            } catch (java.time.format.DateTimeParseException again) {
                return null;
            }
        }
    }
}
