---
status: accepted
---

# A Feature's `start` anchors its Steps

In version 4, a Feature with Steps could not author `start`: the first leaf Step in reading order carried it, and every other Step chained from there. The one date of the breakdown sat on whichever Step happened to come first. Moving a Step above it, or inserting a new first Step, meant moving `start` by hand, and the rule ("the first leaf Step anchors the chain") was hard to see once Steps nested.

From version 5, a Feature with Steps authors `start`, and its first leaf Step starts that week. The Feature holds its dates, `start` and its optional `original` promise ([ADR-0008](0008-a-feature-keeps-its-promise-over-its-steps.md)); its Steps hold only Durations, `with`, and the `start` that unlinks a later Step. Steps can be reordered without touching any date.

## Consequences

- **Breaking, so the format moves to version 5.** An unmarked file written the version 4 way is rejected, with a pointer to move `start` onto the Feature or to declare `macroplan_version = 4`. A file declaring `4` is read under its old rules, and its anchor is lifted onto the Feature when it is read, so the plan is built from one shape.
- **`start` is required on every Feature.** With Steps, it is where the chain starts; without, it is where the work starts, as before.
- **The first leaf Step carries neither `start` nor `with`.** It starts at the Feature's `start` and has no earlier Step to start with.
- **A later Step may not start before its Feature.** An unlinking `start` earlier than the Feature's would make the Feature's `start` stop meaning the week it starts, so it is rejected.
