import { CARD_MIME_TYPE } from "./McpCard.js";

/** The name a host declares cards under when it connects (MCP Apps). */
const CARDS_EXTENSION = "io.modelcontextprotocol/ui";

function field(value: unknown, name: string): unknown {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)[name]
    : undefined;
}

/**
 * What the calling host can do with a result, as far as it has said.
 *
 * One question for now: does it draw cards. Three answers, because a server
 * that keeps nothing between requests often has not heard: yes, no, and not
 * known. Not known must be treated as no by whoever asks, so that a host
 * without cards is never left without the plain answer.
 */
export class HostAbilities {
  /** Nothing was heard from the host about what it can do. */
  static readonly UNKNOWN = new HostAbilities(undefined);

  private constructor(readonly showsCards: boolean | undefined) {}

  /**
   * From the `capabilities` a host sent when it connected. A host that draws
   * cards lists the card media type under the MCP Apps extension; one that
   * sent capabilities without it does not draw them.
   */
  static declared(capabilities: unknown): HostAbilities {
    if (!capabilities || typeof capabilities !== "object") {
      return HostAbilities.UNKNOWN;
    }
    const extension = field(field(capabilities, "extensions"), CARDS_EXTENSION);
    const types = field(extension, "mimeTypes");
    return new HostAbilities(
      Array.isArray(types) && types.includes(CARD_MIME_TYPE),
    );
  }
}
