import { Effect, Option, Ref } from "effect"
import { HttpRouter, HttpServerRequest, HttpServerResponse } from "effect/http"

/** Failed sign-in attempts allowed in a rolling minute before the client is banned. */
export const LIMIT = 10
export const WINDOW_MS = 60_000
export const BAN_MS = 600_000

export interface Decision {
  /** The client is banned and the request must be refused. */
  readonly banned: boolean
  /** Seconds until the ban ends, when banned. */
  readonly retryAfter?: number
}

interface State {
  readonly failures: ReadonlyArray<number>
  readonly bannedUntil?: number
}

// The server owns one limiter for all locations. A Ref keeps the window and ban bookkeeping atomic across requests.
const state = Effect.runSync(Ref.make(new Map<string, State>()))

function loopback(address: string) {
  return address === "::1" || address === "127.0.0.1" || address.startsWith("127.") || address === "unknown"
}

/** The client key used for rate limiting, or undefined for local clients that are not proxied. */
export function clientKey(request: HttpServerRequest.HttpServerRequest): string | undefined {
  // X-Forwarded-For is set by clients too, so trusting it by default lets an attacker evade the ban with a header.
  // Reverse proxies that overwrite the header can opt in explicitly.
  const forwarded = process.env.OPENCODE_TRUST_FORWARDED_FOR === "1" ? request.headers["x-forwarded-for"] : undefined
  if (forwarded) return forwarded.split(",")[0]?.trim() || undefined

  const address = Option.getOrUndefined(request.remoteAddress)
  return !address || loopback(address) ? undefined : address
}

function prune(entries: Map<string, State>, now: number) {
  const expiry = now - WINDOW_MS

  for (const [key, value] of entries) {
    const failures = value.failures.filter((at) => at > expiry)
    const banned = value.bannedUntil !== undefined && value.bannedUntil > now ? value.bannedUntil : undefined
    if (failures.length === 0 && banned === undefined) entries.delete(key)
    else if (failures.length !== value.failures.length || banned !== value.bannedUntil)
      entries.set(key, { failures, bannedUntil: banned })
  }
  // Bound memory for clients that come and go.
  while (entries.size > 10_000) entries.delete(entries.keys().next().value!)
  return entries
}

function decision(value: State | undefined, now: number): Decision {
  if (value?.bannedUntil !== undefined && value.bannedUntil > now)
    return { banned: true, retryAfter: Math.ceil((value.bannedUntil - now) / 1000) }

  return { banned: false }
}

export function check(key: string | undefined, now = Date.now()): Effect.Effect<Decision> {
  if (key === undefined) return Effect.succeed({ banned: false })
  return Ref.get(state).pipe(Effect.map((entries) => decision(entries.get(key), now)))
}

export function failure(key: string | undefined, now = Date.now()): Effect.Effect<Decision> {
  if (key === undefined) return Effect.succeed({ banned: false })
  return Ref.modify(state, (entries) => {
    prune(entries, now)
    const current = entries.get(key)
    const failures = [...(current?.failures ?? []).filter((at) => at > now - WINDOW_MS), now]
    const banned = failures.length > LIMIT

    entries.set(key, {
      failures: banned ? [] : failures,
      bannedUntil: banned ? now + BAN_MS : current?.bannedUntil,
    })

    return [decision(entries.get(key), now), entries] as const
  })
}

/** Test-only: clear all rate limit state. */
export function reset() {
  return Ref.set(state, new Map())
}

const respond = HttpServerResponse.jsonUnsafe(
  { _tag: "RateLimitedError", message: "Too many failed sign-in attempts. Try again later." },
  { status: 429 },
)

/** Refuse requests from banned clients before the API runs. */
export const authRateLimitLayer = HttpRouter.middleware(
  (effect) =>
    Effect.gen(function* () {
      const request = yield* HttpServerRequest.HttpServerRequest
      const result = yield* check(clientKey(request))

      if (!result.banned) return yield* effect
      return HttpServerResponse.setHeader(respond, "retry-after", String(result.retryAfter ?? 600))
    }),
  { global: true },
)
