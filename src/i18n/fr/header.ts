import type { Widen } from "../widen"
import type en from "../en/header"

const s = (n: number) => (n > 1 ? "s" : "")

export default {
  noWeeks: "Aucune semaine pour l’instant",
  weeks: (n: number) => `${n} semaine${s(n)}`,
  features: (n: number) => `${n} feature${s(n)}`,
  readout: "État du plan",
  onTime: "à l’heure",
  late: "en retard",
  offTrack: "hors trajectoire",
  atRisk: "à risque",
  onTrack: "en bonne voie",
  slipping: (causes: number) => `en glissement, ${causes} cause${s(causes)}`,
  inFlight: "en cours",
  planned: "prévues",
  milestonesUnmet: (unmet: number, total: number) =>
    ` jalon${s(unmet)} non tenu${s(unmet)} sur ${total}`,
  milestonesMet: (total: number) =>
    total === 1 ? "le jalon est tenu" : `les ${total} jalons sont tenus`,
} satisfies Widen<typeof en>
