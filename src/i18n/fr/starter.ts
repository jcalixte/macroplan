import type { Widen } from "../widen"
import type en from "../en/starter"

export default {
  completeHint: (keys: string) => `# ${keys} liste les clés que vous pouvez écrire ici.`,
  paletteHint: (keys: string) =>
    `# Faites ${keys} puis « Référence du format » pour voir chaque bloc, ou « Lancer le tutoriel ».`,
  featureName: "Première Feature",
} satisfies Widen<typeof en>
