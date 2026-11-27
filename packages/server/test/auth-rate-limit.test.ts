import { expect, test } from "bun:test"
import { Effect } from "effect"
import { tmpdirScoped } from "../../core/test/fixture/tmpdir"
import { it } from "../../core/test/lib/effect"
import { ServerFetch } from "../src/fetch"
import * as RateLimit from "../src/middleware/auth-rate-limit"

const now = 1_700_000_000_000

function record(key: string, count: number, at = now) {
  return Effect.sync(() => {
    // Deterministic timestamps: each call shares the same clock so the window does not advance mid-test.
    return Array.from({ length: count }, () => at)
  }).pipe(Effect.flatMap((times) => Effect.forEach(times, (time) => RateLimit.failure(key, time))))
}

test("bans a client after more than ten failures in a minute", async () => {
  await Effect.runPromise(RateLimit.reset())

  const firstNine = await Effect.runPromise(record("attacker", 10).pipe(Effect.map((decisions) => decisions.at(-1)!)))
  expect(firstNine).toEqual({ banned: false })

  const tenth = await Effect.runPromise(RateLimit.failure("attacker", now))
  expect(tenth).toEqual({ banned: true, retryAfter: 600 })

  const blocked = await Effect.runPromise(RateLimit.check("attacker", now + 1))
  expect(blocked.banned).toBe(true)
  expect(blocked.retryAfter).toBe(600)

  const afterBan = await Effect.runPromise(RateLimit.check("attacker", now + 600_000))
  expect(afterBan).toEqual({ banned: false })
})

test("the window rolls and local clients are not rate limited", async () => {
  await Effect.runPromise(RateLimit.reset())

  await Effect.runPromise(record("roller", 6, now))
  await Effect.runPromise(record("roller", 6, now + 61_000))
  expect(await Effect.runPromise(RateLimit.check("roller", now + 61_001))).toEqual({ banned: false })

  const afterRollover = await Effect.runPromise(RateLimit.failure("roller", now + 62_000))
  expect(afterRollover.banned).toBe(false)

  expect(await Effect.runPromise(RateLimit.check(undefined, now))).toEqual({ banned: false })
  expect(await Effect.runPromise(RateLimit.failure(undefined, now))).toEqual({ banned: false })
})

it.live("returns 429 with Retry-After once a client is banned", () =>
  Effect.gen(function* () {
    const trusted = process.env.OPENCODE_TRUST_FORWARDED_FOR
    process.env.OPENCODE_TRUST_FORWARDED_FOR = "1"
    yield* RateLimit.reset()
    const dir = (yield* tmpdirScoped("opencode-auth-rate-limit-")).path
    const handler = yield* ServerFetch.make({
      password: "secret",
      app: { version: "test" },
      database: { path: ":memory:" },
      config: { directory: dir },
      models: { fetch: false },
      fs: { filewatcher: false },
    })
    const request = () =>
      Effect.promise(() =>
        handler(
          new Request("http://opencode.local/api/info", {
            headers: {
              authorization: `Basic ${btoa("opencode:wrong")}`,
              "x-forwarded-for": "203.0.113.9",
            },
          }),
        ),
      )
    for (let i = 0; i < 11; i++) expect((yield* request()).status).toBe(401)
    const banned = yield* request()
    expect(banned.status).toBe(429)
    expect(banned.headers.get("retry-after")).toBe("600")
    expect(yield* Effect.promise(() => banned.json())).toMatchObject({ _tag: "RateLimitedError" })
    yield* RateLimit.reset()
    if (trusted === undefined) delete process.env.OPENCODE_TRUST_FORWARDED_FOR
    else process.env.OPENCODE_TRUST_FORWARDED_FOR = trusted
  }),
)
