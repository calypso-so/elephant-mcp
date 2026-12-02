import type { GrantScopes } from "../auth/GrantScopes.js";
import { ELEPHANT_CONSOLE_URL } from "../ElephantConsole.js";
import type { ToolGroup } from "./ToolGroup.js";

/**
 * The session instructions for one caller: what the server is, then what this
 * connection can do and what it cannot.
 *
 * Composed from the groups the caller holds, so a read-only session is never
 * told it can save a file, and a session that can is told to confirm first.
 * What it cannot do comes with the way to get it, because the model is the
 * only one who can tell the user.
 */
/**
 * Said to every caller, whatever they allowed. A model asked to delete tends
 * to go looking for the thing first; looking is a tool call, and the honest
 * answer needs none.
 */
export const NEVER_DELETES = `Elephant never deletes. When the user asks to delete, remove, erase or forget a source or a bucket, do not call any tool, not even to look for it: say that Elephant cannot delete and that sources and buckets are removed in the Elephant console at ${ELEPHANT_CONSOLE_URL}.`;

/**
 * Said to every caller. A model told "limit reached" tends to try again, or
 * to answer from what it knows; neither helps the person, and the second
 * passes for an answer from their sources.
 */
export const PLAN_LIMIT_REACHED =
  "When a tool says the plan's limit is reached, tell the user what it says and give them the upgrade link exactly as written. Do not retry, and do not answer from general knowledge instead.";

export const PresetInstructions = {
  compose(
    about: string,
    groups: readonly ToolGroup[],
    grant: GrantScopes,
  ): string {
    const held = groups.filter((group) => grant.allows(group));
    const missing = groups.filter(
      (group) => !grant.allows(group) && group.cannot,
    );
    const lines = [about];
    for (const group of held) {
      if (group.id !== "read") lines.push(`It can ${group.can}.`);
    }
    if (missing.length > 0) {
      const what = missing.map((group) => group.cannot).join(", or ");
      lines.push(
        `This connection cannot ${what}: the user did not allow it when connecting. If they ask for that, say so and tell them to reconnect Elephant and allow it. Never claim to have done it.`,
      );
    }
    if (held.length === 1 && missing.length === 0) {
      lines.push("It only reads: it cannot add, change or delete knowledge.");
    }
    lines.push(NEVER_DELETES);
    lines.push(PLAN_LIMIT_REACHED);
    return lines.join(" ");
  },
};
