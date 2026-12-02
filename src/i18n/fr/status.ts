import type { Widen } from "../widen"
import { plural } from "../widen"
import type en from "../en/status"
import type { RowState, SlipCause } from "../../model/status"
import type { StatusLevel } from "../../model/types"

const level: Record<StatusLevel, string> = {
  "on-track": "en bonne voie",
  "at-risk": "à risque",
  "off-track": "hors trajectoire",
}

export default {
  level,
  state: (s: RowState): string =>
    s.kind === "delivered-on-time"
      ? "livrée à l’heure"
      : s.kind === "delivered-late"
        ? "livrée en retard"
        : s.kind === "status"
          ? level[s.level]
          : s.kind === "slipping"
            ? `glisse +${s.weeks} sem.`
            : s.kind === "in-flight"
              ? "en cours"
              : "prévue",
  cause: (c: SlipCause): string =>
    c.kind === "pushed"
      ? `repoussée par ${c.by}`
      : c.kind === "breakdown"
        ? "Étapes prévues après l’estimation"
        : "échéance dépassée",
  below: (count: number, lvl: StatusLevel): string =>
    `${count} ${plural("fr", count, "Étape", "Étapes")} ${level[lvl]}`,
  outOfOrder: "Livrée avant une Étape antérieure de sa chaîne",
  fields: {
    problem: "Problème",
    countermeasure: "Contre-mesure",
    learning: "Apprentissage",
    notStated: "Non précisé",
    noneYet: "Aucune pour l’instant",
  },
} satisfies Widen<typeof en>
