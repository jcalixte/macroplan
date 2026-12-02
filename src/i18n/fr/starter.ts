import type { Widen } from "../widen"
import type en from "../en/starter"

export default {
  completeHint: (keys: string) => `# ${keys} liste les clés que vous pouvez écrire ici.`,
  paletteHint: (keys: string) =>
    `# ${keys} → « Référence du format » pour chaque bloc, « Lancer le tutoriel » pour apprendre.`,
  featureName: "Première Feature",
} satisfies Widen<typeof en>
