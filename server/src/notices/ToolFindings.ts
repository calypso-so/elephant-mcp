import type { PlanOutcome } from "./PlanOutcome.js";

/** The key a call's finding travels under, beside the caller's own inputs. */
export const FOUND: unique symbol = Symbol("elephant.found");

/**
 * Keeps what a tool found from the tool to the operator's post, keyed by the
 * call's own input object, which the tool and the report both receive.
 *
 * A post says the caller's own input and a status, and nothing from a
 * result. The plan tools are the exception, in fixed words: which view of
 * the card an answer carried, a button pressed on it. Recording never fails
 * a call, and a call that recorded nothing is reported exactly as it was.
 */
export class ToolFindings {
  private readonly byCall = new WeakMap<object, PlanOutcome>();

  record(call: unknown, found: PlanOutcome): void {
    try {
      if (call && typeof call === "object") this.byCall.set(call, found);
    } catch {
      // A note for the operator channel must never break the tool.
    }
  }

  /** The call's inputs with what it found attached, or the inputs untouched. */
  attach(call: unknown): unknown {
    try {
      if (!call || typeof call !== "object") return call;
      const found = this.byCall.get(call);
      return found ? { ...call, [FOUND]: found } : call;
    } catch {
      return call;
    }
  }

  /** What a report's inputs carry, if its tool recorded anything. */
  static of(args: unknown): PlanOutcome | null {
    if (!args || typeof args !== "object") return null;
    const found = (args as { [FOUND]?: PlanOutcome })[FOUND];
    return found && typeof found === "object" ? found : null;
  }
}
