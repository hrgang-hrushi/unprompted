# Unprompted — the human layer for AI-built projects

**CSC 151 Java Final Group Project**

**Group members**
1. Khadijah Adegbite
2. Hrushikesh Gangala
3. Josh Banares Lacara

## What it is

Unprompted is a hub for "vibe coders" — people who build projects mostly with AI tools — who want
their projects to be more original, accurate and human-driven. It finds reliable, human-written
sources (news, docs, tutorials, answers, repositories), cleans them up into a readable format,
and lets users save and share what they find.

The program is a **Java application**: a Java web server (built only with the JDK) does all the work —
fetching data from the internet, ranking results, extracting article text, storing the user's data —
and shows a clean web page in the browser as its interface.

## Major features

| Feature | What it does |
|---|---|
| **AI News** | Live AI headlines from Hacker News and DEV Community, with topic filters (Models, Agents, Tools, Research, Policy). |
| **Online Data Collection ("Distill")** | Paste any web page URL; the program downloads it, strips the clutter, and shows a clean reading view with key points, an outline and code blocks. |
| **Developer search engine** | One search across Hacker News, DEV, GitHub, Stack Overflow and a curated list of official docs. Results are de-duplicated, ranked, and can be filtered by type (tutorial, docs, discussion, repository, news). |
| **Library (resource organization)** | Save any result, organize it into collections, add notes, and track To read / Reading / Done. Saved to a file, so it survives restarts. |
| **Community sharing** | Post resources, discoveries and improvements, tag them, and upvote other people's posts. |

Everything keeps working without internet: the program falls back to bundled sample content and says so.

## Java concepts implemented

| Concept | Where (all under `src/com/unprompted/`) |
|---|---|
| **Classes and objects** (constructors, encapsulation) | `model/` — `Resource`, `User`, `SavedResource`, `CommunityPost`. Private fields, constructors, getters/setters, validation (e.g. `User.setHandle`). |
| **Exception handling** (try/catch) | `exception/` — custom hierarchy rooted at `UnpromptedException` (`SourceUnavailableException`, `InvalidInputException`, `NotFoundException`, `DuplicateResourceException`, `ContentExtractionException`). Thrown by services, caught in `service/SearchService`, `service/NewsService` and `web/WebServer`, which turn them into friendly messages. One failing website never crashes the app. |
| **Inheritance and polymorphism** | Abstract class `model/Resource` with subclasses `NewsArticle`, `Tutorial`, `Documentation`, `Discussion`, `Repository`; each overrides `getType()`, `getTypeLabel()` and `describeMeta()`, and all are processed through the same `Resource` methods. |
| **Abstract classes and interfaces** | `Resource` (abstract class) and the `source/ContentSource` interface, implemented by `HackerNewsSource`, `DevToSource`, `GitHubSource`, `StackOverflowSource`, `DocsSource`. |
| **Collections (ArrayList)** | `ArrayList<Resource>` for news and search results, `ArrayList<SavedResource>` for the library, `ArrayList<CommunityPost>` for posts; `HashMap`/`LinkedHashMap` for counts and caches. |
| **File input/output** | `util/JsonStore` reads and writes the user's library, posts and profile as JSON files in `data/`; `web/StaticFileHandler` serves the interface files. |

A detailed map with exact classes and methods is in [`docs/CONCEPTS.md`](docs/CONCEPTS.md), and a
walkthrough of the whole codebase is in [`docs/STUDY_GUIDE.md`](docs/STUDY_GUIDE.md).

## Requirements

* **A JDK, version 11 or newer** (check with `javac -version`). Nothing else: no Maven, no Gradle,
  no downloads, no libraries.
* **A web browser** (Chrome, Edge, Firefox or Safari).
* **Internet access is optional.** With it you get live data; without it the program shows sample data.
* Port **8080** must be free (or choose another, see below).

## How to compile and run

### Option 1 — the helper script

**macOS / Linux** (in Terminal, from the project folder):

```bash
./run.sh
```

(If you get "permission denied", run `chmod +x run.sh` first.)

**Windows** (in Command Prompt, from the project folder):

```bat
run.bat
```

### Option 2 — plain Java commands (works anywhere)

Run these from the project folder (the one that contains `src`, `web` and `README.md`).
One command compiles the whole program; the second starts it.

**macOS / Linux:**

```bash
mkdir -p out
javac -encoding UTF-8 -sourcepath src -d out src/com/unprompted/App.java
java -cp out com.unprompted.App
```

**Windows (Command Prompt):**

```bat
mkdir out
javac -encoding UTF-8 -sourcepath src -d out src\com\unprompted\App.java
java -cp out com.unprompted.App
```

### Then open the app

The program prints `http://localhost:8080` when it is ready. Open that address in your browser.
Press `Ctrl+C` in the terminal to stop it.

* To use a different port: `PORT=9000 ./run.sh` (macOS/Linux) or `set PORT=9000` then `run.bat` (Windows).
* Add `?mock=1` to the address (`http://localhost:8080/?mock=1`) to see fixed demo data instead of live data.
* The program creates a `data/` folder on first run to store the library, posts and profile.
  Delete that folder to reset everything.

## Running the automated tests

```bash
./run.sh test        # macOS / Linux
run.bat test         # Windows
```

You should see `50 passed, 0 failed`.

## Quick tour for a first-time user

1. **Today** (the home page) shows the top AI stories, your library and the community. Use the left menu to move around.
2. **AI News**: headlines load automatically; try a topic chip (Models, Agents, Tools, Research, Policy).
3. **Search**: type `java arraylist` and press Enter. Notice the type tabs (Tutorials, Docs, Discussions, Repos, News) and that each kind of result shows different facts.
4. Click **Save** on a result to keep it, or **Distill** to open it as a clean reading view (you can also paste any web address on the **Distill** page).
5. **Library**: your saved items. Change an item's status (To read / In progress / Done), add a note, or move it to a collection.
6. **Community**: click **Share a find** to post something, and upvote a post.
7. Press `Ctrl+K` (`⌘K` on Mac) for the command palette, or `?` for the keyboard shortcuts.

## Project layout

```
src/com/unprompted/   Java source (model, exception, source, service, util, web)
test/TestRunner.java  automated tests (plain Java, no JUnit)
web/                  the browser interface (HTML, CSS, JavaScript)
seed/                 bundled sample content used when offline
docs/                 proposal, concept map, study guide, API contract, design notes, screenshots
run.sh, run.bat       build-and-run scripts
```

## How we built it

We planned the project and decided what to build, then used AI tools (Claude) for much of the
implementation, testing and review. We tested the result ourselves and are responsible for it; see
`docs/STUDY_GUIDE.md` for how the code works and `docs/CONCEPTS.md` for where each Java concept lives.
