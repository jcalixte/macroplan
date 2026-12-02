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
  watch: "Watch out",
  copy: "Copy example",
  copied: "Copied",
  copyFailed: "Copy failed",
  blocks: {
    feature: {
      header: "[[feature]]",
      description:
        "A main deliverable, from the week work started to the week it was first promised.",
      rule: "If a Feature is split into Steps, its `start` is the week its first Step starts. Leave out its `reestimates` and `delivered`: they are worked out from its Steps. Write `problem` and `countermeasure` only when the `status` is `at-risk` or `off-track`. With `at-risk`, a `countermeasure` is required; with `off-track`, it is not allowed.",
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
      rule: "A Step gives the Feature it belongs to in `feature`. The first Step starts at the Feature's `start`; each later Step starts the week after the one before it ends. To run a Step at the same time as an earlier one, write the earlier Step's name in `with`. A Step also takes `status`, `problem` and `countermeasure`, with the same rules as a Feature.",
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
      rule: "The `requires` list holds Feature names, never Step names.",
      example: `[[milestone]]
name = "Public beta"
week = 2027-03-01
requires = ["Payments"]`,
    },
    break: {
      header: "[[break]]",
      description: "Weeks the whole team is off, such as a holiday.",
      rule: "Without `to`, the break lasts a single week.",
      example: `[[break]]
name = "Christmas break"
from = 2027-12-20
to = 2027-12-31`,
    },
    plan: {
      header: "Top of the file",
      description: "Keys written before the first block, which apply to the whole plan.",
      rule: "Every key here is optional. `start` and `end` can widen the plan, never shrink it.",
      example: `title = "Q1 roadmap"
start = 2027-01-04`,
    },
  },
}
