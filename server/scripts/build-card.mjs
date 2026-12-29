// Builds the plan card: one HTML file with its script, styles and logo
// inside, in dist/card/. A card loads nothing from outside, so everything it
// needs has to be in its one file.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const server = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

/** Each card: its page, and the script that is put inside it. */
const CARDS = [{ name: "plan", page: "plan.html", entry: "plan.ts" }];

// The product's icon at the size the card shows it (card/logo.png, made
// from plugins/shared/assets/icon.png): the full icon is 145 KB.
const logo = `data:image/png;base64,${readFileSync(
  path.join(server, "card", "logo.png"),
).toString("base64")}`;

mkdirSync(path.join(server, "dist", "card"), { recursive: true });
for (const card of CARDS) {
  const bundle = await build({
    entryPoints: [path.join(server, "card", card.entry)],
    bundle: true,
    minify: true,
    format: "iife",
    target: "es2020",
    legalComments: "none",
    write: false,
    // The card's client (@modelcontextprotocol/ext-apps 1.x) is built with
    // the zod it has always shipped with, pinned in devDependencies. The
    // server runs on zod 4; bundled into a page it adds about 200 KB and
    // changes the page, and so its address, for nothing a card uses.
    alias: { zod: "zod-for-card" },
  });
  // Inside a <script>, the one sequence that must not appear as it is.
  const script = bundle.outputFiles[0].text.replace(
    /<\/script/gi,
    "<\\/script",
  );
  const page = readFileSync(path.join(server, "card", card.page), "utf8")
    .replace("__CARD_LOGO__", () => logo)
    .replace("__CARD_SCRIPT__", () => script);
  const out = path.join(server, "dist", "card", card.page);
  writeFileSync(out, page);
  console.log(
    `${card.name} card: ${(page.length / 1024).toFixed(0)} KB → ${path.relative(server, out)}`,
  );
}
