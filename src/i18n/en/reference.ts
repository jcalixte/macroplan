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
      rule: "A Feature with Steps has no start, reestimates or delivered: its Steps give them. Write problem and countermeasure only when the status is at-risk or off-track: at-risk needs a countermeasure, off-track must not have one.",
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
      description: "A piece of a Feature, sized in weeks rather than dated.",
      rule: "A Step names its feature. The first Step needs a start; each later Step starts the week after the previous one ends. To run a Step alongside an earlier one, put the earlier Step's name in with. A Step takes status, problem and countermeasure the same way a Feature does.",
      example: `[[feature]]
name = "Checkout"

[[step]]
feature = "Checkout"
name = "Payment form"
start = 2027-01-04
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
      description: "A dated checkpoint that needs some Features delivered by then.",
      rule: "The requires list names Features, never Steps.",
      example: `[[milestone]]
name = "Public beta"
week = 2027-03-01
requires = ["Payments"]`,
    },
    break: {
      header: "[[break]]",
      description: "Weeks the whole team is off, such as a holiday.",
      rule: "If to is left out, the break lasts one week.",
      example: `[[break]]
name = "Christmas break"
from = 2027-12-20
to = 2027-12-31`,
    },
    plan: {
      header: "Top of the file",
      description: "Keys written before the first block, about the whole plan.",
      rule: "Every key here is optional. Setting start or end can only widen the plan.",
      example: `title = "Q1 roadmap"
start = 2027-01-04`,
    },
  },
}
