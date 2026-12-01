import type { Widen } from "../widen"
import type en from "../en/switcher"

export default {
  untitled: "Sans titre",
  tutorial: "Tutoriel",
  archive: (name: string) => `Archiver « ${name} »`,
  archiveShared: "Archive · 30 jours",
  archivePrivate: "Archive · seul le dernier est conservé",
  restoreTitle: (name: string) => `Restaurer « ${name} » dans vos plans`,
  restore: "Restaurer",
  newPlan: "＋ Nouveau plan",
  downloadToml: "⤓ Télécharger le .toml",
} satisfies Widen<typeof en>
