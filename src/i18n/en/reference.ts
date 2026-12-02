/** The Format reference dialog: each block, what it is, and the rule people trip on. */
export default {
  title: "Format reference",
  intro: "The blocks a Macroplan can contain, with the keys each one takes and an example.",
  key: "Key",
  hint: "What to write",
  close: "Close",
  print: "Print",
  fullSpec: "Full specification",
  jumpTo: "Jump to a block",
  notes: "Good to know",
  pitfalls: "Watch out",
  copy: "Copy example",
  copied: "Copied",
  copyFailed: "Copy failed",
  blocks: {
    feature: {
      header: "[[feature]]",
      description:
        "A main deliverable, from the week work started to the week it was first promised.",
      notes: [
        "If a Feature is split into Steps, its first Step starts at the Feature's `start`, so you can reorder Steps without moving a date.",
        "The `status` says whether you have a way out yet: `off-track` while you look for one, `at-risk` once the `countermeasure` names it.",
      ],
      pitfalls: [
        "`original` is the first promise and never moves, so lateness is always judged against it: write each slip in `reestimates` instead.",
        "A Feature split into Steps leaves out its `reestimates` and `delivered`: its Steps already hold those dates, and a second copy would drift from them.",
        "Write `problem` and `countermeasure` only when the `status` is `at-risk` or `off-track`, since an on-track Feature has nothing to explain.",
      ],
      example: `[[feature]]
name = "Payments"
start = 2027-01-04
original = 2027-02-01
reestimates = [2027-02-15]
status = "at-risk"
problem = "The vendor's sandbox keys are late."
countermeasure = "Build against their mock server."`,
    },
    step: {
      header: "[[step]]",
      description: "A part of a Feature, whose length is counted in weeks rather than dates.",
      notes: [
        "A Step gives the Feature it belongs to in `feature`. The first Step starts at the Feature's `start`; each later Step starts the week after the one before it ends, so a slip in one Step pushes back every Step after it.",
        "To run a Step at the same time as an earlier one, write the earlier Step's name in `with`.",
        "A Step also takes `status`, `problem` and `countermeasure`, with the same rules as a Feature, because a part of the work can be in trouble while the rest is fine.",
      ],
      pitfalls: [
        "Nothing rolls up: a Step's `status` never changes its Feature's, which keeps only the `status` written on it.",
      ],
      example: `[[feature]]
name = "Checkout"
start = 2027-01-04

[[step]]
feature = "Checkout"
name = "Payment form"
weeks = 2

[[step]]
feature = "Checkout"
name = "Refunds"
weeks = 3

[[step]]
feature = "Checkout"
name = "Receipts"
with = "Refunds"
weeks = 1`,
    },
    milestone: {
      header: "[[milestone]]",
      description: "A dated checkpoint by which some Features must be delivered.",
      notes: [] as string[],
      pitfalls: [
        "The `requires` list holds Feature names, never Step names: what you promise outside the team is a whole Feature. If a Milestone needs only part of one, make that part its own Feature.",
      ],
      example: `[[milestone]]
name = "Public beta"
week = 2027-03-01
requires = ["Payments"]`,
    },
    break: {
      header: "[[break]]",
      description:
        "Weeks when work on the product pauses, such as an infrastructure freeze or a team holiday.",
      notes: ["Without `to`, the break lasts a single week."],
      pitfalls: [
        "A break only shades its weeks and moves no date, because your estimates already account for the pause.",
      ],
      example: `[[break]]
name = "Christmas break"
from = 2027-12-20
to = 2027-12-31`,
    },
    plan: {
      header: "Top of the file",
      description: "Keys written before the first block, which apply to the whole plan.",
      notes: [
        "Every key here is optional. `start` and `end` can widen the plan, never shrink it, so no Feature or Milestone ever falls off the edge. Use `end` to show a break that falls after the last date.",
      ],
      pitfalls: [] as string[],
      example: `title = "Q1 roadmap"
start = 2027-01-04`,
    },
  },
}
