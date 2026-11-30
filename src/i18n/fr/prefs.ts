import type { Widen } from "../widen"
import type en from "../en/prefs"

export default {
  title: "Préférences",
  back: "Retour au plan",
  open: "Préférences",
  openFor: (name: string) => `Préférences — connecté·e en tant que ${name}`,
  account: "Compte",
  sessionEnds: (when: string) => `La session se termine le ${when}`,
  signOut: "Se déconnecter",
  language: "Langue",
  languageHint: "Enregistrée sur votre compte : chaque appareil où vous vous connectez la parle.",
  browser: "Langue du navigateur",
  browserIs: (name: string) => `Actuellement ${name}`,
  theme: "Thème",
  themeHint: "Conservé sur cet appareil uniquement.",
  system: "Système",
  light: "Clair",
  dark: "Sombre",
  saving: "Enregistrement…",
  saved: "Enregistré",
  saveFailed: "Impossible d’enregistrer votre langue — vérifiez votre connexion et réessayez.",
} satisfies Widen<typeof en>
