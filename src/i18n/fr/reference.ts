import type { Widen } from "../widen"
import type en from "../en/reference"

export default {
  title: "Référence du format",
  intro: "Chaque bloc d’un Macroplan, les clés qu’il accepte et un court exemple.",
  key: "Clé",
  hint: "Quoi écrire",
  close: "Fermer",
  fullSpec: "Spécification complète (en anglais)",
  blocks: {
    feature: {
      header: "[[feature]]",
      description: "Un livrable principal : son début, ce qui a été promis, chaque glissement.",
      rule: "Une Feature avec des Étapes n’a ni start, ni reestimates, ni delivered : ses Étapes les donnent. problem et countermeasure seulement avec at-risk ou off-track : at-risk exige une countermeasure, off-track l’interdit.",
      example: `[[feature]]
name = "Paiements"
start = 2027-01-04
original = 2027-02-01
reestimates = [2027-02-15]
status = "at-risk"
problem = "Les clés sandbox du fournisseur sont en retard."
countermeasure = "Développer contre leur serveur de démo."`,
    },
    step: {
      header: "[[step]]",
      description: "Une partie d’une Feature, dimensionnée en semaines plutôt que datée.",
      rule: "Une Étape nomme sa feature et se mesure en weeks. La première Étape a besoin d’un start ; chaque suivante commence la semaine après la fin de la précédente. status, problem et countermeasure fonctionnent comme sur une Feature.",
      example: `[[feature]]
name = "Commande"

[[step]]
feature = "Commande"
name = "Formulaire de paiement"
start = 2027-01-04
weeks = 2

[[step]]
feature = "Commande"
name = "Remboursements"
weeks = 3`,
    },
    milestone: {
      header: "[[milestone]]",
      description: "Un jalon daté qui attend certaines Features livrées à temps.",
      rule: "requires nomme des Features, jamais des Étapes.",
      example: `[[milestone]]
name = "Bêta publique"
week = 2027-03-01
requires = ["Paiements"]`,
    },
    break: {
      header: "[[break]]",
      description: "Des semaines où toute l’équipe est absente : congés, fermeture, séminaire.",
      rule: "Sans to, la pause dure une seule semaine.",
      example: `[[break]]
name = "Vacances de Noël"
from = 2027-12-20
to = 2027-12-31`,
    },
    plan: {
      header: "Haut du fichier",
      description: "Les clés écrites avant le premier bloc, pour tout le plan.",
      rule: "Toutes ces clés sont facultatives. start et end ne font qu’élargir le plan.",
      example: `title = "Feuille de route T1"
start = 2027-01-04`,
    },
  },
} satisfies Widen<typeof en>
