// Fixture data for the demo/mock layer. Shapes match docs/CONTRACT.md exactly.
// Times are generated relative to "now" so relative dates always look fresh.

const H = 3600 * 1000;
export const ago = (hours) => new Date(Date.now() - hours * H).toISOString();

const news = (id, title, url, source, author, hours, score, comments, tags, summary = "") => ({
  id, type: "news", typeLabel: "AI News", title, url, source, summary, author,
  publishedAt: ago(hours), tags, score,
  meta: { comments, domain: (() => { try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; } })() },
});
const tut = (id, title, url, author, hours, score, minutes, level, tags, summary) => ({
  id, type: "tutorial", typeLabel: "Tutorial", title, url, source: "DEV Community", summary, author,
  publishedAt: ago(hours), tags, score, meta: { readingMinutes: minutes, level },
});
const doc = (id, title, url, framework, tags, summary, official = true) => ({
  id, type: "documentation", typeLabel: "Documentation", title, url, source: "Official Docs", summary, author: framework + " team",
  publishedAt: null, tags, score: 0, meta: { framework, official },
});
const qa = (id, title, url, author, hours, score, answers, answered, tags, summary) => ({
  id, type: "discussion", typeLabel: "Discussion", title, url, source: "Stack Overflow", summary, author,
  publishedAt: ago(hours), tags, score, meta: { answers, answered },
});
const repo = (id, full, summary, stars, language, forks, hours, tags) => ({
  id, type: "repository", typeLabel: "Repository", title: full, url: "https://github.com/" + full, source: "GitHub", summary,
  author: full.split("/")[0], publishedAt: ago(hours), tags, score: stars, meta: { stars, language, forks },
});

// Cover pictures. Stable per id (picsum seeds), like the real backend: DEV covers, GitHub social
// cards and article og:images exist for some items and are null for others (Stack Overflow, docs).
const pic = (id) => `https://picsum.photos/seed/${id}/640/360`;
const NO_IMAGE = new Set(["hn-41200012", "hn-41200014", "devto-2010004", "hn-41200019", "hn-41200023", "hn-41200026", "devto-3000009", "devto-3000011", "gh-pgvector", "gh-vitest"]);
const BROKEN = new Set(["hn-41200017", "devto-3000008"]); // a dead URL on purpose: exercises the placeholder tile
const MORE_SUMMARIES = {
  "hn-41200019": "Why teams are training small models on a big model's outputs instead of collecting labels, and where the approach falls over.",
  "devto-2010004": "Replaying real bug reports gave a far harsher, and more honest, score than curated toy tasks.",
  "hn-41200023": "Who owns generated code, which licences it may inherit, and what to write in your README.",
  "hn-41200025": "Routing, experts and load balancing, drawn as pictures instead of equations.",
  "devto-2010006": "A small habit and two shell aliases that turn a wall of red text into a question worth asking.",
  "hn-41200027": "The consultation asks whether AI-written code needs extra review before it touches critical systems.",
  "hn-41200028": "How a model decides to call a tool, what the JSON actually looks like, and where it goes wrong.",
};
const decorate = (list) => list.forEach((r) => {
  if (!r.summary && MORE_SUMMARIES[r.id]) r.summary = MORE_SUMMARIES[r.id];
  const eligible = r.type === "news" || r.type === "tutorial" || r.type === "repository";
  r.image = !eligible || NO_IMAGE.has(r.id) ? null : BROKEN.has(r.id) ? "https://images.invalid/cover/" + r.id + ".jpg" : pic(r.id);
});

export const NEWS = [
  news("hn-41200011", "Ask HN: How do you review code your AI assistant wrote?", "https://news.ycombinator.com/item?id=41200011", "Hacker News", "kpw", 2, 612, 341, ["agents", "tools"], "A long thread on review habits: reading diffs line by line, asking for tests first, and when to throw the generated code away."),
  news("hn-41200012", "Small open-weight models are getting good at structured output", "https://simonwillison.net/2026/Nov/26/structured-output/", "Hacker News", "simonw", 4, 488, 127, ["models", "tools"], "Hands-on notes comparing JSON-mode reliability across several 3B–8B models running locally."),
  news("devto-2010001", "I let an agent run my side project for a week. Here's the bill.", "https://dev.to/ritaz/agent-ran-my-side-project-bill", "DEV Community", "ritaz", 5, 233, 58, ["agents"], "Token costs, broken migrations, and the one feature it shipped that users actually liked."),
  news("hn-41200013", "Show HN: A linter that flags hallucinated npm packages before install", "https://github.com/slopcheck/slopcheck", "Hacker News", "mfrey", 7, 401, 96, ["tools", "security"], "Checks your lockfile against the registry and warns on packages that were published days ago with suspicious names."),
  news("hn-41200014", "Benchmarks are saturating. What should we measure next?", "https://www.interconnects.ai/p/what-to-measure-next", "Hacker News", "natolambert", 9, 356, 140, ["research", "models"], "An argument for long-horizon, messy, real-repository tasks over another multiple-choice leaderboard."),
  news("hn-41200015", "EU publishes draft guidance on labelling AI-generated code in public tenders", "https://digital-strategy.ec.europa.eu/en/news/ai-generated-code-guidance", "Hacker News", "lukas_b", 11, 298, 211, ["policy"], "The draft asks vendors to disclose which parts of delivered software were produced with generative tools."),
  news("devto-2010002", "Context windows are not memory: notes from building a support bot", "https://dev.to/ananya/context-windows-are-not-memory", "DEV Community", "ananya", 13, 187, 33, ["agents", "research"], "Why stuffing every past ticket into the prompt made answers worse, and what fixed it."),
  news("hn-41200016", "The case for writing the first version by hand", "https://jvns.ca/blog/2026/11/first-version-by-hand/", "Hacker News", "jvns", 15, 742, 288, ["tools"], "Writing the rough first draft yourself, then asking for help, keeps you in charge of the design."),
  news("hn-41200017", "Prompt injection in a calendar invite took over my email agent", "https://embracethered.com/blog/posts/2026/calendar-invite-injection/", "Hacker News", "wunderwuzzi", 18, 529, 174, ["security", "agents"], "A walkthrough of a real exploit chain and the three mitigations that would have stopped it."),
  news("hn-41200018", "Tokenizers explained with a spreadsheet", "https://sebastianraschka.com/blog/2026/tokenizers-spreadsheet.html", "Hacker News", "rasbt", 21, 315, 42, ["research", "models"], "Byte-pair encoding, step by step, in cells you can edit."),
  news("devto-2010003", "Cursor, Claude Code, Copilot: what I actually use after six months", "https://dev.to/marcog/six-months-ai-editors", "DEV Community", "marcog", 23, 402, 119, ["tools"], "A practical comparison focused on review flow, not autocomplete speed."),
  news("hn-41200019", "Distillation is eating fine-tuning", "https://www.latent.space/p/distillation-eating-finetuning", "Hacker News", "swyx", 26, 267, 88, ["models", "research"]),
  news("hn-41200020", "California's AI transparency bill: what changes for small app makers", "https://www.eff.org/deeplinks/2026/11/ai-transparency-small-developers", "Hacker News", "eff", 29, 221, 160, ["policy"], "Plain-language breakdown of who must disclose what, and the exemptions for hobby projects."),
  news("hn-41200021", "Show HN: I rebuilt my AI-generated app from scratch and learned what it skipped", "https://blog.danielroe.dev/rebuilt-ai-app", "Hacker News", "droe", 33, 588, 203, ["tools", "agents"], "Missing input validation, no error boundaries, and a 'temporary' auth stub that shipped to prod."),
  news("devto-2010004", "Evaluating agents with real bug reports instead of toy tasks", "https://dev.to/qa_jules/agents-real-bug-reports", "DEV Community", "qa_jules", 37, 144, 19, ["agents", "research"]),
  news("hn-41200022", "Running a 70B model on a laptop: the honest numbers", "https://justine.lol/llm-laptop-numbers/", "Hacker News", "jart", 41, 476, 151, ["models", "tools"], "Tokens per second, battery drain, and when it is actually worth it."),
  news("hn-41200023", "Open-source licence questions every AI-assisted project should answer", "https://opensource.org/blog/ai-assisted-licensing-questions", "Hacker News", "osi", 46, 203, 97, ["policy"]),
  news("hn-41200024", "Why your RAG app returns confident nonsense", "https://eugeneyan.com/writing/rag-confident-nonsense/", "Hacker News", "eugeneyan", 52, 634, 177, ["research", "tools"], "Retrieval quality, chunking, and the evaluation set you skipped."),
  news("devto-2010005", "Agents need undo buttons", "https://dev.to/hamel/agents-need-undo", "DEV Community", "hamel", 58, 198, 27, ["agents"], "Design patterns for reversible tool calls: dry runs, staged writes, and audit logs."),
  news("hn-41200025", "A visual guide to mixture-of-experts", "https://newsletter.maartengrootendorst.com/p/visual-guide-moe", "Hacker News", "mgrootendorst", 64, 389, 56, ["models", "research"]),
  news("hn-41200026", "Students who wrote code by hand first scored higher on debugging tasks", "https://cacm.acm.org/research/ai-assistance-novice-debugging/", "Hacker News", "cacm", 70, 455, 230, ["research"], "A semester-long study across four intro courses."),
  news("devto-2010006", "How I stopped copy-pasting stack traces into chat", "https://dev.to/leahdebugs/stop-pasting-stack-traces", "DEV Community", "leahdebugs", 76, 166, 41, ["tools"]),
  news("hn-41200027", "UK regulator opens consultation on AI coding tools in critical infrastructure", "https://www.ncsc.gov.uk/blog-post/ai-coding-tools-consultation", "Hacker News", "ncsc", 84, 176, 102, ["policy", "security"]),
  news("hn-41200028", "Function calling, from first principles", "https://huyenchip.com/2026/11/function-calling.html", "Hacker News", "chiphuyen", 92, 512, 64, ["agents", "models"]),
];

export const RESOURCES = [
  // ---- tutorials
  tut("devto-3000001", "React Server Components, explained without the hype", "https://dev.to/ellie/rsc-without-the-hype", "ellie", 30, 842, 12, "Intermediate", ["react", "nextjs", "server-components"], "What actually runs on the server, what ships to the browser, and how to tell from the code."),
  tut("devto-3000002", "Your first RAG pipeline in 60 lines of Python", "https://dev.to/tomasz/first-rag-pipeline-python", "tomasz", 52, 1290, 9, "Beginner", ["python", "rag", "embeddings"], "Chunk, embed, retrieve, answer. Then measure whether it is any good."),
  tut("devto-3000003", "Write prompts like function signatures", "https://dev.to/nadia/prompts-like-function-signatures", "nadia", 20, 611, 6, "Beginner", ["prompting", "llm"], "Inputs, outputs, constraints and examples. A mental model that survives model upgrades."),
  tut("devto-3000004", "React hooks: the rules, and why they exist", "https://dev.to/kent/react-hooks-rules-why", "kent", 400, 2104, 14, "Beginner", ["react", "hooks", "javascript"], "Why hooks must run in the same order on every render, with a tiny re-implementation."),
  tut("devto-3000005", "Testing code you didn't write: a field guide", "https://dev.to/qa_jules/testing-code-you-didnt-write", "qa_jules", 96, 733, 11, "Intermediate", ["testing", "ai-code", "javascript"], "Characterisation tests, property tests, and how to pin behaviour before you refactor generated code."),
  tut("devto-3000006", "Build a REST API with Spring Boot, step by step", "https://dev.to/arjun/spring-boot-rest-api-steps", "arjun", 220, 958, 18, "Beginner", ["java", "spring", "api"], "Controllers, services, validation and error handling, explained for students."),
  tut("devto-3000007", "Agents from scratch: a loop, a tool and a budget", "https://dev.to/hamel/agents-from-scratch", "hamel", 70, 1502, 16, "Advanced", ["agents", "llm", "python"], "No framework. A while-loop, a tool registry, and a hard stop when the budget runs out."),
  tut("devto-3000008", "CSS grid by drawing it on paper first", "https://dev.to/rachelandrew/css-grid-paper-first", "rachelandrew", 180, 677, 8, "Beginner", ["css", "layout"], "Sketch the tracks, name the areas, then write the CSS."),
  tut("devto-3000009", "Evaluating LLM output with a tiny golden set", "https://dev.to/eugeneyan/tiny-golden-set", "eugeneyan", 14, 489, 10, "Intermediate", ["llm", "evaluation", "rag"], "Twenty hand-checked examples beat a thousand vibes."),
  tut("devto-3000010", "TypeScript generics you will actually use", "https://dev.to/mattp/typescript-generics-you-will-use", "mattp", 130, 1120, 13, "Intermediate", ["typescript", "javascript"], "Five patterns that show up in real codebases, and the ones you can skip."),
  tut("devto-3000011", "Postgres full-text search before you reach for vectors", "https://dev.to/craigk/postgres-fts-before-vectors", "craigk", 60, 544, 15, "Intermediate", ["postgres", "search", "rag"], "tsvector, ranking and trigram indexes often solve the problem on their own."),
  tut("devto-3000012", "Secure your AI app's API keys properly", "https://dev.to/troyh/secure-ai-api-keys", "troyh", 8, 402, 7, "Beginner", ["security", "api", "llm"], "Server-side proxies, scoped keys and what never belongs in the browser."),

  // ---- documentation
  doc("docs-react-rsc", "Server Components – React", "https://react.dev/reference/rsc/server-components", "React", ["react", "server-components"], "Reference for components that render ahead of time, on the server, before bundling."),
  doc("docs-react-hooks", "Built-in React Hooks", "https://react.dev/reference/react/hooks", "React", ["react", "hooks"], "useState, useEffect, useMemo and the rest, with interactive examples."),
  doc("docs-python-tutorial", "The Python Tutorial", "https://docs.python.org/3/tutorial/", "Python", ["python"], "The official tutorial: data structures, modules, errors and exceptions, classes."),
  doc("docs-java-arraylist", "ArrayList (Java SE 17 & JDK 17)", "https://docs.oracle.com/en/java/javase/17/docs/api/java.base/java/util/ArrayList.html", "Java SE", ["java", "collections"], "Resizable-array implementation of the List interface."),
  doc("docs-spring-boot", "Spring Boot Reference Documentation", "https://docs.spring.io/spring-boot/reference/", "Spring", ["java", "spring", "api"], "Auto-configuration, web applications, data access and testing."),
  doc("docs-mdn-fetch", "Using the Fetch API – MDN", "https://developer.mozilla.org/en-US/docs/Web/API/Fetch_API/Using_Fetch", "MDN", ["javascript", "api"], "Making requests, handling responses and errors, and streaming bodies."),
  doc("docs-mdn-grid", "CSS grid layout – MDN", "https://developer.mozilla.org/en-US/docs/Web/CSS/CSS_grid_layout", "MDN", ["css", "layout"], "Concepts, line-based placement, template areas and alignment."),
  doc("docs-anthropic-prompting", "Prompt engineering overview – Anthropic", "https://docs.anthropic.com/en/docs/build-with-claude/prompt-engineering/overview", "Anthropic", ["prompting", "llm"], "Being clear and direct, using examples, letting the model think, and structuring prompts with tags."),
  doc("docs-openai-structured", "Structured Outputs – OpenAI", "https://platform.openai.com/docs/guides/structured-outputs", "OpenAI", ["llm", "api"], "Constrain model responses to a JSON schema you supply."),
  doc("docs-ts-generics", "Generics – TypeScript Handbook", "https://www.typescriptlang.org/docs/handbook/2/generics.html", "TypeScript", ["typescript"], "Generic functions, constraints and generic classes."),
  doc("docs-pg-fts", "Full Text Search – PostgreSQL", "https://www.postgresql.org/docs/current/textsearch.html", "PostgreSQL", ["postgres", "search"], "Documents, queries, ranking, and GIN indexes for text search."),
  doc("docs-node-test", "Test runner – Node.js", "https://nodejs.org/api/test.html", "Node.js", ["testing", "javascript"], "The built-in node:test module: suites, mocking and coverage."),

  // ---- discussions
  qa("so-78100001", "Why does useEffect run twice in development?", "https://stackoverflow.com/questions/78100001/why-does-useeffect-run-twice-in-development", "m_ortega", 900, 1840, 6, true, ["react", "hooks"], "Strict Mode mounts, unmounts and remounts components to surface missing cleanup."),
  qa("so-78100002", "How do I chunk long documents for embeddings without losing context?", "https://stackoverflow.com/questions/78100002/how-to-chunk-documents-for-embeddings", "lin_q", 120, 212, 4, true, ["rag", "embeddings", "python"], "Overlap, structure-aware splitting, and storing parent sections for retrieval."),
  qa("so-78100003", "Spring Boot returns 403 on POST but GET works", "https://stackoverflow.com/questions/78100003/spring-boot-403-on-post", "devjun", 300, 389, 3, true, ["java", "spring", "security"], "CSRF protection is enabled by default for state-changing requests."),
  qa("so-78100004", "Can I call a Server Component from a Client Component?", "https://stackoverflow.com/questions/78100004/server-component-from-client-component", "ana_b", 40, 156, 2, false, ["react", "server-components", "nextjs"], "Passing server components as children props versus importing them directly."),
  qa("so-78100005", "ConcurrentModificationException when removing from ArrayList in a loop", "https://stackoverflow.com/questions/78100005/concurrentmodificationexception-arraylist-loop", "kevin_r", 2000, 2210, 9, true, ["java", "collections"], "Use Iterator.remove() or removeIf instead of removing inside a for-each."),
  qa("so-78100006", "LLM ignores my JSON schema about 1 in 20 times. How to make it reliable?", "https://stackoverflow.com/questions/78100006/llm-ignores-json-schema", "parsefail", 18, 74, 0, false, ["llm", "prompting", "api"], "Retries with validation, constrained decoding, and smaller schemas."),
  qa("so-78100007", "TypeScript generic constraint: property does not exist on type T", "https://stackoverflow.com/questions/78100007/typescript-generic-constraint-property", "jsdev22", 500, 640, 5, true, ["typescript"], "Constrain T with extends so the compiler knows the shape."),
  qa("so-78100008", "Python asyncio: run several API calls concurrently with a limit", "https://stackoverflow.com/questions/78100008/asyncio-concurrent-calls-limit", "rohan_p", 260, 512, 4, true, ["python", "api"], "asyncio.Semaphore with gather, or a TaskGroup and a bounded queue."),

  // ---- repositories
  repo("gh-react", "facebook/react", "The library for web and native user interfaces.", 236400, "JavaScript", 48600, 6, ["react", "javascript"]),
  repo("gh-fastapi", "fastapi/fastapi", "FastAPI framework, high performance, easy to learn, fast to code, ready for production.", 84200, "Python", 7300, 20, ["python", "api"]),
  repo("gh-pgvector", "pgvector/pgvector", "Open-source vector similarity search for Postgres.", 15230, "C", 812, 50, ["postgres", "rag", "embeddings"]),
  repo("gh-llamaindex", "run-llama/llama_index", "A data framework for building LLM applications over your own data.", 39800, "Python", 5700, 3, ["rag", "llm", "python"]),
  repo("gh-anthropic-cookbook", "anthropics/anthropic-cookbook", "Notebooks and recipes showing fun and effective ways of using Claude.", 21400, "Jupyter Notebook", 3100, 30, ["llm", "prompting", "agents"]),
  repo("gh-typescript", "microsoft/TypeScript", "TypeScript is a superset of JavaScript that compiles to clean JavaScript output.", 103000, "TypeScript", 12700, 9, ["typescript", "javascript"]),
  repo("gh-spring-petclinic", "spring-projects/spring-petclinic", "A sample Spring-based application.", 8100, "Java", 25300, 200, ["java", "spring"]),
  repo("gh-promptfoo", "promptfoo/promptfoo", "Test your prompts, agents and RAG pipelines. Red teaming and evaluation for LLM apps.", 7400, "TypeScript", 590, 12, ["llm", "evaluation", "testing", "prompting"]),
  repo("gh-vitest", "vitest-dev/vitest", "Next generation testing framework powered by Vite.", 14100, "TypeScript", 1300, 15, ["testing", "javascript"]),
  repo("gh-smolagents", "huggingface/smolagents", "A barebones library for agents that think in code.", 21900, "Python", 1900, 26, ["agents", "python", "llm"]),
];

decorate(NEWS);
decorate(RESOURCES);

// Tutorials that show on Today ("Fresh tutorials")
export const SUGGESTIONS = [
  "react hooks", "react server components", "rag evaluation", "rag chunking", "python asyncio", "prompt engineering",
  "structured output json", "spring boot rest api", "java arraylist", "typescript generics", "css grid", "testing ai generated code",
  "agents from scratch", "postgres full text search", "pgvector", "api key security", "fastapi", "node test runner",
];

export const USERS = {
  maya: { name: "Maya Okafor", handle: "maya_builds", initials: "MO" },
  devon: { name: "Devon Kim", handle: "devonk", initials: "DK" },
  priya: { name: "Priya Raman", handle: "priya_ships", initials: "PR" },
  sam: { name: "Sam Torres", handle: "sam_t", initials: "ST" },
};

export const POSTS = [
  { id: "post-1001", kind: "discovery", title: "Asking for tests before code cut my rework in half", url: null,
    body: "For two weeks I made the assistant write failing tests first, then the implementation. I review the tests like a spec. Way fewer surprises, and I actually understand what got built.",
    tags: ["testing", "prompting", "workflow"], author: USERS.maya, votes: 42, votedByMe: false, createdAt: ago(5), voters: [] },
  { id: "post-1002", kind: "resource", title: "The React docs page on effects you probably don't need", url: "https://react.dev/learn/you-might-not-need-an-effect",
    body: "Every generated component I see has three useEffects that should be derived state. This page explains why, with before/after examples. Required reading.",
    tags: ["react", "learning"], author: USERS.devon, votes: 37, votedByMe: true, createdAt: ago(20), voters: ["guest"] },
  { id: "post-1003", kind: "improvement", title: "Replaced a 400-line AI-written auth module with 60 lines of the framework's own", url: null,
    body: "It had reinvented sessions, badly. The framework already had a tested way to do it. Lesson: before accepting a big chunk of code, search the official docs for the boring built-in.",
    tags: ["security", "refactoring"], author: USERS.priya, votes: 29, votedByMe: false, createdAt: ago(30), voters: [] },
  { id: "post-1004", kind: "resource", title: "Eugene Yan's write-up on evals is the best thing I read this month", url: "https://eugeneyan.com/writing/evals/",
    body: "Clear, practical, and it made me build a 25-example golden set for my RAG side project. Found two silent regressions on day one.",
    tags: ["rag", "evaluation"], author: USERS.sam, votes: 24, votedByMe: false, createdAt: ago(44), voters: [] },
  { id: "post-1005", kind: "discovery", title: "Reading the error message out loud before pasting it anywhere", url: null,
    body: "Sounds silly. But half the time the fix is in the message, and I learn something instead of outsourcing it. I give myself two minutes before asking for help.",
    tags: ["learning", "debugging"], author: USERS.devon, votes: 18, votedByMe: false, createdAt: ago(60), voters: [] },
  { id: "post-1006", kind: "improvement", title: "Wrote my own tiny router instead of pulling a framework for a class project", url: "https://developer.mozilla.org/en-US/docs/Web/API/Window/hashchange_event",
    body: "Forty lines with hashchange. I understand every line, it's easy to demo, and my teammates could review it in five minutes.",
    tags: ["javascript", "learning"], author: USERS.maya, votes: 15, votedByMe: false, createdAt: ago(80), voters: [] },
  { id: "post-1007", kind: "resource", title: "Python docs on exceptions: short and very good", url: "https://docs.python.org/3/tutorial/errors.html",
    body: "If your generated code wraps everything in try/except Exception: pass, read this first. Explains what to catch and why.",
    tags: ["python", "learning"], author: USERS.priya, votes: 11, votedByMe: false, createdAt: ago(110), voters: [] },
  { id: "post-1008", kind: "discovery", title: "Keeping a 'why' comment above every AI-suggested regex", url: null,
    body: "If I can't explain it in a comment, I don't merge it. Caught a catastrophic-backtracking pattern this way.",
    tags: ["prompting", "workflow"], author: USERS.sam, votes: 9, votedByMe: false, createdAt: ago(150), voters: [] },
];

export const LIBRARY = [
  { id: "lib-5001", resourceId: "devto-3000001", savedAt: ago(26), collection: "Learn React", note: "Read the part about 'use client' boundaries twice.", status: "in-progress" },
  { id: "lib-5002", resourceId: "docs-react-hooks", savedAt: ago(70), collection: "Learn React", note: "", status: "to-read" },
  { id: "lib-5003", resourceId: "so-78100005", savedAt: ago(140), collection: "Capstone", note: "This is exactly the bug in our LibraryService loop.", status: "done" },
  { id: "lib-5004", resourceId: "devto-3000002", savedAt: ago(9), collection: "Inbox", note: "", status: "to-read" },
  { id: "lib-5005", resourceId: "gh-promptfoo", savedAt: ago(4), collection: "Inbox", note: "", status: "to-read" },
];

export const ME = { name: "Guest Coder", handle: "guest", initials: "GC", joinedAt: "2026-09-02T15:00:00Z" };

// ---- Distill articles ----
export const ARTICLES = [
  {
    match: /react|rsc|server-component|component/i,
    title: "React Server Components, explained without the hype",
    siteName: "DEV Community",
    description: "What actually runs on the server, what ships to the browser, and how to tell from the code.",
    author: "Ellie Marsh",
    blocks: [
      { kind: "p", text: "Server Components are not a new kind of server rendering. They are a new kind of component: one that runs ahead of time, produces a description of UI, and never ships its own code to the browser. Once that clicks, most of the confusing parts stop being confusing." },
      { kind: "p", text: "This guide skips the marketing and looks at the code. By the end you should be able to read any file in an app and say where it runs." },
      { kind: "h2", text: "The one rule that explains everything" },
      { kind: "p", text: "A Server Component can render Client Components, but a Client Component cannot import a Server Component. Data flows down; code that needs the browser lives at the leaves." },
      { kind: "p", text: "You mark the boundary with a directive at the top of a file. Everything that file imports becomes part of the client bundle." },
      { kind: "code", text: "'use client';\n\nimport { useState } from 'react';\n\nexport default function LikeButton({ initial }) {\n  const [likes, setLikes] = useState(initial);\n  return (\n    <button onClick={() => setLikes(likes + 1)}>\n      ♥ {likes}\n    </button>\n  );\n}" },
      { kind: "h3", text: "What you give up on the server" },
      { kind: "li", text: "No state or effects: useState and useEffect need a browser that stays around." },
      { kind: "li", text: "No event handlers: onClick has nothing to attach to." },
      { kind: "li", text: "No browser APIs: window, localStorage and friends are undefined." },
      { kind: "h2", text: "Fetching data where it lives" },
      { kind: "p", text: "Because a Server Component runs on the server, it can read from a database or the filesystem directly. There is no API route in between and no loading spinner for the first paint." },
      { kind: "code", text: "// app/notes/page.jsx — a Server Component by default\nimport { db } from '@/lib/db';\nimport LikeButton from './LikeButton';\n\nexport default async function Notes() {\n  const notes = await db.note.findMany({ take: 20 });\n  return notes.map((n) => (\n    <article key={n.id}>\n      <h2>{n.title}</h2>\n      <LikeButton initial={n.likes} />\n    </article>\n  ));\n}" },
      { kind: "quote", text: "If a component doesn't need interactivity, it probably doesn't need to be a Client Component. Start on the server and move down only when you must." },
      { kind: "h2", text: "Common mistakes in generated code" },
      { kind: "p", text: "AI assistants trained on older React tend to sprinkle 'use client' at the top of every file. It works, but you lose every benefit and ship more JavaScript than before." },
      { kind: "li", text: "Putting 'use client' in a layout, which pulls the whole tree into the bundle." },
      { kind: "li", text: "Passing functions as props from server to client, which cannot be serialised." },
      { kind: "li", text: "Fetching in useEffect what could have been awaited on the server." },
      { kind: "h2", text: "A checklist before you merge" },
      { kind: "p", text: "Open each file with a 'use client' directive and ask what in it needs the browser. If the answer is one button, extract the button and delete the directive from the parent. Your bundle and your future self will thank you." },
    ],
    links: [
      { text: "Server Components – React reference", url: "https://react.dev/reference/rsc/server-components" },
      { text: "'use client' directive", url: "https://react.dev/reference/rsc/use-client" },
      { text: "Composition patterns", url: "https://nextjs.org/docs/app/building-your-application/rendering/composition-patterns" },
      { text: "You might not need an effect", url: "https://react.dev/learn/you-might-not-need-an-effect" },
    ],
  },
  {
    match: /./,
    title: "How to evaluate a RAG pipeline without fooling yourself",
    siteName: "Applied ML Notes",
    description: "A small, honest evaluation set will tell you more than any leaderboard.",
    author: "Tomasz Lewandowski",
    blocks: [
      { kind: "p", text: "Most retrieval-augmented generation demos look great on the three questions their author tried. Then real users arrive with real questions, and the confident nonsense starts. The fix is not a bigger model. It is measuring." },
      { kind: "p", text: "Here is the smallest evaluation setup that has caught real regressions for me, and how to build it in an afternoon." },
      { kind: "h2", text: "Split retrieval from generation" },
      { kind: "p", text: "If the right passage never reaches the model, no prompt will save you. Measure retrieval on its own first: for each question, did the correct chunk appear in the top five results?" },
      { kind: "code", text: "def recall_at_k(questions, retriever, k=5):\n    hits = 0\n    for q in questions:\n        ids = [c.id for c in retriever.search(q.text, k=k)]\n        hits += q.gold_chunk_id in ids\n    return hits / len(questions)\n\nprint(f\"recall@5 = {recall_at_k(gold, retriever):.0%}\")" },
      { kind: "h3", text: "Build the golden set by hand" },
      { kind: "li", text: "Write 20 to 30 questions real users would ask, in their words." },
      { kind: "li", text: "For each, note the exact chunk that answers it." },
      { kind: "li", text: "Include five questions your documents cannot answer." },
      { kind: "h2", text: "Then grade the answers" },
      { kind: "p", text: "For generation, check two things: is the answer supported by the retrieved text, and does it actually answer the question? A model grader can help, but read a sample yourself every time you change something." },
      { kind: "quote", text: "Twenty hand-checked examples beat a thousand vibes." },
      { kind: "h2", text: "Make it a habit" },
      { kind: "p", text: "Run the set on every change to chunking, embeddings or prompts. Keep the numbers in a text file in the repo. When someone says it feels better, you will know whether it is." },
    ],
    links: [
      { text: "Task-specific LLM evals that do and don't work", url: "https://eugeneyan.com/writing/evals/" },
      { text: "pgvector on GitHub", url: "https://github.com/pgvector/pgvector" },
      { text: "promptfoo: test your prompts", url: "https://github.com/promptfoo/promptfoo" },
    ],
  },
];
