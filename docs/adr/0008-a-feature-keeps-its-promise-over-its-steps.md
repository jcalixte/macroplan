---
status: accepted, reverses DESIGN.md trade-off T9
---

# A Feature broken into Steps keeps its own Original Estimate

A Feature's Original Estimate is the week we committed to deliver it: the date we must hit, whatever it takes ([ADR-0001](0001-original-estimate-as-baseline.md)). Its Steps are a different thing: the team's bottom-up plan for getting there. Trade-off T9 merged the two. A Feature with Steps could not author `original`, and its Original Estimate was derived from the latest Step's. As a result, breaking a committed Feature into Steps rewrote its baseline. A Feature promised for week 20, then broken into Steps that add up to week 23, became "on time" at week 23, and the file no longer held the promise. ADR-0001 exists to stop exactly that.

A Feature with Steps may now author `original`. When it does, that date is its Original Estimate: on-time vs. late is judged against it, and it never moves. The Steps still chain from their Durations and still produce the Feature's Forecast. When the Steps' Forecast lands after the promise, the Feature shows as slipping, like any other Forecast past its estimate. When nothing has slipped and the Steps were simply planned past the promise, the slip names the breakdown as its cause instead of calling the Feature overdue. A disagreement between the promise and the breakdown is information, so it is shown, never rejected.

`original` stays optional on a Feature with Steps. Without it, the Original Estimate is still the latest of its Steps' Original Estimates, so existing plans read as before.

## Consequences

- **Additive, so the format stays at version 4.** Every file that parsed before parses the same way.
- **Only a Feature may author the promise.** A Step is sized by Weeks, never dated, and a Step with Steps still derives everything. What is promised outside the team is a Feature (see Milestone in [CONTEXT.md](../../CONTEXT.md)).
- **`start`, `reestimates` and `delivered` stay derived on a Feature with Steps.** (Since [ADR-0010](0010-a-feature-anchors-its-steps.md), a Feature authors `start`.) The Steps' slips reach it as its Forecast, and a recorded Re-estimate there would be a second, competing answer.
- **The plan's readout counts it beside its Steps.** The counts above the grid include every row judged against its own Original Estimate. A Feature with its own promise is one of those rows, so a Feature late against its promise counts as late even when every Step was on time. A Feature whose estimate is derived stays out of the count, because its outcome is just its last Step's.
- **Two sources of truth, on purpose.** A Feature can now disagree with its breakdown. That gap is the point: it is the work still to be found or cut to keep the promise.
