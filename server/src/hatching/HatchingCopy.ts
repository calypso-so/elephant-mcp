import type { KnowledgeInventorySummary } from "../calypso/KnowledgeInventory.js";
import { BUCKETS_URL } from "../ElephantConsole.js";

/** Where a person adds sources; the one link the hatch ever shows. */
export const KNOWLEDGE_URL = BUCKETS_URL;

/*
 * The words Elephant uses in a person's first minute: the session instructions
 * the model reads once, the `elephant-get-started` card, and the answer an
 * empty knowledge gets instead of an apology. One module, so the three never
 * drift. Pure: strings from the inventory's numbers.
 *
 * Rules: one screen, three steps, one link; say what the person HAS, not what
 * the product does; fade by itself — empty → hatch, first ready source →
 * tour; told once per session, never per message. The knowledge is "yours":
 * one person's or a whole company's, the words are the same, and no product
 * or company name but Elephant's is ever said.
 */

/** `initialize.instructions`: the preset's text, or the empty-knowledge variant. */
export function hatchingInstructions(
  base: string,
  summary: KnowledgeInventorySummary | null,
): string {
  if (summary === null) return base;
  if (summary.isEmpty) {
    return [
      "Elephant is connected to the user's knowledge, and there is nothing in it yet.",
      "The first time the user speaks to you in this session, say in one line that you are Elephant and are connected to their knowledge, then give the steps from the elephant-get-started prompt as they are written. Do not add steps, products or names of your own.",
      "Do not answer questions from general knowledge; say the knowledge is empty and point to adding a source.",
    ].join(" ");
  }
  return `${base} Every answer cites its source; when the user asks where something is from, use elephant-open-source on the cited file id.`;
}

/**
 * The `elephant-get-started` card: the whole setup for an empty knowledge, a
 * tour otherwise. `canAdd` says whether this connection may save, which
 * decides whether the first step happens here or in the console.
 */
export function hatchingCard(
  summary: KnowledgeInventorySummary | null,
  canAdd = false,
): string {
  if (summary === null || summary.isEmpty) return hatch(canAdd);
  return tour(summary);
}

/** What an empty knowledge hears when it asks or searches: the hatch, not an apology. */
export function emptyKnowledgeAnswer(canAdd = false): string {
  return hatch(canAdd);
}

/** Three example questions, drawn from the bucket names when there are any. */
export function hatchingExamples(summary: KnowledgeInventorySummary): string[] {
  const named = summary.bucketNames
    .slice(0, 2)
    .map((name) => `What do I have in ${name}?`);
  const generic = [
    "What does the refund policy say?",
    "Summarize the onboarding guide in five bullets.",
    "Which document mentions pricing, and where?",
  ];
  return [...named, ...generic].slice(0, 3);
}

function hatch(canAdd: boolean): string {
  const firstSource = canAdd
    ? `1. **Add a first source** — attach a PDF or paste a link here and say which bucket it goes in (ask for a new bucket if you want one), or add it at ${KNOWLEDGE_URL}.`
    : `1. **Add a first source** — a PDF, a doc or a web page at ${KNOWLEDGE_URL} (a minute, no code).`;
  return [
    "🐘 **I'm connected to your knowledge.** It is empty right now, so here is the whole setup:",
    "",
    firstSource,
    '2. **Wait for "ready"** (usually under a minute), then ask something only your files know: *"What\'s the refund window?"*',
    '3. **Trust, then verify** — every answer names its source; ask *"where is that from?"* to open it.',
  ].join("\n");
}

function tour(summary: KnowledgeInventorySummary): string {
  const buckets = plural(summary.bucketCount, "bucket");
  const sources = plural(summary.readyFileCount, "source");
  const examples = hatchingExamples(summary)
    .map((question) => `- *"${question}"*`)
    .join("\n");
  return [
    `🐘 **I'm connected to your knowledge** — ${buckets}, ${sources} ready.`,
    "",
    "Try:",
    examples,
    "",
    `Every answer names its source; ask *"where is that from?"* to open it. Add more at ${KNOWLEDGE_URL}.`,
  ].join("\n");
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
