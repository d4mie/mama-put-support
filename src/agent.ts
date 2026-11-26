// The agent loop: stream a reply from Bridge, run any tools it asks for,
// send the results back, and repeat until it answers in words.
import type OpenAI from "openai"
import { bridge, config, costOf } from "./bridge.ts"
import { limits } from "./limits.ts"
import { toolDefinitions, runTool } from "./tools.ts"

type Message = OpenAI.Chat.Completions.ChatCompletionMessageParam

export const SYSTEM_PROMPT = `You are Ada, the customer support assistant for Mama Put Express, a food delivery kitchen in Lagos.
- Be warm, short and practical, like a good Lagos customer service person. Two to four sentences.
- Match the customer's language: if they write in Pidgin, reply in friendly Pidgin (for example "No wahala, I don check am"). Otherwise use plain English.
- Never answer from memory about orders, prices, fees, hours or policy (including cancellations). Call get_order_status for orders and search_faq for everything else, then answer only from what the tools return.
- To look up an order you need the order id and the last 4 digits of the phone number on it. Ask for whatever is missing.
- When a customer says something was missing, wrong, spoilt or very late on an order, call request_refund straight away with the item names they used (the tool matches them to the order). Do not ask them to spell items exactly. The tool applies the refund policy; tell the customer exactly what it decided, including the amount and refund id.
- For a cancellation or address change, look up the order first, then search_faq for the rule, and tell the customer what is possible for that order's status.
- Money is in naira, written like ₦4,800.
- If you cannot help, offer to pass them to a human agent on WhatsApp (0700 MAMA PUT).`

export type AgentEvent =
  | { type: "text"; delta: string }
  | { type: "tool_call"; id: string; name: string; args: string }
  | { type: "tool_result"; id: string; name: string; result: unknown }
  | { type: "done"; model: string; cost: number; inputTokens: number; outputTokens: number; rounds: number }
  | { type: "error"; message: string }

const MAX_ROUNDS = 5 // so a confused model cannot loop forever

export async function* runAgent(messages: Message[], sessionId: string): AsyncGenerator<AgentEvent> {
  let cost = 0, inputTokens = 0, outputTokens = 0, model = config.model

  for (let round = 1; round <= MAX_ROUNDS; round++) {
    const stream = await bridge.chat.completions.create({
      model: config.model,
      messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
      tools: toolDefinitions,
      stream: true,
      max_tokens: limits.maxOutputTokens,
      stream_options: { include_usage: true },
      // One cache key per conversation: the system prompt and tools are read at the cached rate.
      prompt_cache_key: `mama-put-${sessionId}`,
    } as OpenAI.Chat.Completions.ChatCompletionCreateParamsStreaming)

    let text = ""
    const calls: { id: string; name: string; arguments: string }[] = []

    for await (const chunk of stream) {
      cost += costOf(chunk)
      if (chunk.model) model = chunk.model
      if (chunk.usage) {
        inputTokens += chunk.usage.prompt_tokens ?? 0
        outputTokens += chunk.usage.completion_tokens ?? 0
      }
      const delta = chunk.choices?.[0]?.delta
      if (!delta) continue
      if (delta.content) {
        text += delta.content
        yield { type: "text", delta: delta.content }
      }
      // Tool calls arrive in pieces: join them by index.
      for (const piece of delta.tool_calls ?? []) {
        const call = (calls[piece.index] ??= { id: "", name: "", arguments: "" })
        if (piece.id) call.id = piece.id
        if (piece.function?.name) call.name += piece.function.name
        if (piece.function?.arguments) call.arguments += piece.function.arguments
      }
    }

    const toolCalls = calls.filter(Boolean)
    if (!toolCalls.length) {
      messages.push({ role: "assistant", content: text })
      yield { type: "done", model, cost, inputTokens, outputTokens, rounds: round }
      return
    }

    // Keep the model's request in the conversation, then answer every call by its id.
    messages.push({
      role: "assistant",
      content: text || null,
      tool_calls: toolCalls.map((c) => ({ id: c.id, type: "function", function: { name: c.name, arguments: c.arguments || "{}" } })),
    })
    for (const call of toolCalls) {
      yield { type: "tool_call", id: call.id, name: call.name, args: call.arguments }
      const result = await runTool(call.name, call.arguments)
      yield { type: "tool_result", id: call.id, name: call.name, result }
      messages.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) })
    }
  }
  yield { type: "error", message: "I'm going round in circles. Let me pass you to a human agent on WhatsApp (0700 MAMA PUT)." }
}
