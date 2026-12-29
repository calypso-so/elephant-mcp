import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { PlanCard } from "../dist/card/PlanCard.js";
import { PlanCardRollout } from "../dist/card/PlanCardRollout.js";
import { CardRegistrar } from "../dist/cards/CardRegistrar.js";

// The card's page. Its code finds its elements by id, and an id that is not
// in the page is found only when that part runs in a host. Read from the
// sources: every id the code names is in its page, and each is there once.
// Then the page as the build left it: one file that loads nothing.

const source = (name) =>
  readFileSync(new URL(`../card/${name}`, import.meta.url), "utf8");
const idsIn = (page) =>
  [...page.matchAll(/\sid="([^"]+)"/g)].map((found) => found[1]);

const page = source("plan.html");
const view = source("PlanView.ts");
const inPage = idsIn(page);

test("every element the plan card's code asks for is in its page", () => {
  const named = new Set(
    [...view.matchAll(/\bel(?:<[^>]+>)?\(\s*"([^"`$]+)"/g)].map(
      (found) => found[1],
    ),
  );
  // The two facts and their meters are asked for by row.
  const byRow = [...view.matchAll(/\bel\(`([a-z]*)\$\{row\}([A-Za-z]*)`\)/g)];
  assert.equal(byRow.length, 5, "the ids asked for by row were not all found");
  for (const [, before, after] of byRow) {
    for (const row of ["A", "B"]) named.add(`${before}${row}${after}`);
  }
  assert.ok(named.size > 30, `only ${named.size} ids were read from the code`);
  assert.deepEqual(
    [...named].filter((id) => !inPage.includes(id)),
    [],
  );
});

test("no id is in the page twice", () => {
  assert.deepEqual(
    inPage.filter((id, at) => inPage.indexOf(id) !== at),
    [],
  );
});

test("every word the card shows is set as text, never as markup", () => {
  for (const name of ["PlanView.ts", "PlanHost.ts", "plan.ts"]) {
    assert.doesNotMatch(
      source(name),
      /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(/,
      name,
    );
  }
});

test("the page takes the host's colours, with its own for light and for dark", () => {
  assert.match(page, /--card-bg: var\(--color-background-primary, #ffffff\)/);
  assert.match(
    page,
    /:root\[data-theme="dark"\] \{[^}]*--card-bg: var\(--color-background-primary, #1f1f1f\)/,
  );
  // It draws its own outline, and asks the host to add none.
  assert.match(page, /\.card \{[^}]*border: 1px solid var\(--card-outline\)/);
  assert.equal(new PlanCard("<!doctype html>").prefersBorder, false);
});

const built = PlanCard.builtPage();

test("the built page is one file that loads nothing from outside", () => {
  assert.doesNotMatch(built, /__CARD_(LOGO|SCRIPT)__/);
  assert.match(
    built,
    /<img id="logo" src="data:image\/png;base64,[A-Za-z0-9+/=]+"/,
  );
  assert.doesNotMatch(built, /<script[^>]*\ssrc=/i);
  assert.doesNotMatch(built, /<link\b/i);
  assert.doesNotMatch(built, /@import|url\(\s*["']?https?:/i);
  // One script, closed once: nothing inside it ends it early.
  assert.equal(built.match(/<script>/g).length, 1);
  assert.equal(built.match(/<\/script>/g).length, 1);
  // The words of the three languages are inside it.
  for (const word of [
    "On hold",
    "En pausa",
    "Em pausa",
    "elephant-usage-watch",
  ]) {
    assert.ok(built.includes(word), word);
  }
  // The page is what a host fetches for every card it draws.
  assert.ok(built.length < 500 * 1024, `${built.length} bytes`);
});

test("the card's address carries a fingerprint of its page", () => {
  const card = new PlanCard();
  const fingerprint = createHash("sha256").update(built).digest("hex");
  assert.equal(card.uri, `ui://elephant/plan-${fingerprint.slice(0, 12)}.html`);
  assert.equal(card.html(), built);
  assert.notEqual(new PlanCard(`${built} `).uri, card.uri);
  // What a host and a directory review read about it: its own origin, and
  // nothing it reaches.
  assert.deepEqual(card.meta(), {
    ui: {
      csp: { connectDomains: [], resourceDomains: [] },
      domain: "https://elephant.calypso.so",
      prefersBorder: false,
    },
  });
  CardRegistrar.check(card);
  // No page was published before this one: no earlier address to keep.
  assert.deepEqual(card.earlier(), []);
});

test("switched on, the server is built with the page; off, it never reads it", () => {
  const missing = () => {
    throw new Error("no page was built");
  };
  // A server without its card page stops at start, not on a person's call.
  assert.throws(
    () => PlanCardRollout.fromEnv({ ELEPHANT_PLAN_CARDS: "on" }, missing),
    /no page was built/,
  );
  for (const env of [
    {},
    { ELEPHANT_PLAN_CARDS: "" },
    { ELEPHANT_PLAN_CARDS: "off" },
  ]) {
    assert.deepEqual(PlanCardRollout.fromEnv(env, missing).toolsFor([]), []);
  }
  const offered = [];
  assert.equal(PlanCardRollout.off().toolsFor(offered), offered);
});
