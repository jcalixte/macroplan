import { createApp } from "vue"
import "./style.css"
import App from "./App.vue"
import { readLibraryMode } from "./library/mode"
import { LIBRARY_KEY } from "./library/types"

const mode = readLibraryMode()
const app = createApp(App)

if (mode.kind === "shared") {
  // Lazy: the shared Library and its Yjs stay out of the private bundle.
  const { createSharedLibrary } = await import("./shared/sharedLibrary")
  app.provide(LIBRARY_KEY, await createSharedLibrary(mode))
}

app.mount("#app")
