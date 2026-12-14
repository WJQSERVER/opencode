// Experimental tsn entry: boots the OpenCode server the way `opencode serve` does, without the
// CLI's CPU profiler (node:inspector), which tsn does not support yet. Only tsn-smoke.yml builds
// this file; it is not part of any release artifact.
import { NodeRuntime } from "@effect/platform-node"
import { ServerProcess } from "../../packages/cli/src/server-process"

const args = process.argv.slice(2)
const option = (name: string) => {
  const index = args.indexOf(name)
  return index === -1 ? undefined : args[index + 1]
}

const hostname = option("--hostname") ?? "127.0.0.1"
const port = Number(option("--port") ?? process.env.OPENCODE_SMOKE_PORT ?? 4096)

NodeRuntime.runMain(ServerProcess.run({ mode: "default", hostname, port }))
