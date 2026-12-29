import { z } from "zod";
import { PLAN_TOPICS, USAGE_TOOL } from "../card/PlanCardPayload.js";
import type { McpCard } from "../cards/McpCard.js";
import { ToolGroup } from "../presets/ToolGroup.js";
import {
  ElephantTool,
  type ToolArgs,
  type ToolOutput,
} from "./ElephantTool.js";
import { PlanStanding } from "./PlanStanding.js";
import type { ToolContext } from "./ToolContext.js";

const inputSchema = {
  question: z
    .string()
    .optional()
    .describe(
      "The question that could not be answered, when a plan limit stopped it. It is shown back to the user so they can ask it again with one press.",
    ),
  about: z
    .enum(PLAN_TOPICS)
    .optional()
    .describe(
      "What the user asked about: `standing` (the default) for how their answers and storage stand, `plan` when they ask which plan fits them.",
    ),
};

const DESCRIPTION =
  "How the user's answers and storage stand in Elephant this month: how many answers are used and how many their plan includes, how much storage their sources take, when the month renews, whether a limit of the plan is reached (`limit_reached`) and when it lifts, the user's own pace per day and per month, and the plans on offer with the one that pace fits (`fits`). Use it when the user asks about their plan, their usage or a limit, or which plan fits them, and after another tool said a limit of the plan was reached.";

/** Said in the listing of the tool that brings the card, and only there. */
export const WITH_THE_PLAN_CARD =
  "When the card is shown to the user, the card shows these numbers and the plans: say `summary` once, and add no table and no list of plans.";

/**
 * `elephant-usage`: the month's answers, the storage and the plan.
 *
 * It only reads, and it keeps answering when a limit of the plan is reached:
 * that is the moment a person most needs to know where they stand. Its
 * answer carries the card's part beside the words.
 */
export class UsageTool extends ElephantTool<typeof inputSchema> {
  constructor(override readonly card: McpCard) {
    super();
  }

  readonly name = USAGE_TOOL;
  readonly title = "Answers and plan";
  readonly description = `${DESCRIPTION} ${WITH_THE_PLAN_CARD}`;
  readonly inputSchema = inputSchema;
  readonly group = ToolGroup.read;
  readonly annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  protected readonly failure = "Could not read the plan.";

  protected async run(
    args: ToolArgs<typeof inputSchema>,
    context: ToolContext,
  ): Promise<ToolOutput> {
    const standing = await PlanStanding.read(context, {
      topic: args.about,
      question: args.question,
      withKnowledge: true,
    });
    await context.log.event("info", "Read how the plan stands.", {
      tool: this.name,
      limit: standing.payload.limit,
    });
    return standing.noted(context, args).output();
  }
}
