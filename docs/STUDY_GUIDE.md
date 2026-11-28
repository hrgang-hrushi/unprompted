# Unprompted Study Guide

For: Khadijah Adegbite, Hrushikesh Gangala, Josh Banares Lacara.
Goal: each of you can explain how this app works and answer an instructor's questions **in your own words**, even though AI wrote much of the code.

**How to use this in one evening (about 3 hours)**

1. Everyone reads sections 1-3 (45 min).
2. Take one tour each from section 4 (15 min reading, 15 min teaching the others). The group decides who takes which.
3. Quiz each other on section 5: answer first, then read the model answer.
4. Each person does two exercises from section 6 on a copy of the project, and runs some manual tests from section 7.

Everything below was checked against the code as it is now (4 commits, latest `93504f9`; `./run.sh test` prints `45 passed, 0 failed`). Line numbers like `WebServer.java:131` will drift if the code changes; search for the method name if a line looks off.

---

## 1. The 60-second story

**What it does.** Unprompted helps people who build with AI ("vibe coders") find human-written sources: AI **News**, **Search** across five sources, **Distill** (paste a page, get a clean reading view), a personal **Library**, and a **Community** board.

**How it is built.** A Java program (JDK only) is a small web server. The browser shows HTML/CSS/JavaScript from `web/`. A click makes the JavaScript send an HTTP request to the server; Java does the work and replies with **JSON** (text that describes data, like `{"count":3}`); the JavaScript draws it.

**One real request: you type `java` in Search and press Enter.**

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
 for each Resource: resource.toJson()      <- polymorphism: each subclass adds its own "meta"
    v
 ApiResponse.ok(map)  ->  WebServer.sendJson()  ->  Json.write(map) = JSON text
    v
 BROWSER: api.js parses the JSON; search.js calls resourceCard() for every item
```

The same trip with file and line:

1. `search.js` calls `api.search(...)`; `send()` (`api.js:72`) runs `fetch`.
2. `WebServer.handleApi()` (`WebServer.java:113`) checks the `Host` header (`:123`); `dispatch()` (`:154`) loops over an `ArrayList<Route>` until method and path match.
3. `SearchHandler.search()` (`SearchHandler.java:15`) reads `q`, `type`, `sort` and calls `SearchService.search()` (`SearchService.java:109`).
4. `gather()` (`:165`) returns a cached answer if under 5 minutes old; otherwise it submits one task per `ContentSource` to a thread pool (`:177`) and waits up to 8 seconds in total (`:195`).
5. Each source calls `Http.getJson()` (`Http.java:53`): 6-second timeout, then `Json.parse()`. Any network problem becomes a `SourceUnavailableException`.
6. `addWithoutDuplicates()` (`:246`) uses `ArrayList.contains()`, which calls `Resource.equals()` (same normalised URL = same item).
7. `sortResults()` (`:282`) sorts with a lambda; `search()` counts types and calls `resource.toJson()` (`:141`) for up to 60 items; `sendJson()` (`WebServer.java:198`) writes status 200.

If something throws, `handleApi()` catches it (section 3b) and the browser gets an error JSON instead, such as `{"error":{"code":"INVALID_INPUT","message":"Type something to search for.","hint":"..."}}` (that is a real response from the server for an empty search).

---

## 2. Map of the project

About 5,800 lines of Java (`src/`), a 459-line test file, and about 3,200 lines of JavaScript. Stars mark the **ten files to read first**.

### `src/com/unprompted/` (Java)

| Package | Class (lines) | What it is for |
|---|---|---|
| (root) | `App` (165) ★ | `main`: creates every object, loads data, registers the 14 routes, starts the server. |
| `model` | `Resource` (249) ★ | **Abstract** parent of everything searchable. Shared fields, `toJson()`, `fromJson()`, `equals()`. |
| | `NewsArticle` 56, `Tutorial` 69, `Documentation` 59, `Discussion` 58, `Repository` 64 | The five **subclasses**. Each adds its own field(s) and overrides `getType()`, `getTypeLabel()`, `describeMeta()`. |
| | `SavedResource` 78 | A library item: **has a** `Resource` plus collection, note, status, saved time. |
| | `User` (132) ★ | The local user. Setters validate, so a `User` can never hold a bad handle. |
| | `CommunityPost` 136 | A post; keeps an `ArrayList<String>` of voters and toggles votes. |
| `exception` | `UnpromptedException` (47) ★ and 5 subclasses (18 each) | Our exception hierarchy. Each carries `code`, `hint`, HTTP status. |
| `source` | `ContentSource` (26) ★ | **Interface**: `getName()` and `search(query, limit)`. |
| | `HackerNewsSource` 82, `DevToSource` 159, `GitHubSource` 88, `StackOverflowSource` 65, `DocsSource` 234 | Five classes that `implements ContentSource`. |
| `service` | `SearchService` (381) ★ | Runs all sources in parallel, de-duplicates, ranks, filters. |
| | `NewsService` 212 | News feed with topics, cache, offline fallback. |
| | `DistillService` (975) ★ | Download a page safely (SSRF guard) and extract readable text. Big, but the safety part is only ~200 lines. |
| | `LibraryService` (260) ★ | The saved-items `ArrayList`, saved to `data/library.json`. |
| | `CommunityService` 301, `UserService` 73, `HealthService` 41 | Posts and votes; the profile; "is each source up?". |
| `util` | `JsonStore` (98) ★ | Reads/writes JSON files in `data/` (atomic save, seed copy). |
| | `Json` 523, `Http` 108, `Text` 260 | Hand-written JSON parser/writer; outgoing HTTP calls; text and URL helpers. |
| `web` | `WebServer` (210) ★ | The HTTP server, routing, and the one place errors become responses. |
| | `ApiRequest` 127, `ApiResponse` 31, `ApiHandler` 14 | One request (query, path, JSON body); one response; the functional interface for routes. |
| | `StaticFileHandler` 129 | Serves `web/` files safely. |
| | `Search/News/Distill/Library/Community/Profile/HealthHandler` (21-60 each) | Thin: read the request, call a service, wrap in `ApiResponse`. |

Other folders: `test/TestRunner.java` (45 checks, no JUnit), `seed/` (fallback content), `data/` (your saved data, created on first run, git-ignored), `docs/` (CONTRACT = the API, CONCEPTS = concept map).

**`web/`** (plain JavaScript modules): `index.html` loads `assets/js/main.js`; `router.js` maps `#/search`, `#/library`... to files in `views/`; `api.js` is the only file that talks to Java; `cards.js` draws one result; `store.js` is tiny shared state; `mock.js` is fake data used when the server is unreachable or the URL has `?mock=1`.

---

## 3. The required concepts, as mini-lessons

The rubric needs **Classes & Objects** and **Exception Handling** (mandatory) plus two more. This project clearly covers **Inheritance/Polymorphism**, **Abstract classes/Interfaces**, **Collections** and **File I/O**, so you can name any two of those that you are most comfortable with.

### 3a. Classes & Objects

**What it is.** A class is a blueprint (fields + methods); an object is one thing built from it with `new`. **Encapsulation** means fields are `private` and only reachable through methods that can check the data.

**Where.** `Resource`'s fields are private (`Resource.java:28-36`) and set by a constructor that cleans them:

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

Also: `CommunityPost.toggleVote()` (`CommunityPost.java:53-62`) keeps `votes` and `voters` in step; `App.main()` creates the objects and passes them to each other's constructors (`App.java:52-67`).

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
| `InvalidInputException` | `INVALID_INPUT` | 400 | `User.checkHandle`, `SearchService.search`, `Resource.fromJson` |
| `NotFoundException` | `NOT_FOUND` | 404 | `LibraryService.find`, `CommunityService.find`, `WebServer.dispatch` |
| `DuplicateResourceException` | `DUPLICATE` | 409 | `LibraryService.add` |
| `ContentExtractionException` | `EXTRACTION_FAILED` | 422 | `DistillService.extract` (no readable text), `download` (PDF, 404 page) |
| `SourceUnavailableException` | `SOURCE_UNAVAILABLE` | 502 | `Http.getJson`, `DistillService.download` |

**Where it is caught: three layers.**

1. *Translate low-level to friendly.* `Http.getJson()` catches four different problems and rethrows **one** type (`Http.java:77-90`):

```java
} catch (HttpTimeoutException ex) {
    throw new SourceUnavailableException(sourceName + " took too long to answer.", ...
} catch (IOException ex) {
    throw new SourceUnavailableException("Couldn't reach " + sourceName + " right now.", ...
```

2. *Keep going if one part fails.* `SearchService.gather()` has a `try/catch` per source (`:193-224`): `ExecutionException` (the source threw), `TimeoutException` (too slow), `InterruptedException`. Each becomes a line in `warnings`. `NewsService.fetchLive()` (`:136`) does the same with two separate `try` blocks.
3. *Last stop.* `WebServer.handleApi()` (`:121-151`):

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

**What the user sees.** A JSON error `{ "error": { code, message, hint } }`. `api.js` turns it into an `ApiError` and the page shows the message and hint in a toast or error box. Stack traces go to the console only, never to the browser.

**Other places.** try-with-resources (closes a stream even on error): `Http.readBody` (`:97`), `JsonStore.save` (`:88`), `DistillService.readCapped`. `finally`: `StaticFileHandler.handle`. Multi-catch: `SearchService.seedMatches` (`:262`). **Undo on failure**: `LibraryService.add` removes the new item if saving fails (`:120-125`), so memory and disk never disagree.

**Why.** Four of our five sources are other people's websites; they *will* be slow, down or rate-limited. The rule is "one failing source never fails the search".

**Say it like this:** "We made our own exception hierarchy under `UnpromptedException`; each subclass carries an error code, a hint and an HTTP status. Services throw them when input is bad or a source is down, and `WebServer.handleApi` catches them in one place and turns them into a friendly JSON error. Anything unexpected is caught by `catch (Throwable)`, logged for us, and the user only sees a generic message, so the server never crashes or leaks details."

### 3c. Inheritance & Polymorphism

**What it is.** Inheritance: a subclass `extends` a parent and gets its fields and methods ("is-a"). Polymorphism: you hold a parent-type variable, but Java runs the *real object's* version of an overridden method.

**Where.** `Resource` (abstract) has five subclasses. `Tutorial`:

```java
public class Tutorial extends Resource {
    ...
    super(id, title, url, source, summary, author, publishedAt, tags, score);
    @Override public String getType() { return "tutorial"; }
```

**The polymorphic call site.** `Resource.toJson()` is written once (`Resource.java:68-84`) but calls methods the subclass answers:

```java
json.put("type", getType());
...
json.put("meta", describeMeta());
```

So `search()` does `items.add(resource.toJson())` (`SearchService.java:141`) on a list where each element is a different class. Real output from the running server:

| Real object | `getType()` | `meta` it produces |
|---|---|---|
| `Repository` | `repository` | `{"stars":67355,"language":"Java","forks":21536}` |
| `Tutorial` | `tutorial` | `{"readingMinutes":3,"level":"Beginner"}` |
| `Documentation` | `documentation` | `{"framework":"Java","official":true}` |
| `Discussion` | `discussion` | answers and answered flag |
| `NewsArticle` | `news` | comments count and domain |

Also: `Resource.fromJson()` returns type `Resource` but builds a `Tutorial`, `Repository`... from a `switch` on `"type"` (`:94-142`); `relevance()` uses `instanceof Documentation` (`SearchService.java:345`); `equals()`/`hashCode()` override `Object`'s so two resources with the same normalised URL are equal (`Resource.java:152`).

**Why.** Search, library and JSON files all handle "a Resource" and never need `if (type == tutorial)`. A new kind is one new class plus `Resource.fromJson` (exercise 7).

**Say it like this:** "`Resource` is an abstract parent, and `NewsArticle`, `Tutorial`, `Documentation`, `Discussion` and `Repository` extend it, inheriting the shared fields and `toJson`. Each overrides `describeMeta()` to give its own extra facts. When `SearchService` loops over a list of `Resource` and calls `toJson()`, Java picks the real subclass's `describeMeta()` at run time, which is polymorphism."

### 3d. Abstract classes & Interfaces

**What they are.** An **abstract class** can hold fields, constructors and finished methods *plus* abstract methods with no body; you cannot `new` it. An **interface** is a pure contract (method signatures only, no state) that any class can `implements`.

**Where, side by side.**

| | `Resource` (abstract class) | `ContentSource` (interface) |
|---|---|---|
| File | `model/Resource.java` | `source/ContentSource.java` |
| Has fields/constructor? | Yes: 9 private fields, `protected` constructor | No |
| Has finished code? | Yes: `toJson`, `fromJson`, `equals`, getters | No (just two signatures) |
| Used when | Related things share data and behaviour ("is-a") | Unrelated classes must be treated the same ("can do") |
| Implementers | 5 subclasses (`extends`, only one parent allowed) | 5 sources (`implements`; a class may implement many) |

```java
public interface ContentSource {
    String getName();
    ArrayList<Resource> search(String query, int limit) throws SourceUnavailableException;
}
```

`App.java:58-63` builds the list `ArrayList<ContentSource> sources` with five different classes. `SearchService.gather()` calls `source.search(q, PER_SOURCE_LIMIT)` without knowing which website it is. Bonus: `ApiHandler` is a *functional interface* (one method), which lets routes be written as `libraryHandler::add` (`App.java:123`).

**Why.** `Resource` is abstract because "a resource that is nothing in particular" is meaningless, and the abstract methods *force* every new subclass to say what type it is. `ContentSource` is an interface because Hacker News and a built-in docs list share no data, only a promise to answer `search()`. Adding a source is one class plus one line in `App.java` (exercise 3).

**Say it like this:** "`Resource` is an abstract class because the five result types share fields and code but a plain Resource makes no sense. `ContentSource` is an interface because our five sources have nothing in common except that each can search. So: abstract class for shared state and partial code, interface for a capability that unrelated classes promise."

### 3e. Collections

**What it is.** Ready-made containers from `java.util`. `ArrayList<T>` is a resizable ordered list; `HashMap<K,V>` looks up a value by key; `LinkedHashMap` is a `HashMap` that remembers insertion order.

| Where | Collection | Operation to point at |
|---|---|---|
| `LibraryService.items` (`:33`) | `ArrayList<SavedResource>` | `add(index, x)` newest first (`:119`), `remove`, loops to find by id (`find`, `:185`) |
| `CommunityService.posts` (`:34`) | `ArrayList<CommunityPost>` | filter by tag into a new list, `sort` with a lambda (`:79-88`), `add(0, post)` |
| `CommunityPost.voters` | `ArrayList<String>` | `contains` / `add` / `remove` = the vote toggle (`:53-62`) |
| `SearchService` `sources` (`:47`), `addWithoutDuplicates` (`:246`), `sortResults` (`:282`) | `ArrayList` | the polymorphic source list; `contains` to de-duplicate; `sort(lambda)` |
| `SearchService.cache` (`:54`) | `HashMap<String, CachedSearch>` | lookup by lowercase query |
| `LibraryService.collections()` (`:72`) | `LinkedHashMap<String,Integer>` | counts per collection, in order |
| `NewsService.TOPICS` (`:35`) | `LinkedHashMap<String, ArrayList<String>>` | topic name to its keywords |
| `StaticFileHandler.MIME_TYPES`, `Text.ENTITIES` | `HashMap` | extension to type; `amp` to `&` |

**Why.** Result counts vary, so an `ArrayList` (grows; has `add`, `remove`, `contains`, `sort`) beats an array. Maps are for lookup by name. Small fixed lists (`STATUSES`, `KINDS`, `TYPES`) *are* plain arrays.

**Say it like this:** "The whole library is an `ArrayList<SavedResource>`: `add` puts new items in, `remove` deletes them, and a loop finds one by id. Search results are an `ArrayList<Resource>` that we de-duplicate with `contains` and sort with a comparator. We use a `HashMap` or `LinkedHashMap` when we look things up by a key, like a cached query or a topic name."

### 3f. File I/O

**What it is.** Reading and writing files (`java.nio.file.Files`, `Path`). Streams and writers must be closed, hence try-with-resources.

**Where.** `JsonStore` (`util/JsonStore.java`) is the only class that touches `data/`.

* **Load** (`:45-71`): if `data/library.json` does not exist, copy it from `seed/` (`Files.copy(seed, file)`, `:53`), then `Files.readString` and `Json.parse`. A corrupt file is renamed to `*.broken` and the seed is tried once (`:68`).
* **Save** (`:83-97`) is **atomic**: write a `.tmp` file, then move it over the real one:

```java
try (BufferedWriter writer = Files.newBufferedWriter(temp, StandardCharsets.UTF_8)) {
    writer.write(Json.writePretty(value));
    writer.newLine();
}
try {
    Files.move(temp, target, StandardCopyOption.REPLACE_EXISTING, StandardCopyOption.ATOMIC_MOVE);
```

* `StaticFileHandler.handle` reads `web/` files with `Files.readAllBytes` and refuses `../` tricks (`file.startsWith(root)`, `:80`). Network streams are I/O too (`Http.readBody`).

**Why.** The library and community posts must survive a restart, with no database. Atomic save means a crash in the middle never leaves half a file.

**Say it like this:** "We store data as JSON files in `data/`. `JsonStore.save` writes to a temporary file with try-with-resources and then renames it over the real file, so a crash can't leave a half-written library. On first run `JsonStore.load` copies the starter data from `seed/`, and if a file is corrupt it moves it aside and starts fresh."

---

## 4. Walk the code: three tours

One tour per person is a fair split (about 1,000 lines each to read properly). **The group decides** who takes which. Tour B is the longest: if it feels uneven, move its step 6 (Library/Community/User) to Tour A. After reading, teach the other two using your "check yourself" questions. Everyone still reads section 3.

### Tour A: data and rules (models, exceptions, utilities)

Read in this order, about 15 minutes:

1. `exception/UnpromptedException.java`, then `NotFoundException.java` (18 lines).
2. `model/Resource.java` (abstract parent), then `Tutorial.java` and `Repository.java`.
3. `model/User.java` (validation), `SavedResource.java` (composition), `CommunityPost.java` (voters).
4. `util/JsonStore.java`, then skim `util/Json.java`: `parse`, `readObject`, `enter()` (`:233`), `write`, `requireString` (`:421`). Skim `Text.normalizeUrl` (`:162`) and `containsWord` (`:232`).

Notice: private fields and the `protected` constructor; `describeMeta()` differs per class; `fromJson` is a `switch`; `Json` is a hand-written *recursive descent* parser with a depth limit; `Text.normalizeUrl` makes `https://www.x.com/a/` equal `http://x.com/a#top`.

**Check yourself**

1. *Why does `Resource.fromJson` return `Resource` but you can do `instanceof Tutorial` on the result?* Because the method returns whichever subclass the `"type"` field names (`Resource.java:120`); the declared type is the parent, the real object is the child.
2. *Where does a bad handle get rejected, and with what HTTP status?* In `User.checkHandle`, which throws `InvalidInputException`; the web layer sends status 400 `INVALID_INPUT`.
3. *What goes wrong if a 5,000-deep `[[[[...` is sent as JSON?* Without `enter()`'s limit (`Json.MAX_DEPTH = 100`) the recursive parser would overflow the stack; now `enter()` throws `IllegalArgumentException` and the request gets a 400 (tests in `jsonErrors` and `serverChecks`).

### Tour B: getting content (sources and services)

About 15 minutes of reading plus skimming:

1. `source/ContentSource.java`, then `GitHubSource.java` (88 lines; has its own cache and "stale is better than nothing" `:62`) and `DocsSource.java` (only `search`/`countMatches`, skip the data).
2. `util/Http.java` (the four-way catch).
3. `service/SearchService.java`: `search`, `gather`, `sortResults`, `relevance`.
4. `service/NewsService.java`: `getNews`, `fetchLive`, `tagTopics`, `sortByHotness`.
5. `service/DistillService.java`: only `checkUrl` (`:137`), `isPrivateAddress` (`:183`), `download` (`:252`), `readCapped` (`:320`), and the comment above the regex patterns (`:61`).
6. `service/LibraryService.java` and `CommunityService.java`: look at the "undo if persist fails" pattern, then `UserService.update`.

Notice: thread pool and `Future.get(timeout)`; per-source `try/catch`; relevance is a sum of weighted parts (title 40, summary/tags 15, popularity up to 25, recency up to 10, official docs 30).

**Check yourself**

1. *GitHub is down. What happens?* `Http.getJson` throws `SourceUnavailableException`; `GitHubSource.search` returns its older cached answer if it has one, else rethrows; `gather()` catches it as `ExecutionException`, adds a warning, marks GitHub "down" in `HealthService`, and the other sources still answer. Only if all four online sources fail does `offline` become true and `seed/search.json` get used.
2. *How does Distill stop someone fetching `http://localhost:8080/api/library`?* `checkUrl` refuses `localhost`-like names, then looks up *every* IP of the host (`InetAddress.getAllByName`) and refuses any private one via `isPrivateAddress`; redirects are followed manually with `Redirect.NEVER` and each hop is checked again (`:283`).
3. *Why does `LibraryService.add` call `items.remove(saved)` in a catch block?* If `persist()` fails (disk error), the item is in memory but not on disk; removing it keeps both the same (`:120-125`).

### Tour C: the web layer and front end

1. `web/WebServer.java` (all of it; the center of the app), then `ApiHandler.java`, `ApiRequest.java` (`jsonBody`, `readBody`), `ApiResponse.java`.
2. One handler, `SearchHandler.java` (24 lines), then `LibraryHandler.java`.
3. `web/StaticFileHandler.java` (`handle`).
4. `App.registerRoutes` (`App.java:106-131`): see all 14 routes and the `::` method references.
5. Front end, high level: `web/index.html` (loads `main.js`), `assets/js/main.js` (`boot`), `api.js` (`init`, `send`, the `api` object), `router.js` (`ROUTES`, `onHash`), `cards.js` (`resourceCard`, `META`, `saveResource`), and `views/search.js`.

Notice: `Route.match` splits `/api/library/{id}` into parts; writes must be `Content-Type: application/json` or get 415; the `html` template tag in `util.js` escapes every inserted value (XSS protection); `api.js` falls back to `mock.js` if `/api/health` does not answer; `cards.js:85` ignores a second click while a save is in flight.

**Check yourself**

1. *Who can reach this server, and what stops a malicious web page?* `HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), 0)` (`WebServer.java:91`) listens on this computer only; the `Host` header check (`:123`) refuses names other than localhost, 127.0.0.1, `[::1]` (against "DNS rebinding"); non-JSON writes get 415.
2. *A user requests `/../data/user.json` as a static file. What happens?* `StaticFileHandler` resolves the path inside `web/`, normalises it and checks `file.startsWith(root)`; otherwise it sends 403 (`:80`).
3. *What is `libraryHandler::add` and why can it be passed as an `ApiHandler`?* A method reference. `ApiHandler` has one method, `handle(ApiRequest)`, and `LibraryHandler.add(ApiRequest)` matches its signature, so the compiler treats it as that interface.

---

## 5. Likely instructor questions, with model answers

Answer in your own words; these show *what is true in this code*. If you are not sure, say so and show the file.

### Classes & Objects

**1. Class vs object here?** `User` is a class (blueprint); the `new User("Guest Coder", "guest", Instant.now())` made in `UserService.load()` is one object. Each search result is an object of a `Resource` subclass.

**2. What is encapsulation in your code?** Private fields plus getters/setters that validate. Example: `User.setHandle` calls `checkHandle`, so an invalid handle never gets stored.

**3. What does `User.copy()` do and why?** It returns a new `User` with the same values. A `CommunityPost` stores a copy of its author (`CommunityService.create`, `:173`), so the post keeps the name the author had when posting.

### Exception Handling

**4. Why a custom exception hierarchy instead of just `Exception`?** So the code can say *what kind* of problem it is and carry what the web layer needs (error code, hint, HTTP status). One `catch (UnpromptedException)` then covers all five types.

**5. Checked or unchecked? Why?** `UnpromptedException extends Exception`, so it is **checked**: the compiler forces every method that can throw it to declare `throws` or catch it, so no failure is forgotten. We use unchecked ones (`IllegalArgumentException` from `Json.parse`, `IllegalStateException`) for "this should not happen" cases.

**6. Why does a catch block exist at `WebServer.java:135` (`catch (Throwable)`)?** So every request gets an answer. Bugs, even a `StackOverflowError`, are logged to the console; the user gets a generic 500 JSON and never a stack trace.

**7. Some catch blocks do nothing or only rethrow (e.g. `App.openBrowser`, `ApiRequest.parseQuery`, `User.copy`). Is that okay?** Each has a reason in a comment: no browser available is not fatal (the URL is printed anyway); a broken `%`-escape just drops that one parameter; `User.copy` cannot fail because the values were validated already, so it rethrows as `IllegalStateException`. An empty catch is only acceptable when you can say why.

**8. What is try-with-resources?** A `try (...)` that closes the resource automatically, even after an exception. `JsonStore.save` uses it for its `BufferedWriter`; `Http.readBody` for two streams.

**9. What if the disk is read-only when you save?** `JsonStore.save` throws `IOException`; `LibraryService.persist` wraps it in an `UnpromptedException` (500) with a hint; `add`/`update`/`delete` first **undo** their in-memory change so memory equals disk.

### Inheritance & Polymorphism

**10. Show me polymorphism.** Open `Resource.toJson()` (`:68`): it calls `getType()` and `describeMeta()`. Then `SearchService.search()` line 141 calls `toJson()` on a list of mixed subclasses. Same call, five different results (table in 3c).

**11. Why is `Resource` abstract?** A "resource" is always one of the five kinds. Abstract methods force every subclass to define its type and meta; the class holds the shared code once.

**12. Why override `equals` and `hashCode`?** The default `equals` compares memory identity. We want "same page" (ignoring `www.`, `#fragment`, trailing `/`) to be equal, so `ArrayList.contains` can de-duplicate and a link cannot be saved twice. `hashCode` must agree with `equals` because resources are also `HashMap` keys in `sortResults`.

**13. Where is `instanceof` used; is it bad style?** `SearchService.relevance` (`:345`) boosts `Documentation`; `NewsService.loadSeed` filters `NewsArticle`. Fine for a one-off rule; the cleaner alternative is an abstract method like `getBoost()`. `SearchService.gather` also checks `source instanceof DocsSource` (`:188`) to decide what counts as an "online" source; that is a weaker spot, because a new offline source would be counted as online.

### Abstract classes & Interfaces

**14. Interface vs abstract class in your code?** `ContentSource` (interface) has no fields or code and is implemented by five unrelated sources. `Resource` (abstract class) has state, a constructor and finished methods and is extended by five related types. A class can implement many interfaces but extend only one class.

**15. How would you add a sixth source?** Write `class X implements ContentSource` with `getName()` and `search()`, then `sources.add(new X())` in `App.java`. `SearchService` is unchanged (exercise 3).

### Collections

**16. Why `ArrayList` instead of an array?** Result counts vary, and we constantly add, remove, search and sort. An array has a fixed size and none of those methods.

**17. Why `LinkedHashMap` in some places and `HashMap` in others?** `LinkedHashMap` keeps insertion order, which we need for topic order, collection order, and JSON key order. `HashMap` is enough where order does not matter (cache, MIME types).

**18. Where do you add, remove, sort, search?** Add/remove: `LibraryService.add/delete`, `CommunityPost.toggleVote`. Sort: `SearchService.sortResults` and `CommunityService.list`, both with lambda comparators like `(a, b) -> Integer.compare(b.getScore(), a.getScore())` (`SearchService.java:297`). Search: the loop in `LibraryService.find`, `contains` in `addWithoutDuplicates`.

### File I/O

**19. How is data stored?** JSON text files in `data/` (`library.json`, `community.json`, `user.json`), written by `JsonStore`; no database. `data/` is created at first run from `seed/` and is git-ignored.

**20. What is the atomic write for?** Write `library.json.tmp`, then rename it over `library.json`; a crash mid-write damages only the temp file.

**21. What if `data/library.json` is corrupt?** `JsonStore.load` catches the parse error, renames the file to `library.json.broken`, and tries the seed once; if that fails too it starts empty (tested by hand, scenario 8).

### Threads, `synchronized`, and security

**22. What does `synchronized` do here and why?** Only one thread at a time can run any synchronized method of the same object (`LibraryService.add`, `JsonStore.save`, ...). `WebServer` runs 16 worker threads (`:94`), so two requests could change the non-thread-safe `ArrayList` or write the same file at once. `SearchService` uses short `synchronized (cache)` blocks, not whole methods, so slow network calls do not block others.

**23. How do you prevent a user from making your server fetch localhost?** `DistillService.checkUrl`: only http/https; rejects `localhost`, `.local`, `.internal`; resolves **all** IPs and rejects loopback/private/link-local/cloud-metadata ranges (and IPv6 forms hiding IPv4, `embeddedIpv4`); re-checks every redirect; limits size to 2 MB and time to 8 s. Known limit, written in the code (`:163`): DNS could change between check and connect.

**24. Why loopback only, and why check the Host header?** `InetAddress.getLoopbackAddress()` (`WebServer.java:91`): other computers on the Wi-Fi cannot connect. Without it the default would be every network interface. The `Host` check (`:123`) also refuses requests that arrive under another name, which blocks "DNS rebinding" (a hostile site re-pointing its domain at `127.0.0.1`).

### Design, testing, "what would break"

**25. What if the internet is off?** The four online sources fail with `SourceUnavailableException`; `DocsSource` still works; `gather` sets `offline = true`, adds `seed/search.json` results and a warning. News falls back to a cached list, else `seed/news.json`.

**26. What would break if you removed `equals()` from `Resource`?** Duplicates in search, and the library would accept the same link twice. (We tried it: 4 tests fail, including the dedupe and duplicate-save checks.)

**27. What would break if you removed `finally { exchange.close(); }` in `handleApi`?** Honestly, not much on the happy path, because closing the response body already ends the exchange. It is the safety net for any path where that did not happen (for example a failure while sending the error), and the same `finally` prints the request log line, which you would lose.

**28. What would break without the three `catch` clauses in `gather`?** `ExecutionException` is checked, so it would not compile. If you just rethrew it, one failing website would fail the whole search instead of giving partial results plus a warning.

**29. How do you know it works?** `./run.sh test` runs 45 checks (JSON, polymorphism, ranking, distill, SSRF guard, library, user validation, a real server returning 415/400), plus the manual scenarios in section 7.

### AI accountability

**30. Which part did AI write and how did you verify it?** Be honest: a lot of it. The commits carry `Co-Authored-By: Claude` lines. What we did: read every file (tours), ran the 45 tests, tried the 10 manual scenarios, and made small changes ourselves (section 6) to prove we understand it. *Only claim what you personally did.*

**31. Point to a bug AI introduced and how it was fixed.** Best verifiable one, in commit `1a9b25d`: the first version read request fields with `Json.getString`, which **quietly converted or ignored wrong types** (e.g. `"tags": "java"` was ignored and a numeric note became text). The review fix added `Json.requireString`/`requireStringList` (`Json.java:421`, `:438`) that return a 400 instead, and tests: "Community: tags as a string -> 400" and "Library: PATCH with a non-text note is rejected". The same commit fixed a Hacker News bug where `<p>` without `</p>` glued sentences together (`Text.htmlToText`).

**32. What else did code review catch?** (a) The server could listen on **all** network interfaces; now loopback only (`WebServer.java:91`). (b) Regular expressions that could take forever on a huge, broken page; now bounded `{0,2000}` quantifiers and an `indexOf` scan (`DistillService.java:61`, `removeClutter`). (c) Deeply nested JSON could cause a `StackOverflowError`; now `MAX_DEPTH` (`Json.java:31`, test in `TestRunner`). (d) Memory and disk could disagree after a failed write; now the undo in `catch` blocks. (e) Double-clicking Save sent two requests; now `cards.js:85` ignores clicks while one is pending (and the server answers 409 for a duplicate anyway). **Caution:** the git history has only four commits and these fixes are already in the first one, so you cannot show a before/after diff. Say "this was found in review of the AI draft; here is the fix and the test", and do not claim a diff.

**33. What is a limitation you know about and would fix next?** The DNS-rebinding gap noted in `DistillService` `:163`; no login (one local user); the front end silently shows sample data if the server is unreachable (it does show a strip); some validation is only in the services, not covered by tests.

**34. Explain one function you did not write, line by line.** Practise with `SearchService.relevance` (`:317`): count query words found in title vs summary/tags, add bonuses for all words/phrase, add a log-scaled popularity score (so 10,000 stars is not 1,000 times better), add a recency decay, and +30 for official docs.

**35. Could a website I visit read my saved library?** It could in the first version: the server sent `Access-Control-Allow-Origin: *` on GET answers, so a page on another site could `fetch("http://localhost:8080/api/library")` and read the reply. A test of the AI-written code found it and we removed the header (`WebServer.sendJson`). Now only our own pages (same origin) can read the API. Writes were already protected because the server requires `Content-Type: application/json`, which makes the browser ask permission first.

---

## 6. "Change it live": eight exercises

Each was **made and tested on a scratch copy** (compiled with `javac --release 11`; tests run) before being written here. Work on your own copy of the project, not the submission. To rebuild and test after a change: `./run.sh test`. Edits that say "add a check" go in `test/TestRunner.java`.

**1. Add a field to Tutorial.** `model/Tutorial.java`, `describeMeta()`. Add one line before `return meta;`:

```java
meta.put("beginnerFriendly", level.equals("Beginner")); // NEW
```
The key now appears in every tutorial's `meta`. Check: in `polymorphicJson()` add a `check(...)` that `Json.asObject(all.get(1).toJson().get("meta")).get("beginnerFriendly")` is `true`. Result: 46 passed. *(A new **stored** field is bigger: constructor, `Resource.fromJson`, `DevToSource.toTutorial`.)*

**2. Add and throw a new exception type.** New file `exception/LibraryFullException.java` (copy `NotFoundException`, use `super("LIBRARY_FULL", message, hint, 409)`). In `LibraryService`: add `public static final int MAX_ITEMS = 500;`, `import ...LibraryFullException;`, and at the top of `add()`'s duplicate loop:

```java
if (items.size() >= MAX_ITEMS) {
    throw new LibraryFullException("Your library is full (" + MAX_ITEMS + " items).", "Delete something first.");
}
```
You do **not** write any catch: `WebServer.handleApi` already catches the base class, so the browser gets a 409 envelope. That is the point of the hierarchy. Check: add 501 distinct resources in `libraryChecks` and assert the last `add` throws it. Result: 46 passed.

**3. Add a new `ContentSource`.** New `source/ClassNotesSource.java`: `implements ContentSource`, `getName()` returns `"Class Notes"`, `search()` returns a list holding one `new Tutorial("notes-1", "CSC 151 notes: " + query, "https://example.com/csc151-notes", getName(), "Our own study notes.", "The team", null, new ArrayList<>(), 1, 3, "Beginner")`. In `App.java` after the `DocsSource` line: `sources.add(new ClassNotesSource());` and its import. Check: start the app, open `/api/search?q=anything`; the first item is "CSC 151 notes: anything" and `/api/health` now lists "Class Notes". *(Note: `SearchService` treats every source except `DocsSource` as "online" when deciding if everything is offline.)*

**4. Change the ranking weights, and watch a test catch you.** `SearchService.relevance`, the line `score += 30;` under `instanceof Documentation` (`:346`). Change to `score += 0;` and run `./run.sh test`: exactly one check fails: `FAIL Relevance: official docs with the exact phrase rank first`. Put `100` instead and all 45 still pass. Likewise `Math.min(60, 20 * Math.log10(...))` on the popularity line (`:339`) fails the same test. Lesson: tests protect behaviour you care about; change the number and the test or reasoning with it.

**5. Add a validation rule.** `model/User.java`, `checkHandle`, just before its final `return trimmed;`:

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

**7. Add a sixth kind of Resource (the classic polymorphism ask).** New `model/Video.java` copying `Tutorial`'s shape: `extends Resource`, one field `minutes`, `getType()` returns `"video"`, `getTypeLabel()` returns `"Video"`, `describeMeta()` puts `minutes`. Then two small edits: in `Resource.fromJson`'s `switch` add `case "video": return new Video(id, title, url, source, summary, author, publishedAt, tags, score, Json.getInt(meta, "minutes", 5));`, and in `SearchService.TYPES` add `"video"`. If you forget `TYPES`, `counts.get("video")` is `null` and the `(Integer) ... + 1` in `search()` would throw a `NullPointerException` (a 500). Check: build a `Map` with type `video`, call `Resource.fromJson`, assert `instanceof Video` and `meta.minutes`. Result: 46 passed.

**8. Add a new sort option.** `SearchService.search()` allows `relevance`, `recent`, `popular`. Add `&& !sort.equals("title")` to that check (and the hint text), and in `sortResults` add a branch before `popular`:

```java
} else if (sort.equals("title")) {
    results.sort((a, b) -> a.getTitle().compareToIgnoreCase(b.getTitle())); // A to Z
```
Check: `sortResults(ranked, "title", ...)` in `dedupeAndRanking()` and assert order; or `curl "localhost:8080/api/search?q=java&sort=title"` returns titles A to Z. (The UI's sort menu is in `views/search.js`; it would need one more entry to show it.)

*Bonus (one line):* `NewsService` static block: `TOPICS.put("security", words("security vulnerability exploit breach cve malware"));` makes `/api/news?topic=security` valid (200 instead of 400). The error hint text there is hard-coded and would still not list it.

---

## 7. How to test it yourself

**Commands** (JDK 11 or newer; `run.sh` compiles with `--release 11`)

```
./run.sh test            # compile + 45 checks; look for "45 passed, 0 failed"
./run.sh                 # compile + start; open http://localhost:8080 (Windows: run.bat)
PORT=9000 ./run.sh       # another port
javac --release 11 -d out $(find src -name '*.java') && java -cp out com.unprompted.App   # by hand
```
Handy: `curl -s localhost:8080/api/health`; Ctrl+C stops the app; delete `data/` to reset saved items; add `?mock=1` to the URL for sample data; `UNPROMPTED_NO_BROWSER=1` stops the auto-open.

### Ten manual scenarios (record the result in the table)

| # | Steps | Expected |
|---|---|---|
| 1 | Search `java` | Results from several sources; tabs show counts; docs entries near the top; no warnings if online. |
| 2 | Press Search with an empty box (or `curl "localhost:8080/api/search"`) | 400 "Type something to search for." with a hint; UI shows it, no crash. |
| 3 | Turn Wi-Fi off, search and open News | Offline banner, sample results from `seed/`, warnings per source; Docs source still works. Turn Wi-Fi on, search a *new* word: live again. |
| 4 | Distill `https://en.wikipedia.org/wiki/Java_(programming_language)` | Title "Java (programming language)", site "Wikipedia", outline, key points, reading minutes (about 17). |
| 5 | Distill `http://localhost:8080`, then `http://192.168.1.1`, then a link to a PDF | First two: "Links to this computer or a private network can't be distilled." PDF: "That link is a PDF, not a web page." |
| 6 | Save a result; double-click the Save button fast; open Library | One item only. Saving the same link later: "Already in your Library" (HTTP 409). |
| 7 | Save an item, change its collection, add a note, stop the app (Ctrl+C), start again | Item, collection, note still there; see `data/library.json`. |
| 8 | Stop the app; put `{not json` into `data/library.json`; start | App starts; Library empty; `data/library.json.broken` exists; console shows a `[store]` line. |
| 9 | Profile: handle `Bad Handle!`, then `ab`, then `maya_builds` | A friendly error for each of the first two (the first suggests `bad_handle`); the third saves and survives restart. |
| 10 | Community: post with a 3-letter title; then a valid post; up-vote it twice; reload | Title error "must be 4-120 characters"; post appears; vote goes +1 then back; state kept after reload. |

Extra: start the app twice ("Port 8080 is already in use"); `curl -H "Host: evil.com" localhost:8080/api/health` gives 403; `/api/nope` gives a 404 JSON error.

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
| **Thread / thread pool** | A thread runs code at the same time as others; a pool reuses a fixed number (16 for the server, one per source for search). |
| **`synchronized`** | Lets only one thread at a time run that code on the same object. |
| **Lambda** | A short unnamed function: `(a, b) -> a - b`. |
| **Functional interface / method reference** | An interface with one abstract method (`ApiHandler`); `Class::method` is a short lambda that fits it. |
| **`Instant`** | A moment in time (UTC), e.g. `2026-11-28T12:02:37Z`. |
| **`@Override`** | Marks a method that replaces a parent's; the compiler checks it. |
| **Checked exception** | One the compiler forces you to catch or declare with `throws`. |
| **try-with-resources** | `try (X x = ...) {}`: closes `x` automatically. |
| **Atomic write** | All-or-nothing: write a temp file, then rename. |
| **SSRF** | Server-Side Request Forgery: tricking *our server* into fetching an internal address. Distill's guard prevents it. |
| **DNS rebinding** | A hostile site re-points its name at 127.0.0.1 to reach a local server; the `Host` check blocks it. |
| **Composition** | "Has-a": `SavedResource` holds a `Resource`; versus inheritance "is-a". |
| **Seed** | Starter data in `seed/`, copied into `data/` on first run or used when offline. |
| **Mock** | Fake data in the browser (`mock.js`) used when the server isn't reachable. |
