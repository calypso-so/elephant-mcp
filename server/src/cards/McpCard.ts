/** What a host looks for: an HTML page it draws inside the conversation (MCP Apps). */
export const CARD_MIME_TYPE = "text/html;profile=mcp-app";

/**
 * The outside origins a card may reach. A host builds the card's Content
 * Security Policy from these and from nothing else, and a directory review
 * checks them against what the card does. Empty means the card loads and
 * calls nothing by itself, which is the default.
 */
export type CardLoads = {
  /** Origins the card may send requests to. */
  readonly connectDomains?: readonly string[];
  /** Origins the card may load scripts, styles, images and fonts from. */
  readonly resourceDomains?: readonly string[];
  /** Origins the card may embed in a frame. Left out when there are none. */
  readonly frameDomains?: readonly string[];
};

/** What a host reads about a card, on its listing and again on its contents. */
export type CardMeta = {
  readonly ui: {
    readonly csp: {
      readonly connectDomains: string[];
      readonly resourceDomains: string[];
      readonly frameDomains?: string[];
    };
    readonly domain: string;
    readonly prefersBorder: boolean;
  };
};

/**
 * One card: a small page a host draws in the conversation beside a tool's
 * result, in a sandboxed frame.
 *
 * As a tool does, a card owns everything a host sees about it: its address,
 * its wording, its page and what that page may reach. A tool names its card
 * (`McpTool.card`), and the registrar publishes it once per server.
 */
export abstract class McpCard {
  /**
   * The card's address, `ui://<product>/<name>-v<N>.html`. Hosts keep a
   * card by its address, so a change to the page that a kept copy could
   * break needs a new one.
   */
  abstract readonly uri: string;
  abstract readonly name: string;
  abstract readonly description: string;
  /**
   * The product's own origin (`https://…`, no path). Hosts use it for links
   * out of the card, and ChatGPT requires it of a plugin with UI.
   */
  abstract readonly domain: string;
  /** What the card may reach. Nothing, unless a subclass says otherwise. */
  readonly loads: CardLoads = {};
  /** Whether the host should draw its border around the card. */
  readonly prefersBorder: boolean = true;

  /** The whole page: one HTML document with its script and styles inside. */
  abstract html(): string | Promise<string>;

  meta(): CardMeta {
    const { connectDomains, resourceDomains, frameDomains } = this.loads;
    return {
      ui: {
        csp: {
          connectDomains: [...(connectDomains ?? [])],
          resourceDomains: [...(resourceDomains ?? [])],
          ...(frameDomains?.length ? { frameDomains: [...frameDomains] } : {}),
        },
        domain: this.domain,
        prefersBorder: this.prefersBorder,
      },
    };
  }
}
