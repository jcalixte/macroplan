import type { Widen } from "../widen"
import { plural } from "../widen"
import type en from "../en/sheet"

export default {
  close: "Fermer",
  inParent: (parent: string) => `dans ${parent}`,
  reestimated: (n: number) => `réestimée ${n} fois`,
  timeline: "Chronologie",
  gap: (weeks: number) => `+${weeks} sem.`,
  marker: {
    start: "Début",
    original: "Estimation initiale",
    reestimate: (n: number) => `Réestimation ${n}`,
    "delivered-on-time": "Livrée à l’heure",
    "delivered-late": "Livrée en retard",
    forecast: "Prévision",
  },
  requiredBy: "Requise par",
  met: "tenu",
  unmet: "non tenu",
  noTroubleBelow: (n: number) =>
    `${n} ${plural("fr", n, "Étape", "Étapes")}, ${plural("fr", n, "sans difficulté", "aucune en difficulté")}`,
} satisfies Widen<typeof en>
