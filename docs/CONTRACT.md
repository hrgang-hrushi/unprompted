# Unprompted — shared build contract

Unprompted is the CSC 151 final project (Java) for Khadijah Adegbite, Hrushikesh Gangala
and Josh Banares Lacara. It is a hub for "vibe coders" (people who build mostly with AI) to
find reliable, human-written sources so their projects become more original, accurate and
human-driven.

Tagline: **"The human layer for AI-built projects."**

This file is the single source of truth that the backend (Java) and the frontend (web UI)
are built against. Do not change it without updating both sides.

## Stack (fixed)

- **Java 11+, standard JDK only. No Maven/Gradle, no external jars.** HTTP server is
  `com.sun.net.httpserver.HttpServer`; outbound calls use `java.net.http.HttpClient`.
- Compile with `javac --release 11`. Run scripts: `run.sh` (macOS/Linux) and `run.bat` (Windows).
  App listens on `http://localhost:8080` (override with env `PORT`), and prints the URL.
- Frontend: **plain HTML + CSS + vanilla JS (ES modules), no build step, no npm.** Lives in
  `web/` and is served by the Java server as static files. Fonts are self-hosted in
  `web/assets/fonts/` (woff2) so the UI looks right offline.
- Persistence: JSON files in `data/` (created at first run): `library.json`,
  `community.json`, `user.json`.

## Layout

```
unprompted/
  src/com/unprompted/...      Java sources (see "Java design")
  web/index.html              single-page app shell
  web/assets/css/*.css        design tokens + components
  web/assets/js/*.js          ES modules (router, api client, views)
  web/assets/fonts/*.woff2
  web/assets/img/...          icons (inline SVG sprite preferred)
  data/                       runtime JSON storage (gitignored except seeds)
  seed/                       bundled fallback content (JSON) used when offline
  docs/                       CONTRACT.md, CONCEPTS.md, design notes
  run.sh, run.bat, README.md
```

## Java design (must visibly demonstrate the 4 proposal concepts)

The proposal promises: **Classes & Objects, Exception Handling, Inheritance & Polymorphism,
Collections (ArrayList)**. Every one of these must be obvious to a grader reading the code,
with short teaching comments (`// CONCEPT: Polymorphism — ...`) at the key spots.

Packages under `src/com/unprompted/`:

- `App.java` — `main`: builds services, starts `WebServer`, prints URL, tries to open browser.
- `model/`
  - `Resource` (**abstract**): `id, title, url, source, summary, author, publishedAt (Instant),
    tags (ArrayList<String>), score (int)`. Abstract methods `getType()`, `getTypeLabel()`,
    `describeMeta()` (returns type-specific map). Concrete `toJson()` that calls the abstract
    ones (template method → polymorphism). `equals/hashCode` on normalized URL.
  - Subclasses: `NewsArticle` (commentCount), `Tutorial` (readingMinutes, level),
    `Documentation` (language/framework, official boolean), `Discussion` (answerCount, answered),
    `Repository` (stars, language). Each overrides `getType/getTypeLabel/describeMeta`.
  - `SavedResource` — **composition**: holds a `Resource` plus `savedAt, collection, note, status`.
  - `User` — `name, handle, joinedAt`; `getInitials()`; validation in setters throwing
    `InvalidInputException`.
  - `CommunityPost` — `id, title, url, body, kind, tags, author (User snapshot), votes,
    createdAt, voters (ArrayList<String>)`.
- `exception/` — `UnpromptedException` (base, has `code`, `hint`, `httpStatus`), and subclasses
  `SourceUnavailableException` (502), `InvalidInputException` (400), `NotFoundException` (404),
  `DuplicateResourceException` (409), `ContentExtractionException` (422).
- `source/` — interface `ContentSource { String getName(); ArrayList<Resource> search(String q, int limit) throws SourceUnavailableException; }`
  Implementations: `HackerNewsSource` (hn.algolia.com), `DevToSource` (dev.to/api),
  `GitHubSource` (api.github.com/search/repositories), `StackOverflowSource`
  (api.stackexchange.com, site=stackoverflow; responses are gzip — handle it),
  `DocsSource` (curated offline list of official docs: MDN, Java SE API, Python docs, React,
  Spring, Node, OpenAI/Anthropic docs, etc. matched by keyword → `Documentation`).
  All network calls: 6s timeout, User-Agent `Unprompted-StudentProject/1.0`.
- `service/`
  - `NewsService` — AI news from HN (AI/LLM/agent queries, sorted by date, min points) + dev.to
    tag `ai`; topic filter; 10-minute in-memory cache; on any `SourceUnavailableException`
    falls back to `seed/news.json` and sets `offline=true` + warning.
  - `SearchService` — queries all sources (in parallel is fine), catches per-source failures
    into `warnings` (one failing source must never fail the search), dedupes by URL, ranks
    (title match, score, recency, official docs boost), filters by type, counts per type.
  - `DistillService` — "Online Data Collection": fetch a URL, parse HTML with regex/simple
    scanning (strip script/style/nav/footer), extract title, site name, meta description,
    author, headings, paragraphs, code blocks, list items, links; compute word count,
    reading minutes (230 wpm) and 3–5 key points (first sentences of top paragraphs).
    Rejects non-http(s) and localhost/private IPs (`InvalidInputException`).
  - `LibraryService`, `CommunityService`, `UserService` — CRUD over `ArrayList`s, persisted
    via `JsonStore`.
- `util/` — `Json` (small hand-written JSON parser → Map/List/String/Number/Boolean/null, and a
  writer), `JsonStore` (load/save files atomically), `Http` helper, `Text` (slug, html unescape).
- `web/` — `WebServer` (routes, static files with correct content types, JSON responses,
  maps `UnpromptedException` → error envelope, unknown exceptions → 500 `INTERNAL`),
  one handler class per area is fine.

Also a tiny `test/` runner (`TestRunner.java`, plain `main`, no JUnit) covering Json parsing,
ranking, distill extraction on a fixture, and library duplicate detection. `run.sh test` runs it.

## HTTP API

All responses are JSON (`application/json; charset=utf-8`). Times are ISO-8601 UTC strings.

### Error envelope (any 4xx/5xx)
```json
{ "error": { "code": "SOURCE_UNAVAILABLE", "message": "Couldn't reach GitHub right now.", "hint": "Results from other sources are still shown. Try again in a minute." } }
```
Codes: `INVALID_INPUT` 400, `NOT_FOUND` 404, `DUPLICATE` 409, `EXTRACTION_FAILED` 422,
`SOURCE_UNAVAILABLE` 502, `INTERNAL` 500.

Public demo only (`PUBLIC_MODE=true`, see "Public demo mode" below): `RATE_LIMITED` 429 (with a
`Retry-After` header, in seconds) and `FORBIDDEN` 403. The hosting platform can also answer
`STARTING` 503 (with `Retry-After`) while the container wakes up.

### Resource object (shared shape)
```json
{
  "id": "hn-41234567",
  "type": "news",               // news | tutorial | documentation | discussion | repository
  "typeLabel": "AI News",       // News→"AI News", Tutorial, Documentation, Discussion, Repository
  "title": "Anthropic releases ...",
  "url": "https://...",
  "source": "Hacker News",      // Hacker News | DEV Community | GitHub | Stack Overflow | Official Docs
  "summary": "Plain-text 1–3 sentences (may be empty string)",
  "image": "https://…/cover.jpg",   // cover picture URL (http/https only) or null — always present
  "author": "pg",
  "publishedAt": "2026-11-26T14:03:00Z",   // may be null
  "tags": ["llm", "agents"],
  "score": 412,                 // points / reactions / stars / votes
  "meta": { }                   // type-specific, see below
}
```
`image`: a plain URL the browser loads directly (not proxied), or `null` when unknown.
DEV Community items use the article's cover/social image; GitHub repositories use GitHub's
social preview card; Hacker News items get the linked page's `og:image`/`twitter:image`
(tracking pixels and non-http(s) URLs are dropped). For HN items with an empty summary, the
page's `og:description`/meta description (plain text, ≤ ~220 chars) fills `summary`.
Enrichment is best-effort: `/api/news` waits at most ~2.5 s (search: ~1.5 s) for the top 12
items, lookups continue in the background and are cached for 60 min, so a second request
usually has more images. Any failure just leaves `image: null`. Seed/offline items may be `null`.

`meta` by type:
- news: `{ "comments": 120, "domain": "anthropic.com" }`
- tutorial: `{ "readingMinutes": 7, "level": "Beginner" }`  (Beginner|Intermediate|Advanced)
- documentation: `{ "framework": "React", "official": true }`
- discussion: `{ "answers": 4, "answered": true }`
- repository: `{ "stars": 15234, "language": "TypeScript", "forks": 812 }`

### Endpoints
- `GET /api/health` → `{ "ok": true, "version": "1.0.0", "sources": [{ "name": "GitHub", "status": "up" }] }`
  (status: up | down | unknown; based on last call). In public mode the object also has `"publicMode": true`
  (the field is absent otherwise); the page then keeps the visitor's library, profile and posts in the browser
  (see "Public demo mode" below).
- `GET /api/news?topic=all|models|agents|tools|research|policy&limit=30`
  → `{ "items": [Resource], "fetchedAt": "...", "offline": false, "warnings": [] }`
- `GET /api/search?q=...&type=all|news|tutorial|documentation|discussion|repository&sort=relevance|recent|popular`
  → `{ "query": "...", "items": [Resource], "counts": { "all": 42, "tutorial": 10, ... }, "tookMs": 840, "offline": false, "warnings": ["Stack Overflow didn't respond"] }`
  Empty/blank `q` → 400 `INVALID_INPUT`.
- `GET /api/search/suggest?q=rea` → `{ "suggestions": ["react hooks", "react server components"] }` (static list + library titles; fast, no network)
- `POST /api/distill` body `{ "url": "https://..." }`
  → `{ "url", "title", "siteName", "description", "author", "readingMinutes", "wordCount",
       "headings": ["..."], "keyPoints": ["..."],
       "blocks": [{ "kind": "h2|h3|p|code|li|quote", "text": "..." }],
       "links": [{ "text": "...", "url": "..." }], "fetchedAt": "..." }`
- `GET /api/library` → `{ "items": [SavedResource], "collections": [{ "name": "Inbox", "count": 3 }] }`
  SavedResource = `{ "id": "lib-...", "resource": Resource, "savedAt", "collection": "Inbox", "note": "", "status": "to-read|in-progress|done" }`
- `POST /api/library` body `{ "resource": Resource, "collection"?: "Inbox", "note"?: "", "status"?: "to-read", "savedAt"?: "2026-11-26T14:03:00Z" }`
  → 201 SavedResource; 409 `DUPLICATE` if URL already saved. `status` and `savedAt` are optional (defaults:
  "to-read" and now) so "Undo delete" can restore an item exactly; `savedAt` must be a valid ISO time, not in
  the future (else 400). Items are listed newest `savedAt` first, so a restored item returns to its old place.
  Body fields of the wrong JSON type (e.g. `tags` as a string) are 400 `INVALID_INPUT` on every POST/PATCH/PUT.
- `PATCH /api/library/{id}` body any of `{ "collection", "note", "status" }` → SavedResource
- `DELETE /api/library/{id}` → `{ "deleted": true }`
- `GET /api/community?sort=top|new&tag=` → `{ "posts": [Post], "tags": [{ "name": "prompting", "count": 4 }] }`
  Post = `{ "id", "kind": "resource|discovery|improvement", "title", "url": null|"...", "body",
           "tags": [], "author": { "name", "handle", "initials" }, "votes": 12, "votedByMe": false, "createdAt" }`
- `POST /api/community` body `{ "kind", "title", "url"?, "body", "tags": [] }` → 201 Post.
  Validation: title 4–120 chars, body 10–2000, url optional but must be http(s), max 5 tags.
- `POST /api/community/{id}/vote` → `{ "votes": 13, "votedByMe": true }` (toggle)
- `GET /api/me` → `{ "name", "handle", "initials", "joinedAt", "stats": { "saved": 4, "posts": 1, "votesReceived": 7 } }`
- `PUT /api/me` body `{ "name", "handle" }` → same shape. Handle: 3–20 chars `[a-z0-9_]`.

Seed data: `seed/news.json` (≥20 realistic AI news Resources), `seed/search.json`
(≥30 mixed-type Resources used when all sources fail), `seed/community.json` (6–8 posts by
3–4 fictional users) copied to `data/` on first run. Default user: name "Guest Coder",
handle "guest".

## UI scope (frontend)

Single-page app with hash routes:
- `#/` **Today** — greeting, search hero, top AI stories, "Fresh tutorials", library snapshot, community pulse.
- `#/news` **AI News** — topic chips, featured story + feed, refresh, offline banner.
- `#/search?q=` **Search** — type tabs with counts, sort, result cards that look different per type
  (polymorphism made visible), save-to-library, "Distill" action, per-source warnings.
- `#/distill?url=` **Distill** — paste a URL, get a clean reading view: key points, outline,
  reading time, code blocks, links; save to library.
- `#/library` **Library** — collections sidebar, status (to-read / in-progress / done) board or list,
  notes, move between collections, delete with undo.
- `#/community` **Community** — top/new, tag filter, upvote, compose post (kind, title, url, body, tags) with validation.
- `#/profile` **Profile** — edit name/handle, stats, theme toggle (system/light/dark).
Global: ⌘K / Ctrl+K command palette, keyboard shortcuts (`/` focus search, `g n` news, etc.),
toasts, skeleton loaders, empty states, friendly error states that show `error.message` + `hint`,
light & dark themes, fully responsive down to 360px, visible focus rings, reduced-motion support.

## Public demo mode (`PUBLIC_MODE=true`)

Only used by the public demo deployment (see `DEPLOY.md`). Without this environment variable the app
behaves exactly as described above: one local user, data saved in `data/`, reachable from localhost only.
Every endpoint, request and response shape above stays the same; what changes around them:

- **Per-visitor data.** The first request to `/` or `/api/*` (except `/api/health`) sets the cookie `up_sid`
  (random 128-bit id plus a signature; `HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000`, and `Secure` when
  `X-Forwarded-Proto: https`). The profile, library, votes and community posts a visitor creates belong to that
  cookie only, live in memory only (nothing is written to disk) and are lost when the server restarts.
  Limits: 500 visitors at once (least recently used is dropped), 24 hours idle, 200 library items and
  20 community posts per visitor (more is `400 INVALID_INPUT`). The seed community posts are shown to everybody;
  posts written by other visitors are never shown.
- **Browser-held state (UI).** When `GET /api/health` says `"publicMode": true`, the page does not send
  `/api/library*`, `/api/me`, `POST /api/community` or `POST /api/community/{id}/vote` to the server at all. A script
  (`web/assets/js/local-backend.js`) answers them from `localStorage` (key `unprompted.demo.v1`, same request and
  response shapes, same error codes) so the data does not depend on which server instance answers; `GET /api/community`
  is fetched once for the shared seed posts and merged with the visitor's own posts and votes. The per-visitor server
  state above (cookie `up_sid`) stays implemented for single-instance hosts but the page no longer uses it. Rate limits
  are per server instance, so on a host that runs several instances a determined visitor can exceed them.
- **Rate limits, per client IP** (`X-Client-IP` set by the Worker, else the socket address), as token buckets:
  120 requests/min for `/api/*` overall, 20/min for `GET /api/search`, 6/min for `POST /api/distill`, 10/min for
  all non-GET requests. At most 4 Distill downloads run at once. When a limit is hit:
  `429` with `Retry-After: <seconds>` and `{ "error": { "code": "RATE_LIMITED", "message": "...", "hint": "Wait N seconds and try again." } }`.
  `GET /api/health` is never limited and never sets a cookie.
- **Origin check.** A non-GET request whose `Origin` (or, without it, `Referer`) is not the site's own origin
  (`X-Forwarded-Proto` + `X-Forwarded-Host`, else `Host`), or whose `Sec-Fetch-Site` is `cross-site`/`same-site`,
  is refused with `403 FORBIDDEN`. Requests without these headers (curl, tests) are accepted.
  The localhost-only `Host` allowlist is not applied (the container is only reachable through the Worker).
- **Security headers** on every response: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
  `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  and a `Content-Security-Policy` (own scripts/styles/fonts/connections only, `https:` and `data:` images, the one inline
  script in `index.html` allowed by its SHA-256 hash).
- **Environment:** `PUBLIC_MODE` (`true`/`1`), `PORT`, and `BIND_ADDRESS` (default: loopback; `0.0.0.0` in public mode).
