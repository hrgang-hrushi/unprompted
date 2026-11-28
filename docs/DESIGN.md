# Unprompted design system

Unprompted is "the human layer for AI-built projects". It's where vibe coders find, read
and keep things people wrote. The interface is calm and content-first, inspired by news
readers like Particle: one reading column, a quiet bar, and stories that are mostly title.

## Principles

1. **One thing at a time.** If a screen has more than one thing competing for attention,
   remove or hide the rest. Titles are the visual anchor; everything else is quieter.
2. **Subtract chrome, keep capability.** Every feature still exists (palette, shortcuts,
   save/undo, offline handling, notes, collections), but it appears only when asked for.
3. **Whitespace instead of boxes.** Rows are separated by one hairline and generous space.
   Panels appear only for the key-points summary, dialogs and menus.
4. **One accent, used for meaning.** Links, focus rings and selected or "on" states. Never decoration.
5. **Plain words.** Short, calm labels. No clever headlines.

## Color

Near-monochrome ink on paper, plus a true dark theme. Tokens are in `web/assets/css/tokens.css`.

| Role | Token | Light | Dark |
|---|---|---|---|
| Page | `--bg` | `#fcfcfb` | `#0e0f11` |
| Surface (inputs, dialogs, menus) | `--surface` | `#ffffff` | `#16171a` |
| Soft (selected tab, key points, hover) | `--soft` | `#f3f3f1` | `#1c1d21` |
| Text | `--ink` | `#18181b` | `#ececee` |
| Secondary text (summaries) | `--ink-2` | `#4b4b52` | `#b3b3ba` |
| Meta text | `--ink-3` | `#6c6c74` | `#8e8e97` |
| Hairline | `--line` | `#ececea` | `#232428` |
| Input border | `--line-strong` | `#d9d9d6` | `#34353a` |
| Accent (links, focus, selected) | `--accent` | `#2b55c7` | `#8ea8ff` |
| Error text | `--danger` | `#b4231b` | `#ff8f86` |

All text pairs meet WCAG AA in both themes (checked with axe-core).

## Type

- **Schibsted Grotesk** is the interface face, at two weights only: 400 and 600.
- **Newsreader** (serif, optical sizes) is for reading: the Distill title and body, key points and notes.
- **JetBrains Mono** appears only inside code blocks.

| Step | Size | Use |
|---|---|---|
| meta | 13px | meta lines, labels, notes under fields |
| body | 15px | summaries, UI text (line-height 1.6) |
| title | 18px | story titles (600) |
| lead | 24px | page titles, the lead story |
| display | 34px | the reader title (serif) |

## Space, shape, motion

- **Space:** 4px base. Stories are 24px apart vertically with one hairline between them, which puts roughly 49px between consecutive titles.
  Pages have 40px of top padding.
- **Column:** 680px for all content, centered. The top bar spans 1040px.
- **Shape:** 8px for small controls, 12px for inputs and menus, 16px for panels and dialogs, and pills for tabs and buttons.
- **Elevation:** one soft shadow, only on floating layers (menus, palette, dialogs, toasts).
- **Motion:** rows fade in, rising 4px (260ms). Routes cross-fade (200ms). Saving fills the
  bookmark. Nothing else moves, and all motion stops under `prefers-reduced-motion`.

## Shell

```
┌────────────────────────────────────────────────────────────────┐
│ ▣ Unprompted   News  Search  Library  Community          ⌕  (GC) │  60px, sticky, hairline below
└────────────────────────────────────────────────────────────────┘
                 ┌──────────── 680px column ────────────┐
                 │ Saturday, November 28                  │
                 │ (Everything) Models Agents Tools …     │
                 │                                        │
                 │ Lead story title, 24px                 │
                 │ One or two lines of summary            │
                 │ Hacker News · 2h                       │
                 │ ────────────────────────────────────── │
                 │ Story title                         ⋯  │
                 │ Hacker News · 4h                       │
```

- **Top bar:** wordmark, four text tabs, a search icon (opens the palette) and the avatar.
  The avatar menu holds Profile, Keyboard shortcuts, Search and commands, Theme, and the
  sample-data controls when the server isn't connected.
- **Mobile (≤760px):** the tabs move to a four-item bottom bar. The top bar keeps the wordmark,
  search and avatar.
- **Status:** a single muted line at the foot of the page, only when the app is on sample
  data or can't reach the server.
- **Hidden until asked:** ⌘K / Ctrl+K palette, `/`, `?`, and `g` then a letter (`n` news, `s` search, `l` library,
  `c` community, `d` distill, `p` profile). Hints appear only in the palette, the avatar menu
  and the `?` sheet. Single-key shortcuts can be turned off in Profile.

## Screens

| Screen | What's on it |
|---|---|
| **News** (home, `#/`) | Date line, topic text tabs, a lead story, then uniform rows. A quiet "Updated 3m ago. Refresh" at the foot. `#/news` redirects here. |
| **Search** | One field (pasting a link opens Distill), type text tabs with counts, then "N results" with a small "Sort: Best match ▾" on the same line. Rows match the feed. With no query: Recent and Try lists. |
| **Distill** (`#/distill`) | Reached from search, the palette and card actions. Idle: one field and two examples. Then a one-line progress message. Reader: back link, save and open-original icons, "Site · author · N min read", serif title, a Key points panel (selecting a point scrolls to its sentence), "On this page" folded away, serif body, plain code blocks with Copy, and links. |
| **Library** | Collection text tabs (All, Inbox, …, + New), a "Show: All ▾" status filter, and plain rows. Status is a word in the meta line; clicking it cycles To read → Reading → Done. Notes appear only when written. One "⋯" menu per row: status, collection, note, delete (with Undo that restores status, note, collection and save time exactly). |
| **Community** | Title and a "Share" button, Top/New text tabs, a "Tag: All ▾" filter, and rows (title, two lines, "Kind · @handle · 2h") with a small upvote pill. Compose is a simple dialog with live validation and character counters. |
| **Profile** | Avatar, name and a one-line summary of stats. Name and handle fields (Save appears only when something changed), theme pills, the single-key shortcut switch, a note about data. |

## Rows (polymorphism, kept quiet)

Every resource type uses the same row: title, an optional two-line summary, and one meta line.
The meta line starts with the type label and then that type's own facts, mirroring
`Resource.describeMeta()` in Java:

| Type | Meta line |
|---|---|
| News | Source · 3h (the type label is hidden on the news home, where it would repeat) |
| Tutorial | Tutorial · DEV Community · 7 min read |
| Documentation | Docs · React · Official |
| Discussion | Discussion · Stack Overflow · 4 answers, accepted |
| Repository | Repository · TypeScript · 15.2k stars |

The row actions (save bookmark, read a clean version) appear on hover or keyboard focus on
desktop, and a saved item's filled bookmark always shows. On mobile, each row has one "⋯" button.

## States

- **Loading:** grey bars shaped like the rows.
- **Empty:** a title, one line and at most two plain actions.
- **Error:** one line with the server's `message`, a Retry link, the `hint` underneath and a small error code.
  There are no colored panels.
- **Offline:** one line saying these are saved stories, with Retry.
- **Source warnings:** folded into the "N results" line.
- **Toasts:** a dark pill at the bottom center. Undo toasts stay at least 10s, and ⌘Z / Ctrl+Z also undoes.

## Accessibility

- Semantic landmarks, a skip link and visible focus rings in the accent color.
- 44px targets on mobile and no horizontal scrolling down to 360px.
- Text tabs that act as tabs use `role=tablist` and arrow keys. Radio groups (sort on
  Community, theme) use roving tabindex.
- Menus use `role=menu`. Arrow keys move, and Esc returns focus to the button that opened the menu.
- Dialogs trap focus and only restore it if nothing else has taken it. Route changes close menus and dialogs.
- Live regions: one polite announcer for short summaries ("12 results for react",
  "Marked reading", "Newest first. 8 posts."). Lists are not live.
- Verified with axe-core 4.10.2: zero violations on every route, in both themes, at 1440px and 390px,
  including the compose dialog, the palette and the account menu, with sample data and with the Java server.

## Retired in this version

The left sidebar, Sources panel, Today dashboard and its widgets, Demo pill, Commands button,
theme button, the yellow highlighter brand (including match highlights, title swipes and the logo), hard offset shadows,
colored type badges, level pips and reading bars, answer boxes, avatars on posts, segmented controls on
library rows, and pink error panels.

## Demo data

`assets/js/mock.js` implements every endpoint, with the same validation and error envelopes as the server and 300–900ms
of latency. It turns on with `?mock=1`, or automatically when `/api/health` can't be reached. The avatar menu
can simulate offline sources or server errors.
