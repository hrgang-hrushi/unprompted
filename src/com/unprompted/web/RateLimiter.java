package com.unprompted.web;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.LongSupplier;

/**
 * A "token bucket" rate limiter, one bucket per key (here: per visitor IP address).
 *
 * <p>Picture a bucket that holds up to {@code capacity} tokens. Every request takes one token
 * out. Tokens drip back in at a steady speed ({@code perMinute / 60} per second). When the
 * bucket is empty the request is refused until a new token has dripped in. This allows a short
 * burst, but no more than {@code perMinute} requests per minute on average.</p>
 *
 * <p>The map of buckets is bounded (it forgets the least recently used key), so a flood of
 * different addresses can't use up all the memory.</p>
 */
public class RateLimiter {

    /** One bucket: how many tokens it holds right now, and when we last looked. */
    private static class Bucket {
        double tokens;
        long lastMillis;

        Bucket(double tokens, long lastMillis) {
            this.tokens = tokens;
            this.lastMillis = lastMillis;
        }
    }

    private final int capacity;
    private final double tokensPerMilli;
    private final LongSupplier clock;

    // CONCEPT: Collections — the same LRU trick as SessionStore: an access-ordered LinkedHashMap that
    // removes its oldest entry once it has more than maxKeys entries.
    private final LinkedHashMap<String, Bucket> buckets;

    public RateLimiter(int perMinute, int maxKeys, LongSupplier clock) {
        this.capacity = perMinute;
        this.tokensPerMilli = perMinute / 60000.0;
        this.clock = clock;
        this.buckets = new LinkedHashMap<>(16, 0.75f, true) {
            private static final long serialVersionUID = 1L;

            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Bucket> eldest) {
                return size() > maxKeys;
            }
        };
    }

    /**
     * Tries to take one token for this key.
     *
     * @return 0 when the request may go ahead, otherwise the number of seconds to wait for the next token
     */
    public synchronized int tryAcquire(String key) {
        long now = clock.getAsLong();
        Bucket bucket = buckets.get(key);
        if (bucket == null) {
            bucket = new Bucket(capacity, now); // a new visitor starts with a full bucket
            buckets.put(key, bucket);
        }
        // Refill for the time that passed since the last look, but never above the capacity.
        bucket.tokens = Math.min(capacity, bucket.tokens + (now - bucket.lastMillis) * tokensPerMilli);
        bucket.lastMillis = now;
        if (bucket.tokens >= 1) {
            bucket.tokens -= 1;
            return 0;
        }
        return (int) Math.ceil((1 - bucket.tokens) / tokensPerMilli / 1000.0);
    }

    /** How many different keys are being tracked right now. */
    public synchronized int size() {
        return buckets.size();
    }
}
