import com.unprompted.exception.ContentExtractionException;
import com.unprompted.exception.DuplicateResourceException;
import com.unprompted.exception.InvalidInputException;
import com.unprompted.exception.UnpromptedException;
import com.unprompted.model.Discussion;
import com.unprompted.model.Documentation;
import com.unprompted.model.NewsArticle;
import com.unprompted.model.Repository;
import com.unprompted.model.Resource;
import com.unprompted.model.Tutorial;
import com.unprompted.model.User;
import com.unprompted.service.CommunityService;
import com.unprompted.service.DistillService;
import com.unprompted.service.HealthService;
import com.unprompted.service.LibraryService;
import com.unprompted.service.PageMetaService;
import com.unprompted.service.SearchService;
import com.unprompted.service.UserService;
import com.unprompted.source.DevToSource;
import com.unprompted.util.Json;
import com.unprompted.util.JsonStore;
import com.unprompted.util.Text;
import com.unprompted.service.SessionStore;
import com.unprompted.service.VisitorState;
import com.unprompted.util.SafeFetcher;
import com.unprompted.web.ApiResponse;
import com.unprompted.web.CommunityHandler;
import com.unprompted.web.DistillHandler;
import com.unprompted.web.HealthHandler;
import com.unprompted.web.LibraryHandler;
import com.unprompted.web.ProfileHandler;
import com.unprompted.web.PublicGuard;
import com.unprompted.web.RateLimiter;
import com.unprompted.web.SecurityHeaders;
import com.unprompted.web.WebServer;

import java.net.CookieManager;
import java.net.CookiePolicy;
import java.net.InetAddress;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

/**
 * A tiny test runner (no JUnit needed). Run it with {@code ./run.sh test}.
 * Each check prints PASS or FAIL; the program exits with code 1 if anything failed.
 */
public class TestRunner {

    private static int passed = 0;
    private static int failed = 0;

    public static void main(String[] args) throws Exception {
        System.out.println("Unprompted tests\n");
        jsonRoundTrip();
        jsonErrors();
        polymorphicJson();
        dedupeAndRanking();
        distillExtraction();
        urlSafety();
        libraryDuplicates();
        userValidation();
        textHelpers();
        serverChecks();
        publicModeChecks();
        ssrfChecks();
        pageMetaChecks();

        System.out.println();
        System.out.println(passed + " passed, " + failed + " failed");
        if (failed > 0) {
            System.exit(1);
        }
    }

    private static void check(String name, boolean condition) {
        if (condition) {
            passed++;
            System.out.println("  PASS  " + name);
        } else {
            failed++;
            System.out.println("  FAIL  " + name);
        }
    }

    // ------------------------------------------------------------------ Json

    private static void jsonRoundTrip() {
        String text = "{\"name\":\"Maya \\\"MC\\\" Chen\",\"emoji\":\"\\ud83d\\ude80 caf\\u00e9\",\"n\":42,\"pi\":3.5,"
                + "\"ok\":true,\"none\":null,\"list\":[1,[2,{\"deep\":\"x\\ny\"}]],\"empty\":{}}";
        Map<String, Object> parsed = Json.asObject(Json.parse(text));
        check("Json parses escaped quotes", "Maya \"MC\" Chen".equals(parsed.get("name")));
        check("Json parses \\u escapes incl. emoji surrogate pairs", "🚀 café".equals(parsed.get("emoji")));
        check("Json numbers: whole -> Long, decimal -> Double",
                Long.valueOf(42).equals(parsed.get("n")) && Double.valueOf(3.5).equals(parsed.get("pi")));
        List<Object> nested = Json.asList(Json.asList(parsed.get("list")).get(1));
        check("Json parses nested arrays/objects", "x\ny".equals(Json.asObject(nested.get(1)).get("deep")));
        Object again = Json.parse(Json.write(parsed));
        check("Json write -> parse round-trip gives an equal structure", parsed.equals(again));
        check("Json writer escapes quotes, newlines and control characters",
                Json.write("a\"b\n\u0001").equals("\"a\\\"b\\n\\u0001\""));
    }

    private static void jsonErrors() {
        boolean threw = false;
        try {
            Json.parse("{\"a\": [1, 2,}");
        } catch (IllegalArgumentException ex) {
            threw = ex.getMessage().contains("at character");
        }
        check("Json rejects broken input with a position in the message", threw);

        StringBuilder deep = new StringBuilder();
        for (int i = 0; i < 5000; i++) {
            deep.append('[');
        }
        boolean tooDeep = false;
        try {
            Json.parse(deep.toString());
        } catch (IllegalArgumentException ex) {
            tooDeep = ex.getMessage().contains("nested");
        }
        check("Json rejects nesting deeper than " + Json.MAX_DEPTH + " levels (no StackOverflowError)", tooDeep);
        check("Json still accepts 100 levels of nesting", Json.parse("[".repeat(100) + "]".repeat(100)) != null);
    }

    // ------------------------------------------------------------------ polymorphism

    private static void polymorphicJson() throws InvalidInputException {
        ArrayList<Resource> all = sampleResources();
        ArrayList<String> types = new ArrayList<>();
        for (Resource r : all) {
            types.add(r.getType());
        }
        check("Five subclasses report five different types",
                types.equals(List.of("news", "tutorial", "documentation", "discussion", "repository")));
        Map<String, Object> repoMeta = Json.asObject(all.get(4).toJson().get("meta"));
        check("Repository meta has stars, language and forks",
                Long.valueOf(15234).equals(((Number) repoMeta.get("stars")).longValue())
                        && "TypeScript".equals(repoMeta.get("language")) && repoMeta.containsKey("forks"));

        // Write as JSON text, read back with Resource.fromJson: same class and meta.
        Map<String, Object> json = Json.asObject(Json.parse(Json.write(all.get(3).toJson())));
        Resource back = Resource.fromJson(json);
        check("Resource.fromJson rebuilds the right subclass (Discussion)",
                back instanceof Discussion && ((Discussion) back).getAnswerCount() == 4 && ((Discussion) back).isAnswered());
    }

    private static ArrayList<Resource> sampleResources() {
        Instant now = Instant.parse("2026-11-26T12:00:00Z");
        ArrayList<Resource> list = new ArrayList<>();
        list.add(new NewsArticle("n1", "Claude news", "https://www.anthropic.com/news/x", "Hacker News", "", "pg", now, new ArrayList<>(), 412, 120));
        list.add(new Tutorial("t1", "React hooks tutorial", "https://dev.to/a/react-hooks", "DEV Community", "Learn hooks", "amy", now, new ArrayList<>(), 50, 7, "Beginner"));
        list.add(new Documentation("d1", "React Reference: Hooks", "https://react.dev/reference/react/hooks", "Official Docs", "", "Meta", null, new ArrayList<>(), 0, "React", true));
        list.add(new Discussion("s1", "Why does useEffect run twice?", "https://stackoverflow.com/questions/1", "Stack Overflow", "", "bob", now, new ArrayList<>(), 30, 4, true));
        list.add(new Repository("g1", "streamich/react-use", "https://github.com/streamich/react-use", "GitHub", "React hooks collection", "streamich", now, new ArrayList<>(), 15234, "TypeScript", 812));
        return list;
    }

    // ------------------------------------------------------------------ search

    private static void dedupeAndRanking() {
        Instant now = Instant.parse("2026-11-26T12:00:00Z");
        ArrayList<Resource> merged = new ArrayList<>();
        ArrayList<Resource> first = sampleResources();
        ArrayList<Resource> second = new ArrayList<>();
        // Same page as the docs entry, spelled differently: www., trailing slash, #fragment.
        second.add(new Documentation("d2", "Hooks", "https://www.react.dev/reference/react/hooks/#top", "Official Docs", "", "", null, new ArrayList<>(), 0, "React", true));
        SearchService.addWithoutDuplicates(merged, first);
        SearchService.addWithoutDuplicates(merged, second);
        check("Dedupe treats www./trailing slash/#fragment as the same URL", merged.size() == 5);

        ArrayList<Resource> ranked = new ArrayList<>();
        ranked.add(new Tutorial("a", "Baking bread at home", "https://example.com/bread", "DEV Community", "", "", now, new ArrayList<>(), 5000, 5, "Beginner"));
        ranked.add(new Tutorial("b", "A gentle intro to React hooks", "https://example.com/hooks", "DEV Community", "", "", now, new ArrayList<>(), 10, 5, "Beginner"));
        ranked.add(new Documentation("c", "React hooks reference", "https://react.dev/reference/react/hooks", "Official Docs", "", "", null, new ArrayList<>(), 0, "React", true));
        SearchService.sortResults(ranked, "relevance", "react hooks", now);
        check("Relevance: official docs with the exact phrase rank first", ranked.get(0).getId().equals("c"));
        check("Relevance: title matches beat raw popularity", ranked.get(2).getId().equals("a"));
        SearchService.sortResults(ranked, "popular", "react hooks", now);
        check("Popular sort puts the highest score first", ranked.get(0).getId().equals("a"));
    }

    // ------------------------------------------------------------------ distill

    private static final String FIXTURE = "<!doctype html><html><head>"
            + "<title>Fallback title</title>"
            + "<meta property=\"og:title\" content=\"Understanding Java Exceptions\">"
            + "<meta name=\"description\" content=\"A friendly guide to try &amp; catch.\">"
            + "<meta name=\"author\" content=\"Ada Lovelace\">"
            + "<meta property=\"og:site_name\" content=\"Example Docs\">"
            + "<script>var tracking = 'should never appear';</script><style>body{color:red}</style>"
            + "</head><body><nav><a href=\"/home\">Home menu link</a></nav>"
            + "<main><h1>Understanding Java Exceptions</h1>"
            + "<p>An exception is an event that disrupts the normal flow of a program. Java uses objects to describe what went wrong.</p>"
            + "<h2>Catching exceptions</h2>"
            + "<p>You can catch an exception with a try block and a catch block. The finally block always runs afterwards, e.g. to close files.</p>"
            + "<pre><code>try {\n    risky();\n} catch (IOException e) {\n    log(e);\n}</code></pre>"
            + "<ul><li>Checked exceptions must be declared</li><li>Unchecked exceptions extend RuntimeException</li></ul>"
            + "<blockquote><p>Don't catch exceptions you can't handle well.</p></blockquote>"
            + "<p>Read the <a href=\"/tutorial/essential/exceptions/\">official tutorial</a> for more detail on this topic.[1]</p>"
            + "<h2>References</h2><p>This whole section is boilerplate and should be skipped entirely.</p>"
            + "</main><footer>Copyright footer text that is long enough to be a paragraph</footer></body></html>";

    private static void distillExtraction() throws ContentExtractionException {
        DistillService distill = new DistillService();
        Map<String, Object> result = distill.extract(FIXTURE, "https://docs.example.com/java/exceptions");
        check("Distill: og:title, description, author and site name are read",
                "Understanding Java Exceptions".equals(result.get("title"))
                        && "A friendly guide to try & catch.".equals(result.get("description"))
                        && "Ada Lovelace".equals(result.get("author"))
                        && "Example Docs".equals(result.get("siteName")));

        List<Object> blocks = Json.asList(result.get("blocks"));
        ArrayList<String> kinds = new ArrayList<>();
        StringBuilder allText = new StringBuilder();
        for (Object b : blocks) {
            Map<String, Object> block = Json.asObject(b);
            kinds.add((String) block.get("kind"));
            allText.append(block.get("text")).append('\n');
        }
        check("Distill: finds p, h2, code, li and quote blocks",
                kinds.contains("p") && kinds.contains("h2") && kinds.contains("code")
                        && kinds.contains("li") && kinds.contains("quote"));
        check("Distill: scripts, nav, footer and 'References' section are removed",
                !allText.toString().contains("tracking") && !allText.toString().contains("Home menu")
                        && !allText.toString().contains("Copyright") && !allText.toString().contains("boilerplate"));
        check("Distill: code block keeps its line breaks", allText.toString().contains("try {\n    risky();"));
        check("Distill: citation markers like [1] are stripped", !allText.toString().contains("[1]"));

        List<Object> keyPoints = Json.asList(result.get("keyPoints"));
        check("Distill: key points are first sentences (abbreviations like e.g. don't split)",
                keyPoints.size() >= 2
                        && "An exception is an event that disrupts the normal flow of a program.".equals(keyPoints.get(0))
                        && "You can catch an exception with a try block and a catch block.".equals(keyPoints.get(1)));

        Map<String, Object> link = Json.asObject(Json.asList(result.get("links")).get(0));
        check("Distill: relative links become absolute; nav links are excluded",
                "https://docs.example.com/tutorial/essential/exceptions/".equals(link.get("url"))
                        && "official tutorial".equals(link.get("text")));
        check("Distill: word count and reading minutes are computed",
                ((Number) result.get("wordCount")).intValue() > 40 && ((Number) result.get("readingMinutes")).intValue() == 1);

        boolean threw = false;
        try {
            distill.extract("<html><body><div>   </div></body></html>", "https://example.com/empty");
        } catch (ContentExtractionException ex) {
            threw = ex.getHttpStatus() == 422 && ex.getCode().equals("EXTRACTION_FAILED");
        }
        check("Distill: an empty page throws ContentExtractionException (422)", threw);
    }

    private static void urlSafety() throws Exception {
        check("SSRF guard: 127.0.0.1, 10.x, 192.168.x and 169.254.x are private",
                DistillService.isPrivateAddress(InetAddress.getByName("127.0.0.1"))
                        && DistillService.isPrivateAddress(InetAddress.getByName("10.1.2.3"))
                        && DistillService.isPrivateAddress(InetAddress.getByName("192.168.0.10"))
                        && DistillService.isPrivateAddress(InetAddress.getByName("169.254.169.254"))
                        && DistillService.isPrivateAddress(InetAddress.getByName("::1"))
                        && !DistillService.isPrivateAddress(InetAddress.getByName("93.184.215.14")));
        String[] embedded = {"::127.0.0.1", "64:ff9b::a00:1", "2002:c0a8:0101::1", "fe80::1", "fc00::5", "::"};
        int blocked = 0;
        for (String address : embedded) {
            if (DistillService.isPrivateAddress(InetAddress.getByName(address))) {
                blocked++;
            }
        }
        check("SSRF guard: IPv6 forms hiding private IPv4 (::127.0.0.1, NAT64, 6to4) and fe80/fc00/:: are blocked ("
                + blocked + "/" + embedded.length + ")", blocked == embedded.length
                && !DistillService.isPrivateAddress(InetAddress.getByName("2606:4700:4700::1111"))
                && !DistillService.isPrivateAddress(InetAddress.getByName("64:ff9b::808:808")));
        String[] bad = {"ftp://example.com/file", "file:///etc/passwd", "http://localhost:8080/api/me", "http://127.0.0.1/", "not a url", ""};
        int rejected = 0;
        for (String url : bad) {
            try {
                DistillService.checkUrl(url);
            } catch (InvalidInputException ex) {
                rejected++;
            }
        }
        check("checkUrl rejects non-http(s), localhost, loopback and junk (" + rejected + "/" + bad.length + ")", rejected == bad.length);
    }

    // ------------------------------------------------------------------ library

    private static void libraryDuplicates() throws Exception {
        Path temp = Files.createTempDirectory("unprompted-test");
        try {
            libraryChecks(temp);
        } finally {
            // CONCEPT: Exception Handling — finally cleans up the temp folder even if a check throws.
            deleteFolder(temp);
        }
    }

    private static void deleteFolder(Path folder) throws java.io.IOException {
        ArrayList<Path> paths = new ArrayList<>();
        try (java.util.stream.Stream<Path> walk = Files.walk(folder)) {
            walk.forEach(paths::add);
        }
        for (int i = paths.size() - 1; i >= 0; i--) { // children before parents
            Files.deleteIfExists(paths.get(i));
        }
    }

    private static void libraryChecks(Path temp) throws Exception {
        JsonStore store = new JsonStore(temp.resolve("data"), temp.resolve("seed"));
        LibraryService library = new LibraryService(store);
        library.load();

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("resource", sampleResources().get(1).toJson());
        body.put("collection", "Java project");
        library.add(body);

        Map<String, Object> again = new LinkedHashMap<>();
        Map<String, Object> sameResource = sampleResources().get(1).toJson();
        sameResource.put("url", "https://www.dev.to/a/react-hooks/"); // same page, different spelling
        again.put("resource", sameResource);
        boolean duplicate = false;
        try {
            library.add(again);
        } catch (DuplicateResourceException ex) {
            duplicate = ex.getHttpStatus() == 409 && ex.getCode().equals("DUPLICATE");
        }
        check("Library: saving the same URL twice throws DuplicateResourceException (409)", duplicate);

        // A new LibraryService reading the same folder sees the saved item (persistence works).
        LibraryService reloaded = new LibraryService(store);
        reloaded.load();
        check("Library: items survive a reload from data/library.json", reloaded.count() == 1);

        boolean badStatus = false;
        try {
            Map<String, Object> patch = new LinkedHashMap<>();
            patch.put("status", "finished");
            String id = (String) Json.asObject(Json.asList(reloaded.list().get("items")).get(0)).get("id");
            reloaded.update(id, patch);
        } catch (UnpromptedException ex) {
            badStatus = ex.getHttpStatus() == 400;
        }
        check("Library: an unknown status is rejected with 400", badStatus);

        // "Undo delete": re-adding with the old savedAt/status/note puts it back exactly, in its old place.
        Map<String, Object> restore = new LinkedHashMap<>();
        restore.put("resource", sampleResources().get(4).toJson());
        restore.put("collection", "Inbox");
        restore.put("note", "kept");
        restore.put("status", "done");
        restore.put("savedAt", "2025-01-02T03:04:05Z");
        reloaded.add(restore);
        Map<String, Object> last = Json.asObject(Json.asList(reloaded.list().get("items")).get(1));
        check("Library: POST with savedAt/status/note restores the item in its old (older) position",
                "2025-01-02T03:04:05Z".equals(String.valueOf(last.get("savedAt"))) && "done".equals(last.get("status"))
                        && "kept".equals(last.get("note")));

        int rejectedTimes = 0;
        String[] badTimes = {"yesterday", "2999-01-01T00:00:00Z"};
        for (String time : badTimes) {
            Map<String, Object> bad = new LinkedHashMap<>();
            bad.put("resource", sampleResources().get(3).toJson());
            bad.put("savedAt", time);
            try {
                reloaded.add(bad);
            } catch (InvalidInputException ex) {
                rejectedTimes++;
            }
        }
        check("Library: an unreadable or future savedAt is rejected with 400", rejectedTimes == badTimes.length);

        Map<String, Object> wrongType = new LinkedHashMap<>();
        wrongType.put("note", 42);
        boolean noteRejected = false;
        try {
            String id = (String) Json.asObject(Json.asList(reloaded.list().get("items")).get(0)).get("id");
            reloaded.update(id, wrongType);
        } catch (InvalidInputException ex) {
            noteRejected = true;
        }
        check("Library: PATCH with a non-text note is rejected with 400", noteRejected);

        // Community: "tags" sent as a string instead of a list is an error, not silently [].
        UserService users = new UserService(store);
        users.load();
        CommunityService community = new CommunityService(store, users);
        community.load();
        Map<String, Object> post = new LinkedHashMap<>();
        post.put("kind", "discovery");
        post.put("title", "Tags as a string");
        post.put("body", "This post sends tags the wrong way.");
        post.put("tags", "java");
        boolean tagsRejected = false;
        try {
            community.create(post);
        } catch (InvalidInputException ex) {
            tagsRejected = ex.getHttpStatus() == 400 && ex.getMessage().contains("tags");
        }
        post.put("tags", List.of("Java", "#testing"));
        Map<String, Object> created = community.create(post);
        check("Community: tags as a string → 400; a real list is accepted and normalised",
                tagsRejected && List.of("java", "testing").equals(created.get("tags")));
    }

    // ------------------------------------------------------------------ user

    private static void userValidation() throws InvalidInputException {
        User user = new User("Maya Chen", "mayabuilds", null);
        check("User initials: \"Maya Chen\" -> \"MC\"", user.getInitials().equals("MC"));
        String[] badHandles = {"ab", "this_handle_is_way_too_long", "Has Caps", "dash-not-ok", ""};
        int rejected = 0;
        for (String handle : badHandles) {
            try {
                user.setHandle(handle);
            } catch (InvalidInputException ex) {
                rejected++;
            }
        }
        check("User handle: bad handles throw InvalidInputException and the old value stays",
                rejected == badHandles.length && user.getHandle().equals("mayabuilds"));
        user.setHandle("maya_2026");
        check("User handle: a valid handle is accepted", user.getHandle().equals("maya_2026"));
    }

    // ------------------------------------------------------------------ cover pictures

    private static void pageMetaChecks() {
        // Broken HTML on purpose: unclosed tags, single quotes, an unquoted attribute, entities.
        String html = "<html><head><title>Story<meta property='og:image' content='/img/cover.png'>"
                + "<meta name=description content=\"Plain &amp; simple &lt;b&gt;summary&lt;/b&gt; text\">"
                + "<meta property=\"og:site_name\" content=\"Example News\"><div><p>unclosed";
        PageMetaService.PageMeta meta = PageMetaService.parse(html, "https://news.example.com/2026/story.html");
        check("PageMeta: relative og:image becomes absolute; description falls back to <meta name=description>",
                "https://news.example.com/img/cover.png".equals(meta.getImage())
                        && "Plain & simple summary text".equals(meta.getDescription())
                        && "Example News".equals(meta.getSiteName()));

        PageMetaService.PageMeta bad = PageMetaService.parse(
                "<meta property=\"og:image\" content=\"javascript:alert(1)\">"
                        + "<meta name=\"twitter:image\" content=\"https://t.example.com/pixel.gif\">"
                        + "<meta property=\"og:description\" content=\"" + "word ".repeat(100) + "\">", "https://example.com/");
        check("PageMeta: javascript: and tracking-pixel images are dropped; long descriptions are trimmed",
                bad.getImage() == null && bad.getDescription().length() <= 221 && bad.getDescription().endsWith("…"));

        PageMetaService service = new PageMetaService();
        PageMetaService.PageMeta local = service.lookup("http://127.0.0.1:8080/api/me");
        PageMetaService.PageMeta ftp = service.lookup("ftp://example.com/file");
        PageMetaService.PageMeta missing = service.lookup("https://no-such-host-zzqq.example/");
        check("PageMeta: unsafe or unreachable URLs give an empty answer, never an exception",
                local.getImage() == null && ftp.getImage() == null && missing.getImage() == null && missing.getDescription() == null);

        ArrayList<Resource> items = new ArrayList<>();
        items.add(new NewsArticle("x", "Local", "http://localhost/secret", "Hacker News", "", "", null, new ArrayList<>(), 1, 0));
        long start = System.currentTimeMillis();
        service.enrich(items, 12, 2000);
        check("PageMeta: enrich() leaves the item without a picture and stays within its time budget",
                items.get(0).getImage() == null && System.currentTimeMillis() - start < 2500);

        Resource resource = sampleResources().get(0);
        resource.setImage("data:image/png;base64,AAAA");
        boolean nullWhenUnsafe = resource.getImage() == null && resource.toJson().containsKey("image")
                && resource.toJson().get("image") == null;
        resource.setImage("https://cdn.example.com/a.jpg");
        check("Resource.image: always in the JSON, null unless it is an http(s) URL",
                nullWhenUnsafe && "https://cdn.example.com/a.jpg".equals(resource.toJson().get("image")));
    }

    // ------------------------------------------------------------------ server

    /** Starts a real WebServer on a free port with a test route that reads a JSON body. */
    private static void serverChecks() throws Exception {
        Path empty = Files.createTempDirectory("unprompted-web");
        WebServer server = new WebServer(empty);
        server.route("POST", "/api/echo", request -> ApiResponse.ok(request.jsonBody()));
        server.start(0);
        try {
            HttpClient client = HttpClient.newBuilder().proxy(HttpClient.Builder.NO_PROXY).build();
            URI uri = URI.create("http://127.0.0.1:" + server.getPort() + "/api/echo");
            HttpResponse<String> asText = client.send(HttpRequest.newBuilder(uri)
                    .header("Content-Type", "text/plain")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"a\":1}")).build(), HttpResponse.BodyHandlers.ofString());
            Map<String, Object> error = Json.asObject(Json.asObject(Json.parse(asText.body())).get("error"));
            check("Server: a body that isn't Content-Type application/json gets 415 INVALID_INPUT",
                    asText.statusCode() == 415 && "INVALID_INPUT".equals(error.get("code")));
            HttpResponse<String> asJson = client.send(HttpRequest.newBuilder(uri)
                    .header("Content-Type", "application/json; charset=utf-8")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"a\":1}")).build(), HttpResponse.BodyHandlers.ofString());
            check("Server: the same body sent as application/json is accepted", asJson.statusCode() == 200
                    && asJson.body().equals("{\"a\":1}"));
            HttpResponse<String> deep = client.send(HttpRequest.newBuilder(uri)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("[".repeat(20000))).build(), HttpResponse.BodyHandlers.ofString());
            check("Server: deeply nested JSON gets a 400 error envelope", deep.statusCode() == 400 && deep.body().contains("nested"));
        } finally {
            server.stop();
            deleteFolder(empty);
        }
    }

    // ------------------------------------------------------------------ public demo (PUBLIC_MODE)

    private static Map<String, Object> libraryBody(int n) throws InvalidInputException {
        Map<String, Object> resource = sampleResources().get(1).toJson();
        resource.put("url", "https://example.com/article-" + n);
        resource.put("id", "demo-" + n);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("resource", resource);
        return body;
    }

    private static Map<String, Object> postBody(String title) {
        Map<String, Object> post = new LinkedHashMap<>();
        post.put("kind", "discovery");
        post.put("title", title);
        post.put("body", "A post written for the public demo tests.");
        post.put("tags", List.of("demo"));
        return post;
    }

    /** Starts a WebServer wired like App does, either in public mode (guard + per-visitor sessions) or local mode. */
    private static WebServer demoServer(Path web, Path seed, boolean publicMode, Path dataDir) throws Exception {
        JsonStore store = publicMode ? JsonStore.inMemory(seed) : new JsonStore(dataDir, seed);
        SessionStore sessions = publicMode ? SessionStore.publicDemo(store) : SessionStore.local(new VisitorState(store));
        WebServer server = new WebServer(web);
        server.setSessionStore(sessions);
        if (publicMode) {
            server.setPublicGuard(new PublicGuard(sessions, web, () -> 0L)); // a frozen clock: no tokens drip back during the test, so counts are exact
        }
        LibraryHandler library = new LibraryHandler();
        CommunityHandler community = new CommunityHandler();
        ProfileHandler profile = new ProfileHandler();
        DistillHandler distill = new DistillHandler(new DistillService(), publicMode ? 4 : 0);
        server.route("GET", "/api/health", new HealthHandler(new HealthService(), publicMode)::get);
        server.route("POST", "/api/echo", request -> ApiResponse.ok(request.jsonBody()));
        server.route("POST", "/api/distill", distill::distill);
        server.route("GET", "/api/library", library::list);
        server.route("POST", "/api/library", library::add);
        server.route("GET", "/api/community", community::list);
        server.route("POST", "/api/community", community::create);
        server.route("GET", "/api/me", profile::get);
        server.start(0);
        return server;
    }

    private static HttpClient cookieClient() {
        return HttpClient.newBuilder().proxy(HttpClient.Builder.NO_PROXY)
                .cookieHandler(new CookieManager(null, CookiePolicy.ACCEPT_ALL)).build();
    }

    private static HttpResponse<String> call(HttpClient client, String method, String url, String body, String... headers)
            throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(url));
        boolean ownContentType = false;
        for (int i = 0; i + 1 < headers.length; i += 2) {
            builder.header(headers[i], headers[i + 1]);
            ownContentType |= headers[i].equalsIgnoreCase("Content-Type");
        }
        if (body != null && !ownContentType) {
            builder.header("Content-Type", "application/json");
        }
        builder.method(method, body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body));
        return client.send(builder.build(), HttpResponse.BodyHandlers.ofString());
    }

    private static int listSize(HttpResponse<String> response, String field) {
        return Json.asList(Json.asObject(Json.parse(response.body())).get(field)).size();
    }

    private static void publicModeChecks() throws Exception {
        Path temp = Files.createTempDirectory("unprompted-public");
        Path web = Files.createDirectories(temp.resolve("web"));
        Path seed = Files.createDirectories(temp.resolve("seed"));
        String inline = "(function(){ /* theme */ })();";
        Files.writeString(web.resolve("index.html"),
                "<html><head><script>" + inline + "</script><script type=\"module\" src=\"a.js\"></script></head></html>");
        Files.writeString(seed.resolve("community.json"), Files.readString(Path.of("seed/community.json")));
        int seedPosts = Json.asList(Json.parse(Files.readString(seed.resolve("community.json")))).size();
        WebServer server = demoServer(web, seed, true, null);
        try {
            String base = "http://127.0.0.1:" + server.getPort();
            HttpClient alice = cookieClient();
            HttpClient bob = cookieClient();

            // --- cookie + security headers
            HttpResponse<String> first = call(alice, "GET", base + "/api/library", null);
            String setCookie = first.headers().firstValue("Set-Cookie").orElse("");
            check("Public: the first request gets up_sid (HttpOnly, SameSite=Lax, Max-Age 30 days, no Secure over http)",
                    setCookie.startsWith("up_sid=") && setCookie.contains("HttpOnly") && setCookie.contains("SameSite=Lax")
                            && setCookie.contains("Max-Age=2592000") && !setCookie.contains("Secure"));
            HttpResponse<String> secure = call(cookieClient(), "GET", base + "/api/library", null, "X-Forwarded-Proto", "https");
            check("Public: the cookie is Secure when X-Forwarded-Proto is https",
                    secure.headers().firstValue("Set-Cookie").orElse("").contains("; Secure"));
            String hash = SecurityHeaders.sha256Base64(inline);
            String csp = first.headers().firstValue("Content-Security-Policy").orElse("");
            check("Public: security headers on API answers; CSP allows the inline script only by its sha256 hash",
                    "nosniff".equals(first.headers().firstValue("X-Content-Type-Options").orElse(""))
                            && "DENY".equals(first.headers().firstValue("X-Frame-Options").orElse(""))
                            && first.headers().firstValue("Referrer-Policy").isPresent()
                            && first.headers().firstValue("Permissions-Policy").orElse("").contains("camera=()")
                            && csp.contains("'sha256-" + hash + "'") && !csp.contains("script-src 'self' 'unsafe-inline'")
                            && csp.contains("connect-src 'self'") && csp.contains("font-src 'self'") && csp.contains("img-src 'self' https: data:"));
            HttpResponse<String> health = call(cookieClient(), "GET", base + "/api/health", null);
            check("Public: /api/health is cheap and cookie-free",
                    health.statusCode() == 200 && health.headers().firstValue("Set-Cookie").isEmpty());
            check("Public: /api/health says \"publicMode\": true, so the page keeps visitor data in the browser",
                    Boolean.TRUE.equals(Json.asObject(Json.parse(health.body())).get("publicMode")));

            // --- session isolation
            HttpResponse<String> saved = call(alice, "POST", base + "/api/library", Json.write(libraryBody(1)));
            call(alice, "POST", base + "/api/community", Json.write(postBody("Alice's private post")));
            call(alice, "PUT", base + "/api/me", "{}"); // no such route: 405, must not crash anything
            check("Public: Alice saves an item", saved.statusCode() == 201);
            check("Public: Alice sees her item and her post (seed posts + 1)",
                    listSize(call(alice, "GET", base + "/api/library", null), "items") == 1
                            && listSize(call(alice, "GET", base + "/api/community", null), "posts") == seedPosts + 1);
            check("Public: Bob (another cookie jar) sees no library items and only the seed posts",
                    listSize(call(bob, "GET", base + "/api/library", null), "items") == 0
                            && listSize(call(bob, "GET", base + "/api/community", null), "posts") == seedPosts);
            call(bob, "POST", base + "/api/library", Json.write(libraryBody(1)));
            check("Public: Bob can save the very same URL (no duplicate clash with Alice)",
                    listSize(call(bob, "GET", base + "/api/library", null), "items") == 1);
            HttpClient noCookie = HttpClient.newBuilder().proxy(HttpClient.Builder.NO_PROXY).build();
            check("Public: a request with no cookie (or a forged one) sees an empty library",
                    listSize(call(noCookie, "GET", base + "/api/library", null), "items") == 0
                            && listSize(call(noCookie, "GET", base + "/api/library", null,
                            "Cookie", "up_sid=" + "0".repeat(32) + ".AAAAAAAAAAAAAAAAAAAAAA"), "items") == 0);

            // --- Origin check
            String lib = Json.write(libraryBody(2));
            HttpResponse<String> evil = call(alice, "POST", base + "/api/library", lib, "Origin", "https://evil.example");
            Map<String, Object> evilError = Json.asObject(Json.asObject(Json.parse(evil.body())).get("error"));
            check("Public: a write with a foreign Origin header is refused with 403 FORBIDDEN",
                    evil.statusCode() == 403 && "FORBIDDEN".equals(evilError.get("code")));
            check("Public: a write whose Origin matches the Host is accepted",
                    call(alice, "POST", base + "/api/library", lib, "Origin", base).statusCode() == 201);
            check("Public: Origin is compared with X-Forwarded-Host/Proto (as set by the Worker)",
                    call(alice, "POST", base + "/api/library", Json.write(libraryBody(3)), "Origin", "https://demo.example",
                            "X-Forwarded-Host", "demo.example", "X-Forwarded-Proto", "https").statusCode() == 201
                            && call(alice, "POST", base + "/api/library", Json.write(libraryBody(4)), "Origin", "http://demo.example",
                            "X-Forwarded-Host", "demo.example", "X-Forwarded-Proto", "https").statusCode() == 403);
            check("Public: a foreign Referer (no Origin) is refused too; a GET with a foreign Origin is fine",
                    call(alice, "POST", base + "/api/library", Json.write(libraryBody(5)), "Referer", "https://evil.example/page").statusCode() == 403
                            && call(alice, "GET", base + "/api/library", null, "Origin", "https://evil.example").statusCode() == 200);
            check("Public: the Content-Type must still be JSON",
                    call(alice, "POST", base + "/api/echo", "{}", "Content-Type", "text/plain").statusCode() == 415);

            // --- rate limits over HTTP (each test uses its own client IP via X-Client-IP)
            int tooMany = 0;
            HttpResponse<String> limited = null;
            for (int i = 1; i <= 7; i++) {
                HttpResponse<String> r = call(bob, "POST", base + "/api/distill", "{\"url\":\"ftp://x\"}", "X-Client-IP", "203.0.113.7");
                if (r.statusCode() == 429) {
                    tooMany++;
                    limited = r;
                }
            }
            check("Public: the 7th /api/distill in a minute is 429 RATE_LIMITED with Retry-After and the error envelope",
                    tooMany == 1 && limited != null && limited.headers().firstValue("Retry-After").isPresent()
                            && "RATE_LIMITED".equals(Json.asObject(Json.asObject(Json.parse(limited.body())).get("error")).get("code"))
                            && !Json.asObject(Json.asObject(Json.parse(limited.body())).get("error")).get("hint").toString().isEmpty());
            check("Public: another IP is not affected by that limit",
                    call(bob, "POST", base + "/api/distill", "{\"url\":\"ftp://x\"}", "X-Client-IP", "203.0.113.8").statusCode() == 400);
            int blocked = 0;
            int firstBlocked = -1;
            for (int i = 0; i < 135; i++) {
                if (call(bob, "GET", base + "/api/library", null, "X-Client-IP", "198.51.100.9").statusCode() == 429) {
                    blocked++;
                    firstBlocked = firstBlocked < 0 ? i : firstBlocked;
                }
            }
            check("Public: 120 API requests per minute per IP, then 429 (the 121st is the first refused)",
                    firstBlocked == 120 && blocked == 15);
            int healthBlocked = 0;
            for (int i = 0; i < 130; i++) {
                if (call(bob, "GET", base + "/api/health", null, "X-Client-IP", "198.51.100.9").statusCode() == 429) {
                    healthBlocked++;
                }
            }
            check("Public: /api/health is never rate limited, even for an IP that is blocked elsewhere", healthBlocked == 0);
            int writeBlocked = 0;
            for (int i = 0; i < 12; i++) {
                if (call(bob, "POST", base + "/api/echo", "{}", "X-Client-IP", "192.0.2.50").statusCode() == 429) {
                    writeBlocked++;
                }
            }
            check("Public: 10 writes per minute per IP (2 of 12 are refused)", writeBlocked == 2);
        } finally {
            server.stop();
        }

        // --- the same code with the flag OFF behaves like before
        Path data = temp.resolve("data");
        WebServer local = demoServer(web, seed, false, data);
        try {
            String base = "http://127.0.0.1:" + local.getPort();
            HttpClient one = cookieClient();
            HttpClient two = cookieClient();
            HttpResponse<String> r = call(one, "POST", base + "/api/library", Json.write(libraryBody(1)), "Origin", "https://evil.example");
            HttpResponse<String> localHealth = call(one, "GET", base + "/api/health", null);
            check("Local mode (flag off): /api/health has no publicMode field",
                    localHealth.statusCode() == 200 && !Json.asObject(Json.parse(localHealth.body())).containsKey("publicMode"));
            check("Local mode (flag off): no cookie, no security headers, no Origin check, one shared library, saved in data/",
                    r.statusCode() == 201 && r.headers().firstValue("Set-Cookie").isEmpty()
                            && r.headers().firstValue("Content-Security-Policy").isEmpty()
                            && listSize(call(two, "GET", base + "/api/library", null), "items") == 1
                            && Files.exists(data.resolve("library.json")));
            int ok = 0;
            for (int i = 0; i < 20; i++) {
                if (call(one, "POST", base + "/api/distill", "{\"url\":\"ftp://x\"}").statusCode() == 400) {
                    ok++;
                }
            }
            check("Local mode (flag off): no rate limit", ok == 20);
        } finally {
            local.stop();
        }

        // --- SessionStore: LRU, idle time, caps, memory only
        AtomicLong now = new AtomicLong(1_000_000);
        JsonStore memory = JsonStore.inMemory(seed);
        SessionStore store = SessionStore.publicDemo(memory, 3, 10_000, now::get);
        String[] ids = {"a", "b", "c", "d"};
        for (int i = 0; i < 3; i++) {
            store.getOrCreate(ids[i]).library().add(libraryBody(i));
            now.addAndGet(10);
        }
        store.peek("a"); // "a" is used again, so "b" is now the least recently used
        store.getOrCreate("d");
        check("SessionStore LRU: at most 3 visitors; the least recently used one (b) is evicted, a stays",
                store.visitorCount() == 3 && store.peek("b").library().count() == 0 && store.peek("a").library().count() == 1);
        now.addAndGet(20_000);
        check("SessionStore: a visitor idle longer than the TTL is forgotten (empty library again)",
                store.peek("a").library().count() == 0);
        store.getOrCreate("e");
        check("SessionStore: expired visitors are dropped when new ones arrive", store.visitorCount() <= 1);

        VisitorState visitor = VisitorState.forPublicDemo(memory);
        for (int i = 0; i < VisitorState.MAX_LIBRARY_ITEMS; i++) {
            visitor.library().add(libraryBody(i));
        }
        boolean libraryFull = false;
        try {
            visitor.library().add(libraryBody(100000));
        } catch (InvalidInputException ex) {
            libraryFull = ex.getMessage().contains("full");
        }
        check("Caps: the 201st library item is refused (limit " + VisitorState.MAX_LIBRARY_ITEMS + ")",
                libraryFull && visitor.library().count() == VisitorState.MAX_LIBRARY_ITEMS);
        for (int i = 0; i < VisitorState.MAX_POSTS; i++) {
            visitor.community().create(postBody("Post number " + i));
        }
        boolean postsFull = false;
        try {
            visitor.community().create(postBody("One post too many"));
        } catch (InvalidInputException ex) {
            postsFull = ex.getMessage().contains("limit");
        }
        check("Caps: the 21st community post is refused (limit " + VisitorState.MAX_POSTS + ")", postsFull);

        String cookie = store.newCookieValue();
        String id = store.idFromCookieValue(cookie);
        check("Cookie values are 128-bit ids signed by the server; a tampered value is rejected",
                id != null && id.length() == 32 && store.idFromCookieValue(cookie.replace('.', 'x')) == null
                        && store.idFromCookieValue("0".repeat(32) + "." + cookie.substring(33)) == null
                        && store.idFromCookieValue(null) == null && !cookie.equals(store.newCookieValue()));

        check("In-memory store: nothing was written next to seed/ (still only community.json)",
                memory.isInMemory() && Files.list(seed).count() == 1);

        // --- the token bucket
        AtomicLong clock = new AtomicLong(0);
        RateLimiter limiter = new RateLimiter(3, 2, clock::get); // 3 per minute, remembers at most 2 keys
        boolean burst = limiter.tryAcquire("x") == 0 && limiter.tryAcquire("x") == 0 && limiter.tryAcquire("x") == 0;
        int wait = limiter.tryAcquire("x");
        check("RateLimiter: a burst of 3 passes, the 4th is refused and says when to retry (20 s)", burst && wait == 20);
        clock.addAndGet(19_000);
        boolean stillBlocked = limiter.tryAcquire("x") > 0;
        clock.addAndGet(1_500);
        boolean refilled = limiter.tryAcquire("x") == 0 && limiter.tryAcquire("x") > 0;
        check("RateLimiter: one token drips back every 20 seconds", stillBlocked && refilled);
        clock.addAndGet(10 * 60_000);
        check("RateLimiter: the bucket never holds more than its capacity",
                limiter.tryAcquire("x") == 0 && limiter.tryAcquire("x") == 0 && limiter.tryAcquire("x") == 0 && limiter.tryAcquire("x") > 0);
        limiter.tryAcquire("y");
        limiter.tryAcquire("z");
        check("RateLimiter: the table of buckets is bounded (max 2 keys)", limiter.size() == 2);

        deleteFolder(temp);
    }

    // ------------------------------------------------------------------ SSRF protections

    private static void ssrfChecks() {
        String[] blocked = {"169.254.169.254", "169.254.0.1", "100.64.0.1", "100.100.100.200", "100.127.255.255", "127.0.0.1",
                "10.0.0.5", "172.16.0.1", "192.168.1.1", "0.0.0.0", "::1", "fd00:ec2::254", "fe80::1", "fc00::1",
                "::ffff:169.254.169.254", "64:ff9b::a9fe:a9fe", "2002:a9fe:a9fe::1", "::127.0.0.1"};
        int refused = 0;
        StringBuilder missed = new StringBuilder();
        for (String text : blocked) {
            try {
                if (SafeFetcher.isPrivateAddress(InetAddress.getByName(text))) {
                    refused++;
                } else {
                    missed.append(text).append(' ');
                }
            } catch (Exception ex) {
                missed.append(text).append("(error) ");
            }
        }
        check("SSRF: loopback, private, cloud-metadata (169.254.169.254), CGNAT (100.64/10) and IPv6 equivalents are blocked"
                + (missed.length() > 0 ? " [missed: " + missed + "]" : ""), refused == blocked.length);
        boolean publicOk = true;
        try {
            for (String text : new String[] {"8.8.8.8", "93.184.216.34", "2606:4700:4700::1111", "100.63.255.255", "100.128.0.1"}) {
                publicOk &= !SafeFetcher.isPrivateAddress(InetAddress.getByName(text));
            }
            // Teredo address whose embedded client is 10.0.0.1 (bits flipped: f5ff:fffe)
            publicOk &= SafeFetcher.isPrivateAddress(InetAddress.getByName("2001:0:4136:e378:8000:63bf:f5ff:fffe"));
        } catch (Exception ex) {
            publicOk = false;
        }
        check("SSRF: public addresses stay allowed; a Teredo address hiding 10.0.0.1 is blocked", publicOk);
        int urlsRefused = 0;
        String[] urls = {"http://169.254.169.254/latest/meta-data/", "http://metadata.google.internal/computeMetadata/v1/",
                "http://[fd00:ec2::254]/latest/meta-data/", "http://100.100.100.200/latest/meta-data/",
                "http://2852039166/", "http://0xa9fea9fe/", "http://localhost:8080/api/me", "http://[::1]:8080/", "file:///etc/passwd"};
        for (String url : urls) {
            try {
                SafeFetcher.checkUrl(url);
            } catch (InvalidInputException ex) {
                urlsRefused++;
            }
        }
        check("SSRF: checkUrl refuses metadata endpoints, decimal/hex IP spellings, localhost and file:", urlsRefused == urls.length);
    }

    // ------------------------------------------------------------------ text

    private static void textHelpers() {
        check("Text.unescapeHtml handles named and numeric entities",
                Text.unescapeHtml("List&lt;V&gt; &amp; &#39;x&#39; &#x2014; &rsquo;").equals("List<V> & 'x' — ’"));
        check("Text.htmlToText: a bare <p> (Hacker News style) separates sentences",
                Text.htmlToText("First part of the systems.<p>Earlier, we tried<br>this.").equals("First part of the systems. Earlier, we tried this."));
        check("Level guess: tutorial / beginner / getting started words → Beginner",
                DevToSource.guessLevel("Getting Started with Rust", new ArrayList<>(), 20).equals("Beginner")
                        && DevToSource.guessLevel("Deep dive", new ArrayList<>(List.of("tutorial")), 20).equals("Beginner")
                        && DevToSource.guessLevel("Deep dive", new ArrayList<>(), 20).equals("Advanced"));
        check("Text.slug makes URL-friendly ids", Text.slug("React Server Components!").equals("react-server-components"));
    }
}
