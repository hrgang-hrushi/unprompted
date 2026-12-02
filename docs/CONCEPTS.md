# Where the Java concepts live

Use this map in the presentation. The proposal promised four concepts: Classes & Objects,
Exception Handling, Inheritance & Polymorphism, and Collections. Composition and interfaces
are extra. In the code, look for `// CONCEPT: <name>` comments; each one marks a spot worth
showing on a slide.

All paths below are under `src/com/unprompted/` unless they start with `test/`.

## 1. Classes & Objects

| Where | What to point out |
|---|---|
| `model/Resource.java` (fields, constructor, getters/setters) | Private fields (`title`, `url`, `score`, ...) reached only through getters and setters. This is encapsulation. Each search result is one object of a Resource class. |
| `model/User.java`: `setHandle()`, `checkHandle()`, `getInitials()` | The setters check new values before storing them, so a `User` can never hold an invalid handle. `getInitials()` is behaviour that belongs to the object ("Maya Chen" becomes "MC"). |
| `model/CommunityPost.java`: `toggleVote()`, `hasVoted()` | The object manages its own state: one method call adds or removes a vote and keeps `votes` and `voters` in sync. |
| `App.java`: `main()` | The program is built out of objects that each have one job (sources, services, handlers, server). `main` creates them and connects them. |
| `service/LibraryService.java`, `CommunityService.java`, `UserService.java` | Each service class owns its data and the only methods allowed to change it. |

## 2. Exception Handling

| Where | What to point out |
|---|---|
| `exception/UnpromptedException.java` + 5 subclasses | A custom exception hierarchy. The base class holds `code`, `hint` and `httpStatus`. The subclasses (`InvalidInputException` 400, `NotFoundException` 404, `DuplicateResourceException` 409, `ContentExtractionException` 422, `SourceUnavailableException` 502) only choose a code and status. |
| `web/WebServer.java`: `handleApi()` | One `try / catch / catch / finally`. A caught `UnpromptedException` becomes a friendly JSON error. Anything else (`catch (Throwable)`, which even covers a `StackOverflowError`) becomes a generic 500 response, and the stack trace goes to the console, never to the user. `finally` always closes the connection and logs the request. |
| `util/Http.java`: `getJson()` | Catches `HttpTimeoutException`, `IOException`, `IllegalArgumentException` and `InterruptedException` separately, and re-throws each as one friendly `SourceUnavailableException` ("GitHub took too long to answer."). `readBody()` uses try-with-resources with two streams. |
| `service/SearchService.java`: `gather()` | Each source gets its own try/catch (`ExecutionException`, `TimeoutException`, `InterruptedException`), so one failing website becomes a warning instead of a failed search. |
| `service/NewsService.java`: `fetchLive()` and `getNews()` | `fetchLive()` has two separate try/catch blocks: if Hacker News is down, DEV Community still shows. If both fail, `getNews()` falls back to an earlier cached list, or else to `seed/news.json` (via `loadSeed()`) with `offline: true`. |
| `service/LibraryService.java`: `add()` | Throws `DuplicateResourceException` when the same URL is saved twice. `persist()` turns a disk `IOException` into a friendly message. |
| `util/SafeFetcher.java`: `checkUrl()`, `fetch()`, `readCapped()`; `service/DistillService.java`: `download()`, `extract()` | The URL safety code lives in `SafeFetcher` (shared with `PageMetaService`). `checkUrl()` throws `InvalidInputException` (bad or unsafe URLs). Network errors become `SourceUnavailableException`; too many redirects, PDFs, images and empty pages throw `ContentExtractionException`. `readCapped()` uses try-with-resources. |
| `service/PageMetaService.java`: `lookup()`, `enrich()` | Cover pictures are a "nice to have", so `lookup()` catches **every** failure (unsafe URL, timeout, 404, broken HTML) and returns an empty answer instead of an error. `enrich()` waits on futures with a time budget and treats `TimeoutException` as "show it without a picture for now". |
| `util/JsonStore.java`: `save()`, `load()` | `save()` uses try-with-resources on a `BufferedWriter`, then a safe rename so a crash never leaves a half-written file. `load()` catches a corrupt file, moves it aside, retries once from the seed, and otherwise starts empty. |
| `service/LibraryService.java`, `CommunityService.java`, `UserService.java` | If saving to disk fails, the catch block **undoes** the in-memory change before re-throwing, so what you see always matches what's on disk. |
| `web/StaticFileHandler.java`: `handle()` | `finally { exchange.close(); }` runs on every path out of the method: early returns, success and errors. |
| `test/TestRunner.java`: `libraryDuplicates()` | `try / finally` deletes the temp folder even if a check throws. |

## 3. Inheritance & Polymorphism

| Where | What to point out |
|---|---|
| `model/Resource.java` (abstract) | You can't create a plain `Resource`. It declares `getType()`, `getTypeLabel()` and `describeMeta()` as **abstract**. |
| `model/NewsArticle`, `Tutorial`, `Documentation`, `Discussion`, `Repository` | Five subclasses `extend Resource`. Each adds its own fields (comments, reading time, framework, answers, stars) and `@Override`s the three abstract methods. |
| `model/Resource.java`: `toJson()` | The template method. It is written once, but its calls to `getType()` and `describeMeta()` run the subclass's version, so each kind produces a different `meta` object. In the UI every result uses the same card, but each type fills the card with its own left column, kicker label and footer facts (points and comments, reading time and level, framework and "Official", answered and answer count, language, stars and forks). News and tutorial rows also get a cover thumbnail, or a tinted tile with the site's initial when the picture is missing. That left column and footer are where this polymorphism is visible. |
| `model/Resource.java`: `fromJson()` | The return type is `Resource`, but the object it returns is a `Tutorial`, `Repository`, ..., chosen from the `"type"` field. |
| `model/Resource.java`: `equals()` / `hashCode()` | Overrides `Object`'s methods so that two resources linking to the same page count as equal. `ArrayList.contains()` relies on this for dedupe and duplicate detection. |
| `service/SearchService.java`: `relevance()` | `instanceof Documentation` checks the real class at run time to give official docs a ranking boost. |
| `exception/*` | The exception classes also use inheritance: `catch (UnpromptedException ex)` catches all five subclasses. |

## 4. Collections (ArrayList first)

| Where | What to point out |
|---|---|
| `service/LibraryService.java`: `items` | The whole library is an `ArrayList<SavedResource>`. The code uses `add(0, x)` for newest-first order, `remove(x)`, `size()`, and loops to find by id or count per collection. |
| `service/CommunityService.java`: `posts`, `tagCounts()`, `list()` | An `ArrayList<CommunityPost>` that is filtered by tag, sorted with a comparator (top/new), and counted per tag. |
| `model/CommunityPost.java`: `voters` | An `ArrayList<String>` of handles. `contains()`, `add()` and `remove()` implement the up-vote toggle. |
| `service/SearchService.java`: `sources`, `addWithoutDuplicates()`, `sortResults()` | `ArrayList<ContentSource>` (polymorphic list), dedupe with `contains()`, and sorting by relevance, recency or popularity. |
| `model/Resource.java`: `tags` | Every resource has an `ArrayList<String>` of tags. |
| `service/DistillService.java`: `scanBlocks()`, `keyPoints()` | The reading view is built up as `ArrayList<Block>`, then outline, key points and links. |
| `HashMap` / `LinkedHashMap` | Used where a lookup is natural: entity names in `util/Text.java`, MIME types in `web/StaticFileHandler.java`, the GitHub cache in `source/GitHubSource.java`, news topics in `service/NewsService.java`, and source health in `service/HealthService.java`. |

## Bonus: Interfaces

| Where | What to point out |
|---|---|
| `source/ContentSource.java` | An interface with two methods: `getName()` and `search(q, limit)`. |
| `HackerNewsSource`, `DevToSource`, `GitHubSource`, `StackOverflowSource`, `DocsSource` | Five unrelated classes `implement` the same interface. `SearchService` loops over `ArrayList<ContentSource>` and calls `search()` without knowing which website it is talking to. Adding a sixth source is one new class and one line in `App.java`. |
| `web/ApiHandler.java` | A functional interface. Routes are registered with method references like `libraryHandler::add` in `App.registerRoutes()`. |

## Bonus: Composition

| Where | What to point out |
|---|---|
| `model/SavedResource.java` | A saved item **has a** `Resource` and adds `savedAt`, `collection`, `note` and `status`. It doesn't extend `Resource`, so any of the five kinds can be saved without new code. |
| `model/CommunityPost.java` | A post **has a** `User` (its author). `CommunityService.create()` stores a copy (`me.copy()`), so the post keeps the author's details as they were when it was written. |
| `App.java` | Services are built from other objects passed into their constructors (for example, `SearchService` receives its sources, `JsonStore`, `HealthService` and `LibraryService`). |

## How to demo it quickly

```
./run.sh test     # 53 checks: JSON (incl. nesting limit), polymorphic toJson/fromJson, dedupe,
                  # ranking, distill extraction, SSRF guard (incl. IPv6 tricks), duplicate saves,
                  # handle validation, a real server rejecting non-JSON bodies (415), and
                  # cover-picture parsing (og:image, relative URLs, broken HTML, unsafe URLs)
./run.sh          # then open http://localhost:8080
```

Turn off Wi-Fi and search again to show the exception handling: the page still works, and
it shows the "saved edition" offline banner (with a **Check again** button), the warnings for each source, and the Sources panel in the sidebar marks them Down.
