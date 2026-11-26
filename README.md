# Mama Put Express: an AI support agent on Bridge

A small, working customer-support agent for a fictional Lagos food-delivery kitchen, built on the [Bridge by Wekoya](https://bridge.wekoya.tech) API with TypeScript and Node.

Ada, the assistant, can:

- **Track an order** (`get_order_status`) after checking the order id against the last 4 digits of the customer's phone.
- **Refund a missing, wrong or spoilt item** (`request_refund`) to the customer's wallet. The refund policy (delivered orders only, within 24 hours, one refund per order, only items on the order) is enforced in code, not left to the model.
- **Answer help-centre questions** (`search_faq`) about delivery areas and fees, hours, payment, pepper levels, allergies and party orders, by meaning rather than exact words, using Bridge embeddings.
- **Talk like Lagos**: it answers in Pidgin when the customer writes in Pidgin, and writes money as ₦4,800.

Replies stream into a small web chat. A side panel shows every tool call, the model, tokens and the cost of each reply in naira.

![The chat UI](proof/ui-screenshot.png)

**Demo video:** [1 minute 43 seconds on Google Drive](https://drive.google.com/file/d/1s5w97xGTbpx0nIj2uXFYbCW9y7R-NYBB/view?usp=sharing) (anyone with the link can view).

## Why this project

This is the kind of feature a Bridge customer asks a forward deployed engineer for in their first week: "put an assistant in our app that can actually look things up and do things, and that our customers can talk to the way they talk". Customer support for a Nigerian SME is a very common first AI feature. It shows the pieces that matter in production: tool calling against real business logic, retrieval over the company's own docs, streaming so it feels fast, guardrails on what the model can do, and cost visibility in naira.

## Run it

Needs Node 22.18 or later (Node runs the TypeScript directly; there is no build step).

```bash
npm install
cp .env.example .env      # then put your Bridge key in WEKOYA_API_KEY
npm start                 # open http://localhost:3000
```

Other commands:

```bash
npm run demo        # runs a scripted 4-turn conversation against Bridge and writes proof/transcript.md
npm run typecheck   # tsc --noEmit
```

Settings, all in `.env`:

| Variable | Default | What it is |
| --- | --- | --- |
| `WEKOYA_API_KEY` | (required) | Your Bridge key. Server-side only. |
| `WEKOYA_BASE_URL` | `https://wekoya-api.wekoya.tech/v1` | Bridge's OpenAI-compatible base URL |
| `WEKOYA_MODEL` | `gpt-oss-120b` | Chat model. Any Bridge model with `tools: true`, or `auto` |
| `WEKOYA_EMBED_MODEL` | `gemini-embedding-2` | Embeddings model for FAQ search |
| `PORT` | `3000` | Web server port |

Test orders: `MP-1042` / 4471 (on the way), `MP-1043` / 9082 (delivered 40 min ago), `MP-1044` / 3310 (being prepared), `MP-1039` / 1205 (delivered 3 days ago, outside the refund window).

## How it works

```
Browser (public/index.html)
   │  POST /api/chat  { sessionId, message }
   ▼
src/server.ts ── keeps each conversation in memory, streams events back as NDJSON
   │
   ▼
src/agent.ts ── the agent loop (max 5 rounds)
   │   1. stream a chat completion from Bridge with the tools attached
   │   2. join streamed tool-call pieces by index
   │   3. run each tool, send one `tool` message per call id
   │   4. repeat until the model answers in words
   │
   ├── src/tools.ts ── tool schemas + the real logic: order lookup with phone check,
   │                   refund policy, argument validation (model output is untrusted input)
   └── src/faq.ts ──── embeds data/faq.md once (cached), embeds each query,
                       ranks by cosine similarity; falls back to keywords if embeddings fail
```

The Bridge key lives only in `src/bridge.ts` on the server. The browser never sees it.

## Bridge features used

- **OpenAI-compatible Chat Completions** through the official `openai` npm SDK, pointed at Bridge's base URL.
- **Tool calling** with three functions, including parallel/multi-round calls and returning errors as tool results so the model can recover.
- **Streaming** (`stream: true`) with `stream_options.include_usage`, so text appears as it is written and token counts arrive at the end.
- **Embeddings** (`gemini-embedding-2`, 768 dimensions, with Bridge's `task_type` for documents vs queries) for help-centre search.
- **Prompt caching** via `prompt_cache_key` per conversation: the system prompt and tools stay first and identical, so they are read at the cached rate.
- **Naira cost per reply** read from the `wekoya.cost` field Bridge adds to every response, shown in the UI and the transcript.
- **Model choice by config**: switching models is one line in `.env`. I tried `gemini-2.5-flash-lite`, `deepseek-v4-flash` and `gpt-oss-120b` on the same script; `gpt-oss-120b` called the right tools every time, at about ₦0.15 a turn, so it is the default.

## Public demo limits

The live demo spends real (small) money on every message, so it is capped. All limits are environment variables with these defaults: `RATE_LIMIT_PER_IP_PER_HOUR=12`, `DAILY_MESSAGE_CAP=150` (all visitors, per UTC day), `MAX_MESSAGES_PER_SESSION=10`, `MAX_OUTPUT_TOKENS=400`. See `src/limits.ts`.

## Cost

A full 4-turn scripted run (5 tool calls, embeddings included) costs under ₦1 on `gpt-oss-120b`. See `proof/transcript.md`.

## What I would build next

- **WhatsApp channel**: most Lagos customers would rather message on WhatsApp than open a web chat.
- **Voice notes and calls**: transcribe Pidgin/English voice notes with `nova-3`, or answer phone calls with Gemini Live, which speaks Yoruba, Hausa and Pidgin, reusing the same tools.
- **Per-customer budgets** with the `X-Bridge-End-User` header, so one chatty customer cannot run up the bill.
- **Routing with Jev** (`/v1/decisions`) to classify each message (order, refund, complaint, allergy) and hand risky ones (allergies, angry customers) to a human.
- **Evals and a cheaper model**: turn the scripted conversation into test cases and use Bridge Workloads to check whether an even cheaper model passes them.
- A real database and auth instead of `data/orders.json` and in-memory sessions.

## Project layout

```
src/bridge.ts   Bridge client, config, cost and error helpers
src/limits.ts   rate and daily caps for the public demo
src/agent.ts    system prompt and the streaming tool-calling loop
src/tools.ts    tool schemas and business logic
src/faq.ts      embeddings search over data/faq.md
src/server.ts   HTTP server + NDJSON streaming
src/demo.ts     scripted end-to-end run → proof/transcript.md
public/         the chat page (plain HTML/JS, no build)
data/           fictional orders and help-centre articles
proof/          transcript and screenshot from a real run
```

Mama Put Express, its orders and its customers are made up for this demo.
