# Macroplan

A **Macroplan** is a week-by-week plan that keeps the receipts: what we promised to deliver, when it actually landed, and what the gap taught us — a simpler cousin of a Gantt chart whose purpose is not just scheduling but _learning_.

## Language

**Macroplan**:
A week-by-week plan that keeps the receipts on the **Features** we promised: when each actually landed, and what the gap taught us.
_Avoid_: Gantt, roadmap, timeline

**Feature**:
A main deliverable of the **Macroplan**: what we promise to deliver, with a start week, an **Original Estimate**, optional **Re-estimates**, and (eventually) a **Delivery**. Features sit only at the top of the plan; they never nest inside one another. A Feature may be broken down into **Steps**: its start week is then where its first Step starts, and its **Delivery** and **Forecast** are derived from its Steps. It may keep its own **Original Estimate**, the promise its Steps are the plan to meet; without one, that is derived from its Steps too. It still carries its own **Status**, **Problem**, **Countermeasure** and **Learning**, because those are judgements. Shown as one collapsible row whose Steps unfold beneath it.
_Avoid_: task, ticket, story, epic, deliverable

**Step**:
A piece of a **Feature** sized by a **Duration** rather than dated, in a chain where each waits for the one before. A Step may itself be broken down into Steps, to any depth; a Step inside a Step is still a Step, and its dates are then derived from the Steps it contains. A Step is never at the top of the plan.
_Avoid_: sub-feature, child Feature, substep, stage, phase, task, subtask

**Duration**:
The planned number of **Weeks** a **Step** needs, at least one. Only Steps have a Duration: a **Feature** is always dated, never sized in Weeks. A Step's **Original Estimate** is the last Week of its Duration. Each Feature's Steps are anchored to the Feature's own start week: its first leaf Step in reading order starts then. Each later Step starts the Week after its predecessor's Original Estimate, unless it authors its own start week: that cuts its link to its predecessor (it may overlap it or leave a gap), and the chain carries on from it. A Step may instead start alongside an earlier Step it names: it starts when that Step starts, follows it when the chain moves it, and the Step after them waits for whichever ends later. The chain of planned Durations fixes every Step's baseline once, and it never moves afterwards. A Step broken into Steps has the sum of their Durations.
_Avoid_: effort, estimate, size, length

**Original Estimate**:
The first committed delivery week for a **Feature** or a **Step**. The immovable baseline against which on-time vs. late is judged. Rendered `◯` while unmet. A Feature authors it, even once broken into Steps: breaking a Feature down never moves its promise. A Step's follows from its **Duration**.
_Avoid_: target, deadline, due date

**Re-estimate**:
A revised, later delivery week recorded when a Feature or a Step will miss a prior estimate. A visible slip; it never moves the Original Estimate baseline. Rendered `△`. A Step re-estimates its **Duration**, not a date. A Feature or Step broken into Steps never records a Re-estimate: their slips reach it as its **Forecast**.
_Avoid_: reschedule, new deadline

**Forecast**:
The week a Feature or a Step is now expected to land, computed rather than recorded. For a Step, it is its real start (its own start week if it authors one, else the Week after its predecessor's Delivery, or after its predecessor's latest expected week while the predecessor is still open) plus its **Duration**, and never earlier than the current Week: an open Step past its latest estimate is forecast to land this Week, so an overdue slip shows (and carries down the chain) before the Delivery, not only once it lands. A Feature with no Steps has no chain, so its Forecast is its latest estimate, or this Week once overdue. It works in both directions: an early Delivery pulls later Steps earlier just as a late one pushes them back. It carries a predecessor's slip down the chain to every later Step and up to the Step or Feature containing them. A Forecast is arithmetic, never a decision: it is drawn apart from a **Re-estimate**, and on-time vs. late is still judged against the **Original Estimate**.
_Avoid_: projection, auto re-estimate, knock-on, prediction

**Slipping**:
What a Feature or Step with no **Status** reads when its **Forecast** lands after its latest estimate: a slip nobody has judged yet, shown with how many Weeks it amounts to. It is a fact read off the Forecast, never a Status: it is not trouble, and it is cleared by recording a **Re-estimate** or authoring a Status. One with no Status and no slip reads _in flight_ once its start week has come, _planned_ before.
_Avoid_: late (that word is a **Delivery**'s), at-risk, delayed

**Cause**:
The Feature or Step a slip comes from: the nearest one up the chain that moved off plan by itself — overdue, delivered late, or re-estimated. A slipping Step the chain pushed names its Cause; one that is overdue is its own Cause. A Feature or Step broken into Steps names the Cause of its latest-landing Step. Many slips usually share few Causes, and the Causes are what a review has to decide on.
_Avoid_: root cause, blocker, culprit, origin

**Delivery**:
The week a Feature or a Step was actually completed. A Feature or Step broken into Steps is delivered once every one of them is, in the Week the last of them lands. On-time (delivered on/before the Original Estimate) renders `◉`; late renders `▲`.
_Avoid_: completion, done date, release

**Milestone**:
An external event or date that explicitly names a set of **Features** that must be delivered by it. It never names a **Step**: what is promised outside the team is a Feature, so a part of a Feature that a Milestone needs is its own Feature. Rendered as a labelled vertical line across the plan. Carries no rolled-up status of its own — whether it will be hit is read off its Features.
_Avoid_: deadline, release, gate

**Learning**:
A free-text takeaway captured against a Feature or a Step once it is delivered — what this delivery taught us to do better next time. Shown in a persistent trailing column per row; empty for in-flight Features.
_Avoid_: retro note, lesson, postmortem

**Status**:
A Feature's or a Step's _current_ delivery confidence (a snapshot, overwritten each review): **on-track** (all good), **at-risk** (in trouble, with a **Countermeasure**), **off-track** (in trouble, with no Countermeasure). It carries no free comment: the only texts an in-flight Feature holds are its **Problem** and its Countermeasure, each with one meaning. Applies only while in-flight; once delivered, the **Learning** takes over and the Status is dropped. Any Feature or Step may carry its own Status, and nothing rolls up: a Feature or Step broken into Steps shows only the Status authored on it, and its Steps' trouble reaches it through its **Forecast**. A folded row with an at-risk or off-track Step anywhere beneath it shows a dot in the worst one's colour, so folding never hides trouble; the dot is a pointer, not a Status. An overdue Feature or Step (past its latest estimate, not delivered) shows its slip through its **Forecast**, pinned to the current Week, and its confidence through an at-risk/off-track Status, not a dedicated symbol.
_Avoid_: health, RAG, risk

**Problem**:
Why a Feature or a Step is in trouble, stated as fact rather than remedy. Like the **Status** it belongs to, it is a snapshot that is replaced at each review and dropped once it is delivered.
_Avoid_: note, comment, issue, blocker, cause, risk

**Countermeasure**:
The stated action that answers a Feature's or a Step's **Problem** and brings it back on track. It is what separates **at-risk** from **off-track**. Like the **Status** it belongs to, it is a snapshot: it is replaced at each review and dropped once it is delivered.
_Avoid_: plan (that word is the **Macroplan**'s), recovery, mitigation, next step, fix

**Area**:
A named group of **Features** that share a discipline or owner (e.g. Change management, Communication, Training). A Feature belongs to at most one Area; Its **Steps** sit in its Area and never name one. Areas partition the plan into labelled row bands, ordered by first appearance. Two spellings that differ only in case or surrounding space name the same Area, labelled by the first spelling used. Pure arrangement — an Area carries no dates, no status of its own, and no rolled-up health: whether it is in trouble is read off its Features. Features with no Area render first, in an unlabelled band.
_Avoid_: folder, stream, workstream, silo, track (collides with the on-track/off-track **Status**), swimlane, category, epic

**Week**:
A column of the plan: one real calendar week, identified and labelled by the date of its first workday (Monday). Columns run contiguously from the earliest Feature start to the last marker or Milestone — empty weeks in between are still drawn. An optional authored **start**/**end** widens this span with lead-in or trailing empty Weeks; it only ever extends the range, never narrowing it or hiding a Feature.
_Avoid_: column, period, sprint

**Break**:
A named run of **Weeks** when work on the product pauses: an infrastructure or release freeze, a team holiday, an offsite. Shaded across every row. Pure display: it moves no date, no **Duration** and no **Forecast**, and never widens the plan's span.
_Avoid_: unavailability, holiday, time off, blackout, freeze

**Now line**:
A vertical line marking the current week across the whole plan — the at-a-glance "where are we right now".
_Avoid_: today marker, cursor

**Library**:
The collection of saved **Macroplans** the app offers — the live store. An app has exactly one Library, never two side by side: a private one held in this browser, seen by nobody else, or a shared one held on the server, where every **Colleague** sees and edits every Macroplan in it. Always holds at least one Macroplan; durability rests on exporting a Macroplan's `.toml` (per ADR-0002), not on the Library itself. Carries no status of its own.
_Avoid_: workspace, project, file list, shelf, shared library

**Colleague**:
A person signed in with an email address from an allowed domain. Only a shared **Library** has Colleagues; each may read and edit every Macroplan in it.
_Avoid_: user, member, collaborator, account

**Creator**:
The **Colleague** who created a Macroplan in a shared **Library**, and the only one who may move it to the **Archive** or restore it. Creating grants nothing else: every Colleague edits it alike. A Macroplan whose Creator has left stays in the Library, editable by all, until it is removed outside the app.
_Avoid_: owner, author, publisher

**Archive**:
Where a Macroplan goes when it leaves the **Library**, still restorable. A private Library's Archive holds the last Macroplan archived, and archiving another removes that one for good. A shared Library's Archive holds each **Creator**'s Macroplans for 30 days, after which they are gone; only their Creator may archive or restore them.
_Avoid_: delete, trash, bin, remove

**Format version**:
Which revision of the portable Macroplan `.toml` format a file targets, declared by an optional top-level `macroplan_version` (currently `5`, which writes the start week of a Feature's Steps on the Feature; `4` was the first to write **Steps** as their own blocks; a file declaring `2` or `3` is still read under its old rules, its nested Features read as Steps). Absent means the current version; a newer version is rejected rather than silently mis-rendered. The format — its fields and render semantics — is defined in [docs/format.md](docs/format.md) so a Macroplan can be produced or consumed outside this app.
_Avoid_: schema version, file version, app version

## Symbols

- `┣` start of a Feature's bar
- `━` continuation of the bar
- `◯` Original Estimate, not yet delivered
- `◉` delivered on time (on/before Original Estimate)
- `△` Re-estimate (a slip to a later week)
- `▲` delivered late (after Original Estimate)
- dashed `△` Forecast later than the latest estimate (computed, drawn muted): a slip nobody has recorded yet
- `◌` Forecast earlier than the latest estimate (computed, drawn muted)
- `▨` a **Break** week (hatched column)
- `┄` the stretch of a bar from the latest estimate to the Forecast
- `→` reads Problem → Countermeasure; hidden when there is no Countermeasure
- dashed amber chip: **Slipping**, followed by its **Cause** ("pushed by …", or "overdue")

## Relationships

- A **Macroplan** contains an author-ordered list of **Features** (typically ordered by start **Week**) and many **Milestones**. Features may be grouped into **Areas**; grouping is the only arrangement concept — nothing nests inside an Area but Features, and Areas do not nest.
- The **Library** holds many **Macroplans**, exactly one of which is active (shown in the editor and grid). Each is identified internally by a stable id and labelled by its **title**. In a shared Library, the active Macroplan is chosen by each **Colleague** for themselves: two Colleagues may have different ones open, and two Colleagues with the same one open edit the same text.
- A **Feature** has zero or more **Steps**, and a Step has zero or more Steps of its own, to any depth. Siblings come in a fixed order where each depends on the one before (it cannot start until its predecessor ends). The order is a plan, not a law: a Step delivered before its predecessor is still recorded as it happened, and flagged rather than refused. A Step that authors its own start week has no predecessor. A Feature or Step broken into Steps starts with its earliest Step, its **Original Estimate** is the latest of its Steps' Original Estimates (unless the Feature authors its own), and it is delivered once every Step is. When a Feature's Steps are forecast past its own Original Estimate, it is slipping, and the breakdown is the cause unless a Step moved.
- A **Feature** or **Step** has exactly one **Original Estimate**, zero or more **Re-estimates**, at most one **Delivery**, and at most one **Learning**.
- While in-flight, a **Feature** or **Step** has at most one **Status**, at most one **Problem** and at most one **Countermeasure**. An on-track one carries neither text. An at-risk one always has a Countermeasure and may state its Problem. An off-track one never has a Countermeasure and may state its Problem. Once delivered, all three are dropped and the **Learning** takes over.
- A **Feature** belongs to at most one **Area**; its **Steps** sit in its Area and never name one of their own. Feature names are unique across the whole Macroplan, so a **Milestone** can name Features across Areas. Step names are unique only within their Feature: _Payments → Design_ and _Onboarding → Design_ are different Steps.
- A **Milestone** explicitly names the **Features** required by it, never a **Step** (requiring a Feature broken into Steps means requiring its derived Delivery: every Step delivered); a Feature may be required by zero, one, or several Milestones, and a Feature may be in the plan without belonging to any Milestone.
- On-time vs. late is judged against the **Original Estimate**, never a **Re-estimate**.

## Example dialogue

> **PM:** "Feature C had a `◯` in W3 but we slipped — put a `△` in W5."
> **Dev:** "And when it actually shipped in W6, it's `▲` late, because we judge against the original W3 `◯`, not the W5 re-estimate."
> **PM:** "Right. The slip and the late delivery are both visible — that's the **Learning**."
