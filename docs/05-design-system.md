# 05. Design System: Archival Forest Ledger

Tallybook is designed around an **Archival Accounting Ledger** aesthetic: a deep forest-emerald ledger spine paired with warm archival vellum pages, antique brass micro-accents, hairline rules, and strict tabular numerals.

## 1. Color Palette

| Role | Token / Hex | Usage |
| --- | --- | --- |
| **Ledger Spine (Dark Forest)** | `#0B3B2E` -> `#082A21` | Desktop left sidebar, mobile top masthead, Hero reportable-spend card |
| **Brand Accent (Forest Emerald)** | `#0D5C46` (hover `#084736`) | Primary actions, active tab underline, verified chart bars, top running-header rule |
| **Antique Brass** | `#E9C77B` / `#F4D799` | Active sidebar left notch, TallyMark diagonal cross-stroke, tax chart series |
| **Canvas (Warm Vellum)** | `#F4F2EC` | Main workspace background with subtle paper grid texture |
| **Surface (Archival Paper)** | `#FFFFFF` / `#FAF8F4` | Cards, ledger table rows, header bars, input fields |
| **Primary Ink (Obsidian)** | `#141311` | Primary text, figures, secondary dark buttons |
| **Secondary / Muted Ink** | `#524E48` / `#7C766E` | Supporting descriptions, metadata, column headers |
| **Semantic Status** | `#117A4B` (Verified), `#B45309` (Policy/Warning), `#B91C1C` (Audit Error / `dangerSolid`) | Badges, audit dots, flagged chart stacks, destructive confirmations |

## 2. Typography
- **Primary UI Face**: `IBM Plex Sans` (weights `400`, `500`, `600`) for calm, high-legibility financial hierarchy.
- **Financial & Data Face**: `IBM Plex Mono` with `tabular-nums` on every currency figure, FX rate, date, receipt ID (`R-01`), percentage, and audit timestamp so columns align vertically.
- **Copy Discipline**: Sentence case across labels and headings, concise product microcopy, zero decorative emojis in chrome.

## 3. Signature Brand Elements
- **`TallyMark` SVG (`src/components/ui/primitives.tsx`, `src/app/icon.svg`)**: Four crisp vertical tally strokes crossed by a fifth diagonal antique brass stroke, used in the sidebar masthead, mobile header, preloader, floating AI launcher, and browser favicon.
- **Archival SVG Card Patterns**: Four quiet geometric backdrops (`tally-marks`, `ledger-grid`, `diagonal-weave`, `concentric`) using per-instance `useId()` SVG `<pattern>` IDs so DOM IDs never collide.
- **Live Folio Balance Strip**: Embedded directly inside the desktop sidebar and mobile masthead to keep the live reportable balance and audit status visible on every module (`Dashboard`, `Split costs`, `FX & Policy`).

## 4. Portals, Overlays & Accessibility
- **Portal Popovers (`z-[90]`)**: `CurrencyPicker`, `DateRangePicker`, and `ExportDropdown` render via `ReactDOM.createPortal(..., document.body)` with `position: fixed`, dynamic viewport clamping, bottom-anchored upward flips, and inner-scroll isolation (no parent `overflow-hidden` clipping, no 60fps scroll reflows).
- **Stacked Overlay Escape Handling**: `AnimatedOverlay` portals to `document.body` and registers a chronological stack (`activeOverlayStack` + `hasActiveOverlay()`), ensuring `Escape` closes only the topmost layer (popover -> confirmation modal -> receipt inspector -> chat widget) and restores focus cleanly.
- **Responsive Breakpoints**:
  - Desktop (`>= lg`): `256px` sticky forest sidebar + running folio header + 12-column asymmetric KPI & chart grid + full sortable accounting table.
  - Mobile (`< lg`): Deep forest top masthead + 3-module underlined bar + stacked full-width dropzone controls + stacked receipt cards + bottom-sheet modals with `pb-28` FAB clearance.
