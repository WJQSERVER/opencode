import { sentryVitePlugin } from "@sentry/vite-plugin"
import { readdirSync } from "node:fs"
import { resolve } from "node:path"
import { defineConfig, type Plugin, type UserConfig } from "vite"
import desktopPlugin, { channel } from "./vite.js"
import { icons } from "./vite.icons.ts"
import { serviceWorker } from "./vite.pwa.ts"

// TEMP diagnostic: count the build output when the PWA's closeBundle runs, to see whether the
// files the service worker must glob are actually on disk at that point. Remove with the
// [pwa] logging in vite.pwa.ts once the release build failure is understood.
const pwaDebug: Plugin = {
  name: "opencode-app:pwa-debug",
  apply: "build",
  closeBundle() {
    const dir = resolve(process.cwd(), "dist")
    try {
      const entries = readdirSync(dir)
      console.log(`[pwa-debug] closeBundle dist=${dir} entries=${entries.length} first=${entries.slice(0, 5).join(",")}`)
    } catch (error) {
      console.log(`[pwa-debug] closeBundle dist=${dir} missing: ${error}`)
    }
  },
}

const sentry =
  process.env.SENTRY_AUTH_TOKEN && process.env.SENTRY_ORG && process.env.SENTRY_PROJECT
    ? sentryVitePlugin({
        authToken: process.env.SENTRY_AUTH_TOKEN,
        org: process.env.SENTRY_ORG,
        project: process.env.SENTRY_PROJECT,
        telemetry: false,
        release: {
          name: process.env.SENTRY_RELEASE ?? process.env.VITE_SENTRY_RELEASE,
        },
        sourcemaps: {
          assets: "./dist/**",
          filesToDeleteAfterUpload: "./dist/**/*.map",
        },
      })
    : false

// The app is built for the root by default; `vite build --base=/opencode/` serves it under that path. A base without
// its trailing slash would reach `import.meta.env.BASE_URL` and `%BASE_URL%` as is and glue paths onto it.
const basePath: Plugin = {
  name: "opencode-app:base-path",
  config(config) {
    if (config.base?.startsWith("/") && !config.base.endsWith("/")) return { base: `${config.base}/` }
  },
}

// The e2e build also emits the fixture pages the tests open beside the app.
const testFixtureInput = [
  "index.html",
  "e2e/utils/settings-wsl.html",
  "e2e/utils/app-direction.html",
  "e2e/utils/windows-menu.html",
]

const build: UserConfig["build"] = { assetsDir: "_assets", target: "esnext", sourcemap: true }

if (process.env.VITE_OPENCODE_TEST_FIXTURES === "1") build.rolldownOptions = { input: testFixtureInput }

export default defineConfig({
  // SAFETY: the plugins are typed against the different Vite versions their packages depend on, but all of them only
  // use hooks this Vite runs.
  plugins: [
    basePath,
    desktopPlugin,
    icons(channel),
    pwaDebug,
    serviceWorker(),
    sentry,
  ] as any,
  server: {
    host: "0.0.0.0",
    allowedHosts: true,
    port: 3000,
  },
  build,
})
