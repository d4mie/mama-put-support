// The tools the agent can ask for. The model only *asks*: this file decides
// what actually happens. Arguments come from the model (and so from the
// customer), so every one is checked before it is used, and business rules
// like the refund policy live here in code, not in the prompt.
import { readFileSync } from "node:fs"
import type OpenAI from "openai"
import { searchFaq } from "./faq.ts"

type Item = { name: string; qty: number; price: number }
type Order = {
  id: string; customer: string; phoneLast4: string; area: string; items: Item[]; deliveryFee: number
  status: "preparing" | "out_for_delivery" | "delivered"; rider?: string
  placedMinutesAgo: number; etaMinutes?: number; deliveredMinutesAgo?: number
}

const orders: Order[] = JSON.parse(readFileSync(new URL("../data/orders.json", import.meta.url), "utf8"))
const refunds = new Map<string, { refundId: string; amount: number; items: string[] }>()

const naira = (n: number) => `₦${n.toLocaleString("en-NG")}`
const REFUND_WINDOW_MINUTES = 24 * 60
const REASONS = ["missing_item", "wrong_item", "spoilt_or_cold", "very_late"] as const

export const toolDefinitions: OpenAI.Chat.Completions.ChatCompletionTool[] = [
  {
    type: "function",
    function: {
      name: "get_order_status",
      description: "Look up a customer's order. Needs the order id and the last 4 digits of the phone number on the order, to confirm it is theirs.",
      parameters: {
        type: "object",
        properties: {
          order_id: { type: "string", description: "Order id, like MP-1042" },
          phone_last4: { type: "string", description: "Last 4 digits of the customer's phone number" },
        },
        required: ["order_id", "phone_last4"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "request_refund",
      description: "Refund items on a delivered order to the customer's Mama Put wallet. Only call this after the customer has said what went wrong and which items. The policy is checked by the system.",
      parameters: {
        type: "object",
        properties: {
          order_id: { type: "string" },
          phone_last4: { type: "string" },
          reason: { type: "string", enum: [...REASONS] },
          items: { type: "array", items: { type: "string" }, description: "Names of the affected items, as on the order. Empty for a late-delivery fee refund." },
          note: { type: "string", description: "One line in the customer's words" },
        },
        required: ["order_id", "phone_last4", "reason", "items"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "search_faq",
      description: "Search the Mama Put Express help centre: delivery areas and fees, hours, payment, refund policy, pepper, allergies, party orders, address changes.",
      parameters: {
        type: "object",
        properties: { query: { type: "string", description: "The customer's question, in English" } },
        required: ["query"],
      },
    },
  },
]

function findOrder(orderId: unknown, phoneLast4: unknown): Order | { error: string } {
  const id = String(orderId ?? "").trim().toUpperCase().replace(/^MP-?/, "MP-")
  const last4 = String(phoneLast4 ?? "").replace(/\D/g, "")
  if (!/^MP-\d{4}$/.test(id)) return { error: "That does not look like an order id. Order ids look like MP-1042." }
  if (last4.length !== 4) return { error: "Need the last 4 digits of the phone number on the order." }
  const order = orders.find((o) => o.id === id)
  // Same answer for "no such order" and "wrong phone", so ids cannot be guessed.
  if (!order || order.phoneLast4 !== last4) return { error: "No order matches that id and phone number." }
  return order
}

function getOrderStatus(args: Record<string, unknown>) {
  const order = findOrder(args.order_id, args.phone_last4)
  if ("error" in order) return order
  const total = order.items.reduce((s, i) => s + i.qty * i.price, 0) + order.deliveryFee
  return {
    order_id: order.id,
    status: order.status,
    area: order.area,
    items: order.items.map((i) => `${i.qty} × ${i.name}`),
    total: naira(total),
    rider: order.rider ?? null,
    eta_minutes: order.status === "delivered" ? null : order.etaMinutes ?? null,
    delivered_minutes_ago: order.deliveredMinutesAgo ?? null,
    refund: refunds.get(order.id) ?? null,
  }
}

function requestRefund(args: Record<string, unknown>) {
  const order = findOrder(args.order_id, args.phone_last4)
  if ("error" in order) return order
  const reason = String(args.reason ?? "")
  if (!(REASONS as readonly string[]).includes(reason)) return { error: `Reason must be one of: ${REASONS.join(", ")}.` }
  if (refunds.has(order.id)) return { error: "This order has already been refunded.", refund: refunds.get(order.id) }
  if (order.status !== "delivered") {
    return { approved: false, policy: "Orders can only be refunded after delivery. A human agent can cancel it while it is still being prepared.", status: order.status }
  }
  if ((order.deliveredMinutesAgo ?? Infinity) > REFUND_WINDOW_MINUTES) {
    return { approved: false, policy: "Refunds must be asked for within 24 hours of delivery. Offer to pass this to a human agent." }
  }

  let amount = 0
  let matched: string[] = []
  if (reason === "very_late") {
    amount = order.deliveryFee
    matched = ["Delivery fee"]
  } else {
    const asked = (Array.isArray(args.items) ? args.items : []).map((s) => String(s).toLowerCase())
    const hits = order.items.filter((item) => asked.some((a) => a && (item.name.toLowerCase().includes(a) || a.includes(item.name.toLowerCase().split(" ")[0]))))
    if (!hits.length) return { error: "None of those items are on this order.", items_on_order: order.items.map((i) => i.name) }
    amount = hits.reduce((s, i) => s + i.qty * i.price, 0)
    matched = hits.map((i) => i.name)
  }
  const refund = { refundId: `RF-${order.id.slice(3)}-${Math.floor(Math.random() * 900 + 100)}`, amount, items: matched }
  refunds.set(order.id, refund)
  return { approved: true, refund_id: refund.refundId, amount: naira(amount), items: matched, paid_to: "Mama Put wallet, available now" }
}

export async function runTool(name: string, rawArgs: string): Promise<unknown> {
  let args: Record<string, unknown>
  try {
    args = rawArgs ? JSON.parse(rawArgs) : {}
  } catch {
    return { error: "The tool arguments were not valid JSON." }
  }
  switch (name) {
    case "get_order_status": return getOrderStatus(args)
    case "request_refund": return requestRefund(args)
    case "search_faq": return searchFaq(String(args.query ?? "").slice(0, 300))
    default: return { error: `Unknown tool ${name}.` }
  }
}
