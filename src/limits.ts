// Guard rails for a public demo, so strangers cannot drain the Bridge credit.
// All limits are configurable with environment variables.
import type { IncomingMessage } from "node:http"

const num = (name: string, fallback: number) => {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? value : fallback
}

export const limits = {
  ratePerIpPerHour: num("RATE_LIMIT_PER_IP_PER_HOUR", 12), // chat messages per IP per hour
  dailyMessages: num("DAILY_MESSAGE_CAP", 150), // chat messages per UTC day, all visitors
  messagesPerSession: num("MAX_MESSAGES_PER_SESSION", 10), // messages in one conversation
  maxSessions: num("MAX_SESSIONS", 500), // conversations kept in memory
  maxOutputTokens: num("MAX_OUTPUT_TOKENS", 400), // per model call
}

const hits = new Map<string, number[]>()
let day = new Date().toISOString().slice(0, 10)
let today = 0

export function clientIp(req: IncomingMessage): string {
  const forwarded = String(req.headers["x-real-ip"] ?? req.headers["x-forwarded-for"] ?? "").split(",")[0].trim()
  return forwarded || req.socket.remoteAddress || "unknown"
}

/** Returns an error message if the request is not allowed, otherwise counts it and returns null. */
export function checkAndCount(ip: string): string | null {
  const now = Date.now()
  const currentDay = new Date(now).toISOString().slice(0, 10)
  if (currentDay !== day) { day = currentDay; today = 0 }
  if (today >= limits.dailyMessages) return "The demo has reached its daily message limit. Please try again tomorrow."

  const recent = (hits.get(ip) ?? []).filter((t) => now - t < 3_600_000)
  if (recent.length >= limits.ratePerIpPerHour) {
    hits.set(ip, recent)
    return "You have reached the hourly message limit for this demo. Please try again later."
  }
  recent.push(now)
  hits.set(ip, recent)
  today++
  if (hits.size > 5000) for (const [key, times] of hits) if (!times.some((t) => now - t < 3_600_000)) hits.delete(key)
  return null
}
