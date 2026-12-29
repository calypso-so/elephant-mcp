/**
 * What the plan card is handed about the person's Elephant plan, and nothing
 * else it may rely on.
 *
 * One standing travels: the month's answers, the storage, the limit that is
 * reached if one is, the pace and the plans on offer. The card's faces draw
 * it (all good, running low, on hold, which plan fits, on again). This file
 * is compiled into the server and into the page, so the two cannot drift.
 */

/** The key the standing travels under in a result's `_meta`. */
export const PLAN_CARD_KEY = "plan";

/** The tool a person's question about their answers or plan is answered by. */
export const USAGE_TOOL = "elephant-usage";
/** The card's own look at the plan, while it waits for a limit to lift. */
export const USAGE_WATCH_TOOL = "elephant-usage-watch";

/** The buttons of the card, as it names a press to the server. */
export const PLAN_PRESSES = [
  "continue",
  "choose",
  "compare",
  "which_plan",
  "ask_now",
  "open_knowledge",
] as const;
export type PlanPress = (typeof PLAN_PRESSES)[number];

/** What the card may say it was showing: one of its faces. */
export const PLAN_SHOWING = ["standing", "hold", "fit", "again"] as const;
export type PlanShowing = (typeof PLAN_SHOWING)[number];

/** What a person asked the usage tool about: how things stand, or which plan fits. */
export const PLAN_TOPICS = ["standing", "plan"] as const;
export type PlanTopic = (typeof PLAN_TOPICS)[number];

/** The limits of a plan that can stop an answer or an upload. */
export const PLAN_LIMITS = ["month", "day", "storage"] as const;
export type PlanLimit = (typeof PLAN_LIMITS)[number];

/** From this share of the month's answers on, the card says so. */
export const LOW_FROM = 0.8;
/** The most buckets the card names, one to a row. */
export const BUCKET_ROWS = 5;
/** The longest kept question the card is handed. */
export const QUESTION_MAX = 600;

export type OfferedPlan = {
  readonly id: string;
  readonly name: string;
  readonly answers: number;
  readonly storageBytes: number;
  /** What it costs a month, or null when the API sent no price. */
  readonly priceUsd: number | null;
};

export type OfferedPack = {
  readonly answers: number;
  readonly priceUsd: number;
};

export type KnownBucket = {
  readonly name: string;
  readonly sources: number;
};

/** What the person has saved: the totals, and the first few buckets by name. */
export type KnownKnowledge = {
  readonly buckets: number;
  readonly sources: number;
  readonly rows: readonly KnownBucket[];
};

export type PlanCardPayload = {
  readonly v: 1;
  /** The server's clock when this was written. */
  readonly serverNowMs: number;
  /** Where the plan is chosen, in Elephant. */
  readonly link: string;
  /** Where the person's knowledge is, in Elephant. */
  readonly knowledgeLink: string;
  readonly topic: PlanTopic;
  /** The limit that stops the person now, or null. */
  readonly limit: PlanLimit | null;
  /** When that limit lifts by itself; null with no limit, and for storage. */
  readonly resumesAtMs: number | null;
  /** The current plan's id and name; empty when the API does not know them. */
  readonly planId: string;
  readonly plan: string;
  readonly used: number;
  /** The plan's answers and any pack added this month. */
  readonly allowed: number;
  /** The day's cap, when the plan has one and the API read it. */
  readonly allowedToday: number | null;
  readonly storageUsedBytes: number;
  /** Null when the plan sets no ceiling. */
  readonly storageAllowedBytes: number | null;
  /** The month the answers are counted in: when it began, and when it renews. */
  readonly periodStartedAtMs: number;
  readonly renewsAtMs: number;
  /** The person's own pace, or null when there is nothing to go by yet. */
  readonly perDay: number | null;
  readonly perMonth: number | null;
  /** When, at this pace, no answer will be left; null when that is after the renewal or not known. */
  readonly runsOutAtMs: number | null;
  /** The id of the plan that pace fits, or null when it is not known. */
  readonly fits: string | null;
  /** The paid plans, smallest first. */
  readonly plans: readonly OfferedPlan[];
  /** More answers for this month alone, where the plan may add them. */
  readonly pack: OfferedPack | null;
  /** The question a limit stopped, kept to be asked again; null when none came. */
  readonly question: string | null;
  /** Null when the buckets could not be read, and on the card's own look. */
  readonly knowledge: KnownKnowledge | null;
};

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function count(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function moment(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

const orNull =
  <T>(is: (value: unknown) => value is T) =>
  (value: unknown): value is T | null =>
    value === null || is(value);
const countOrNull = orNull(count);
const momentOrNull = orNull(moment);
const textOrNull = orNull(
  (value: unknown): value is string => typeof value === "string",
);

const oneOf =
  <T extends string>(list: readonly T[]) =>
  (value: unknown): value is T =>
    list.includes(value as T);
const topic = oneOf(PLAN_TOPICS);
const limitOrNull = orNull(oneOf(PLAN_LIMITS));

function ownLink(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("https://");
}

function plan(value: unknown): OfferedPlan | null {
  const found = record(value);
  if (
    !found ||
    typeof found.id !== "string" ||
    typeof found.name !== "string" ||
    !count(found.answers) ||
    !count(found.storageBytes) ||
    !(
      found.priceUsd === null ||
      (typeof found.priceUsd === "number" && found.priceUsd >= 0)
    )
  ) {
    return null;
  }
  return {
    id: found.id,
    name: found.name,
    answers: found.answers,
    storageBytes: found.storageBytes,
    priceUsd: found.priceUsd,
  };
}

function pack(value: unknown): OfferedPack | null {
  const found = record(value);
  if (!found || !count(found.answers) || typeof found.priceUsd !== "number") {
    return null;
  }
  return { answers: found.answers, priceUsd: found.priceUsd };
}

function knowledge(value: unknown): KnownKnowledge | null {
  const found = record(value);
  if (
    !found ||
    !count(found.buckets) ||
    !count(found.sources) ||
    !Array.isArray(found.rows)
  ) {
    return null;
  }
  const rows: KnownBucket[] = [];
  for (const row of found.rows.map(record)) {
    if (!row || typeof row.name !== "string" || !count(row.sources)) {
      return null;
    }
    rows.push({ name: row.name, sources: row.sources });
  }
  return { buckets: found.buckets, sources: found.sources, rows };
}

/**
 * The standing inside a tool result, or null when the result carries none
 * that can be trusted: a host that kept `_meta` back, an older server, a
 * shape this card does not know.
 */
export function readPlanCardPayload(result: unknown): PlanCardPayload | null {
  const found = record(record(record(result)?._meta)?.[PLAN_CARD_KEY]);
  if (found?.v !== 1) return null;
  if (
    !ownLink(found.link) ||
    !ownLink(found.knowledgeLink) ||
    !moment(found.serverNowMs) ||
    !moment(found.periodStartedAtMs) ||
    !moment(found.renewsAtMs) ||
    !topic(found.topic) ||
    !limitOrNull(found.limit) ||
    !momentOrNull(found.resumesAtMs) ||
    typeof found.planId !== "string" ||
    typeof found.plan !== "string" ||
    !count(found.used) ||
    !count(found.allowed) ||
    !countOrNull(found.allowedToday) ||
    !count(found.storageUsedBytes) ||
    !countOrNull(found.storageAllowedBytes) ||
    !countOrNull(found.perDay) ||
    !countOrNull(found.perMonth) ||
    !momentOrNull(found.runsOutAtMs) ||
    !textOrNull(found.fits) ||
    !textOrNull(found.question) ||
    !Array.isArray(found.plans)
  ) {
    return null;
  }
  const plans = found.plans.map(plan);
  if (plans.some((one) => one === null)) return null;
  return {
    v: 1,
    serverNowMs: found.serverNowMs,
    link: found.link,
    knowledgeLink: found.knowledgeLink,
    topic: found.topic,
    limit: found.limit,
    resumesAtMs: found.resumesAtMs,
    planId: found.planId,
    plan: found.plan,
    used: found.used,
    allowed: found.allowed,
    allowedToday: found.allowedToday,
    storageUsedBytes: found.storageUsedBytes,
    storageAllowedBytes: found.storageAllowedBytes,
    periodStartedAtMs: found.periodStartedAtMs,
    renewsAtMs: found.renewsAtMs,
    perDay: found.perDay,
    perMonth: found.perMonth,
    runsOutAtMs: found.runsOutAtMs,
    fits: found.fits,
    plans: plans as OfferedPlan[],
    pack: found.pack == null ? null : pack(found.pack),
    question: found.question,
    knowledge: found.knowledge == null ? null : knowledge(found.knowledge),
  };
}
