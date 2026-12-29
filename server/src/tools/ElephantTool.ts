import { PLAN_LIMIT_NOTE, PlanLimitView } from "../views/PlanLimitView.js";
import { type InputShape, McpTool } from "./McpTool.js";
import { PlanStanding } from "./PlanStanding.js";
import type { ToolContext } from "./ToolContext.js";

export type { InputShape, ToolArgs, ToolOutput } from "./McpTool.js";

/**
 * One Elephant tool: a tool handed Elephant's context (the Calypso API as the
 * caller, their agents, their knowledge inventory).
 *
 * Each subclass owns everything a client sees about it, in Elephant's words.
 * Everything a tool of any Calypso server shares lives in `McpTool`.
 */
export abstract class ElephantTool<
  Shape extends InputShape = InputShape,
> extends McpTool<ToolContext, Shape> {
  /**
   * Whether what this tool is handed is a question of the user's. A plan
   * limit that stops one asks for it to be kept, so the person can ask it
   * again from the plan card.
   */
  protected readonly takesAQuestion: boolean = false;

  /**
   * A plan limit is not a fault to report with a status and a code: it is a
   * sentence for the person, with the date it ends and the link to upgrade,
   * then a note for the model on what to do with it. For a caller who is
   * offered the plan card, the note ends by pointing at the tool that
   * brings it.
   */
  protected override failureText(
    error: unknown,
    context?: ToolContext,
  ): string | null {
    const sentence = PlanLimitView.of(error);
    if (sentence === null) return null;
    const told = `${sentence}\n\n${PLAN_LIMIT_NOTE}`;
    return context?.planCards
      ? `${told}\n${PlanStanding.afterALimit(this.takesAQuestion)}`
      : told;
  }
}
