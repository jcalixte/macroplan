import type { Widen } from "../widen"
import type en from "../en/shared"

export default {
  gone: "Ce Macroplan a été archivé ou n’a jamais existé.",
  creatorOnlyArchive: "Seul son Créateur peut archiver ce Macroplan.",
  creatorOnlyRestore: "Seul son Créateur peut restaurer ce Macroplan.",
  offline: "Impossible de joindre la Bibliothèque partagée. Nouvelle tentative…",
  switchUnsynced:
    "Vos dernières modifications ne sont pas encore arrivées sur le serveur. Changer quand même ?",
  archiveUnreachable: "Impossible de joindre l’Archive.",
  createFailed: "Impossible de créer le nouveau Macroplan. Vérifiez votre connexion.",
  signInRefused: "Connexion refusée",
  refusals: {
    "Token has no identity": "Le jeton ne porte aucune identité",
    "Email is not verified": "L’adresse e-mail n’est pas vérifiée",
    "Domain is not allowed": "Ce domaine n’est pas autorisé",
    "Email does not belong to the hosted domain":
      "L’adresse e-mail n’appartient pas au domaine de l’organisation",
    "Sign-in refused": "Connexion refusée",
  },
  newVersion: "Une nouvelle version de Macroplan est disponible — rechargez pour continuer.",
  reload: "Recharger",
  unsynced:
    "Modifications non synchronisées — gardez cet onglet ouvert jusqu’au retour de la connexion",
  offlineReadOnly: "Hors ligne — lecture seule",
  sessionEndsSoon: "Votre session se termine bientôt — reconnectez-vous",
  clash: (name: string, block: string) => `${name} modifie aussi ${block}`,
  signInTitle: "Connectez-vous à la Bibliothèque partagée",
  signInLead: "Chaque Collègue disposant d’un compte Google",
  signInTail: "voit et modifie les mêmes Macroplans.",
  signInUnavailable:
    "La connexion Google n’a pas pu se charger. Vérifiez votre connexion et rechargez.",
  colleagues: "Collègues dans ce Macroplan",
  editing: (block: string) => `modifie ${block}`,
  inPlan: "dans le plan",
  andOthers: (names: string) => `et ${names}`,
} satisfies Widen<typeof en>
