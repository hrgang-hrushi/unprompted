package com.unprompted.service;

import com.unprompted.exception.UnpromptedException;
import com.unprompted.model.Resource;
import com.unprompted.util.SafeFetcher;
import com.unprompted.util.Text;

import java.net.URI;
import java.net.URISyntaxException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Finds a cover picture and a short description for a news story by reading the
 * {@code <meta property="og:image">} / {@code og:description} tags at the top of its page —
 * the same tags that make link previews appear in chat apps.
 *
 * <ul>
 *   <li>Only the first 200 KB of each page is downloaded (the meta tags are in the head).</li>
 *   <li>The same safety rules as Distill apply (no localhost/private IPs, at most 3 redirects),
 *       with a 4 second timeout.</li>
 *   <li>Answers are cached for 60 minutes, including "nothing found", so each page is read once.</li>
 *   <li>Pages are read in parallel. {@link #enrich} waits at most a fixed budget; pages that are
 *       still loading keep going in the background and fill the cache for the next request.</li>
 *   <li>Any failure simply means "no picture" — it is never shown to the user as an error.</li>
 * </ul>
 */
public class PageMetaService {

    private static final int MAX_BYTES = 200 * 1024;
    private static final Duration TIMEOUT = Duration.ofSeconds(4);
    private static final long CACHE_MILLIS = 60 * 60 * 1000L;
    private static final int SUMMARY_LENGTH = 220;

    /** A &lt;meta ...&gt; tag (bounded, so a broken page can't make the search run away). */
    private static final Pattern META_TAG = Pattern.compile("(?is)<meta\\b[^>]{0,2000}>");
    /** One attribute: name="value", name='value' or name=value. Groups 3/4/5 hold the value. */
    private static final Pattern ATTRIBUTE = Pattern.compile("([a-zA-Z_:][-a-zA-Z0-9_:.]*)\\s*=\\s*(\"([^\"]*)\"|'([^']*)'|([^\\s\"'>]+))");

    /** What we learned about one page. Any field may be null. */
    public static class PageMeta {
        private final String image;
        private final String description;
        private final String siteName;

        public PageMeta(String image, String description, String siteName) {
            this.image = image;
            this.description = description;
            this.siteName = siteName;
        }

        /** The "we found nothing" answer, used for every failure. */
        public static PageMeta empty() {
            return new PageMeta(null, null, null);
        }

        public String getImage() {
            return image;
        }

        public String getDescription() {
            return description;
        }

        public String getSiteName() {
            return siteName;
        }
    }

    /** A cached answer and when we got it. */
    private static class CacheEntry {
        final PageMeta meta;
        final long atMillis;

        CacheEntry(PageMeta meta, long atMillis) {
            this.meta = meta;
            this.atMillis = atMillis;
        }
    }

    // CONCEPT: Collections — a HashMap from page URL to what we found there, and another one for
    // pages that are being downloaded right now (so two requests never fetch the same page twice).
    private final HashMap<String, CacheEntry> cache = new HashMap<>();
    private final HashMap<String, Future<PageMeta>> inFlight = new HashMap<>();

    private final ExecutorService pool = Executors.newFixedThreadPool(6, runnable -> {
        Thread thread = new Thread(runnable, "page-meta");
        thread.setDaemon(true); // never keeps the program running on its own
        return thread;
    });

    /**
     * Adds missing pictures and summaries to the items. A lookup is started for every item
     * that needs one, but we only <i>wait</i> for the first {@code waitFor} items, and never
     * longer than {@code budgetMillis} in total. Items further down get whatever is already in
     * the cache; their downloads continue in the background, so the next request has them.
     */
    public void enrich(List<? extends Resource> items, int waitFor, long budgetMillis) {
        ArrayList<Resource> waiting = new ArrayList<>();
        ArrayList<Future<PageMeta>> futures = new ArrayList<>();
        for (Resource item : items) {
            if (item.getImage() == null || Text.isBlank(item.getSummary())) {
                waiting.add(item);
                futures.add(lookupAsync(item.getUrl()));
            }
        }
        long deadline = System.currentTimeMillis() + budgetMillis;
        for (int i = 0; i < waiting.size(); i++) {
            Resource item = waiting.get(i);
            Future<PageMeta> future = futures.get(i);
            boolean worthWaiting = items.indexOf(item) < waitFor;
            if (!worthWaiting && !future.isDone()) {
                continue; // lower down the list: don't wait, it will be ready next time
            }
            try {
                long left = Math.max(1, deadline - System.currentTimeMillis());
                apply(item, future.get(left, TimeUnit.MILLISECONDS));
            } catch (TimeoutException ex) {
                // Not ready in time: show the story without a picture now; the next request will have it.
            } catch (ExecutionException ex) {
                // lookup() never throws, but if something odd happens we still just skip the picture.
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                return;
            }
        }
    }

    /** Copies the picture (and, if the item has none, the description) onto the item. */
    private static void apply(Resource item, PageMeta meta) {
        if (item.getImage() == null && meta.getImage() != null) {
            item.setImage(meta.getImage());
        }
        if (Text.isBlank(item.getSummary()) && meta.getDescription() != null) {
            item.setSummary(meta.getDescription());
        }
    }

    /** Starts (or reuses) a lookup for one page and returns its future answer. */
    private synchronized Future<PageMeta> lookupAsync(String url) {
        CacheEntry cached = cache.get(url);
        if (cached != null && System.currentTimeMillis() - cached.atMillis < CACHE_MILLIS) {
            return CompletableFuture.completedFuture(cached.meta);
        }
        Future<PageMeta> running = inFlight.get(url);
        if (running != null) {
            return running;
        }
        Future<PageMeta> future = pool.submit(() -> {
            PageMeta meta = lookup(url);
            remember(url, meta);
            return meta;
        });
        inFlight.put(url, future);
        return future;
    }

    private synchronized void remember(String url, PageMeta meta) {
        if (cache.size() > 2000) {
            cache.clear(); // keep memory use small; it refills quickly
        }
        cache.put(url, new CacheEntry(meta, System.currentTimeMillis()));
        inFlight.remove(url);
    }

    /**
     * Downloads the top of one page and reads its meta tags. <b>Never throws</b>: every problem
     * (unsafe address, timeout, 404, a PDF instead of a page, broken HTML) gives an empty answer.
     */
    public PageMeta lookup(String url) {
        // CONCEPT: Exception Handling — a "nice to have" feature must never break the page:
        // we catch everything here and fall back to "no picture".
        try {
            URI uri = SafeFetcher.checkUrl(url);
            SafeFetcher.FetchedPage page = SafeFetcher.fetch(uri, TIMEOUT, MAX_BYTES);
            if (page.getStatus() >= 300 || !page.looksLikeHtml()) {
                return PageMeta.empty();
            }
            return parse(page.getText(), page.getUrl().toString());
        } catch (UnpromptedException ex) {
            return PageMeta.empty(); // unsafe URL, site down, too many redirects, ...
        } catch (RuntimeException ex) {
            System.err.println("[page-meta] Unexpected problem reading " + url + ": " + ex);
            return PageMeta.empty();
        }
    }

    /**
     * Reads og:image / twitter:image, og:description / description and og:site_name from HTML.
     * Relative image addresses are made absolute; tracking pixels and non-http(s) images are
     * dropped. Works on broken HTML too (it only looks for meta tags).
     */
    public static PageMeta parse(String html, String pageUrl) {
        HashMap<String, String> meta = new HashMap<>();
        Matcher tags = META_TAG.matcher(html.length() > MAX_BYTES ? html.substring(0, MAX_BYTES) : html);
        while (tags.find()) {
            HashMap<String, String> attributes = new HashMap<>();
            Matcher attribute = ATTRIBUTE.matcher(tags.group());
            while (attribute.find()) {
                String value = attribute.group(3) != null ? attribute.group(3)
                        : attribute.group(4) != null ? attribute.group(4) : attribute.group(5);
                attributes.putIfAbsent(attribute.group(1).toLowerCase(Locale.ROOT), value);
            }
            String key = attributes.containsKey("property") ? attributes.get("property") : attributes.get("name");
            String content = attributes.get("content");
            if (key != null && content != null && !content.isBlank()) {
                meta.putIfAbsent(key.toLowerCase(Locale.ROOT).trim(), Text.unescapeHtml(content.trim()));
            }
        }

        String image = null;
        String[] imageKeys = {"og:image", "og:image:secure_url", "og:image:url", "twitter:image", "twitter:image:src"};
        for (String key : imageKeys) {
            String candidate = resolve(pageUrl, meta.get(key));
            if (image == null && candidate != null && !looksLikeTrackingPixel(candidate, meta)) {
                image = candidate;
            }
        }

        String description = null;
        String[] descriptionKeys = {"og:description", "twitter:description", "description"};
        for (String key : descriptionKeys) {
            String text = Text.htmlToText(meta.get(key));
            if (description == null && !text.isEmpty()) {
                description = Text.truncate(text, SUMMARY_LENGTH);
            }
        }

        String siteName = meta.get("og:site_name");
        return new PageMeta(image, description, Text.isBlank(siteName) ? null : Text.collapseWhitespace(siteName));
    }

    /** Makes "/img/cover.png" absolute using the page address; returns null unless it ends up http(s). */
    private static String resolve(String pageUrl, String imageUrl) {
        if (Text.isBlank(imageUrl)) {
            return null;
        }
        try {
            String absolute = new URI(pageUrl).resolve(new URI(imageUrl.trim().replace(" ", "%20"))).toString();
            return Text.isHttpUrl(absolute) ? absolute : null;
        } catch (URISyntaxException | IllegalArgumentException ex) {
            return null; // a broken image address: no picture
        }
    }

    /** Tiny 1×1 images used to count visitors aren't real pictures. */
    private static boolean looksLikeTrackingPixel(String imageUrl, HashMap<String, String> meta) {
        String lower = imageUrl.toLowerCase(Locale.ROOT);
        String[] hints = {"pixel", "spacer", "1x1", "blank.gif", "tracking", "beacon"};
        for (String hint : hints) {
            if (lower.contains(hint)) {
                return true;
            }
        }
        return "1".equals(meta.get("og:image:width")) || "1".equals(meta.get("og:image:height"));
    }
}
