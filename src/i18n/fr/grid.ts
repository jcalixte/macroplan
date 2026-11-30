import type { Widen } from "../widen"
import { plural } from "../widen"
import type en from "../en/grid"

export default {
  feature: "Feature",
  statusLearning: "Statut / Apprentissage",
  // « aujourd’hui » would not fit a Week column.
  now: "auj.",
  nowFull: "aujourd’hui",
  unmet: (n: number) => `${n} ${plural("fr", n, "manquante", "manquantes")}`,
  unmetTitle: (milestone: string, features: string) => `${milestone} — manquantes : ${features}`,
  allMetTitle: (milestone: string) =>
    `${milestone} — toutes les Features requises sont au rendez-vous`,
  unmetHeading: "Manquantes",
  allMet: "Toutes les Features requises sont au rendez-vous",
  breakTitle: (name: string, span: string) => `${name} — pause, ${span}`,
  breakDetail: (span: string) => `Pause, ${span}`,
  weekBreak: (name: string) => `${name} — pause`,
  areaTitle: (area: string) => `${area} — cliquer pour copier en PNG`,
  areaExport: (area: string) => `Exporter ${area} en PNG`,
  fold: (id: string) => `Replier ${id}`,
  unfold: (id: string) => `Déplier ${id}`,
  editing: (person: string, id: string) => `${person} modifie ${id}`,
  forecastSlip: "glissement prévu",
  learned: "appris",
  legend: {
    original: "estimation initiale",
    reestimate: "réestimation",
    onTime: "à l’heure",
    late: "en retard",
    forecastSlip: "glissement prévu",
    forecastEarlier: "prévision, plus tôt",
    featureBar: "barre de Feature",
    milestone: "jalon",
    today: "aujourd’hui",
    break: "pause",
    noCountermeasure: "sans contre-mesure",
    countermeasureSet: "contre-mesure définie",
    slipping: "glisse",
    slippingNote: "pas encore de statut, repoussée par sa cause",
    troubleInside: "difficulté dans une Feature ou une Étape repliée",
    problem: "problème",
    countermeasure: "contre-mesure",
  },
} satisfies Widen<typeof en>
