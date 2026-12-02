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
import com.unprompted.service.LibraryService;
import com.unprompted.service.PageMetaService;
import com.unprompted.service.SearchService;
import com.unprompted.service.UserService;
import com.unprompted.source.DevToSource;
import com.unprompted.util.Json;
import com.unprompted.util.JsonStore;
import com.unprompted.util.Text;
import com.unprompted.web.ApiResponse;
import com.unprompted.web.WebServer;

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
            HttpResponse<String> wrongMediaType = client.send(HttpRequest.newBuilder(uri)
                    .header("Content-Type", "application/json-other")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"a\":1}")).build(), HttpResponse.BodyHandlers.ofString());
            check("Server: a lookalike JSON media type is rejected", wrongMediaType.statusCode() == 415);

            HttpResponse<String> crossOrigin = client.send(HttpRequest.newBuilder(uri)
                    .header("Origin", "https://example.com")
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"a\":1}")).build(), HttpResponse.BodyHandlers.ofString());
            check("Server: a foreign origin cannot POST", crossOrigin.statusCode() == 403);

            HttpResponse<String> sameOrigin = client.send(HttpRequest.newBuilder(uri)
                    .header("Origin", "http://" + uri.getAuthority())
                    .header("Content-Type", "Application/JSON; charset=utf-8")
                    .POST(HttpRequest.BodyPublishers.ofString("{\"a\":1}")).build(), HttpResponse.BodyHandlers.ofString());
            check("Server: a same-origin JSON POST is accepted", sameOrigin.statusCode() == 200);

            HttpResponse<String> deep = client.send(HttpRequest.newBuilder(uri)
                    .header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString("[".repeat(20000))).build(), HttpResponse.BodyHandlers.ofString());
            check("Server: deeply nested JSON gets a 400 error envelope", deep.statusCode() == 400 && deep.body().contains("nested"));
        } finally {
            server.stop();
            deleteFolder(empty);
        }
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
