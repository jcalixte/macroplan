---
status: accepted, supersedes ADR-0004
---

# Steps are their own `[[step]]` blocks, behind format version 4

A "child Feature" was never really a Feature: it was sized by a Duration instead of dated, chained to its predecessor, and took its Area from its parent. Writing both as `[[feature]]` hid that difference and forced Feature names to be unique at every depth. We now call the top level a **Feature**, the main deliverable, and everything beneath it a **Step**, which may contain Steps. In the file a Step is a `[[step]]` block with a required `feature` naming its Feature and an optional `parent` naming a Step of that same Feature. A **Milestone** requires Features only.

We kept ADR-0004's flat references instead of TOML nested tables (`[[feature.step]]`) for the reason it gave: TOML ignores indentation, so a header missing one segment silently files a block elsewhere. We chose a required `feature` over a single `parent` that could name either a Feature or a Step, because that single key would be ambiguous unless Step names stayed unique across the whole plan. With `feature`, Step names need to be unique only within their Feature.

## Consequences

- **Breaking, so the format is version 4.** A file declaring version 2 or 3 is still read under its old rules: its nested Features become Steps, and its Milestones may still require them. A file with no version is read as v4. If it nests `[[feature]]` blocks, the error says to rewrite them as `[[step]]` or to declare `macroplan_version = 3`.
- **Saved plans without a version marker break on load** if they nest Features. That is the price of this change, and the error says how to fix it.
- **Renaming a Feature means editing `feature =` on each of its Steps**, just as renaming a parent meant editing `parent =` before.
