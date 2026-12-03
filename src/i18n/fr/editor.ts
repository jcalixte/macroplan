import type { Widen } from "../widen"
import type en from "../en/editor"

//   before a colon,   before ; ? ! — French typography.
export default {
  sourceLabel: "Source TOML du Macroplan",
  cantParse: "Lecture impossible :",
  goToLine: (line: number) => `Ligne ${line}`,
  moreLines: (count: number) => `et ${count} de plus`,
  tooLong: "Trop long pour une ligne :",
  longText: (id: string, field: string, length: number, limit: number) =>
    `${id} : \`${field}\` fait ${length} caractères, restez sous ${limit}`,
  versionUndeclared: (latest: number) =>
    `Lu en macroplan_version ${latest} (la dernière) : aucune version déclarée, ajoutez \`macroplan_version = ${latest}\` pour la fixer`,
  versionOlder: (declared: number, latest: number) =>
    `Lu en macroplan_version ${declared} : la dernière est la ${latest}`,
  completion: {
    planTitle: "titre du plan",
    leftEdge: "bord gauche, date facultative",
    rightEdge: "bord droit, date facultative",
    required: "obligatoire",
    featureStart: "date, obligatoire",
    original: "Estimation initiale, une date",
    dates: "liste de dates",
    date: "date",
    statuses: "on-track | at-risk | off-track",
    string: "texte",
    problem: "pourquoi elle est en difficulté (at-risk ou off-track)",
    countermeasure: "ce qui la remet sur les rails (at-risk)",
    area: "Domaine : texte qui regroupe les Features",
    stepFeature: "la Feature à laquelle appartient cette Étape",
    stepParent: "une Étape de la même Feature, dans laquelle celle-ci s’imbrique",
    stepParentOf: (feature: string) => `Étape de ${feature}, remplit aussi feature`,
    stepStart: "date, pour détacher une Étape de celle qui la précède",
    stepWith: "une Étape antérieure de la même Feature : celle-ci démarre en même temps",
    weeks: "Durée, en semaines entières",
    reestimateWeeks: "Durées réestimées",
    milestoneWeek: "date, obligatoire",
    requires: "liste de noms de Features",
    breakName: "obligatoire, p. ex. congés de Noël",
    breakFrom: "première semaine de pause, date obligatoire",
    breakTo: "dernière semaine de pause, date facultative",
    newFeature: "nouvelle Feature",
    newStep: "nouvelle Étape",
    newMilestone: "nouveau Jalon",
    newBreak: "semaines où le travail s’arrête",
    today: "aujourd’hui",
    thisYear: "cette année",
  },
} satisfies Widen<typeof en>
