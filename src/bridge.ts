// One Bridge client for the whole app. The key is read from the environment
// on the server and never sent to the browser, logged or printed.
import OpenAI from "openai"

const apiKey = process.env.WEKOYA_API_KEY
if (!apiKey) {
  throw new Error("WEKOYA_API_KEY is not set. Copy .env.example to .env and add your Bridge key.")
}

export const config = {
  baseURL: process.env.WEKOYA_BASE_URL ?? "https://wekoya-api.wekoya.tech/v1",
  model: process.env.WEKOYA_MODEL ?? "gpt-oss-120b",
  embedModel: process.env.WEKOYA_EMBED_MODEL ?? "gemini-embedding-2",
}

export const bridge = new OpenAI({ apiKey, baseURL: config.baseURL, maxRetries: 2, timeout: 60_000 })

/** Bridge adds a `wekoya` block to every reply with the cost in naira. */
export type WekoyaMeta = { cost?: number; currency?: string }

export function costOf(body: unknown): number {
  const meta = (body as { wekoya?: WekoyaMeta } | null)?.wekoya
  return typeof meta?.cost === "number" ? meta.cost : 0
}

/** Bridge errors carry a stable `type` (for example `insufficient_balance`). Turn them into plain words. */
export function explainError(error: unknown): string {
  const e = error as { status?: number; error?: { type?: string; message?: string }; message?: string }
  const type = e?.error?.type
  if (type === "insufficient_balance" || e?.status === 402) return "The Bridge balance is empty. Top up under Billing and try again."
  if (type === "model_unavailable") return "That model is busy right now. Try again, or set WEKOYA_MODEL=auto."
  if (e?.status === 401) return "Bridge did not accept the key. Check WEKOYA_API_KEY in .env."
  if (e?.status === 429) return "Too many requests at once. Wait a moment and try again."
  return e?.error?.message ?? e?.message ?? "Something went wrong talking to Bridge."
}
