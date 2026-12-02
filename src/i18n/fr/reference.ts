import type { Widen } from "../widen"
import type en from "../en/reference"

export default {
  title: "Référence du format",
  intro: "Les blocs qu’un Macroplan peut contenir, avec les clés de chacun et un exemple.",
  key: "Clé",
  hint: "Quoi écrire",
  close: "Fermer",
  print: "Imprimer",
  fullSpec: "Spécification complète (en anglais)",
  jumpTo: "Aller à un bloc",
  watch: "Attention",
  copy: "Copier l’exemple",
  copied: "Copié",
  copyFailed: "Échec de la copie",
  blocks: {
    feature: {
      header: "[[feature]]",
      description:
        "Un livrable principal, de la semaine où le travail a commencé à la semaine promise au départ.",
      rule: "Une Feature avec des Étapes n’a ni start, ni reestimates, ni delivered : ses Étapes les donnent. N’écrivez problem et countermeasure que si le status est at-risk ou off-track : at-risk exige une countermeasure, off-track n’en accepte pas.",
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
      rule: "Une Étape nomme sa feature. La première Étape a besoin d’un start ; chaque Étape suivante commence la semaine après la fin de la précédente. Pour mener une Étape en parallèle d’une Étape antérieure, écrivez le nom de l’Étape antérieure dans with. Une Étape prend status, problem et countermeasure comme une Feature.",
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
weeks = 3

[[step]]
feature = "Commande"
name = "Reçus"
with = "Remboursements"
weeks = 1`,
    },
    milestone: {
      header: "[[milestone]]",
      description: "Un jalon daté qui attend certaines Features livrées à temps.",
      rule: "La liste requires nomme des Features, jamais des Étapes.",
      example: `[[milestone]]
name = "Bêta publique"
week = 2027-03-01
requires = ["Paiements"]`,
    },
    break: {
      header: "[[break]]",
      description: "Des semaines où toute l’équipe est absente, comme des congés.",
      rule: "Si to est omis, la pause dure une semaine.",
      example: `[[break]]
name = "Vacances de Noël"
from = 2027-12-20
to = 2027-12-31`,
    },
    plan: {
      header: "Haut du fichier",
      description: "Les clés écrites avant le premier bloc, pour tout le plan.",
      rule: "Toutes ces clés sont facultatives. start et end ne peuvent qu’élargir le plan.",
      example: `title = "Feuille de route T1"
start = 2027-01-04`,
    },
  },
} satisfies Widen<typeof en>
