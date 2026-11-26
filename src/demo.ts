// Runs a scripted conversation against Bridge end to end and writes the
// transcript to proof/transcript.md. Usage: npm run demo
import { writeFile, mkdir } from "node:fs/promises"
import type OpenAI from "openai"
import { config } from "./bridge.ts"
import { runAgent } from "./agent.ts"
import { loadFaq, faqStats } from "./faq.ts"

const script = [
  "Good afternoon. Where is my order? It's MP-1042, phone ends in 4471",
  "Abeg, my amala order MP-1043 came but the assorted meat no dey inside. Phone na 9082",
  "Una dey deliver go Ikoyi? How much be the delivery?",
  "Ok thanks. Last one: I want to cancel order MP-1044, phone 3310",
]

const history: OpenAI.Chat.Completions.ChatCompletionMessageParam[] = []
const lines: string[] = [
  `# Mama Put Express support: sample run`,
  ``,
  `Run on ${new Date().toISOString()} against ${config.baseURL}, chat model \`${config.model}\`, embeddings \`${config.embedModel}\`.`,
  ``,
]
let total = 0
await loadFaq()
const faqSetup = faqStats.cost
total += faqSetup

for (const message of script) {
  history.push({ role: "user", content: message })
  lines.push(`**Customer:** ${message}`, ``)
  process.stdout.write(`\nCustomer: ${message}\nAda: `)
  let reply = ""
  const faqBefore = faqStats.cost
  for await (const event of runAgent(history, "demo")) {
    if (event.type === "text") { reply += event.delta; process.stdout.write(event.delta) }
    if (event.type === "tool_call") lines.push(`> 🔧 \`${event.name}(${event.args})\``)
    if (event.type === "tool_result") lines.push(`> ↳ \`${JSON.stringify(event.result).slice(0, 400)}\``, ``)
    if (event.type === "error") reply += `[error] ${event.message}`
    if (event.type === "done") {
      const cost = event.cost + (faqStats.cost - faqBefore)
      total += cost
      lines.push(`**Ada:** ${reply.trim()}`, ``, `<sub>${event.model} · ${event.rounds} round(s) · ${event.inputTokens} in / ${event.outputTokens} out tokens · ₦${cost.toFixed(2)}</sub>`, ``)
    }
  }
  process.stdout.write("\n")
}
lines.push(`---`, ``, `FAQ index setup: ₦${faqSetup.toFixed(2)}. Total Bridge cost for this run: **₦${total.toFixed(2)}**.`)
await mkdir(new URL("../proof/", import.meta.url), { recursive: true })
await writeFile(new URL("../proof/transcript.md", import.meta.url), lines.join("\n") + "\n")
console.log(`\nTotal cost: ₦${total.toFixed(2)}. Transcript saved to proof/transcript.md`)
