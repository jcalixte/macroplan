const s = (n: number) => (n === 1 ? "" : "s")

export default {
  noWeeks: "No weeks yet",
  weeks: (n: number) => `${n} week${s(n)}`,
  features: (n: number) => `${n} feature${s(n)}`,
  readout: "Plan status",
  onTime: "on time",
  late: "late",
  offTrack: "off track",
  atRisk: "at risk",
  onTrack: "on track",
  slipping: (causes: number) => `slipping, from ${causes} cause${s(causes)}`,
  inFlight: "in flight",
  planned: "planned",
  /** `<b>{unmet}</b>{rest}` */
  milestonesUnmet: (_unmet: number, total: number) => ` of ${total} milestone${s(total)} unmet`,
  milestonesMet: (total: number) => `all ${total} milestone${s(total)} met`,
}
