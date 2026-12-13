import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CARD_MIME_TYPE, type McpCard } from "./McpCard.js";

const CARD_SCHEME = "ui://";

/** The cards each server already lists, by address. */
const published = new WeakMap<McpServer, Set<string>>();

/**
 * Publishes a card on an MCP server exactly as the card describes itself.
 *
 * The one place a card's address, wording, page and limits are handed to the
 * SDK. A card is published once per server however many tools name it: an
 * address names one card.
 */
export const CardRegistrar = {
  ensure(server: McpServer, card: McpCard): void {
    const listed = published.get(server) ?? new Set<string>();
    if (listed.has(card.uri)) return;
    CardRegistrar.check(card);
    const meta = card.meta();
    server.registerResource(
      card.name,
      card.uri,
      { mimeType: CARD_MIME_TYPE, description: card.description, _meta: meta },
      async () => ({
        contents: [
          {
            uri: card.uri,
            mimeType: CARD_MIME_TYPE,
            text: await card.html(),
            _meta: meta,
          },
        ],
      }),
    );
    listed.add(card.uri);
    published.set(server, listed);
  },

  /** A card a host would refuse, or keep under the wrong name, is refused here first. */
  check(card: McpCard): void {
    if (
      !card.uri.startsWith(CARD_SCHEME) ||
      card.uri.length <= CARD_SCHEME.length
    ) {
      throw new Error(
        `A card's address starts with ${CARD_SCHEME}; got "${card.uri}".`,
      );
    }
    let origin = "";
    try {
      const parsed = new URL(card.domain);
      origin = parsed.protocol === "https:" ? parsed.origin : "";
    } catch {
      origin = "";
    }
    if (!origin || origin !== card.domain) {
      throw new Error(
        `A card's domain is an https origin with no path; got "${card.domain}".`,
      );
    }
  },
};
