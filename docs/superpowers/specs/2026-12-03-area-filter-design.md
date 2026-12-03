# Area filter — design

## Why

One Macroplan often covers several areas of responsibility, and each kind of decision is made in its own meeting. The CPO arbitrates **between** Areas and needs to see the whole plan. A PM aligns the Features **inside** their Area and needs to see only that Area. The filter turns the one shared plan into "these Areas only" without forking it.

## Goals

- Show only the chosen Areas in the Macroplan pane. Any number can be chosen at once.
- The filtered view is cut down the same way as the Area PNG export: only the chosen Areas' rows, Weeks narrowed to the span of those rows, and the Now line only when this week falls inside that span.
- Milestones: keep only those that name a Feature in a chosen Area, with `requires`/`unmet` narrowed to those Features (same rule as the export).
- Breaks: always shown. A Break has no Area, so the filter never hides one. Any Break that overlaps the span is shaded, clipped to the span. _(My reading of "breaks are always visible". Breaks still never widen the span, per CONTEXT.)_
- The filter is shareable. It lives in the URL, so a PM can put a link in a meeting invite that opens on their Area.

## Non-goals

- The filter does not touch exports. Copy PNG, Share and Download still produce the whole plan, and the Area menu still lists every Area, whatever is filtered.
- The Source editor is not filtered. It always shows the whole TOML.
- The filter has no meaning in the `.toml` format and never writes to it.

## Anti-goals

- A filter that silently hides Features with no way back. Clearing it must always be one click.
- A grid with a second job. Cutting the plan happens in the model, not in CSS (T21).

## Approaches

- **A. Cut the plan before it reaches the grid (chosen).** Generalise `areaPlan(plan, area)` into `areasPlan(plan, areas)`. It keeps the chosen bands with their start indexes renumbered, then recomputes the span, Milestones, Breaks and Now line over all their rows. The live grid renders that smaller Plan. The grid doesn't change, the cut is unit-tested, and the export reuses the same function with a single Area.
- **B. Hide bands inside the grid.** Rejected: the span logic would exist twice, and the grid would take on a second job. This is the CSS crop that T21 already rejected.
- **C. Filter the source before `buildPlan`.** Rejected: it mixes display into the model, a Milestone's `unmet` would be computed from a partial plan, and every toggle would rebuild the plan.

## Decided

- **Several Areas at once.** In the cut plan, the chosen bands keep the order they have in the plan.
- **Features with no Area** can be chosen as a **"No Area"** entry, so filtering never makes them unreachable.
- **URL:** `?area=<name>`, repeated once per Area (`?area=Training&area=Comms`), so an Area name containing a comma survives. "No Area" is encoded as an empty value (`?area=`). The URL is updated with `history.replaceState`, like `?view=`. Names match an Area case- and space-insensitively, as Areas themselves do. Names that match no Area are ignored. If none of the chosen Areas exist any more, the whole plan is shown.
- **Switching plans clears the filter.** Areas belong to one plan.
- **Export menu:** while a filter is on, the Area menu gets a **"Current selection"** entry. It copies (or shares) the filtered view as a PNG titled _Plan · Training, Comms_.
- **Exports ignore the filter:** Copy PNG, Share and Download currently capture the live `exportRoot`, which would now be filtered. While a filter is on, they render the full Plan off-screen instead, through the same hidden-host mechanism the Area export uses.

## Left to the builder

- Where the filter control sits in the Macroplan pane bar (next to Fold all is the obvious spot), and what it looks like. My call: a dropdown of checkboxes, one per Area plus "No Area" when that band exists, a "Show all" reset, and a button label that shows a count when filtered ("Areas · 2").
- Palette commands. My call: one "Show only <Area>" per Area, plus "Show all Areas".
- Whether Fold all applies to the visible rows only. My call: yes, it works on the displayed plan.
- English and French strings (`src/i18n/{en,fr}`).
- Updating the DESIGN.md entries (a new Function next to F23, T21's How) and the README's "How it works" line.
