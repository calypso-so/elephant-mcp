import { z } from "zod";
import { planToOffer } from "../card/PlanCardFace.js";
import {
  PLAN_PRESSES,
  PLAN_SHOWING,
  USAGE_WATCH_TOOL,
} from "../card/PlanCardPayload.js";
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
  was: z
    .enum(PLAN_SHOWING)
    .optional()
    .describe(
      "What the card was showing before this read. Set by the card; it changes nothing in the answer.",
    ),
  pressed: z
    .enum(PLAN_PRESSES)
    .optional()
    .describe(
      "The button the person pressed on the card, when a press is why the card reads. Set by the card; it changes nothing in the answer.",
    ),
};

/**
 * `elephant-usage-watch`: the card's own look at the plan.
 *
 * For the card alone: a host calls it for the card and never offers it to
 * the model. A person held at a limit leaves for Elephant to choose a plan;
 * when they come back, the card has to know the limit has lifted without
 * being asked. It looks only while on hold, for a while after the person
 * left (`shouldWatch`), and it only reads.
 *
 * `was` and `pressed` are the card's report of itself, for the operator
 * channel only. The server keeps nothing between calls, so `was` is how a
 * limit that lifted is told from one that was never reached; `pressed` names
 * a button the person pressed, which nothing else would tell: the buttons
 * open Elephant or send the person's next message, and neither reaches this
 * server.
 */
export class WatchUsageTool extends ElephantTool<typeof inputSchema> {
  constructor(override readonly card: McpCard) {
    super();
  }

  readonly name = USAGE_WATCH_TOOL;
  readonly title = "Watch the plan";
  readonly description =
    "Used by the Elephant card only. Reads how the month's answers and the storage stand and whether a limit of the plan is still reached. It changes nothing.";
  readonly inputSchema = inputSchema;
  readonly group = ToolGroup.read;
  override readonly audience = "card" as const;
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
    // The names of the buckets are not read again: the card keeps the ones
    // it was drawn with.
    const standing = await PlanStanding.read(context);
    const { payload } = standing;
    const plan = payload.plan || undefined;
    context.found?.record(
      args,
      args.pressed
        ? {
            kind: "plan_pressed",
            press: args.pressed,
            was: args.was,
            plan,
            offered: planToOffer(payload)?.name,
          }
        : {
            kind: "plan_watched",
            held: payload.limit !== null,
            was: args.was,
            plan,
          },
    );
    return {
      json: { limit_reached: payload.limit },
      forCard: standing.forCard(),
    };
  }
}
