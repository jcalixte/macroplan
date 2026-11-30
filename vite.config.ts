import { defineConfig } from "vite"
import type { Plugin } from "vite"
import vue from "@vitejs/plugin-vue"
import tailwindcss from "@tailwindcss/vite"

// A deploy changes the build id; the server asks tabs on an older one to reload.
const BUILD_ID = process.env.MACROPLAN_BUILD_ID || Date.now().toString(36)

function versionFile(): Plugin {
  return {
    name: "macroplan-version",
    apply: "build",
    generateBundle() {
      this.emitFile({
        type: "asset",
        fileName: "version.json",
        source: JSON.stringify({ build: BUILD_ID }),
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), tailwindcss(), versionFile()],
  define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
  // Shared mode under `pnpm dev`. changeOrigin stays off so Host and Origin both read
  // localhost:5173, which the server's WebSocket Origin check requires.
  server: {
    proxy: {
      "/api": "http://localhost:8000",
      "/ws": { target: "ws://localhost:8000", ws: true },
    },
  },
})
