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
  notes: "À savoir",
  pitfalls: "Attention",
  copy: "Copier l’exemple",
  copied: "Copié",
  copyFailed: "Échec de la copie",
  blocks: {
    feature: {
      header: "[[feature]]",
      description:
        "Un livrable principal, de la semaine où le travail a commencé jusqu’à la semaine promise au départ.",
      notes: [
        "Si une Feature est découpée en Étapes, sa première Étape commence au `start` de la Feature : vous pouvez ainsi réordonner les Étapes sans toucher à une date.",
        "Le `status` dit si vous avez déjà une porte de sortie : `off-track` tant que vous la cherchez, `at-risk` dès que la `countermeasure` la nomme.",
      ],
      pitfalls: [
        "`original` est la première promesse et ne bouge jamais : c’est toujours à elle qu’on mesure le retard, alors écrivez chaque glissement dans `reestimates`.",
        "Une Feature découpée en Étapes n’écrit pas ses `reestimates` ni son `delivered` : ses Étapes portent déjà ces dates, et une seconde copie finirait par s’en écarter.",
        "N’écrivez `problem` et `countermeasure` que si le `status` vaut `at-risk` ou `off-track`, car une Feature on-track n’a rien à expliquer.",
      ],
      example: `[[feature]]
name = "Paiements"
start = 2027-01-04
original = 2027-02-01
reestimates = [2027-02-15]
status = "at-risk"
problem = "Les clés sandbox du fournisseur sont en retard."
countermeasure = "Développer avec leur serveur de simulation."`,
    },
    step: {
      header: "[[step]]",
      description:
        "Une partie d’une Feature, dont la durée se compte en semaines plutôt qu’en dates.",
      notes: [
        "Une Étape indique dans `feature` la Feature à laquelle elle appartient. La première Étape commence au `start` de la Feature ; chacune des suivantes commence la semaine qui suit la fin de la précédente, si bien qu’un retard sur une Étape décale toutes celles qui la suivent.",
        "Pour qu’une Étape se déroule en même temps qu’une Étape antérieure, écrivez le nom de cette Étape antérieure dans `with`.",
        "Une Étape accepte aussi `status`, `problem` et `countermeasure`, avec les mêmes règles qu’une Feature, car une partie du travail peut être en difficulté pendant que le reste avance bien.",
      ],
      pitfalls: [
        "Rien ne remonte : le `status` d’une Étape ne change jamais celui de sa Feature, qui garde seulement le `status` écrit sur elle.",
      ],
      example: `[[feature]]
name = "Commande"
start = 2027-01-04

[[step]]
feature = "Commande"
name = "Formulaire de paiement"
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
      description: "Un jalon daté, pour lequel certaines Features doivent être livrées.",
      notes: [],
      pitfalls: [
        "La liste `requires` contient des noms de Features, jamais d’Étapes : ce que vous promettez hors de l’équipe, c’est une Feature entière. Si un Jalon n’a besoin que d’une partie, faites de cette partie sa propre Feature.",
      ],
      example: `[[milestone]]
name = "Bêta publique"
week = 2027-03-01
requires = ["Paiements"]`,
    },
    break: {
      header: "[[break]]",
      description:
        "Des semaines où le travail sur le produit s’arrête, comme un gel de l’infra ou des congés d’équipe.",
      notes: ["Sans `to`, la pause dure une seule semaine."],
      pitfalls: [
        "Une pause grise seulement ses semaines et ne déplace aucune date, car vos estimations tiennent déjà compte de cette pause.",
      ],
      example: `[[break]]
name = "Vacances de Noël"
from = 2027-12-20
to = 2027-12-31`,
    },
    plan: {
      header: "Haut du fichier",
      description: "Les clés écrites avant le premier bloc, qui concernent tout le plan.",
      notes: [
        "Toutes ces clés sont facultatives. `start` et `end` peuvent élargir le plan, jamais le réduire : aucune Feature ni aucun Jalon ne sort du cadre. Utilisez `end` pour montrer une pause qui tombe après la dernière date.",
      ],
      pitfalls: [],
      example: `title = "Feuille de route T1"
start = 2027-01-04`,
    },
  },
} satisfies Widen<typeof en>
