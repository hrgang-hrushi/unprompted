package com.unprompted;

import com.unprompted.service.DistillService;
import com.unprompted.service.HealthService;
import com.unprompted.service.NewsService;
import com.unprompted.service.PageMetaService;
import com.unprompted.service.SearchService;
import com.unprompted.service.SessionStore;
import com.unprompted.service.VisitorState;
import com.unprompted.source.ContentSource;
import com.unprompted.source.DevToSource;
import com.unprompted.source.DocsSource;
import com.unprompted.source.GitHubSource;
import com.unprompted.source.HackerNewsSource;
import com.unprompted.source.StackOverflowSource;
import com.unprompted.util.JsonStore;
import com.unprompted.web.CommunityHandler;
import com.unprompted.web.DistillHandler;
import com.unprompted.web.HealthHandler;
import com.unprompted.web.LibraryHandler;
import com.unprompted.web.NewsHandler;
import com.unprompted.web.PublicGuard;
import com.unprompted.web.ProfileHandler;
import com.unprompted.web.SearchHandler;
import com.unprompted.web.WebServer;

import java.io.IOException;
import java.net.BindException;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.net.URI;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;

/**
 * Unprompted — "The human layer for AI-built projects."
 *
 * <p>Starting point of the program: creates every object the app needs (sources, services,
 * handlers), connects them, starts the web server and opens the browser.</p>
 *
 * <p>Run it with {@code ./run.sh} (or {@code run.bat} on Windows). Set the {@code PORT}
 * environment variable to use a port other than 8080.</p>
 */
public class App {

    public static final String VERSION = "1.0.0";

    public static void main(String[] args) {
        Path home = Paths.get(System.getProperty("unprompted.home", ".")).toAbsolutePath().normalize();
        int port = readPort();

        // PUBLIC_MODE=true is only set by the public demo (see DEPLOY.md). On your own computer it is
        // off, and the app behaves exactly as before: one user, saved in data/, reachable from localhost only.
        boolean publicMode = isPublicMode();

        // CONCEPT: Classes & Objects — the program is a set of objects, each with one job,
        // that are created here and handed to each other.
        JsonStore store = publicMode
                ? JsonStore.inMemory(home.resolve("seed")) // public demo: never writes a file
                : new JsonStore(home.resolve("data"), home.resolve("seed"));
        HealthService health = new HealthService();

        HackerNewsSource hackerNews = new HackerNewsSource();
        DevToSource devTo = new DevToSource();
        // CONCEPT: Polymorphism — five different classes stored in one list of the interface type.
        ArrayList<ContentSource> sources = new ArrayList<>();
        sources.add(hackerNews);
        sources.add(devTo);
        sources.add(new GitHubSource());
        sources.add(new StackOverflowSource());
        sources.add(new DocsSource());

        // The visitor's own data (profile, library, community view) lives in a SessionStore:
        // one shared VisitorState locally, one per browser in the public demo.
        SessionStore sessions;
        // CONCEPT: Exception Handling — a friendly message instead of a crash if data/ can't be read.
        try {
            sessions = publicMode ? SessionStore.publicDemo(store) : SessionStore.local(new VisitorState(store));
        } catch (IOException ex) {
            System.err.println("Couldn't read the data folder (" + store.getDataDir() + "): " + ex.getMessage());
            System.err.println("Check that the folder exists and you have permission to write to it.");
            System.exit(1);
            return;
        }

        PageMetaService pageMeta = new PageMetaService(); // shared: one cache of cover pictures
        NewsService news = new NewsService(hackerNews, devTo, store, health, pageMeta);
        SearchService search = new SearchService(sources, store, health, sessions.peek(null).library(), pageMeta);
        DistillService distill = new DistillService();

        WebServer server = new WebServer(home.resolve("web"));
        server.setSessionStore(sessions);
        if (publicMode) {
            server.setPublicGuard(new PublicGuard(sessions, home.resolve("web")));
        }
        registerRoutes(server, news, search, distill, health, publicMode ? 4 : 0, publicMode);

        try {
            if (publicMode) {
                server.start(readBindAddress("0.0.0.0"), port); // inside the container; only the Worker can reach it
            } else {
                server.start(readBindAddress(null), port);
            }
        } catch (BindException ex) {
            System.err.println("Port " + port + " is already in use (is Unprompted already running?).");
            System.err.println("Close the other program, or pick another port:  PORT=8081 ./run.sh");
            System.exit(1);
        } catch (IOException ex) {
            System.err.println("The web server couldn't start: " + ex.getMessage());
            System.exit(1);
        }

        String url = "http://localhost:" + port;
        System.out.println();
        System.out.println("  Unprompted " + VERSION + " - the human layer for AI-built projects");
        System.out.println("  Running at " + url + (publicMode ? "  (PUBLIC_MODE: per-visitor, in-memory data)" : ""));
        System.out.println("  Press Ctrl+C to stop.");
        System.out.println();
        if (!publicMode) {
            openBrowser(url);
        }
        warmUpNews(news);
    }

    /**
     * Loads the default news feed once in the background, so the sources and the cover-picture
     * cache are ready before the user opens the page. Failures are only logged.
     */
    private static void warmUpNews(NewsService news) {
        // CONCEPT: Threads — a daemon thread runs alongside the server and never keeps the
        // program alive by itself, so startup isn't delayed and Ctrl+C still exits at once.
        Thread warmUp = new Thread(() -> {
            try {
                news.getNews("all", 30, false);
            } catch (Exception ex) {
                System.err.println("[news] Warm-up skipped: " + ex.getMessage());
            }
        }, "news-warm-up");
        warmUp.setDaemon(true);
        warmUp.start();
    }

    private static void registerRoutes(WebServer server, NewsService news, SearchService search, DistillService distill,
                                       HealthService health, int maxConcurrentDistills, boolean publicMode) {
        HealthHandler healthHandler = new HealthHandler(health, publicMode);
        NewsHandler newsHandler = new NewsHandler(news);
        SearchHandler searchHandler = new SearchHandler(search);
        DistillHandler distillHandler = new DistillHandler(distill, maxConcurrentDistills);
        LibraryHandler libraryHandler = new LibraryHandler();
        CommunityHandler communityHandler = new CommunityHandler();
        ProfileHandler profileHandler = new ProfileHandler();

        server.route("GET", "/api/health", healthHandler::get);
        server.route("GET", "/api/news", newsHandler::list);
        server.route("GET", "/api/search", searchHandler::search);
        server.route("GET", "/api/search/suggest", searchHandler::suggest);
        server.route("POST", "/api/distill", distillHandler::distill);
        server.route("GET", "/api/library", libraryHandler::list);
        server.route("POST", "/api/library", libraryHandler::add);
        server.route("PATCH", "/api/library/{id}", libraryHandler::update);
        server.route("DELETE", "/api/library/{id}", libraryHandler::delete);
        server.route("GET", "/api/community", communityHandler::list);
        server.route("POST", "/api/community", communityHandler::create);
        server.route("POST", "/api/community/{id}/vote", communityHandler::vote);
        server.route("GET", "/api/me", profileHandler::get);
        server.route("PUT", "/api/me", profileHandler::update);
    }

    /** True when the PUBLIC_MODE environment variable is "true" (or "1"). Anything else, or nothing, means false. */
    static boolean isPublicMode() {
        String value = System.getenv("PUBLIC_MODE");
        return value != null && (value.trim().equalsIgnoreCase("true") || value.trim().equals("1"));
    }

    /**
     * The address to listen on: BIND_ADDRESS if it is set, otherwise the fallback.
     * With no fallback (null) the answer is the loopback address, so only this computer can connect.
     */
    private static InetAddress readBindAddress(String fallback) {
        String value = System.getenv("BIND_ADDRESS");
        String wanted = value == null || value.isBlank() ? fallback : value.trim();
        try {
            return wanted == null ? InetAddress.getLoopbackAddress() : InetAddress.getByName(wanted);
        } catch (UnknownHostException ex) {
            System.err.println("BIND_ADDRESS=\"" + wanted + "\" isn't a valid address; using the loopback address.");
            return InetAddress.getLoopbackAddress();
        }
    }

    /** Reads the PORT environment variable; 8080 if it is missing or not a valid number. */
    private static int readPort() {
        String value = System.getenv("PORT");
        if (value == null || value.isBlank()) {
            return 8080;
        }
        try {
            int port = Integer.parseInt(value.trim());
            if (port < 1 || port > 65535) {
                throw new NumberFormatException("out of range");
            }
            return port;
        } catch (NumberFormatException ex) {
            System.err.println("PORT=\"" + value + "\" isn't a valid port number; using 8080.");
            return 8080;
        }
    }

    /** Tries to open the app in the default browser. Never fatal: the URL is printed anyway. */
    private static void openBrowser(String url) {
        if (System.getenv("UNPROMPTED_NO_BROWSER") != null || java.awt.GraphicsEnvironment.isHeadless()) {
            return;
        }
        try {
            if (java.awt.Desktop.isDesktopSupported()
                    && java.awt.Desktop.getDesktop().isSupported(java.awt.Desktop.Action.BROWSE)) {
                java.awt.Desktop.getDesktop().browse(new URI(url));
            }
        } catch (Exception ex) {
            // No browser available (e.g. on a server) — the printed URL is enough.
        }
    }
}
