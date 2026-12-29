import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpCard } from "../cards/McpCard.js";
import { ELEPHANT_CONSOLE_URL } from "../ElephantConsole.js";

/**
 * The plan card: the page a host draws beside `elephant-usage`.
 *
 * It shows how the month's answers and the storage stand: all good, running
 * low, on hold at a limit, which plan fits, and on again. All it shows came
 * from this server, with the result it was drawn for or with its one look of
 * its own, so its list of origins stays empty.
 *
 * The page is built into `dist/card/plan.html` (`scripts/build-card.mjs`).
 * Its address carries a fingerprint of the page, so a host that kept an
 * older page under an older address never mixes it with a newer server.
 */

/**
 * The fingerprints of the pages published before this one: an address that
 * was ever published keeps answering, with the page of today. When the page
 * changes after a release, the fingerprint it had goes on this list.
 */
const EARLIER_FINGERPRINTS: readonly string[] = [];

const address = (fingerprint: string) =>
  `ui://elephant/plan-${fingerprint}.html`;

export class PlanCard extends McpCard {
  readonly name = "Elephant plan card";
  readonly description =
    "Shows how the user's answers for the month and their storage stand in Elephant, and the plans on offer.";
  readonly uri: string;
  readonly domain = ELEPHANT_CONSOLE_URL;
  /** The card draws its own outline, so the host is asked to add none. */
  override readonly prefersBorder = false;

  constructor(private readonly page: string = PlanCard.builtPage()) {
    super();
    const fingerprint = createHash("sha256").update(page).digest("hex");
    this.uri = address(fingerprint.slice(0, 12));
  }

  /** This page under each address an earlier page was published under. */
  earlier(): readonly McpCard[] {
    return EARLIER_FINGERPRINTS.map(address)
      .filter((uri) => uri !== this.uri)
      .map((uri) => new EarlierPlanAddress(this, uri));
  }

  html(): string {
    return this.page;
  }

  /** The page as the build left it, beside this file. */
  static builtPage(): string {
    const here = path.dirname(fileURLToPath(import.meta.url));
    return readFileSync(path.join(here, "plan.html"), "utf8");
  }
}

/** Today's page, answering at an address a host may still hold. */
class EarlierPlanAddress extends McpCard {
  readonly name: string;
  readonly description: string;
  readonly domain: string;

  constructor(
    private readonly card: PlanCard,
    readonly uri: string,
  ) {
    super();
    this.name = `${card.name}, at ${uri}`;
    this.description = card.description;
    this.domain = card.domain;
  }

  html(): string {
    return this.card.html();
  }

  override meta() {
    return this.card.meta();
  }
}
