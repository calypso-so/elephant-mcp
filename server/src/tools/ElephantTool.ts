import { PLAN_LIMIT_NOTE, PlanLimitView } from "../views/PlanLimitView.js";
import { type InputShape, McpTool } from "./McpTool.js";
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
   * A plan limit is not a fault to report with a status and a code: it is a
   * sentence for the person, with the date it ends and the link to upgrade,
   * then a note for the model on what to do with it.
   */
  protected override failureText(error: unknown): string | null {
    const sentence = PlanLimitView.of(error);
    return sentence === null ? null : `${sentence}\n\n${PLAN_LIMIT_NOTE}`;
  }
}
