import type { McpCard } from "../cards/McpCard.js";
import { ToolGroup } from "../presets/ToolGroup.js";
import type { ElephantTool } from "../tools/ElephantTool.js";
import { UsageTool } from "../tools/UsageTool.js";
import { WatchUsageTool } from "../tools/WatchUsageTool.js";
import { PlanCard } from "./PlanCard.js";

/** The env name that turns the plan card on. */
export const PLAN_CARDS_ENV = "ELEPHANT_PLAN_CARDS";

/**
 * Who gets the plan card.
 *
 * Unset, nobody: every tool list, answer and post is the one of the release
 * before the card. `on` adds two tools for every caller who may read: the
 * one a person's question about their answers or plan is answered by, and
 * the card's own look. They read what a reading connection may already
 * read, so they need no scope of their own.
 */
export class PlanCardRollout {
  private readonly tools: readonly ElephantTool[] = [];
  private readonly earlier: readonly McpCard[] = [];

  private constructor(card: (() => McpCard) | undefined) {
    // Built once, at start, so a server without its card page stops there
    // and not on a person's call.
    if (card) {
      const built = card();
      this.tools = [new UsageTool(built), new WatchUsageTool(built)];
      if (built instanceof PlanCard) this.earlier = built.earlier();
    }
  }

  static off(): PlanCardRollout {
    return new PlanCardRollout(undefined);
  }

  static fromEnv(
    env: NodeJS.ProcessEnv = process.env,
    card: () => McpCard = () => new PlanCard(),
  ): PlanCardRollout {
    const on = (env[PLAN_CARDS_ENV] ?? "").trim().toLowerCase() === "on";
    return new PlanCardRollout(on ? card : undefined);
  }

  /**
   * The tools this caller is offered, given the ones they were offered
   * before: the plan tools follow them for a caller who may read. The very
   * list that came in is handed back when nothing is added.
   */
  toolsFor(offered: readonly ElephantTool[]): readonly ElephantTool[] {
    const reads = offered.some((tool) => tool.group === ToolGroup.read);
    return this.tools.length && reads ? [...offered, ...this.tools] : offered;
  }

  /** The card under the addresses it had before, for a caller who is offered it. */
  earlierCards(tools: readonly ElephantTool[]): readonly McpCard[] {
    return this.tools.some((tool) => tools.includes(tool)) ? this.earlier : [];
  }
}
