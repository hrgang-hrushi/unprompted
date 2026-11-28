# Unprompted design system

Unprompted is "the human layer for AI-built projects": a place where vibe coders find, read
and keep things people wrote. The interface sits between a news reader like Particle and an
editorial magazine. It's calm and uncluttered, but visibly designed. There's one reading
column, a quiet bar, and story cards with real images, publisher icons and a little color.

## Principles

1. **Calm, not blank.** One column, one bar, no side panels or competing widgets. Inside that
   frame, each card carries real detail: a cover, the publisher, a summary and the type's own facts.
2. **Titles first.** Headlines are the anchor. The lead story gets a serif headline and a cover;
   the rest are uniform cards with a thumbnail.
3. **Color in small doses.** A warm paper page, white cards and ink text. Muted hues appear only as
   small tints: topic chips, type chips, placeholder tiles, the key-points panel. One blue accent
   is reserved for actions, links, focus and selected states.
4. **Depth, gently.** Cards have a 1px hairline and a very soft shadow, and lift 2px on hover.
   Floating layers (menus, palette, dialogs) get a stronger shadow.
5. **Capability on request.** The palette, shortcuts, notes, collections and demo controls appear
   when asked for, not before.

## Color

Tokens live in `web/assets/css/tokens.css`. There is a light theme and a true dark theme.

| Role | Token | Light | Dark |
|---|---|---|---|
| Page (warm paper / deep ink) | `--bg` | `#f7f6f2` | `#0f1013` |
| Card, input, dialog | `--surface` | `#ffffff` | `#17181c` |
| Soft fill (hover, selected tab) | `--soft` | `#f0eee9` | `#212329` |
| Text | `--ink` | `#1a1a1d` | `#ededf0` |
| Secondary text | `--ink-2` | `#48484f` | `#b6b6be` |
| Meta text | `--ink-3` | `#66666e` | `#8f8f99` |
| Hairline, card border | `--line` | `#e7e4dd` | `#26282e` |
| Accent (actions, links, focus) | `--accent` | `#2b55c7` | `#8ea8ff` |

**Muted hues.** Each hue is used only as text on its own tint: `color-mix(hue 11%, surface)` in
light and 15% in dark. Every pair passes AA.

| Hue | Light | Dark | Used for |
|---|---|---|---|
| violet | `#6a3fb8` | `#c3a7ff` | Models topic, Repository type, Improvement posts |
| teal | `#0e6f67` | `#62d3c3` | Agents topic, Discovery posts |
| amber | `#8a5300` | `#f0b45e` | Tools topic, Discussion type, notes, offline notice |
| blue | `#2650b0` | `#93b2ff` | Research topic, Docs type, Resource posts |
| rose | `#ad2450` | `#ff93b0` | Policy topic, News type, error glyph |
| green | `#1d7342` | `#80d9a2` | Tutorial type, "Answered", key points |

## Type

- **Schibsted Grotesk** (400 and 600) for the interface and card titles.
- **Newsreader** (serif with optical sizes) for the masthead, the lead headline, the reader
  title and body, key points, notes and placeholder monograms.
- **JetBrains Mono** inside code blocks only.

Scale: 13 (meta), 15 (body, line-height 1.6), 18 (card title), 24 (page title), 30 (lead headline),
34–44 (masthead and reader title, fluid).

## Space, shape, motion

- **Column:** 720px, centered. The top bar spans 1040px. Cards sit 16px apart (12px on mobile),
  with 20–24px of inner padding.
- **Shape:** 16px for cards, panels and covers; 12px for thumbnails, inputs and menus; pills for
  chips, tabs and buttons.
- **Motion:** cards rise 8px and fade in with a 45ms stagger. Images fade in when they arrive.
  Cards lift on hover, and routes cross-fade. All of it stops under `prefers-reduced-motion`.

## Images, favicons, placeholders

- Resources may carry `image` (`null` or an https URL). The lead story shows it as a 2:1 cover
  (16:9 on mobile). Other news and tutorial cards show a 124px square thumbnail (76px on mobile).
  Repository and Q&A preview images are mostly text, so those cards skip the thumbnail.
- The lead slot goes to the highest-ranked of the top three stories that has an image.
- Every image box has a fixed size. Underneath it is a generated tile: a soft two-stop gradient
  whose hue comes from a hash of the publisher's domain, with that domain's first letter in the
  serif. The image loads lazily and asynchronously. If it fails, it's removed and the tile shows,
  so there's never a broken-image icon or a layout shift.
- Favicons come from `google.com/s2/favicons` (64px), drawn at 16px over a tinted monogram that
  shows if the icon fails.

## Shell

- **Top bar:** wordmark, four text tabs (News, Search, Library, Community), a search icon that
  opens the palette, and an avatar menu. The menu holds Profile, Keyboard shortcuts, Search and
  commands, Theme, and sample-data controls when the server isn't connected.
- **Mobile (≤760px):** a four-item bottom tab bar.
- **Status:** one muted line at the page foot, shown only on sample data or when the server
  can't be reached.
- **Shortcuts:** ⌘K / Ctrl+K, `/`, `?`, and `g` then a letter. They stay invisible until asked
  for, and single-key shortcuts can be turned off in Profile.

## Screens

| Screen | Contents |
|---|---|
| **News** (`#/`) | Masthead: the date, then "What's new in AI, minus the noise." in the serif. Topic chips, each with its own hue dot; the selected chip fills with its tint. A lead card, a "More stories" divider, then cards with thumbnails. At the foot: "Updated 3m ago. Refresh". |
| **Search** | One field; pasting a link opens Distill. Type tabs with counts, then "N results" with a small sort control. Cards show favicon, source, time, title, summary, a tinted type chip and the type's facts. With no query: Recent and Try lists. |
| **Distill** | Back link, save and open-original icons, then a hero image when the page has one. Favicon, site and reading time; serif title; Key points in a green-tinted panel with an icon (select a point to jump to its sentence). "On this page" is folded away. The serif body opens with a larger first paragraph. Code blocks are dark with Copy. Links at the end. |
| **Library** | Collection tabs (+ New, Rename) and a "Show" filter. Items use the same cards, with a thumbnail when there's an image, a status word (click to cycle) and the note as an amber-edged serif aside. One ⋯ menu per card: status, collection, note, delete (Undo restores the item exactly). |
| **Community** | Title and Share, Top/New tabs and a tag filter. Cards show the author's initials in a tinted circle, name, handle and time; then title, body, a tinted kind chip, tags and an upvote pill. |
| **Profile** | Avatar, name, one stats line; name and handle; theme pills; the single-key shortcut switch; a note about data. |

## Cards and polymorphism

Every resource type shares the card: publisher row, title, summary, footer. The footer is where
each Java subclass's `describeMeta()` shows:

| Type | Chip | Footer facts |
|---|---|---|
| News | rose, or the topic's hue on home | via Hacker News, points, comments |
| Tutorial | green | reading time, level |
| Docs | blue | framework, Official seal |
| Discussion | amber | Answered check, answer count |
| Repository | violet | language dot, stars, forks |

On desktop, the Save and "Read a clean version" actions appear on hover or keyboard focus, and a
saved item's bookmark always shows. On mobile, each card has one ⋯ menu.

## States

- **Loading:** skeleton cards with a thumbnail block.
- **Empty and error:** a dashed card holding a small drawing built from inline SVG shapes (stacked
  cards with a check, or an exclamation for errors), a title, one line, and a plain action. Errors
  show the server's `message` and `hint`, Try again, and a small error code.
- **Offline:** one amber-tinted line with Retry.
- **Toasts:** a dark pill at the bottom center. Undo toasts stay at least 10s, and ⌘Z / Ctrl+Z also undoes.

## Accessibility

- Landmarks, a skip link, and focus rings in the accent color (a focused card's whole card gets the ring).
- 44px targets on mobile, and no horizontal scroll at 360px.
- Tabs use arrow keys. Radio groups use roving tabindex. Menus use arrow keys, and Esc returns focus.
- Dialogs trap focus and restore it only if nothing else has taken it.
- One polite announcer gives short summaries.
- All tinted chips meet AA in both themes. Verified with axe-core 4.10.2: zero violations on every
  route, in both themes, at 1440 and 390, including the compose dialog, palette and account menu,
  with sample data and with the Java server.

## Retired

The first version's sidebar, Sources panel, Today dashboard widgets, yellow highlighter brand and
hard offset shadows. From the plain version: rows without images, uncolored meta lines, and blank
empty states.

## Demo data

`assets/js/mock.js` implements every endpoint, with the same validation and error envelopes as the
server and 300–900ms of latency. Mock stories carry stable placeholder photos
(`picsum.photos/seed/<id>`); some are deliberately `null` so the generated tiles get used too. It
turns on with `?mock=1`, or automatically when `/api/health` can't be reached.
