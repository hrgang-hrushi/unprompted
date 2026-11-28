# Unprompted Study Guide

For: Khadijah Adegbite, Hrushikesh Gangala, Josh Banares Lacara.
Goal: each of you can explain how this app works and answer an instructor's questions **in your own words**, even though AI wrote much of the code.

**How to use this in one evening (about 3 hours)**

1. Everyone reads sections 1-3 (45 min).
2. Take one tour each from section 4 (15 min reading, 15 min teaching the others). The group decides who takes which.
3. Quiz each other on section 5: answer first, then read the model answer.
4. Each person does two exercises from section 6 on a copy of the project, and runs some manual tests from section 7.

Everything below was checked against the working tree after the latest commit (`3e3bab1`), which includes the newer, not-yet-committed `SafeFetcher`, `PageMetaService`, cover images and redesigned UI. `./run.sh test` prints `50 passed, 0 failed`. Line numbers like `WebServer.java:113` will drift if the code changes; search for the method name if a line looks off.

---

## 1. The 60-second story

**What it does.** Unprompted helps people who build with AI ("vibe coders") find human-written sources: AI **News**, **Search** across five sources, **Distill** (paste a link, get a clean reading view), a personal **Library**, and a **Community** board. News, search and library rows show a cover thumbnail (a tinted tile with the site's initial when the picture is missing).

**How it is built.** A Java program (JDK only) is a small web server. The browser shows HTML/CSS/JavaScript from `web/`. A click makes the JavaScript send an HTTP request to the server; Java does the work and replies with **JSON** (text that describes data, like `{"count":3}`); the JavaScript draws it.

**What you see.** On screens wider than 960 px a left sidebar lists **Today, AI News, Search, Distill, Library** (with a count of saved items), **Community** and **Profile**, and a **Sources** panel under it shows whether Hacker News, DEV Community, GitHub, Stack Overflow and Official Docs are up. The top bar has a search field (press `/` to focus it), a **Commands** button (the **⌘K / Ctrl+K palette**), a theme toggle and a round avatar (your initials) that links to Profile. On a phone the sidebar is replaced by a compact top bar (with a Distill button) and a bottom tab bar (Today, News, Search, Library, Community). Today is the home page: greeting, a big search box, **Top AI stories**, and **Your library** and **Community pulse** cards. A yellow highlighter is the only accent colour. Distill has its own page (paste a link there), and every news, search and library row also has a **Distill** button. Details are in `docs/DESIGN.md`.

**One real request: you type `java` in the Search page's big field (or the top bar's search field) and press Enter.**

```
 BROWSER  (web/assets/js/views/search.js -> api.js)
    |  fetch("/api/search?q=java&type=all&sort=relevance")
    v
 WebServer.handleApi()            16 worker threads; checks the Host header; finds the route
    v
 SearchHandler.search(ApiRequest) reads q / type / sort from the URL
    v
 SearchService.search()           validates input, then gather(q)
    |   pool.submit(...) once per source, all five run AT THE SAME TIME
    +--> HackerNewsSource.search()  -> NewsArticle      \
    +--> DevToSource.search()       -> Tutorial          \  each calls Http.getJson(), parses JSON,
    +--> GitHubSource.search()      -> Repository         > and returns ArrayList<Resource>
    +--> StackOverflowSource.search() -> Discussion      /
    +--> DocsSource.search()        -> Documentation    /   (built-in list, no internet)
    v
 gather(): merge the five lists, drop repeats (same page), turn failures into warnings
 sortResults() -> relevance(): score each Resource, sort the ArrayList
 PageMetaService.enrich(news items)  <- cover pictures: waits at most 1.5 s, never throws
 for each Resource: resource.toJson()      <- polymorphism: each subclass adds its own "meta"
    v
 ApiResponse.ok(map)  ->  WebServer.sendJson()  ->  Json.write(map) = JSON text
    v
 BROWSER: api.js parses the JSON; search.js calls resourceCard() for every item
```

The same trip with file and line:

1. `search.js` calls `api.search(...)`; `send()` (`api.js:72`) runs `fetch`.
2. `WebServer.handleApi()` (`WebServer.java:113`) checks the `Host` header (`:123`); `dispatch()` (`:154`) loops over an `ArrayList<Route>` until method and path match.
3. `SearchHandler.search()` (`SearchHandler.java:15`) reads `q`, `type`, `sort` and calls `SearchService.search()` (`SearchService.java:113`).
4. `gather()` (`SearchService.java:188`) returns a cached answer if under 5 minutes old; otherwise it submits one task per `ContentSource` to a thread pool (`:200`) and waits up to 8 seconds in total (`:208`).
5. Each source calls `Http.getJson()` (`Http.java:53`): 6-second timeout, then `Json.parse()`. Any network problem becomes a `SourceUnavailableException`.
6. `addWithoutDuplicates()` (`SearchService.java:269`) uses `ArrayList.contains()`, which calls `Resource.equals()` (same normalised URL = same item).
7. `sortResults()` (`:305`) sorts with a lambda. `search()` counts types, then calls `pageMeta.enrich(news, newsInTop12, 1500)` (`:161`): `PageMetaService` looks for a cover picture for the news items, but waits at most 1.5 seconds (section 3b). Then it calls `resource.toJson()` (`:165`) for up to 60 items, and `sendJson()` (`WebServer.java:198`) writes status 200.

The AI News page (and the Top AI stories list on Today) follows the same shape: `NewsService.getNews()` (`NewsService.java:84`) merges Hacker News and DEV, then calls `pageMeta.enrich(chosen, ENRICH_COUNT, ENRICH_BUDGET_MILLIS)` (`:135`, 12 stories, 2.5 s). When the app starts, `App.warmUpNews()` (`App.java:113`) already did that once on a background thread, so the first visit is usually fast.

If something throws, `handleApi()` catches it (section 3b) and the browser gets an error JSON instead, such as `{"error":{"code":"INVALID_INPUT","message":"Type something to search for.","hint":"..."}}` (that is a real response from the server for an empty search).

---

## 2. Map of the project

About 6,300 lines of Java (`src/`), a 504-line test file, and about 3,350 lines of JavaScript. Stars mark the **ten files to read first**.

### `src/com/unprompted/` (Java)

| Package | Class (lines) | What it is for |
|---|---|---|
| (root) | `App` (186) ★ | `main`: creates every object, loads data, registers the 14 routes, starts the server; `warmUpNews()` loads the first news feed on a background (daemon) thread. |
| `model` | `Resource` (273) ★ | **Abstract** parent of everything searchable. Shared fields (including the cover `image`), `toJson()`, `fromJson()`, `equals()`. |
| | `NewsArticle` 56, `Tutorial` 69, `Documentation` 59, `Discussion` 58, `Repository` 64 | The five **subclasses**. Each adds its own field(s) and overrides `getType()`, `getTypeLabel()`, `describeMeta()`. |
| | `SavedResource` 78 | A library item: **has a** `Resource` plus collection, note, status, saved time. |
| | `User` (132) ★ | The local user. Setters validate, so a `User` can never hold a bad handle. |
| | `CommunityPost` 136 | A post; keeps an `ArrayList<String>` of voters and toggles votes. |
| `exception` | `UnpromptedException` (47) ★ and 5 subclasses (18 each) | Our exception hierarchy. Each carries `code`, `hint`, HTTP status. |
| `source` | `ContentSource` (26) ★ | **Interface**: `getName()` and `search(query, limit)`. |
| | `HackerNewsSource` 82, `DevToSource` 169, `GitHubSource` 92, `StackOverflowSource` 65, `DocsSource` 234 | Five classes that `implements ContentSource`. `DevToSource` and `GitHubSource` also supply a cover `image`. |
| `service` | `SearchService` (404) ★ | Runs all sources in parallel, de-duplicates, ranks, filters. |
| | `NewsService` 227 | News feed with topics, cache, offline fallback. |
| | `PageMetaService` (269) | Finds a cover picture (`og:image`) and description for news/search items. Cached, parallel threads, time budget, **never throws**. |
| | `DistillService` 734 | Turns a downloaded page into a reading view (outline, key points, blocks). Its `checkUrl` / `isPrivateAddress` are one-line wrappers around `SafeFetcher`. |
| | `LibraryService` (260) ★ | The saved-items `ArrayList`, saved to `data/library.json`. |
| | `CommunityService` 301, `UserService` 73, `HealthService` 41 | Posts and votes; the profile; "is each source up?". |
| `util` | `SafeFetcher` (340) ★ | The one place the server downloads a page someone else chose: URL safety (SSRF guard), manual redirects, size cap. Used by Distill and by `PageMetaService`. |
| | `JsonStore` (98) ★ | Reads/writes JSON files in `data/` (atomic save, seed copy). |
| | `Json` 523, `Http` 108, `Text` 260 | Hand-written JSON parser/writer; outgoing HTTP calls to the APIs; text and URL helpers. |
| `web` | `WebServer` (208) ★ | The HTTP server, routing, and the one place errors become responses. |
| | `ApiRequest` 127, `ApiResponse` 31, `ApiHandler` 14 | One request (query, path, JSON body); one response; the functional interface for routes. |
| | `StaticFileHandler` 129 | Serves `web/` files safely. |
| | `Search/News/Distill/Library/Community/Profile/HealthHandler` (21-60 each) | Thin: read the request, call a service, wrap in `ApiResponse`. |

Other folders: `test/TestRunner.java` (50 checks, no JUnit), `seed/` (fallback content), `data/` (your saved data, created on first run, git-ignored), `docs/` (CONTRACT = the API, CONCEPTS = concept map).

**`web/`** (plain JavaScript modules): `index.html` holds the shell (sidebar, top bar, bottom tab bar) and loads `assets/js/main.js`; `router.js` maps `#/` (Today), `#/news`, `#/search`, `#/distill`, `#/library`, `#/community`, `#/profile` to files in `views/` (`today.js`, `news.js`, `search.js`, `distill.js`, `library.js`, `community.js`, `profile.js`); `api.js` is the only file that talks to Java; `cards.js` draws one result row (thumbnail or tinted initial tile, Save and Distill buttons) and the Save logic; `ui.js` has dialogs, toasts, banners and error states; `palette.js` is the ⌘K / Ctrl+K palette; `shortcuts.js` the keyboard shortcuts (`/`, `?`, `g` then a letter); `theme.js` the light/dark/system theme; `store.js` is tiny shared state; `mock.js` is fake data used when the server is unreachable or the URL has `?mock=1`.

---

## 3. The required concepts, as mini-lessons

The rubric needs **Classes & Objects** and **Exception Handling** (mandatory) plus two more. This project clearly covers **Inheritance/Polymorphism**, **Abstract classes/Interfaces**, **Collections**, **File I/O** and **Threads**, so you can name any two of those that you are most comfortable with.

### 3a. Classes & Objects

**What it is.** A class is a blueprint (fields + methods); an object is one thing built from it with `new`. **Encapsulation** means fields are `private` and only reachable through methods that can check the data.

**Where.** `Resource`'s fields are private (`Resource.java:28-37`) and set by a constructor that cleans them (`:39`):

```java
protected Resource(String id, String title, String url, ...) {
    this.id = id;
    this.title = Text.orEmpty(title);
```

`User` is the best example of validation. The constructor and setter both call `checkHandle`, so a bad handle is rejected at the door (`User.java:66-77`, `:125`):

```java
public static String checkHandle(String handle) throws InvalidInputException {
    String trimmed = handle == null ? "" : handle.trim();
    if (trimmed.length() < 3 || trimmed.length() > 20) {
        throw new InvalidInputException("Your handle must be 3–20 characters long.", ...
```
```java
public void setHandle(String handle) throws InvalidInputException {
    this.handle = checkHandle(handle);
}
```

Also: `CommunityPost.toggleVote()` (`CommunityPost.java:53-63`) keeps `votes` and `voters` in step; `App.main()` creates the objects and passes them to each other's constructors (`App.java:53-86`).

**Why.** The server accepts text from outside. Rules inside `User` mean *every* path (profile edit, loading `user.json`) gets the same checks.

**Say it like this:** "A class is a blueprint and an object is one instance of it. In `User` the fields are private, and the constructor and setters call `checkName` and `checkHandle`, which throw an exception for bad input. That is encapsulation: the object protects its own data so nothing else in the program can put it in an invalid state."

### 3b. Exception Handling

**What it is.** An exception is an object saying "something went wrong": `throw` raises it, `try/catch` handles it elsewhere, `finally` always runs. A **checked** exception (extends `Exception`) must be caught or declared with `throws`; an **unchecked** one (extends `RuntimeException`) need not be.

**The hierarchy** (`exception/`). The base `UnpromptedException extends Exception` stores `code`, `hint`, `httpStatus`. Each subclass only picks values:

```java
public class NotFoundException extends UnpromptedException {
    public NotFoundException(String message, String hint) {
        super("NOT_FOUND", message, hint, 404);
```

| Exception | code | HTTP | Typical throw site |
|---|---|---|---|
| `InvalidInputException` | `INVALID_INPUT` | 400 | `User.checkHandle`, `SearchService.search`, `Resource.fromJson`, `SafeFetcher.checkUrl` (unsafe link) |
| `NotFoundException` | `NOT_FOUND` | 404 | `LibraryService.find`, `CommunityService.find`, `WebServer.dispatch` |
| `DuplicateResourceException` | `DUPLICATE` | 409 | `LibraryService.add` |
| `ContentExtractionException` | `EXTRACTION_FAILED` | 422 | `DistillService.extract` (no readable text), `DistillService.download` (PDF, 404 page), `SafeFetcher.fetch` (too many redirects) |
| `SourceUnavailableException` | `SOURCE_UNAVAILABLE` | 502 | `Http.getJson`, `SafeFetcher.fetch` (site down or too slow) |

**Where it is caught: four layers.**

1. *Translate low-level to friendly.* `Http.getJson()` catches four different problems and rethrows **one** type (`Http.java:77-90`):

```java
} catch (HttpTimeoutException ex) {
    throw new SourceUnavailableException(sourceName + " took too long to answer.", ...
} catch (IOException ex) {
    throw new SourceUnavailableException("Couldn't reach " + sourceName + " right now.", ...
```

2. *Keep going if one part fails.* `SearchService.gather()` has a `try/catch` per source (`SearchService.java:215-245`): `ExecutionException` (the source threw), `TimeoutException` (too slow), `InterruptedException`. Each becomes a line in `warnings`. `NewsService.fetchLive()` (`NewsService.java:151`) does the same with two separate `try` blocks.
3. *Swallow it on purpose.* For a "nice to have" like a cover picture, `PageMetaService.lookup()` catches everything and answers "no picture" (excerpt below). Nothing is shown to the user.
4. *Last stop.* `WebServer.handleApi()` (`WebServer.java:121-151`):

```java
} catch (UnpromptedException ex) {
    status = ex.getHttpStatus();
    sendJson(exchange, status, errorEnvelope(ex.getCode(), ex.getMessage(), ex.getHint()));
} catch (Throwable ex) {
    ...
    ex.printStackTrace();
    sendJson(exchange, 500, errorEnvelope("INTERNAL", "Something went wrong on our side.", ...
} finally {
    exchange.close();
```

Because all five subclasses extend the base class, **one** `catch (UnpromptedException)` handles them all (that is inheritance helping exception handling). Order matters: specific first, `Throwable` last.

The excerpt for layer 3 (`PageMetaService.java:182-198`). Compare it with layer 4: there a failure becomes an error message; here it must not, because a missing picture is not worth bothering anyone about.

```java
public PageMeta lookup(String url) {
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
```

The first `catch` covers all five of our exception types (inheritance again). The second is the safety net for bugs, and it still logs so we can see them. The caller, `enrich()`, also catches `TimeoutException` and `ExecutionException` (`:130-137`) and just skips the picture. Rule of thumb: **swallow an exception only when you can say what the user gets instead** ("no picture") and when it is logged or truly harmless. Never an empty `catch` with no reason.

**What the user sees.** A JSON error `{ "error": { code, message, hint } }`. `api.js` turns it into an `ApiError` and the page shows the message and hint in a toast or error box. Stack traces go to the console only, never to the browser.

**Other places.** try-with-resources (closes a stream even on error): `Http.readBody` (`Http.java:97`), `JsonStore.save` (`JsonStore.java:88`), `SafeFetcher.readCapped` (`SafeFetcher.java:270`). `finally`: `StaticFileHandler.handle` (`:108`). Multi-catch: `SearchService.seedMatches` (`SearchService.java:285`). **Undo on failure**: `LibraryService.add` removes the new item if saving fails (`LibraryService.java:120-125`), so memory and disk never disagree.

**Why.** Four of our five sources are other people's websites, and cover pictures come from arbitrary pages; they *will* be slow, down or rate-limited. The rule is "one failing source never fails the search, and a missing picture never fails anything".

**Say it like this:** "We made our own exception hierarchy under `UnpromptedException`; each subclass carries an error code, a hint and an HTTP status. Services throw them when input is bad or a source is down, and `WebServer.handleApi` catches them in one place and turns them into a friendly JSON error. Anything unexpected is caught by `catch (Throwable)`, logged for us, and the user only sees a generic message, so the server never crashes or leaks details. For optional extras like cover pictures, `PageMetaService.lookup` deliberately catches everything and returns an empty answer, because a missing picture is better than a broken page."

### 3c. Inheritance & Polymorphism

**What it is.** Inheritance: a subclass `extends` a parent and gets its fields and methods ("is-a"). Polymorphism: you hold a parent-type variable, but Java runs the *real object's* version of an overridden method.

**Where.** `Resource` (abstract) has five subclasses. `Tutorial`:

```java
public class Tutorial extends Resource {
    ...
    super(id, title, url, source, summary, author, publishedAt, tags, score);
    @Override public String getType() { return "tutorial"; }
```

**The polymorphic call site.** `Resource.toJson()` is written once (`Resource.java:69-86`) but calls methods the subclass answers:

```java
json.put("type", getType());
...
json.put("meta", describeMeta());
```

So `search()` does `items.add(resource.toJson())` (`SearchService.java:165`) on a list where each element is a different class. Real output from the running server:

| Real object | `getType()` | `meta` it produces |
|---|---|---|
| `Repository` | `repository` | `{"stars":67355,"language":"Java","forks":21536}` |
| `Tutorial` | `tutorial` | `{"readingMinutes":3,"level":"Beginner"}` |
| `Documentation` | `documentation` | `{"framework":"Java","official":true}` |
| `Discussion` | `discussion` | answers and answered flag |
| `NewsArticle` | `news` | comments count and domain |

Also: `Resource.fromJson()` returns type `Resource` but builds a `Tutorial`, `Repository`... from a `switch` on `"type"` in `build()` (`Resource.java:132-155`; `fromJson` at `:96` calls it at `:123`). `relevance()` uses `instanceof Documentation` (`SearchService.java:368`). `equals()`/`hashCode()` override `Object`'s so two resources with the same normalised URL are equal (`Resource.java:164`). Every resource now also carries an `image` (`toJson` always writes the key, `null` when unknown; `setImage` only keeps http(s) URLs).

**Why.** Search, library and JSON files all handle "a Resource" and never need `if (type == tutorial)`. A new kind is one new class plus `Resource.fromJson` (exercise 7).

**Say it like this:** "`Resource` is an abstract parent, and `NewsArticle`, `Tutorial`, `Documentation`, `Discussion` and `Repository` extend it, inheriting the shared fields and `toJson`. Each overrides `describeMeta()` to give its own extra facts. When `SearchService` loops over a list of `Resource` and calls `toJson()`, Java picks the real subclass's `describeMeta()` at run time, which is polymorphism."

### 3d. Abstract classes & Interfaces

**What they are.** An **abstract class** can hold fields, constructors and finished methods *plus* abstract methods with no body; you cannot `new` it. An **interface** is a pure contract (method signatures only, no state) that any class can `implements`.

**Where, side by side.**

| | `Resource` (abstract class) | `ContentSource` (interface) |
|---|---|---|
| File | `model/Resource.java` | `source/ContentSource.java` |
| Has fields/constructor? | Yes: 10 private fields (including `image`), `protected` constructor | No |
| Has finished code? | Yes: `toJson`, `fromJson`, `equals`, getters | No (just two signatures) |
| Used when | Related things share data and behaviour ("is-a") | Unrelated classes must be treated the same ("can do") |
| Implementers | 5 subclasses (`extends`, only one parent allowed) | 5 sources (`implements`; a class may implement many) |

```java
public interface ContentSource {
    String getName();
    ArrayList<Resource> search(String query, int limit) throws SourceUnavailableException;
}
```

`App.java:59-64` builds the list `ArrayList<ContentSource> sources` with five different classes. `SearchService.gather()` calls `source.search(q, PER_SOURCE_LIMIT)` (`SearchService.java:200`) without knowing which website it is. Bonus: `ApiHandler` is a *functional interface* (one method), which lets routes be written as `libraryHandler::add` (`App.java:144`).

**Why.** `Resource` is abstract because "a resource that is nothing in particular" is meaningless, and the abstract methods *force* every new subclass to say what type it is. `ContentSource` is an interface because Hacker News and a built-in docs list share no data, only a promise to answer `search()`. Adding a source is one class plus one line in `App.java` (exercise 3).

**Say it like this:** "`Resource` is an abstract class because the five result types share fields and code but a plain Resource makes no sense. `ContentSource` is an interface because our five sources have nothing in common except that each can search. So: abstract class for shared state and partial code, interface for a capability that unrelated classes promise."

### 3e. Collections

**What it is.** Ready-made containers from `java.util`. `ArrayList<T>` is a resizable ordered list; `HashMap<K,V>` looks up a value by key; `LinkedHashMap` is a `HashMap` that remembers insertion order.

| Where | Collection | Operation to point at |
|---|---|---|
| `LibraryService.items` (`:33`) | `ArrayList<SavedResource>` | `add(index, x)` newest first (`:119`), `remove`, loops to find by id (`find`, `:185`) |
| `CommunityService.posts` (`:34`) | `ArrayList<CommunityPost>` | filter by tag into a new list, `sort` with a lambda (`:79-89`), `add(0, post)` (`:175`) |
| `CommunityPost.voters` | `ArrayList<String>` | `contains` / `add` / `remove` = the vote toggle (`:53-63`) |
| `SearchService` `sources` (`:48`), `addWithoutDuplicates` (`:269`), `sortResults` (`:305`) | `ArrayList` | the polymorphic source list; `contains` to de-duplicate; `sort(lambda)` |
| `SearchService.cache` (`:56`) | `HashMap<String, CachedSearch>` | lookup by lowercase query |
| `PageMetaService.cache` and `inFlight` (`:95-96`) | `HashMap<String, CacheEntry>` and `HashMap<String, Future<PageMeta>>` | page URL to what we found; page URL to a download that is still running |
| `LibraryService.collections()` (`:72`) | `LinkedHashMap<String,Integer>` | counts per collection, in order |
| `NewsService.TOPICS` (`:35`) | `LinkedHashMap<String, ArrayList<String>>` | topic name to its keywords |
| `StaticFileHandler.MIME_TYPES` (`:24`), `Text.ENTITIES` (`:16`) | `HashMap` | extension to type; `amp` to `&` |

**Why.** Result counts vary, so an `ArrayList` (grows; has `add`, `remove`, `contains`, `sort`) beats an array. Maps are for lookup by name. Small fixed lists (`STATUSES`, `KINDS`, `TYPES`) *are* plain arrays.

**Say it like this:** "The whole library is an `ArrayList<SavedResource>`: `add` puts new items in, `remove` deletes them, and a loop finds one by id. Search results are an `ArrayList<Resource>` that we de-duplicate with `contains` and sort with a comparator. We use a `HashMap` or `LinkedHashMap` when we look things up by a key, like a cached query or a topic name."

### 3f. File I/O

**What it is.** Reading and writing files (`java.nio.file.Files`, `Path`). Streams and writers must be closed, hence try-with-resources.

**Where.** `JsonStore` (`util/JsonStore.java`) is the only class that touches `data/`.

* **Load** (`JsonStore.java:45-71`): if `data/library.json` does not exist, copy it from `seed/` (`Files.copy(seed, file)`, `:53`), then `Files.readString` and `Json.parse`. A corrupt file is renamed to `*.broken` and the seed is tried once (`:68`).
* **Save** (`:83-97`) is **atomic**: write a `.tmp` file, then move it over the real one:

```java
try (BufferedWriter writer = Files.newBufferedWriter(temp, StandardCharsets.UTF_8)) {
    writer.write(Json.writePretty(value));
    writer.newLine();
}
try {
    Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
```

* `StaticFileHandler.handle` reads `web/` files with `Files.readAllBytes` and refuses `../` tricks (`StaticFileHandler.java:80`: `file.startsWith(root)`). Network streams are I/O too (`Http.readBody`).

**Why.** The library and community posts must survive a restart, with no database. Atomic save means a crash in the middle never leaves half a file.

**Say it like this:** "We store data as JSON files in `data/`. `JsonStore.save` writes to a temporary file with try-with-resources and then renames it over the real file, so a crash can't leave a half-written library. On first run `JsonStore.load` copies the starter data from `seed/`, and if a file is corrupt it moves it aside and starts fresh."

### 3g. Threads (bonus: the code uses them in four places)

**What it is.** A thread runs code at the same time as other threads. A **daemon** thread is a background helper: the program may exit even while it is still running (a normal thread keeps the program alive). A **thread pool** reuses a fixed number of threads. `Future.get(timeout)` waits for an answer, but only so long.

**Where.**

| Threads | File | Why |
|---|---|---|
| 16 workers, one per incoming request | `WebServer.start` (`WebServer.java:94`) | Two people (or tabs) can be served at once. |
| One task per source | `SearchService.gather` (`SearchService.java:200`); pool made at `:96`, daemon threads | The five sources run at the same time; total wait is 8 s. |
| 6 `page-meta` threads | `PageMetaService` pool (`PageMetaService.java:98-102`), daemon | Read many pages for cover pictures in parallel. |
| One `news-warm-up` thread | `App.warmUpNews()` (`App.java:113-125`), `setDaemon(true)` at `:123` | Loads the first news feed (and fills the picture cache) while the server is already answering. |

```java
Thread warmUp = new Thread(() -> {
    try {
        news.getNews("all", 30, false);
    } catch (Exception ex) {
        System.err.println("[news] Warm-up skipped: " + ex.getMessage());
    }
}, "news-warm-up");
warmUp.setDaemon(true);
warmUp.start();
```

**Shared data needs care.** `PageMetaService.lookupAsync` and `remember` are `synchronized` (`:152`, `:170`) because several threads read and write the same `HashMap`s. `NewsService.getNews` is `synchronized` too (`:84`).

**Say it like this:** "At startup `App.warmUpNews` runs the first news load on a daemon thread. Daemon means it never keeps the program alive, so Ctrl+C still exits at once and startup isn't delayed. If the warm-up fails it only logs a line. The search and cover-picture pools are daemon threads for the same reason."

---

## 4. Walk the code: three tours

One tour per person is a fair split (about 1,000 lines each to read properly). **The group decides** who takes which. Tour B is the longest: if it feels uneven, move its step 7 (Library/Community/User) to Tour A. After reading, teach the other two using your "check yourself" questions. Everyone still reads section 3.

### Tour A: data and rules (models, exceptions, utilities)

Read in this order, about 15 minutes:

1. `exception/UnpromptedException.java`, then `NotFoundException.java` (18 lines).
2. `model/Resource.java` (abstract parent; note the new `image` field and `setImage`), then `Tutorial.java` and `Repository.java`.
3. `model/User.java` (validation), `SavedResource.java` (composition), `CommunityPost.java` (voters).
4. `util/JsonStore.java`, then skim `util/Json.java`: `parse` (`:49`), `readObject`, `enter()` (`:233`), `write`, `requireString` (`:421`). Skim `Text.normalizeUrl` (`:162`) and `containsWord` (`:232`).

Notice: private fields and the `protected` constructor; `describeMeta()` differs per class; `fromJson` is a `switch`; `Json` is a hand-written *recursive descent* parser with a depth limit; `Text.normalizeUrl` makes `https://www.x.com/a/` equal `http://x.com/a#top`.

**Check yourself**

1. *Why does `Resource.fromJson` return `Resource` but you can do `instanceof Tutorial` on the result?* Because the method returns whichever subclass the `"type"` field names (`Resource.build`, called at `Resource.java:123`); the declared type is the parent, the real object is the child.
2. *Where does a bad handle get rejected, and with what HTTP status?* In `User.checkHandle`, which throws `InvalidInputException`; the web layer sends status 400 `INVALID_INPUT`.
3. *What goes wrong if a 5,000-deep `[[[[...` is sent as JSON?* Without `enter()`'s limit (`Json.MAX_DEPTH = 100`) the recursive parser would overflow the stack; now `enter()` throws `IllegalArgumentException` and the request gets a 400 (tests in `jsonErrors` and `serverChecks`).

### Tour B: getting content (sources and services)

About 15 minutes of reading plus skimming:

1. `source/ContentSource.java`, then `GitHubSource.java` (92 lines; has its own cache and "stale is better than nothing" `:62`, and sets `image` at `:87`), `DevToSource.java` (`image()` at `:137`) and `DocsSource.java` (only `search`/`countMatches`, skip the data).
2. `util/Http.java` (the four-way catch).
3. `service/SearchService.java`: `search`, `gather`, `sortResults`, `relevance`.
4. `service/NewsService.java`: `getNews`, `fetchLive`, `tagTopics`, `sortByHotness`.
5. `util/SafeFetcher.java` (replaces what used to be inside `DistillService`): `checkUrl` (`:156`), `isPrivateAddress` (`:202`), `fetch` (`:100`, the manual redirect loop), `readCapped` (`:270`), and the "known limitation" comment (`:182`). Then see how `DistillService.download` (`DistillService.java:124`) just calls `SafeFetcher.fetch`.
6. `service/PageMetaService.java`: `enrich` (`:110`), `lookupAsync` (`:152`), `lookup` (`:182`, the try/catch that returns "no picture"), `parse` (`:205`). Also `App.warmUpNews` (`App.java:113`).
7. `service/LibraryService.java` and `CommunityService.java`: look at the "undo if persist fails" pattern, then `UserService.update`.

Notice: thread pools and `Future.get(timeout)` (both `SearchService` and `PageMetaService`); per-source `try/catch`; relevance is a sum of weighted parts (title 40, summary/tags 15, popularity up to 25, recency up to 10, official docs 30); `PageMetaService` and `DistillService` share the same safety code instead of each having a copy.

**Check yourself**

1. *GitHub is down. What happens?* `Http.getJson` throws `SourceUnavailableException`; `GitHubSource.search` returns its older cached answer if it has one, else rethrows; `gather()` catches it as `ExecutionException`, adds a warning, marks GitHub "down" in `HealthService`, and the other sources still answer. Only if all four online sources fail does `offline` become true and `seed/search.json` get used.
2. *How does Distill stop someone fetching `http://localhost:8080/api/library`?* `SafeFetcher.checkUrl` (`SafeFetcher.java:156`) refuses `localhost`-like names, then looks up *every* IP of the host (`InetAddress.getAllByName`, `:188`) and refuses any private one via `isPrivateAddress`. Redirects are followed manually (`Redirect.NEVER`, `:47`) and each hop is checked again (`:131`). `DistillService.checkUrl` just forwards to it.
3. *Why does `LibraryService.add` call `items.remove(saved)` in a catch block?* If `persist()` fails (disk error), the item is in memory but not on disk; removing it keeps both the same (`LibraryService.java:120-125`).
4. *A news site is slow. Does the AI News page wait for its picture?* Only up to the budget (2.5 s for News, 1.5 s for Search). `enrich()` calls `future.get(left, MILLISECONDS)`; on `TimeoutException` it moves on, the download keeps running in the pool, and `remember()` caches the answer for the next request.
5. *Can `PageMetaService.lookup` ever throw to its caller?* No: it catches `UnpromptedException` and `RuntimeException` and returns `PageMeta.empty()`. The test "PageMeta: unsafe or unreachable URLs give an empty answer, never an exception" checks it.

### Tour C: the web layer and front end

1. `web/WebServer.java` (all of it; the center of the app), then `ApiHandler.java`, `ApiRequest.java` (`jsonBody`, `readBody`), `ApiResponse.java`.
2. One handler, `SearchHandler.java` (24 lines), then `LibraryHandler.java`.
3. `web/StaticFileHandler.java` (`handle`).
4. `App.registerRoutes` (`App.java:127-152`): see all 14 routes and the `::` method references. Then `App.main` and `warmUpNews` (`:113`): the server starts first, then a daemon thread warms the news cache.
5. Front end, high level: `web/index.html` (loads `main.js`), `assets/js/main.js` (`boot`, `buildNav`, the Sources panel), `api.js` (`init`, `send`, the `api` object), `router.js` (`ROUTES`, `onHash`), `cards.js` (`resourceCard`, `saveResource`, `thumb`), `palette.js` (⌘K), and `views/search.js` / `views/news.js` (and `views/distill.js` for the reader).

Notice: `Route.match` splits `/api/library/{id}` into parts; writes must be `Content-Type: application/json` or get 415; the `html` template tag in `util.js` escapes every inserted value (XSS protection); `api.js` falls back to `mock.js` if `/api/health` does not answer; `saveResource` (`cards.js:150`) ignores a second click while a save is in flight (`:153`); a card image that fails to load is removed so the tinted initial tile underneath shows instead.

**Check yourself**

1. *Who can reach this server, and what stops a malicious web page?* `HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), 0)` (`WebServer.java:91`) listens on this computer only; the `Host` header check (`WebServer.java:123`) refuses names other than localhost, 127.0.0.1, `[::1]` (against "DNS rebinding"); non-JSON writes get 415.
2. *A user requests `/../data/user.json` as a static file. What happens?* `StaticFileHandler` resolves the path inside `web/`, normalises it and checks `file.startsWith(root)`; otherwise it sends 403 (`StaticFileHandler.java:80`).
3. *What is `libraryHandler::add` and why can it be passed as an `ApiHandler`?* A method reference. `ApiHandler` has one method, `handle(ApiRequest)`, and `LibraryHandler.add(ApiRequest)` matches its signature, so the compiler treats it as that interface.

---

## 5. Likely instructor questions, with model answers

Answer in your own words; these show *what is true in this code*. If you are not sure, say so and show the file.

### Classes & Objects

**1. Class vs object here?** `User` is a class (blueprint); the `new User("Guest Coder", "guest", Instant.now())` made in `UserService.load()` is one object. Each search result is an object of a `Resource` subclass.

**2. What is encapsulation in your code?** Private fields plus getters/setters that validate. Example: `User.setHandle` calls `checkHandle`, so an invalid handle never gets stored.

**3. What does `User.copy()` do and why?** It returns a new `User` with the same values. A `CommunityPost` stores a copy of its author (`CommunityService.create`, `CommunityService.java:173`), so the post keeps the name the author had when posting.

### Exception Handling

**4. Why a custom exception hierarchy instead of just `Exception`?** So the code can say *what kind* of problem it is and carry what the web layer needs (error code, hint, HTTP status). One `catch (UnpromptedException)` then covers all five types.

**5. Checked or unchecked? Why?** `UnpromptedException extends Exception`, so it is **checked**: the compiler forces every method that can throw it to declare `throws` or catch it, so no failure is forgotten. We use unchecked ones (`IllegalArgumentException` from `Json.parse`, `IllegalStateException`) for "this should not happen" cases.

**6. Why does a catch block exist at `WebServer.java:135` (`catch (Throwable)`)?** So every request gets an answer. Bugs, even a `StackOverflowError`, are logged to the console; the user gets a generic 500 JSON and never a stack trace.

**7. Some catch blocks do nothing or only rethrow (e.g. `App.openBrowser`, `ApiRequest.parseQuery`, `User.copy`). Is that okay?** Each has a reason in a comment: no browser available is not fatal (the URL is printed anyway); a broken `%`-escape just drops that one parameter; `User.copy` cannot fail because the values were validated already, so it rethrows as `IllegalStateException`. An empty catch is only acceptable when you can say why.

**8. What is try-with-resources?** A `try (...)` that closes the resource automatically, even after an exception. `JsonStore.save` uses it for its `BufferedWriter`; `Http.readBody` for two streams.

**9. What if the disk is read-only when you save?** `JsonStore.save` throws `IOException`; `LibraryService.persist` wraps it in an `UnpromptedException` (500) with a hint; `add`/`update`/`delete` first **undo** their in-memory change so memory equals disk.

### Inheritance & Polymorphism

**10. Show me polymorphism.** Open `Resource.toJson()` (`Resource.java:69`): it calls `getType()` and `describeMeta()`. Then `SearchService.search()` line 165 calls `toJson()` on a list of mixed subclasses. Same call, five different results (table in 3c).

**11. Why is `Resource` abstract?** A "resource" is always one of the five kinds. Abstract methods force every subclass to define its type and meta; the class holds the shared code once.

**12. Why override `equals` and `hashCode`?** The default `equals` compares memory identity. We want "same page" (ignoring `www.`, `#fragment`, trailing `/`) to be equal, so `ArrayList.contains` can de-duplicate and a link cannot be saved twice. `hashCode` must agree with `equals` because resources are also `HashMap` keys in `sortResults`.

**13. Where is `instanceof` used; is it bad style?** `SearchService.relevance` (`SearchService.java:368`) boosts `Documentation`; `NewsService.loadSeed` filters `NewsArticle` (`NewsService.java:184`); `SearchService.search` picks out the `NewsArticle`s that may get a cover picture (`:153`). Fine for a one-off rule; the cleaner alternative is an abstract method like `getBoost()`. `SearchService.gather` also checks `source instanceof DocsSource` (`:211`) to decide what counts as an "online" source; that is a weaker spot, because a new offline source would be counted as online.

### Abstract classes & Interfaces

**14. Interface vs abstract class in your code?** `ContentSource` (interface) has no fields or code and is implemented by five unrelated sources. `Resource` (abstract class) has state, a constructor and finished methods and is extended by five related types. A class can implement many interfaces but extend only one class.

**15. How would you add a sixth source?** Write `class X implements ContentSource` with `getName()` and `search()`, then `sources.add(new X())` in `App.java`. `SearchService` is unchanged (exercise 3).

### Collections

**16. Why `ArrayList` instead of an array?** Result counts vary, and we constantly add, remove, search and sort. An array has a fixed size and none of those methods.

**17. Why `LinkedHashMap` in some places and `HashMap` in others?** `LinkedHashMap` keeps insertion order, which we need for topic order, collection order, and JSON key order. `HashMap` is enough where order does not matter (cache, MIME types).

**18. Where do you add, remove, sort, search?** Add/remove: `LibraryService.add/delete`, `CommunityPost.toggleVote`. Sort: `SearchService.sortResults` and `CommunityService.list`, both with lambda comparators like `(a, b) -> Integer.compare(b.getScore(), a.getScore())` (`SearchService.java:320`). Search: the loop in `LibraryService.find`, `contains` in `addWithoutDuplicates`.

### File I/O

**19. How is data stored?** JSON text files in `data/` (`library.json`, `community.json`, `user.json`), written by `JsonStore`; no database. `data/` is created at first run from `seed/` and is git-ignored.

**20. What is the atomic write for?** Write `library.json.tmp`, then rename it over `library.json`; a crash mid-write damages only the temp file.

**21. What if `data/library.json` is corrupt?** `JsonStore.load` catches the parse error, renames the file to `library.json.broken`, and tries the seed once; if that fails too it starts empty (tested by hand, scenario 8).

### Threads, `synchronized`, and security

**22. What does `synchronized` do here and why?** Only one thread at a time can run any synchronized method of the same object (`LibraryService.add`, `JsonStore.save`, ...). `WebServer` runs 16 worker threads (`WebServer.java:94`), so two requests could change the non-thread-safe `ArrayList` or write the same file at once. `SearchService` uses short `synchronized (cache)` blocks, not whole methods, so slow network calls do not block others. `PageMetaService` does the same: its `synchronized` methods only touch the two `HashMap`s, and the slow download runs outside them in the pool.

**23. How do you prevent a user from making your server fetch localhost?** The check lives in `SafeFetcher.checkUrl` (`SafeFetcher.java:156`; `DistillService.checkUrl` forwards to it): only http/https; rejects `localhost`, `.local`, `.internal`; resolves **all** IPs and rejects loopback/private/link-local/cloud-metadata ranges (and IPv6 forms hiding IPv4, `embeddedIpv4` at `:243`); `SafeFetcher.fetch` re-checks every redirect (`:131`, at most `MAX_REDIRECTS = 3`) because it turns automatic redirects off (`:47`); Distill limits size to 2 MB and time to 8 s. Known limit, written in the code (`SafeFetcher.java:182`): DNS could change between check and connect.

**24. Why loopback only, and why check the Host header?** `InetAddress.getLoopbackAddress()` (`WebServer.java:91`): other computers on the Wi-Fi cannot connect. Without it the default would be every network interface. The `Host` check (`WebServer.java:123`) also refuses requests that arrive under another name, which blocks "DNS rebinding" (a hostile site re-pointing its domain at `127.0.0.1`).

### Design, testing, "what would break"

**25. What if the internet is off?** The four online sources fail with `SourceUnavailableException`; `DocsSource` still works; `gather` sets `offline = true`, adds `seed/search.json` results and a warning. News falls back to a cached list, else `seed/news.json`. Cover pictures are skipped when offline (`if (!offline)` before `enrich`), so there is no waiting for pages that cannot be reached.

**26. What would break if you removed `equals()` from `Resource`?** Duplicates in search, and the library would accept the same link twice. (We tried it: 4 tests fail, including the dedupe and duplicate-save checks.)

**27. What would break if you removed `finally { exchange.close(); }` in `handleApi`?** Honestly, not much on the happy path, because closing the response body already ends the exchange. It is the safety net for any path where that did not happen (for example a failure while sending the error), and the same `finally` prints the request log line, which you would lose.

**28. What would break without the three `catch` clauses in `gather`?** `ExecutionException` is checked, so it would not compile. If you just rethrew it, one failing website would fail the whole search instead of giving partial results plus a warning.

**29. How do you know it works?** `./run.sh test` runs 50 checks (JSON, polymorphism, ranking, distill, SSRF guard, library, user validation, cover-picture parsing, a real server returning 415/400), plus the manual scenarios in section 7.

### AI accountability

**30. Which part did AI write and how did you verify it?** Be honest: a lot of it. What we did: read every file (tours), ran the 50 tests, tried the 11 manual scenarios, and made small changes ourselves (section 6) to prove we understand it. *Only claim what you personally did.*

**31. Point to a bug AI introduced and how it was fixed.** Best verifiable one, in commit `1a9b25d`: the first version read request fields with `Json.getString`, which **quietly converted or ignored wrong types** (e.g. `"tags": "java"` was ignored and a numeric note became text). The review fix added `Json.requireString`/`requireStringList` (`Json.java:421`, `:438`) that return a 400 instead, and tests: "Community: tags as a string -> 400" and "Library: PATCH with a non-text note is rejected". The same commit fixed a Hacker News bug where `<p>` without `</p>` glued sentences together (`Text.htmlToText`).

**32. What else did code review catch?** (a) The server could listen on **all** network interfaces; now loopback only (`WebServer.java:91`). (b) Regular expressions that could take forever on a huge, broken page; now bounded `{0,2000}` quantifiers and an `indexOf` scan (the comment and patterns at `DistillService.java:46-63`, and `removeClutter` at `:265`; `PageMetaService.META_TAG` at `:48` is bounded the same way). (c) Deeply nested JSON could cause a `StackOverflowError`; now `MAX_DEPTH` (`Json.java:31`, test in `TestRunner`). (d) Memory and disk could disagree after a failed write; now the undo in `catch` blocks. (e) Double-clicking Save sent two requests; now `saveResource` (`cards.js:143`) ignores clicks while one is pending (and the server answers 409 for a duplicate anyway). **Caution:** the git history has only a handful of commits and these fixes are already in the first one, so you cannot show a before/after diff. Say "this was found in review of the AI draft; here is the fix and the test", and do not claim a diff.

**33. What is a limitation you know about and would fix next?** The DNS-rebinding gap noted in `SafeFetcher.java:182`; no login (one local user); the front end silently shows sample data if the server is unreachable (it does show a strip); some validation is only in the services, not covered by tests.

**34. Explain one function you did not write, line by line.** Practise with `SearchService.relevance` (`SearchService.java:340`): count query words found in title vs summary/tags, add bonuses for all words/phrase, add a log-scaled popularity score (so 10,000 stars is not 1,000 times better), add a recency decay, and +30 for official docs.

**35. Could a website I visit read my saved library?** It could in the first version: the server sent `Access-Control-Allow-Origin: *` on GET answers, so a page on another site could `fetch("http://localhost:8080/api/library")` and read the reply. A test of the AI-written code found it and we removed the header (`WebServer.sendJson`). Now only our own pages (same origin) can read the API. Writes were already protected because the server requires `Content-Type: application/json`, which makes the browser ask permission first.

### Pictures, background threads and attack surface (added with `PageMetaService` and `SafeFetcher`)

**36. Why do images sometimes appear on the second request and not the first?** `PageMetaService.enrich` starts a lookup for every item without a picture, but only *waits* for the first few, and never longer than the budget (1.5 s in Search, 2.5 s in News). A page that is still loading when the budget ends is left without a picture for this answer, and the download carries on in the pool and is stored by `remember()` (`PageMetaService.java:170`). The next request finds it in the cache (`lookupAsync`, `:152`) and returns it at once. We saw it live: right after starting the app, the first `/api/news` answer had pictures on 8 of 30 stories; a few seconds later 20 of 30 (it varies with the network). DEV and GitHub items already come with an `image` from their own API, so they never wait.

**37. What does the daemon thread do, and why daemon?** `App.warmUpNews` (`App.java:113`) starts a thread named `news-warm-up` that calls `news.getNews("all", 30, false)` once. That fills the news cache and starts the picture downloads before you open the page. A **daemon** thread does not keep the JVM alive: when the user presses Ctrl+C or the main work ends, the program exits without waiting for it. A normal thread would block shutdown while it was still downloading. It also means the server prints its address first and the warm-up does not delay startup. If the warm-up fails (no internet), it only prints `[news] Warm-up skipped: ...`; the first real request simply loads the news itself.

**38. Why a time budget?** Without one, the slowest website in the list would decide how long our page takes. `enrich` computes one `deadline` (`PageMetaService.java:119`) and waits with `future.get(left, TimeUnit.MILLISECONDS)` (`:129`), so the total wait is bounded no matter how many pages are slow. A page that misses it costs the user a picture, not a delay. The same idea is in `SearchService.gather`: 8 seconds for all five sources together (`:208`).

**39. What stops the picture feature (or Distill) from being used to attack the server?** `SafeFetcher` is the only code that downloads a page chosen by someone else, so the rules are in one place: only http/https; no localhost, `.local`, `.internal` or private/link-local IPs, checking **every** address the name resolves to; redirects are followed by hand, at most 3, each one re-checked (so a public page cannot bounce us to `http://127.0.0.1`); a timeout (4 s for pictures, 8 s for Distill); a size cap (200 KB for pictures, 2 MB for Distill), with `readCapped` ignoring the rest; PDFs and images are not downloaded at all. `PageMetaService` adds: only the first 200 KB is read and only `<meta>` tags are looked at, with bounded regexes (`{0,2000}`) so broken HTML cannot hang the search; only `http`/`https` image addresses are kept (`resolve`, `:246`; `Resource.setImage` re-checks), so a `javascript:` address is dropped; tracking pixels are skipped. The server never downloads the image itself; the browser loads it. Test: "PageMeta: javascript: and tracking-pixel images are dropped...". Honest limit: the DNS-rebinding gap (Q23 and Q33).

**40. `lookup()` catches everything, but `Http.getJson` rethrows. Isn't that inconsistent?** No, they answer different questions. `getJson` is part of a search the user asked for, so a failure must reach `gather()` and become a warning. `lookup` is a decoration; its caller wants "a picture or nothing", so there is nothing useful to rethrow. The cost is that a real bug could hide, which is why the `RuntimeException` catch also prints a `[page-meta]` line.

**41. Why is `lookupAsync` `synchronized`, and what is `inFlight` for?** Two requests for the same story at once would otherwise both download the page. Under the lock, the method checks the cache, then `inFlight`, and only then submits a task (`:152-168`), so the second caller gets the first caller's `Future`. The lock is held only for those quick map operations; the download itself runs in the pool.

**42. Why did you move the URL checks out of `DistillService` into `SafeFetcher`?** Two features now fetch other people's pages. One copy of the rules means one place to fix and to test; a second copy in `PageMetaService` could drift and be weaker. `DistillService.checkUrl` and `isPrivateAddress` remain as thin wrappers so existing callers and tests still work (`DistillService.java:114`, `:119`).

---

## 6. "Change it live": eight exercises

Each was **made and tested on a scratch copy** (compiled with `javac --release 11`; tests run) before being written here. Work on your own copy of the project, not the submission. To rebuild and test after a change: `./run.sh test`. Edits that say "add a check" go in `test/TestRunner.java`; the suite starts at 50 checks, so an exercise that adds one ends at "51 passed". After the redesign and the `SafeFetcher` move, all eight exercises were repeated on a fresh scratch copy.

**1. Add a field to Tutorial.** `model/Tutorial.java`, `describeMeta()`. Add one line before `return meta;`:

```java
meta.put("beginnerFriendly", level.equals("Beginner")); // NEW
```
The key now appears in every tutorial's `meta`. Check: in `polymorphicJson()` add a `check(...)` that `Json.asObject(all.get(1).toJson().get("meta")).get("beginnerFriendly")` is `true`. Result: 51 passed. *(A new **stored** field is bigger: constructor, `Resource.build`, `DevToSource.toTutorial`. The cover `image` is an example already done: `Resource.java:37`, `toJson`, `fromJson`.)*

**2. Add and throw a new exception type.** New file `exception/LibraryFullException.java` (copy `NotFoundException`, use `super("LIBRARY_FULL", message, hint, 409)`). In `LibraryService`: add `public static final int MAX_ITEMS = 500;`, `import ...LibraryFullException;`, and just before the `for (SavedResource saved : items)` duplicate loop in `add()` (`LibraryService.java:106`):

```java
if (items.size() >= MAX_ITEMS) {
    throw new LibraryFullException("Your library is full (" + MAX_ITEMS + " items).", "Delete something first.");
}
```
You do **not** write any catch: `WebServer.handleApi` already catches the base class, so the browser gets a 409 envelope. That is the point of the hierarchy. Check: add 501 distinct resources in `libraryChecks` and assert the last `add` throws it. Result: 51 passed.

**3. Add a new `ContentSource`.** New `source/ClassNotesSource.java`: `implements ContentSource`, `getName()` returns `"Class Notes"`, `search()` returns a list holding one `new Tutorial("notes-1", "CSC 151 notes: " + query, "https://example.com/csc151-notes", getName(), "Our own study notes.", "The team", null, new ArrayList<>(), 1, 3, "Beginner")`. In `App.java` after the `DocsSource` line (`:64`): `sources.add(new ClassNotesSource());` and its import. Check: start the app, open `/api/search?q=zzqxj` (a word nothing else matches); the only item is "CSC 151 notes: zzqxj" and `/api/health` now lists "Class Notes". (With a common word like `anything` the item is there but ranked 20th of 32, because real results score higher.) *(Note: `SearchService` treats every source except `DocsSource` as "online" when deciding if everything is offline.)*

**4. Change the ranking weights, and watch a test catch you.** `SearchService.relevance`, the line `score += 30;` under `instanceof Documentation` (`SearchService.java:369`). Change to `score += 0;` and run `./run.sh test`: exactly one check fails: `FAIL Relevance: official docs with the exact phrase rank first`. Put `100` instead and all 50 still pass. Likewise changing the popularity line (`:362`, `Math.min(25, 6 * Math.log10(...))`) to `Math.min(60, 20 * Math.log10(...))` fails the same test. Lesson: tests protect behaviour you care about; change the number and the test or reasoning with it.

**5. Add a validation rule.** `model/User.java`, `checkHandle`, just before the final `return trimmed;` of **`checkHandle`** (`User.java:76`; `checkName` above it has its own `return trimmed;`, so take care):

```java
if (trimmed.equals("admin") || trimmed.equals("unprompted")) {
    throw new InvalidInputException("That handle is reserved.", "Pick a different handle.");
}
```
Check: in `userValidation()` call `user.setHandle("admin")` in a try/catch and assert it threw. `PUT /api/me` with `{"handle":"admin"}` now returns `INVALID_INPUT` "That handle is reserved." with no other change, because everything goes through `checkHandle`.

**6. Add a new API endpoint.** `web/LibraryHandler.java`: add

```java
public ApiResponse count(ApiRequest request) {
    Map<String, Object> json = new LinkedHashMap<>();
    json.put("count", library.count());
    return ApiResponse.ok(json);
}
```
and in `App.registerRoutes` after the library POST: `server.route("GET", "/api/library/count", libraryHandler::count);`. Check: `curl localhost:8080/api/library/count` gives `{"count":0}`; `POST` to the same path gives 405 (`dispatch` knows the path exists but not for POST).

**7. Add a sixth kind of Resource (the classic polymorphism ask).** New `model/Video.java` copying `Tutorial`'s shape: `extends Resource`, one field `minutes`, `getType()` returns `"video"`, `getTypeLabel()` returns `"Video"`, `describeMeta()` puts `minutes`. Then two small edits: in the `switch` of `Resource.build` (`Resource.java:132`, the method `fromJson` calls) add `case "video": return new Video(id, title, url, source, summary, author, publishedAt, tags, score, Json.getInt(meta, "minutes", 5));`, and in `SearchService.TYPES` (`SearchService.java:40`) add `"video"`. If you forget `TYPES`, `counts.get("video")` is `null` and the `(Integer) ... + 1` in `search()` (`:143`) would throw a `NullPointerException` (a 500). Check: build a `Map` with type `video`, call `Resource.fromJson`, assert `instanceof Video` and `meta.minutes`. Result: 51 passed. (The unknown-type hint text in `build()` would not list `video`; cosmetic.)

**8. Add a new sort option.** `SearchService.search()` allows `relevance`, `recent`, `popular`. Add `&& !sort.equals("title")` to that check (`:127`, and the hint text), and in `sortResults` (`:305`) add a branch before `popular`:

```java
} else if (sort.equals("title")) {
    results.sort((a, b) -> a.getTitle().compareToIgnoreCase(b.getTitle())); // A to Z
```
Check: `sortResults(ranked, "title", ...)` in `dedupeAndRanking()` and assert order; or `curl "localhost:8080/api/search?q=java&sort=title"` returns titles A to Z. (The Search page's **Sort** control (Best match / Newest / Most popular) is built from `SORTS` in `views/search.js` (`:13`); it would need one more entry to show it. Result with the check added: 51 passed.)

*Bonus (one line):* `NewsService` static block (`NewsService.java:37`): `TOPICS.put("security", words("security vulnerability exploit breach cve malware"));` makes `/api/news?topic=security` valid (200 instead of 400). The error hint text there is hard-coded and would still not list it.

---

## 7. How to test it yourself

**Commands** (JDK 11 or newer; `run.sh` compiles with `--release 11`)

```
./run.sh test            # compile + 50 checks; look for "50 passed, 0 failed"
./run.sh                 # compile + start; open http://localhost:8080 (Windows: run.bat)
PORT=9000 ./run.sh       # another port
javac --release 11 -d out $(find src -name '*.java') && java -cp out com.unprompted.App   # by hand
```
Handy: `curl -s localhost:8080/api/health`; Ctrl+C stops the app; delete `data/` to reset saved items; add `?mock=1` to the URL for sample data; `UNPROMPTED_NO_BROWSER=1` stops the auto-open.

### Eleven manual scenarios (record the result in the table)

UI map: the left sidebar has **Today, AI News, Search, Distill, Library, Community** and **Profile** (on a phone: a bottom tab bar with Today, News, Search, Library, Community, a Distill button in the top bar, and the avatar for Profile). The top bar has a search field, a **Commands** button (or ⌘K / Ctrl+K) for the palette, a theme toggle and the avatar (your initials), which opens Profile. Each news, search and library row has a **Save** button (it becomes **Saved**) and a **Distill** button; the Distill page itself has a field for pasting a link. Library rows show status, collection and a note; the status, move-to-collection and delete controls appear on hover or focus (on a phone, behind the row's **⋯** button). Single-key shortcuts: `/` focuses search, `?` lists shortcuts, `g` then `t / n / s / d / l / c / p` jumps to a page.

| # | Steps | Expected |
|---|---|---|
| 1 | Open **Search** in the sidebar, search `java` | Result cards from several sources, each with its own type label and footer facts; news and tutorial rows have a cover thumbnail (or a tinted initial tile); the type tabs (All, Tutorials, Docs, Discussions, Repos, News) show counts; the Sort control offers Best match / Newest / Most popular; docs entries near the top; no warnings if online. |
| 2 | `curl "localhost:8080/api/search"` (in the page, pressing Enter on an empty box only puts the cursor back in the field) | 400 "Type something to search for." with a hint; no crash. |
| 3 | Turn Wi-Fi off, search and open **AI News** | A banner ("Live sources aren't answering, so you're reading the saved edition." with a **Check again** button), sample stories from `seed/`; the Sources panel in the sidebar marks the failed sources Down; Docs source still works. Turn Wi-Fi on, search a *new* word (or press **Check again**): live again. |
| 4 | Open **Distill** in the sidebar, paste `https://en.wikipedia.org/wiki/Java_(programming_language)` and press Enter or click **Distill** (pasting a link starts it on its own; or press ⌘K / Ctrl+K, paste, choose "Distill ..."; or click the **Distill** button on any news or search row) | The Distill page opens: title "Java (programming language)", site "Wikipedia", a Key points panel with highlighter bullets, an "On this page" outline, reading minutes (about 17). |
| 5 | Distill `http://localhost:8080`, then `http://192.168.1.1`, then a link to a PDF (same way as scenario 4) | First two: an error panel saying "Links to this computer or a private network can't be distilled." PDF: "That link is a PDF, not a web page." The same from the command line: `curl -X POST -H 'Content-Type: application/json' -d '{"url":"http://localhost:8080"}' localhost:8080/api/distill`. |
| 6 | Click **Save** on a result (the button turns into **Saved**, and an Undo toast appears); double-click it fast; open **Library** in the sidebar | One item only. Saving the same link later from another page: "Already in your library" with a View action (HTTP 409). |
| 7 | Save an item, then in **Library** use the move-to-collection select on its row (hover it) and **Add a note** (or the **New collection** button in the left collections list); stop the app (Ctrl+C), start again | Item, collection, note still there; see `data/library.json`. |
| 8 | Stop the app; put `{not json` into `data/library.json`; start | App starts; Library empty; `data/library.json.broken` exists; console shows a `[store]` line. |
| 9 | Click the avatar (top right) or **Profile** in the sidebar; under **You**, change the handle to `Bad Handle!`, then `ab`, then `maya_builds` | A friendly inline error for each of the first two (the page checks as you type; the server's message can suggest `bad_handle`); the third enables **Save changes**, saves and survives restart. |
| 10 | **Community** in the sidebar, **Share a find**: post with a 3-letter title; then a valid post; up-vote it twice (arrow button in the post's left column); reload | Title error "must be 4–120 characters"; **Post to community** adds it (the list switches to New); the vote goes +1 then back; state kept after reload. |
| 11 | Start the app and, within a few seconds, open **AI News** and note how many rows show a cover picture; wait 10 seconds and click **Refresh** (or `curl -s localhost:8080/api/news` twice and count non-null `"image"` values) | The first answer has fewer pictures; the later one has more (we saw 8 of 30, then 20 of 30; it depends on the network). No error appears either way. With Wi-Fi off there are no pictures, and also no delay. |

Extra: start the app twice ("Port 8080 is already in use"); `curl -H "Host: evil.com" localhost:8080/api/health` gives 403 ("This app only answers requests made to localhost."); `/api/nope` gives a 404 JSON error.

### Bug log template

| ID | Date | Found by | Page / endpoint | Steps to reproduce | Expected | Actual | Severity (low/med/high) | Fixed by / commit | Re-tested? |
|---|---|---|---|---|---|---|---|---|---|
| 1 | | | | | | | | | |

Log who ran what, so each of you can show your contribution to testing and debugging.

---

## 8. Glossary

| Term | Meaning |
|---|---|
| **API / endpoint** | A URL the browser can call, like `/api/search`, that returns data instead of a page. |
| **HTTP method / status** | GET reads, POST creates, PUT/PATCH changes, DELETE removes. Status: 200 OK, 400 bad input, 404 not found, 409 conflict, 415 wrong content type, 422 unprocessable, 500 our bug, 502 other site failed. |
| **JSON** | Text format for data: `{"name":"Maya","tags":["a","b"]}`. |
| **`HttpServer`** | A web server built into the JDK (`com.sun.net.httpserver`). |
| **Loopback / localhost** | The address (`127.0.0.1`) that means "this computer only". |
| **Thread / thread pool** | A thread runs code at the same time as others; a pool reuses a fixed number (16 for the server, one per source for search, 6 for cover pictures). |
| **Daemon thread** | A background thread that does not keep the program alive; `news-warm-up`, `page-meta` and the search pool threads are daemons. |
| **Time budget** | A maximum total wait (`future.get(left, ...)` against one deadline); work that misses it is skipped for now and finished in the background. |
| **`og:image`** | A `<meta>` tag in a web page's HTML naming its preview picture (the one chat apps show); `PageMetaService` reads it. |
| **`synchronized`** | Lets only one thread at a time run that code on the same object. |
| **Lambda** | A short unnamed function: `(a, b) -> a - b`. |
| **Functional interface / method reference** | An interface with one abstract method (`ApiHandler`); `Class::method` is a short lambda that fits it. |
| **`Instant`** | A moment in time (UTC), e.g. `2026-11-28T12:02:37Z`. |
| **`@Override`** | Marks a method that replaces a parent's; the compiler checks it. |
| **Checked exception** | One the compiler forces you to catch or declare with `throws`. |
| **try-with-resources** | `try (X x = ...) {}`: closes `x` automatically. |
| **Atomic write** | All-or-nothing: write a temp file, then rename. |
| **SSRF** | Server-Side Request Forgery: tricking *our server* into fetching an internal address. `SafeFetcher` (used by Distill and cover pictures) prevents it. |
| **DNS rebinding** | A hostile site re-points its name at 127.0.0.1 to reach a local server; the `Host` check blocks it. |
| **Composition** | "Has-a": `SavedResource` holds a `Resource`; versus inheritance "is-a". |
| **Seed** | Starter data in `seed/`, copied into `data/` on first run or used when offline. |
| **Mock** | Fake data in the browser (`mock.js`) used when the server isn't reachable. |
