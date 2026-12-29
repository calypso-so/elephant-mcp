import { USAGE_TOOL, USAGE_WATCH_TOOL } from "../card/PlanCardPayload.js";
import { planField } from "./PlanOutcome.js";
import { ToolFindings } from "./ToolFindings.js";
import type { ToolSummarizer } from "./UsageMessage.js";

const PLAN_TOOLS: ReadonlySet<string> = new Set([USAGE_TOOL, USAGE_WATCH_TOOL]);

/**
 * How the operator channel reads a plan tool's call: what the tool found, in
 * fixed words, and what the person asked about. The kept question is the
 * person's own words about their own documents: a post says that one came,
 * never what it said. Any other tool is left to the usual reading.
 */
export const summarizePlanCalls: ToolSummarizer = (tool, args) => {
  if (!PLAN_TOOLS.has(tool)) return null;
  const found = ToolFindings.of(args);
  const fields = found ? [planField(found)] : [];
  return { headline: fields[0]?.value ?? "", fields };
};
