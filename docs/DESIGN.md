# Unprompted design system

Unprompted is "the human layer for AI-built projects": a place where vibe coders find,
read and keep things that people wrote. The interface should feel like a careful
editor's desk crossed with a precise developer tool. It should be calm and trustworthy,
and every source should be visible.

## Direction

**The highlighter is the brand.** When a person reads closely, they mark what matters with
a highlighter. Unprompted uses that mark as its only accent. It sits behind the active
nav item, under matched search words, beside key points in Distill, on an upvote you
gave, on notes you wrote and on the step that's done. Each time it appears it means
"a human touched this". Everything else stays ink on cool paper.

- **Editorial for reading, a tool for doing.** Long-form text (the Today greeting, the
  featured story, Distill's reader, notes) is set in a serif with optical sizes. Controls,
  lists and metadata use a newsroom grotesk. Monospace is kept for machine-shaped facts:
  domains, URL paths, `owner/repo`, handles and code.
- **Structure is information.** Hairline rules separate items in a list. A heavier ink rule
  opens a section. A card frame appears only when an object is self-contained (panels,
  callouts, dialogs). Numbering appears only where order means something: ranked stories
  and the three Distill steps.
- **Polymorphism you can see.** Each resource type keeps one card skeleton but has its own
  left column, kicker and footer. This mirrors the Java `Resource` → subclass `describeMeta()`.
- **Things we avoid on purpose:** purple/blue gradients, glass effects, emoji icons,
  centred heroes, all-caps eyebrows, middle-dot meta strings, identical rounded cards
  with grey shadows, and a cream-with-terracotta palette.

## Color roles

All colors are CSS custom properties in `web/assets/css/tokens.css`. Dark mode follows the
OS unless the user chose a theme (`data-theme` on `<html>`, set before first paint).

| Role | Token | Light | Dark | Use |
|---|---|---|---|---|
| Canvas | `--canvas` | `#f4f5f2` | `#121419` | App background (cool paper, not cream) |
| Surface | `--surface` | `#ffffff` | `#191c23` | Inputs, panels, dialogs |
| Surface 2 | `--surface-2` | `#f9faf7` | `#1e222a` | Empty-state wells |
| Sunken | `--sunken` | `#eceee9` | `#0e1014` | Hover fills, segmented track, skeleton base |
| Ink | `--ink` | `#1b1f2b` | `#ebecef` | Primary text, primary buttons, heavy rules |
| Ink 2 | `--ink-2` | `#474d5e` | `#b9bdc8` | Secondary text |
| Ink 3 | `--ink-3` | `#626879` | `#8e93a2` | Meta text (≥ 4.5:1 on canvas in both themes) |
| Rule | `--rule` / `--rule-strong` | `#e0e2dc` / `#c9ccc4` | `#2a2e38` / `#3a3f4b` | Hairlines, control borders |
| **Mark** | `--mark` | `#ffe15a` | `#f2d64b` | The one accent. Text on it is always `--mark-ink` |
| Mark soft | `--mark-soft` | `#fff3b0` | `color-mix(mark 16%, surface)` | Saved state and selected options, always with a 1px mark-40% inset hairline so it never looks muddy |
| Focus | `--focus` | ink | mark | 2px outline, plus a mark halo in light mode |
| OK / Warn / Bad | `--ok` `--warn` `--bad` (+ `-soft`) | green / amber / red | lifted for dark | Answered, offline, errors |

Type signifiers are used in small doses only (glyph tint, kicker label, tab icon):
news `--type-news` (wire red), tutorial (green), documentation (blue), discussion (amber),
repository (violet).

## Typography

Fonts are self-hosted in `web/assets/fonts/` and all use the SIL OFL 1.1 licence (`OFL.txt`).

| Family | Role |
|---|---|
| **Schibsted Grotesk** (variable 400–900) | UI, headings, card titles. It was drawn for a news publisher and is confident at 700–750. |
| **Newsreader** (variable, optical size 6–72) | Reading: Today greeting, featured story, reader title, body text, key points, notes |
| **JetBrains Mono** (variable) | Domains, URL paths, repo names, handles, code, kbd |

Scale (rem at a 16px root): 12 · 13 · 14 · **15 (UI body)** · 17 (card title) · 21 (section) ·
28 / 36 (page title, mobile / desktop) · 48–56 (Today greeting, reader title, fluid with `clamp`).
Reader body is 19px with 1.62 line height and a measure of about 68ch. Headlines use tight
tracking (−0.02 to −0.035em) and `text-wrap: balance`.

## Space, radius, elevation

- **Spacing:** 4px base. Tokens run `--s-1` (4) to `--s-20` (80). Pages use 40px top and
  32px side padding on desktop, 24/16 on mobile. Sections sit 48px apart.
- **Radius by hierarchy:** 3px (kbd, tags), 6px (buttons, inputs, chips), 10px (panels,
  callouts, code), 14px (dialogs, palette), pill (filter chips only).
- **Elevation:** rules come first and shadows second. Only floating layers (toasts, palette, dialogs,
  popovers, suggestions) get `--shadow-float`. The big search fields use a hard 4px ink
  offset shadow that turns into a highlighter offset on focus. This one bold gesture marks "start here".

## Layout

```
┌──────────────┬──────────────────────────────────────────────────┐
│ ▣ Unprompted │ [⌕ Search docs, tutorials…  /]   Demo  ⌘K  ◐  GC │  sticky top bar, 60px
│              ├──────────────────────────────────────────────────┤
│ Today        │ Page title                                         │
│ AI News      │ Lede, max 60ch                                     │
│ Search       │ ═══════════════════════  (ink rule opens a section)│
│ Distill      │ list rows separated by hairlines                   │
│ Library    5 │                                                    │
│ Community    │                                                    │
│ Profile      │                                                    │
│ ─ Sources ─  │                                                    │
│ ● HN    Up   │                                                    │
└──────────────┴──────────────────────────────────────────────────┘
```

- 248px fixed sidebar on screens 961px and wider. Content max width is 1120px and left-aligned.
- At 960px and below, the sidebar is replaced by a compact top bar (brand, Distill, commands,
  theme, avatar) and a 5-item bottom tab bar (Today, News, Search, Library, Community).
  Touch targets are at least 44px. Horizontal chip rows scroll with no page overflow down to 360px.

## Motion

| Token | Value | Use |
|---|---|---|
| `--d-fast` | 120ms | press and hover colour changes |
| `--d-base` | 180ms | fades, toast exit |
| `--d-enter` | 240ms | route enter, list rows rising 6px |
| `--d-slow` | 320ms | dialogs, toasts in (spring), nav highlighter swipe |
| `--ease-out` | `cubic-bezier(.2,.7,.2,1)` | default |
| `--ease-spring` | `cubic-bezier(.34,1.4,.64,1)` | save "pop", vote bump, brand tilt |

Route changes use the View Transitions API (cross-fade with 6px rise on `main` only, so
the sidebar stays put). Browsers without it get a CSS fade. List rows stagger 35ms each,
capped at 10 rows. All motion is removed under `prefers-reduced-motion`.

## Components

| Component | Notes |
|---|---|
| Sidebar nav | Icon, label and a `g x` hint on hover. The active item gets a highlighter swipe. Library shows its count. |
| Top search, big field | `/` focuses it. Ink border with an offset shadow. The Search page adds a suggestion combobox. |
| Resource card | One grid, five variants. **News:** points as the glyph, plus domain, comments and author. **Tutorial:** level pips and a reading-time bar. **Documentation:** framework badge, Official seal and URL path; it never shows a score or date. **Discussion:** answer-count box, green with a check when answered. **Repository:** `owner/name` in mono, language dot, stars and forks. |
| Save action | Optimistic, with a spring pop and an Undo toast. Fixed-width column so Save/Saved never shifts the row. Ignores clicks while a request is pending. A 409 shows "Already in your library" with a View action. |
| Chips / Segmented / Tabs | Filters use chips. Mutually exclusive settings use a segmented control (`role=radiogroup`). Search types use tabs with count badges, and the selected count is highlighted. |
| States | A skeleton that matches the final layout, an empty state (mark icon tile, title, guidance, action), an error state (max 640px wide, a plain red stroke icon, `error.message` + `error.hint` + Retry, the code as small muted mono on its own line), an offline banner and subtle per-source warnings. Unknown routes get a Not found view with links. If a view's code can't load, a NETWORK error with Retry is shown. |
| Toasts | Ink pills at the bottom right (above the tab bar on mobile). Max 3, each with `role=status` (or `alert` for errors). Toasts with an action stay at least 10s and pause on hover or focus. ⌘Z / Ctrl+Z runs the latest Undo, and focus returns to the control that triggered it. |
| Dialogs | Native `<dialog>` with a focus trap and focus restored on close. Becomes a bottom sheet under 640px. |
| Command palette | ⌘K / Ctrl+K. Grouped results: suggested, go to, actions, recent searches and demo controls. Fuzzy ranking: label prefix, then word start, then substring, then keyword, then subsequence. A strong command match ranks above "Search for …". Combobox with `aria-activedescendant`, and the list is out of the tab order. |
| Reader | Serif title and italic dek, a key-points callout with highlighter bullets, a sticky outline with scroll-spy, code blocks with a language label and Copy, and a links grid. |
| Library row | A resource card plus a quiet meta line (status dot and label, collection, saved time) and the note, a highlighted serif annotation that is always visible. On desktop, the row controls (status, move, delete) fade in on hover or `:focus-within` and stay in the tab order. On narrow screens they move into a "⋯" bottom sheet. Delete moves focus to the next row. Undo restores the item exactly (status, note, collection, savedAt). |
| Community post | A vote column (optimistic toggle; the highlighter fill is the only colour), a kind badge in ink-on-sunken with an icon, tags as filter buttons, and the author's avatar tint taken from their handle. |

## Signature moments

- **Highlighter swipe under titles.** Saving an item or upvoting a post draws a thin mark
  swipe under its title (`background-size` 0 → 100%, spring ease). Undo wipes it back. Inside
  the Library everything is saved, so the swipe is switched off there.
- **Key points.** When a distilled page opens, each key point gets underlined in turn
  (120ms stagger). Selecting a key point scrolls to the sentence it came from and flashes it.
- **Search matches** use the same thin swipe (0.45em, titles only). Hyphen-joined matches merge
  into one swipe, and the text keeps its own colour in both themes.
- With `prefers-reduced-motion`, every swipe appears already drawn and nothing animates.

## Accessibility notes

- Every `role=radiogroup` (segmented controls, theme picker) uses roving tabindex and arrow keys.
  Search type tabs work the same way.
- Live regions: one polite announcer (`[data-announcer]`) gives short summaries ("12 results for
  react", "Newest first. 8 posts.", "Marked done"). Lists themselves are not live.
- Single-key shortcuts (`/`, `?`, `g` + letter) can be turned off in Profile (WCAG 2.1.4).
- Route changes close open dialogs. Dialogs restore focus only if nothing else has taken it.
- Verified with axe-core 4.10.2: zero violations on every route, in both themes, at 1440px and
  390px, including the compose dialog and the palette.

## Images and placeholders

Resources carry an optional `image` (DEV cover, GitHub social card, article og:image; null for Stack Overflow and docs). Pictures add richness only; layout and colour do not change.

- **Where:** the News lead story gets a 16:9 cover to the right of the headline (stacked above it under 900px). News and tutorial rows in News and Search get a 120x68 thumbnail (84x64 on phones). Today's top stories get a 72x54 thumbnail. Library items get one whenever the saved resource has an image. Repositories and Stack Overflow results are not given thumbnails in Search because their previews crop poorly.
- **Never shifts, never breaks:** every picture sits in a fixed-size box. Underneath it is a tile tinted from the type palette (hashed from the domain) with the domain's initial in Newsreader italic. The `<img>` is `loading="lazy" decoding="async" alt=""`, fades in on load, and is removed on error (or if it is a 1px tracking pixel) so only the tile remains. Handled by two capture-phase listeners in `cards.js`, no inline handlers.
- **Decorative:** images use empty alt because the title sits next to them; the cover link is `tabindex="-1" aria-hidden` so keyboard order is unchanged.
- **Quiet noise:** rows no longer print "0 points" or "0 comments"; "1 point" is singular.
- **Motion:** a slow 3.5% zoom on hover only; everything collapses under `prefers-reduced-motion`.
- **Mock mode:** `mock-data.js` assigns `picsum.photos/seed/<id>/640/360` images, leaves some null and points two at dead URLs so the placeholder path is visible with `?mock=1`.

## Voice

Plain, specific and a little wry. We talk to people building with AI who want to own their code.
Buttons are verb + object ("Share a find", "Save changes", "Distill"). Errors say what happened
and what to do next. Empty states invite an action. We never apologise and never use "Oops".
Times are relative ("3h ago", with the full date in `title`). Numbers are compact ("15.2k").

## Demo data

`assets/js/mock.js` implements every endpoint, with the same error envelopes and validation as
the server, 300–900ms of latency, and a JSON `Content-Type` check on writes (415). It turns on
with `?mock=1` (kept in sessionStorage; `?mock=0` turns it off), or automatically when
`/api/health` can't be reached. A "Demo data" pill in the top bar lets you simulate
**Offline** sources or **Errors**. So does the command palette, or `?mockFail=offline|errors`.
