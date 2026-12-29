import {
  knownKnowledge,
  planCardPayload,
  planFacts,
} from "../card/PlanCardAnswer.js";
import {
  type KnownKnowledge,
  PLAN_CARD_KEY,
  type PlanCardPayload,
  type PlanTopic,
  USAGE_TOOL,
} from "../card/PlanCardPayload.js";
import { ownBillingLink } from "../ElephantConsole.js";
import { KNOWLEDGE_URL } from "../hatching/HatchingCopy.js";
import { planShown } from "../notices/PlanOutcome.js";
import { asRecord, trimmedString } from "../views/viewFields.js";
import type { ToolOutput } from "./McpTool.js";
import type { ToolContext } from "./ToolContext.js";

/** What a person asked the usage tool. */
export type StandingAsk = {
  /** How things stand (the default), or which plan fits. */
  readonly topic?: PlanTopic;
  /** The question a plan limit stopped, to be shown back. */
  readonly question?: string;
  /** Whether the buckets are read too, for the rows that name them. */
  readonly withKnowledge?: boolean;
};

/**
 * How the person's plan stands, read once and worded for whoever asked: the
 * model, and the card beside it.
 *
 * Everything that speaks of the plan goes through this: the usage tool, the
 * card's own look, and the line a plan limit's text adds to point at the
 * tool. So they cannot say different things.
 */
export class PlanStanding {
  private constructor(readonly payload: PlanCardPayload) {}

  static async read(
    context: ToolContext,
    ask: StandingAsk = {},
    nowMs: number = Date.now(),
  ): Promise<PlanStanding> {
    const [usage, knowledge] = await Promise.all([
      context.api.usage.read(),
      ask.withKnowledge ? PlanStanding.knowledge(context) : null,
    ]);
    const payload = planCardPayload(
      usage,
      {
        topic: ask.topic ?? "standing",
        question: ask.question,
        link: ownBillingLink(trimmedString(asRecord(usage)?.upgrade_url)),
        knowledgeLink: KNOWLEDGE_URL,
        knowledge,
      },
      nowMs,
    );
    if (!payload) throw new Error("The plan's numbers could not be read.");
    return new PlanStanding(payload);
  }

  /**
   * What the person has saved. The names are a help beside the numbers: a
   * bucket list that cannot be read costs the card its rows, never the answer.
   */
  private static async knowledge(
    context: ToolContext,
  ): Promise<KnownKnowledge | null> {
    try {
      return knownKnowledge(await context.api.buckets.list());
    } catch {
      return null;
    }
  }

  /** What this answer carried to the card, for the operator channel. */
  noted(context: ToolContext, call: unknown): this {
    context.found?.record(call, planShown(this.payload));
    return this;
  }

  /**
   * The answer: the one line to say and each fact by name, with the card's
   * part beside them. It answers in full for a host that draws no card.
   */
  output(): ToolOutput {
    return { json: planFacts(this.payload), forCard: this.forCard() };
  }

  /** The card's part alone: what its own look is answered with. */
  forCard(): Record<string, unknown> {
    return { [PLAN_CARD_KEY]: this.payload };
  }

  /**
   * Said to the assistant under a plan limit's text, for a caller who is
   * offered the usage tool: where the person sees how they stand. `question`:
   * what failed was a question of theirs, which the card keeps to ask again.
   */
  static afterALimit(question: boolean): string {
    return question
      ? `Then call ${USAGE_TOOL}, passing the user's question as \`question\`, to show them where they stand.`
      : `Then call ${USAGE_TOOL} to show the user where they stand.`;
  }
}
