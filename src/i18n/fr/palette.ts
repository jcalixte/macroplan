import type { Widen } from "../widen"
import type en from "../en/palette"

export default {
  dialogLabel: "Palette de commandes",
  inputLabel: "Tapez une commande ou le nom d’un plan",
  placeholder: "Tapez une commande ou le nom d’un plan…",
  listLabel: "Commandes",
  current: "en cours",
  nothingMatches: (query: string) => `Rien ne correspond à « ${query} ».`,
  or: "ou",
  move: "pour se déplacer",
  run: "pour lancer",
  opensAnywhere: "l’ouvre partout hors de l’éditeur",
} satisfies Widen<typeof en>
