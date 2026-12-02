package com.unprompted.service;

import com.unprompted.util.JsonStore;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.LongSupplier;

/**
 * Finds the {@link VisitorState} that belongs to a request.
 *
 * <ul>
 *   <li><b>Local mode</b> (the default, your own computer): one VisitorState for everybody,
 *       stored in data/. Cookies are not used at all.</li>
 *   <li><b>Public mode</b> ({@code PUBLIC_MODE=true}): every browser gets a random id in the
 *       cookie {@code up_sid}. The id maps to its own in-memory VisitorState. Nobody can see
 *       anybody else's library or posts, and nothing is written to disk.</li>
 * </ul>
 *
 * <p>A public server must not grow without limit, so it keeps at most {@link #MAX_VISITORS}
 * visitors and forgets anybody idle for 24 hours.</p>
 */
public class SessionStore {

    public static final int MAX_VISITORS = 500;
    public static final long IDLE_TTL_MILLIS = 24L * 60 * 60 * 1000;

    private final boolean publicMode;
    private final VisitorState single;           // local mode: the one and only visitor
    private final JsonStore memoryStore;         // public mode: the seed source (never written to)
    private final int maxVisitors;
    private final long idleTtlMillis;
    private final LongSupplier clock;            // System.currentTimeMillis in production, fake in tests
    private final VisitorState anonymous;        // public mode: read-only view for visitors who haven't written anything yet
    private final byte[] secret = new byte[32];  // signs cookies, so nobody can invent a session id
    private final SecureRandom random = new SecureRandom();

    // CONCEPT: Collections — a LinkedHashMap in "access order" is an LRU cache: every get() moves the
    // entry to the back, so the FIRST entry is always the visitor who was used longest ago.
    private final LinkedHashMap<String, VisitorState> visitors = new LinkedHashMap<>(16, 0.75f, true);

    private SessionStore(boolean publicMode, VisitorState single, JsonStore memoryStore, int maxVisitors,
                         long idleTtlMillis, LongSupplier clock) throws IOException {
        this.publicMode = publicMode;
        this.single = single;
        this.memoryStore = memoryStore;
        this.maxVisitors = maxVisitors;
        this.idleTtlMillis = idleTtlMillis;
        this.clock = clock;
        random.nextBytes(secret);
        this.anonymous = publicMode ? VisitorState.forPublicDemo(memoryStore) : null;
    }

    /** Local mode: everybody is the same visitor. */
    public static SessionStore local(VisitorState single) {
        try {
            return new SessionStore(false, single, null, 1, Long.MAX_VALUE, System::currentTimeMillis);
        } catch (IOException ex) {
            throw new IllegalStateException(ex); // cannot happen: local mode reads nothing here
        }
    }

    /** Public mode with the default limits (500 visitors, 24 hours idle). */
    public static SessionStore publicDemo(JsonStore memoryStore) throws IOException {
        return publicDemo(memoryStore, MAX_VISITORS, IDLE_TTL_MILLIS, System::currentTimeMillis);
    }

    /** Public mode with custom limits (the tests use small numbers and a fake clock). */
    public static SessionStore publicDemo(JsonStore memoryStore, int maxVisitors, long idleTtlMillis, LongSupplier clock)
            throws IOException {
        return new SessionStore(true, null, memoryStore, maxVisitors, idleTtlMillis, clock);
    }

    public boolean isPublicMode() {
        return publicMode;
    }

    /** The visitor for READING: their own state if they have one, else a shared empty one. Never stores anything. */
    public VisitorState peek(String sessionId) {
        if (!publicMode) {
            return single;
        }
        synchronized (visitors) {
            VisitorState state = sessionId == null ? null : visitors.get(sessionId); // get() also marks it "recently used"
            if (state == null) {
                return anonymous;
            }
            if (clock.getAsLong() - state.getLastSeenMillis() > idleTtlMillis) {
                visitors.remove(sessionId); // idle for too long: forget them
                return anonymous;
            }
            state.setLastSeenMillis(clock.getAsLong());
            return state;
        }
    }

    /** The visitor for WRITING: created on the first write. May push out the least recently used visitor. */
    public VisitorState getOrCreate(String sessionId) throws IOException {
        if (!publicMode) {
            return single;
        }
        if (sessionId == null) {
            throw new IllegalArgumentException("a public-mode write needs a session id");
        }
        synchronized (visitors) {
            long now = clock.getAsLong();
            VisitorState state = visitors.get(sessionId);
            if (state != null && now - state.getLastSeenMillis() <= idleTtlMillis) {
                state.setLastSeenMillis(now);
                return state;
            }
            visitors.remove(sessionId);
            dropExpired(now);
            state = VisitorState.forPublicDemo(memoryStore);
            state.setLastSeenMillis(now);
            visitors.put(sessionId, state);
            // LRU: over the limit → remove the entry that was used longest ago (the first one).
            while (visitors.size() > maxVisitors) {
                Iterator<String> oldest = visitors.keySet().iterator();
                oldest.next();
                oldest.remove();
            }
            return state;
        }
    }

    /** Removes idle visitors from the front of the map (the oldest ones) until one is still fresh. */
    private void dropExpired(long now) {
        Iterator<Map.Entry<String, VisitorState>> it = visitors.entrySet().iterator();
        while (it.hasNext()) {
            if (now - it.next().getValue().getLastSeenMillis() > idleTtlMillis) {
                it.remove();
            } else {
                break; // everything after this one was used even more recently
            }
        }
    }

    public int visitorCount() {
        synchronized (visitors) {
            return visitors.size();
        }
    }

    // ------------------------------------------------------------------ cookie values

    /** A fresh cookie value: 128 random bits as hex, a dot, and a signature only this server can make. */
    public String newCookieValue() {
        byte[] id = new byte[16];
        random.nextBytes(id);
        StringBuilder hex = new StringBuilder();
        for (byte b : id) {
            hex.append(String.format("%02x", b));
        }
        return hex + "." + sign(hex.toString());
    }

    /** The session id inside a cookie value, or null if the value is missing, malformed or not signed by us. */
    public String idFromCookieValue(String value) {
        if (value == null) {
            return null;
        }
        int dot = value.indexOf('.');
        if (dot != 32 || value.length() > 100) {
            return null;
        }
        String id = value.substring(0, dot);
        for (int i = 0; i < id.length(); i++) {
            if (Character.digit(id.charAt(i), 16) < 0) {
                return null;
            }
        }
        byte[] given = value.substring(dot + 1).getBytes(StandardCharsets.UTF_8);
        byte[] expected = sign(id).getBytes(StandardCharsets.UTF_8);
        return MessageDigest.isEqual(given, expected) ? id : null; // constant-time comparison
    }

    private String sign(String id) {
        try {
            javax.crypto.Mac mac = javax.crypto.Mac.getInstance("HmacSHA256");
            mac.init(new javax.crypto.spec.SecretKeySpec(secret, "HmacSHA256"));
            byte[] full = mac.doFinal(id.getBytes(StandardCharsets.UTF_8));
            return Base64.getUrlEncoder().withoutPadding().encodeToString(java.util.Arrays.copyOf(full, 16));
        } catch (GeneralSecurityException ex) {
            throw new IllegalStateException(ex); // HmacSHA256 exists in every Java
        }
    }
}
