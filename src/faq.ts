// "Search the help centre" over a small local FAQ, using Bridge embeddings
// (gemini-embedding-2). The FAQ is embedded once and cached in data/faq-index.json;
// each question costs one tiny embeddings call. If embeddings fail, it falls back
// to keyword search so the agent still works.
import { readFile, writeFile } from "node:fs/promises"
import { createHash } from "node:crypto"
import { bridge, config, costOf } from "./bridge.ts"

type Entry = { question: string; answer: string }
type Index = { model: string; hash: string; vectors: number[][] }

const FAQ_PATH = new URL("../data/faq.md", import.meta.url)
const INDEX_PATH = new URL("../data/faq-index.json", import.meta.url)
const DIMENSIONS = 768

let entries: Entry[] = []
let vectors: number[][] | null = null
export const faqStats = { cost: 0 }

function parse(markdown: string): Entry[] {
  return markdown
    .split(/^## /m)
    .slice(1)
    .map((block) => {
      const [question, ...rest] = block.split("\n")
      return { question: question.trim(), answer: rest.join(" ").replace(/\s+/g, " ").trim() }
    })
}

async function embed(texts: string[], taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY"): Promise<number[][]> {
  const result = await bridge.embeddings.create({
    model: config.embedModel,
    input: texts,
    dimensions: DIMENSIONS,
    // Bridge-specific option, passed through the OpenAI SDK as an extra body field.
    ...({ task_type: taskType } as object),
  })
  faqStats.cost += costOf(result)
  return result.data.map((d) => d.embedding)
}

export async function loadFaq(): Promise<void> {
  const markdown = await readFile(FAQ_PATH, "utf8")
  entries = parse(markdown)
  const hash = createHash("sha256").update(markdown + config.embedModel).digest("hex")
  try {
    const cached = JSON.parse(await readFile(INDEX_PATH, "utf8")) as Index
    if (cached.hash === hash) {
      vectors = cached.vectors
      return
    }
  } catch {}
  try {
    vectors = await embed(entries.map((e) => `${e.question}\n${e.answer}`), "RETRIEVAL_DOCUMENT")
    await writeFile(INDEX_PATH, JSON.stringify({ model: config.embedModel, hash, vectors } satisfies Index))
  } catch (error) {
    console.warn("FAQ embeddings unavailable, using keyword search:", (error as Error).message)
    vectors = null
  }
}

const dot = (a: number[], b: number[]) => a.reduce((sum, x, i) => sum + x * (b[i] ?? 0), 0)

function keywordScore(query: string, entry: Entry): number {
  const words = query.toLowerCase().match(/[a-z]{3,}/g) ?? []
  const text = `${entry.question} ${entry.answer}`.toLowerCase()
  return words.filter((w) => text.includes(w)).length / Math.max(words.length, 1)
}

export async function searchFaq(query: string, limit = 2) {
  if (!entries.length) await loadFaq()
  let scored: { entry: Entry; score: number }[]
  let method = "embeddings"
  try {
    if (!vectors) throw new Error("no index")
    const [q] = await embed([query], "RETRIEVAL_QUERY")
    scored = entries.map((entry, i) => ({ entry, score: dot(q, vectors![i]) }))
  } catch {
    method = "keywords"
    scored = entries.map((entry) => ({ entry, score: keywordScore(query, entry) }))
  }
  return {
    method,
    results: scored
      .sort((a, b) => b.score - a.score)
      .slice(0, limit)
      .map(({ entry, score }) => ({ question: entry.question, answer: entry.answer, score: Number(score.toFixed(3)) })),
  }
}
