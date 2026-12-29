import { answersLeft, runningLow } from "../card/PlanCardFace.js";
import type {
  PlanCardPayload,
  PlanLimit,
  PlanPress,
  PlanShowing,
} from "../card/PlanCardPayload.js";
import type { UsageField } from "./UsageMessage.js";

/**
 * What a plan tool found, for the operator channel: which view an answer
 * carried to the card, a button a person pressed on it, and the card's own
 * look at whether a limit has lifted.
 *
 * Only plan names and counts: never the kept question's words, a file name
 * or a bucket name.
 */
export type PlanOutcome =
  | {
      /** An answer carried the plan to the card. */
      readonly kind: "plan_shown";
      readonly view: "good" | "low" | "hold" | "fit";
      /** The limit that is reached, on the hold view. */
      readonly limit?: PlanLimit;
      readonly used: number;
      readonly allowed: number;
      readonly plan?: string;
      readonly perMonth?: number | null;
      /** The name of the plan the person's pace fits. */
      readonly fits?: string;
      /** A question came with the call, to be asked again. Never its words. */
      readonly questionKept: boolean;
    }
  | {
      /** A person pressed a button on the card. */
      readonly kind: "plan_pressed";
      readonly press: PlanPress;
      /** What the card said it was showing when they pressed. */
      readonly was?: PlanShowing;
      readonly plan?: string;
      /** The name of the plan the card put forward. */
      readonly offered?: string;
    }
  | {
      /** The card's own look (`elephant-usage-watch`), with no press. */
      readonly kind: "plan_watched";
      /** A limit is still reached. */
      readonly held: boolean;
      readonly was?: PlanShowing;
      readonly plan?: string;
    };

const many = (value: number) => value.toLocaleString("en-US");

/** The outcome for an answer that carried the plan to the card. */
export function planShown(payload: PlanCardPayload): PlanOutcome {
  const view = payload.limit
    ? "hold"
    : payload.topic === "plan"
      ? "fit"
      : runningLow(payload)
        ? "low"
        : "good";
  return {
    kind: "plan_shown",
    view,
    ...(payload.limit ? { limit: payload.limit } : {}),
    used: payload.used,
    allowed: payload.allowed,
    plan: payload.plan || undefined,
    perMonth: payload.perMonth,
    fits: payload.plans.find((plan) => plan.id === payload.fits)?.name,
    questionKept: payload.question !== null,
  };
}

/**
 * Whether a call is worth posting. The card looks every few seconds while a
 * limit holds, and nearly every look finds it holding still. Only the ending
 * is news, and only once: the limit lifted while the card had it on screen.
 * Everything else a plan tool finds is always news, as is any call that
 * recorded nothing.
 */
export function isNews(outcome: PlanOutcome | null): boolean {
  if (outcome?.kind !== "plan_watched") return true;
  return outcome.was === "hold" && !outcome.held;
}

const PRESSES: Readonly<Record<PlanPress, string>> = {
  continue: "Continue in Elephant",
  choose: "Choose a plan",
  compare: "Compare all plans",
  which_plan: "Which plan fits me?",
  ask_now: "Ask it now",
  open_knowledge: "Open your knowledge",
};

const FROM: Readonly<Record<PlanShowing, string>> = {
  standing: "from the standing view",
  hold: "from the on hold view",
  fit: "from the plan fit view",
  again: "from the on again view",
};

const LIMITS: Readonly<Record<PlanLimit, string>> = {
  month: "this month's answers used",
  day: "today's answers used",
  storage: "storage full",
};

const parts = (...said: Array<string | false | undefined>) =>
  said.filter(Boolean).join(" · ");

/** The outcome in a few fixed words. */
export function planSaid(outcome: PlanOutcome): string {
  switch (outcome.kind) {
    case "plan_shown": {
      const stands = `${many(outcome.used)} of ${many(outcome.allowed)} answers`;
      if (outcome.view === "good") {
        return parts("All good", outcome.plan, stands);
      }
      if (outcome.view === "low") {
        return parts(
          "⚠️ Running low",
          outcome.plan,
          stands,
          `${many(answersLeft(outcome))} left`,
        );
      }
      if (outcome.view === "hold") {
        return parts(
          "⚠️ On hold",
          outcome.limit && LIMITS[outcome.limit],
          outcome.plan,
          stands,
          outcome.questionKept && "question kept",
        );
      }
      return parts(
        "Which plan fits",
        outcome.plan,
        stands,
        outcome.perMonth ? `about ${many(outcome.perMonth)} a month` : false,
        outcome.fits ? `fits ${outcome.fits}` : false,
      );
    }
    case "plan_pressed":
      return parts(
        `👆 Pressed "${PRESSES[outcome.press]}"`,
        outcome.was && FROM[outcome.was],
        outcome.plan && `on ${outcome.plan}`,
        outcome.offered && `${outcome.offered} put forward`,
      );
    case "plan_watched":
      if (isNews(outcome)) {
        return parts(
          "✅ On again",
          outcome.plan && `now on ${outcome.plan}`,
          "seen by the card",
        );
      }
      return `Card read · ${outcome.held ? "on hold" : "clear"}`;
  }
}

/** The post's field for an outcome. */
export function planField(outcome: PlanOutcome): UsageField {
  return { label: "Plan card", value: planSaid(outcome) };
}
