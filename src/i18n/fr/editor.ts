import type { Widen } from "../widen"
import type en from "../en/editor"

//   before a colon,   before ; ? ! — French typography.
export default {
  sourceLabel: "Source TOML du Macroplan",
  cantParse: "Lecture impossible :",
  tooLong: "Trop long pour une ligne :",
  longText: (id: string, field: string, length: number, limit: number) =>
    `${id} : \`${field}\` fait ${length} caractères, restez sous ${limit}`,
  versionUndeclared: (latest: number) =>
    `Lu en macroplan_version ${latest} (la dernière) : aucune version déclarée, ajoutez \`macroplan_version = ${latest}\` pour la fixer`,
  versionOlder: (declared: number, latest: number) =>
    `Lu en macroplan_version ${declared} : la dernière est la ${latest}`,
  completion: {
    planTitle: "titre du plan",
    leftEdge: "bord gauche — date, facultatif",
    rightEdge: "bord droit — date, facultatif",
    required: "obligatoire",
    featureStart: "date — obligatoire sauf si elle a des Étapes",
    original: "Estimation initiale — date",
    dates: "liste de dates",
    date: "date",
    statuses: "on-track | at-risk | off-track",
    string: "texte",
    problem: "pourquoi elle est en difficulté — at-risk / off-track",
    countermeasure: "ce qui la remet sur les rails — at-risk",
    area: "Domaine — texte, regroupe les Features",
    stepFeature: "la Feature à laquelle appartient cette Étape",
    stepParent: "une Étape de la même Feature — cette Étape s’y imbrique",
    stepParentOf: (feature: string) => `Étape de ${feature} — remplit aussi feature`,
    stepStart: "date — pour la première Étape d’une chaîne, ou pour en détacher une",
    stepWith: "une Étape antérieure de la même Feature — démarre en même temps qu’elle",
    weeks: "Durée — en semaines entières",
    reestimateWeeks: "Durées réestimées",
    milestoneWeek: "date, obligatoire",
    requires: "liste de noms de Features",
    breakName: "obligatoire — p. ex. congés de Noël",
    breakFrom: "première semaine de pause — date, obligatoire",
    breakTo: "dernière semaine de pause — date, facultatif",
    newFeature: "nouvelle Feature",
    newStep: "nouvelle Étape",
    newMilestone: "nouveau Jalon",
    newBreak: "semaines où l’équipe est absente",
    today: "aujourd’hui",
    thisYear: "cette année",
  },
} satisfies Widen<typeof en>
