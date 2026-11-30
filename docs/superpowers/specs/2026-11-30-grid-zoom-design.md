# Grid zoom

## Intent

The Macroplan grid is small (11–12px text, 3.5rem Weeks). The reader wants to
make it bigger or smaller inside the app, without touching the browser's zoom.

## Goals

- Zoom only the grid; header, editor and Feature sheet keep their size.
- Remember the choice across visits.

## Non-goals

- Per-plan zoom.
- Rebinding Ctrl/Cmd +/− (they stay the browser's).

## Approaches

- **CSS `zoom` on the grid root** (picked): scales text, columns, rows,
  borders and glyphs together, so `BAND_CHAR` flag packing stays right with no
  extra math.
- Scale font sizes only (rem → em, multiply `BAND_CHAR`): ~60 CSS values to
  convert, one miss and the layout drifts. Rejected.

## Design

- Levels: 85%, 100%, 115%, 130%, 150%. Default 100%.
- Header control `− 100% +`; clicking the percentage resets to 100%.
- Command palette: Zoom in, Zoom out, Reset zoom.
- Stored in `localStorage` under `macroplan:zoom`, like the theme; garbled or
  missing means 100%.
- PNG export always renders at 100% (call made by Claude: a shared image looks
  the same whatever the reader's zoom).
- Shipped on `main` so it deploys to production.

## Left to the builder

- Exact header placement and styling, matching the existing theme toggle.
