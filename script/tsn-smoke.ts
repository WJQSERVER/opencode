#!/usr/bin/env bun
// Smoke tests a compiled OpenCode server binary: boots `serve`, checks the API answers,
// and stops it. The tsn experiment uses it on the binary tsn produced; any build can be
// checked the same way. Usage:
//   bun script/tsn-smoke.ts <path-to-opencode-binary>
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import path from "node:path"

const binary = process.argv[2]
if (!binary) {
  console.error("usage: bun script/tsn-smoke.ts <path-to-opencode-binary>")
  process.exit(2)
}

const BOOT_TIMEOUT_MS = 60_000
const CHECK_TIMEOUT_MS = 30_000

// A port nobody holds: bind one, read it back, release it.
const probe = Bun.serve({ port: 0, fetch: () => new Response() })
const port = probe.port
probe.stop(true)
const origin = `http://127.0.0.1:${port}`
const authorization = `Basic ${btoa("opencode:tsn-smoke")}`

const home = await mkdtemp(path.join(tmpdir(), "opencode-tsn-smoke-"))
const env: Record<string, string | undefined> = {
  ...process.env,
  XDG_DATA_HOME: path.join(home, "data"),
  XDG_CONFIG_HOME: path.join(home, "config"),
  XDG_STATE_HOME: path.join(home, "state"),
  XDG_CACHE_HOME: path.join(home, "cache"),
  // A throwaway password for this run, so the smoke can sign in without reading the boot log.
  OPENCODE_SERVER_PASSWORD: "tsn-smoke",
}
// The smoke must not depend on a local models.dev mirror.
delete env.OPENCODE_MODELS_PATH
delete env.OPENCODE_MODELS_URL

const child = Bun.spawn([binary, "serve", "--hostname", "127.0.0.1", "--port", String(port)], {
  env,
  stdout: "pipe",
  stderr: "pipe",
})
const logs: string[] = []
void read(child.stderr, logs)
void read(child.stdout, logs)

const deadline = Date.now() + BOOT_TIMEOUT_MS
let info: Response | undefined
try {
  while (Date.now() < deadline) {
    const exited = await Promise.race([child.exited.then(() => true), Bun.sleep(100).then(() => false)])
    if (exited) break
    info = await fetch(`${origin}/api/info`, { headers: { authorization }, signal: AbortSignal.timeout(2_000) }).catch(() => undefined)
    if (info?.ok) break
    info = undefined
  }

  if (!info?.ok) {
    console.error(`server did not answer /api/info within ${BOOT_TIMEOUT_MS} ms`)
    if (logs.length > 0) console.error(logs.join("").slice(-4_000))
    process.exitCode = 1
  } else {
    console.log(`/api/info ${info.status}: ${(await info.text()).slice(0, 300)}`)
    for (const route of ["/api/provider", "/api/model"]) {
      const response = await fetch(`${origin}${route}`, { headers: { authorization }, signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) }).catch(
        () => undefined,
      )
      const body = response ? await response.text().catch(() => "") : ""
      console.log(`${route} ${response?.status ?? "no response"}: ${body.slice(0, 200)}`)
      if (!response?.ok) process.exitCode = 1
    }
  }
} finally {
  child.kill()
  await child.exited
  await rm(home, { recursive: true, force: true })
}

async function read(stream: ReadableStream<Uint8Array>, into: string[]) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  for (;;) {
    const { done, value } = await reader.read()
    if (done) return
    into.push(decoder.decode(value))
  }
}
