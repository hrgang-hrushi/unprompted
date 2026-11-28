# Unprompted — the human layer for AI-built projects

CSC 151 final project: Khadijah Adegbite, Hrushikesh Gangala, Josh Banares Lacara.

A hub for vibe coders: AI news, a developer-focused search across five real sources,
"Distill" (turns any web page into a clean reading view), a personal Library, and a Community feed.

## Run it

Requires Java 17+ (no other installs, no Maven, no npm).

```bash
./run.sh          # macOS / Linux
run.bat           # Windows
```

Then open http://localhost:8080 (set `PORT=9000` to change it). Run the tests with `./run.sh test`.
No internet? The app falls back to bundled sample content and says so.
Add `?mock=1` to the URL for fixed demo data.

## Where to look

| Doc | What it is |
|---|---|
| `docs/PROPOSAL.md` | The proposal with the title filled in |
| `docs/CONCEPTS.md` | Maps each required Java concept to the exact classes/methods, plus a demo script |
| `docs/CONTRACT.md` | Backend ↔ frontend API contract |
| `docs/DESIGN.md` | Design system, accessibility notes |
| `docs/screenshots/` | Screens in light/dark, desktop/mobile |

Java code is in `src/com/unprompted/` (model, exception, source, service, util, web); the UI is plain HTML/CSS/JS in `web/`.
