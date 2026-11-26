// A tiny HTTP server: serves the chat page and streams the agent's events to
// the browser as newline-delimited JSON. The Bridge key stays here.
import { createServer } from "node:http"
import { readFile } from "node:fs/promises"
import { randomUUID } from "node:crypto"
import type OpenAI from "openai"
import { config, explainError } from "./bridge.ts"
import { runAgent } from "./agent.ts"
import { loadFaq, faqStats } from "./faq.ts"
import { limits, clientIp, checkAndCount } from "./limits.ts"

type Message = OpenAI.Chat.Completions.ChatCompletionMessageParam
const sessions = new Map<string, Message[]>()
const PORT = Number(process.env.PORT ?? 3000)
const page = new URL("../public/index.html", import.meta.url)

async function readJson(req: import("node:http").IncomingMessage): Promise<any> {
  let body = ""
  for await (const chunk of req) {
    body += chunk
    if (body.length > 20_000) throw new Error("Message too long")
  }
  return JSON.parse(body || "{}")
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "GET" && (req.url === "/" || req.url === "/index.html")) {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
      return res.end(await readFile(page))
    }
    if (req.method === "GET" && req.url === "/api/info") {
      res.writeHead(200, { "Content-Type": "application/json" })
      return res.end(JSON.stringify({ model: config.model, embedModel: config.embedModel }))
    }
    if (req.method === "POST" && req.url === "/api/chat") {
      const { sessionId: given, message } = await readJson(req)
      const text = String(message ?? "").trim().slice(0, 2000)
      if (!text) {
        res.writeHead(400, { "Content-Type": "application/json" })
        return res.end(JSON.stringify({ error: "Say something first." }))
      }
      const reply = (status: number, error: string) => {
        res.writeHead(status, { "Content-Type": "application/json" })
        return res.end(JSON.stringify({ error }))
      }
      const sessionId = typeof given === "string" && sessions.has(given) ? given : randomUUID()
      const history = sessions.get(sessionId) ?? []
      if (history.filter((m) => m.role === "user").length >= limits.messagesPerSession) {
        return reply(429, "This conversation has reached its message limit for the demo. Refresh the page to start a new one.")
      }
      const blocked = checkAndCount(clientIp(req))
      if (blocked) return reply(429, blocked)
      if (!sessions.has(sessionId) && sessions.size >= limits.maxSessions) sessions.delete(sessions.keys().next().value!)
      sessions.set(sessionId, history)
      history.push({ role: "user", content: text })

      res.writeHead(200, { "Content-Type": "application/x-ndjson", "Cache-Control": "no-cache", "X-Session-Id": sessionId })
      const send = (event: object) => res.write(JSON.stringify(event) + "\n")
      send({ type: "session", sessionId })
      const faqBefore = faqStats.cost
      try {
        for await (const event of runAgent(history, sessionId)) {
          if (event.type === "done") send({ ...event, cost: event.cost + (faqStats.cost - faqBefore) })
          else send(event)
        }
      } catch (error) {
        send({ type: "error", message: explainError(error) })
      }
      return res.end()
    }
    res.writeHead(404).end("Not found")
  } catch (error) {
    if (!res.headersSent) res.writeHead(500, { "Content-Type": "application/json" })
    res.end(JSON.stringify({ error: (error as Error).message }))
  }
})

await loadFaq()
server.listen(PORT, () => console.log(`Mama Put Express support is running on http://localhost:${PORT} (model: ${config.model})`))
