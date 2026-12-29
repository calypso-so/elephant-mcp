import { CardNumbers } from "../src/card/CardNumbers.js";
import { CardTimes } from "../src/card/CardTimes.js";
import { type PlanCopy, planCopy } from "../src/card/PlanCardCopy.js";
import {
  answersLeft,
  daysObserved,
  isStale,
  meterShare,
  nextPlanFace,
  type PlanFace,
  planMark,
  planToOffer,
  runningLow,
  shouldWatch,
  WATCH_EVERY_MS,
} from "../src/card/PlanCardFace.js";
import {
  type KnownKnowledge,
  type OfferedPlan,
  type PlanCardPayload,
  type PlanLimit,
  type PlanPress,
  type PlanShowing,
  readPlanCardPayload,
} from "../src/card/PlanCardPayload.js";

/** What the person can press, and the card's one look of its own. */
export type PlanPresses = {
  open(url: string): void;
  say(text: string): void;
  /**
   * How the plan stands now: a tool result, read by the card alone. With it
   * goes what the card was showing and, when a press is why it reads, the
   * button pressed.
   */
  watch(report: { was?: PlanShowing; pressed?: PlanPress }): Promise<unknown>;
};

/** A fact of the left side: its label and its value. */
type Fact = readonly [label: string, value: string];

const el = <T extends HTMLElement = HTMLElement>(id: string): T =>
  document.getElementById(id) as T;

function part(tag: string, className: string, text = ""): HTMLElement {
  const made = document.createElement(tag);
  if (className) made.className = className;
  // Always as text: a bucket's name and a kept question are the person's own.
  made.textContent = text;
  return made;
}

/**
 * The card's faces: all good, running low, on hold at a limit, which plan
 * fits, and on again. One side says where the plan stands; the other holds
 * what the person has saved, or the one thing to do.
 *
 * Everything shown came from the server: with the result the card was drawn
 * for, or with the card's own look while it waits for a limit to lift. The
 * card chooses no plan and changes nothing: every button opens Elephant or
 * sends the person's next message.
 */
export class PlanView {
  private copy: PlanCopy = planCopy(undefined);
  private locale: string | undefined;
  private payload: PlanCardPayload | null = null;
  private face: PlanFace | null = null;
  /** On hold, every plan laid side by side on the person's press. */
  private comparing = false;
  /** What was on hold, and the question kept then: said when the limit lifts. */
  private held: {
    limit: PlanLimit;
    planId: string;
    question: string | null;
  } | null = null;
  /** The buckets the card was drawn with: its own look does not read them again. */
  private knowledge: KnownKnowledge | null = null;
  private leftForElephantAtMs: number | null = null;
  private looking = false;

  constructor(
    private readonly now: () => number,
    private readonly presses: PlanPresses,
  ) {
    el("continue").addEventListener("click", () => this.toElephant("continue"));
    el("choose").addEventListener("click", () => this.toElephant("choose"));
    el("compare").addEventListener("click", () => {
      this.pressed("compare");
      this.compare(true);
    });
    el("back").addEventListener("click", () => this.compare(false));
    el("whichPlan").addEventListener("click", () => {
      this.pressed("which_plan");
      presses.say(this.copy.whichPlanMessage);
    });
    el("askNow").addEventListener("click", () => {
      if (!this.held?.question) return;
      this.pressed("ask_now");
      presses.say(this.held.question);
    });
    el("openKnowledge").addEventListener("click", () => {
      if (!this.payload) return;
      this.pressed("open_knowledge");
      presses.open(this.payload.knowledgeLink);
    });
    setInterval(() => this.watch(), WATCH_EVERY_MS);
    // Back from Elephant: look at once, not at the next tick.
    document.addEventListener("visibilitychange", () => this.watch());
  }

  setLocale(locale: string | undefined): void {
    this.copy = planCopy(locale);
    this.locale = locale;
    this.draw();
  }

  /** A link the host would not open is shown, so it can still be copied. */
  showLink(url: string): void {
    const shown = el("linkShown");
    shown.textContent = url;
    shown.hidden = false;
  }

  /** The standing the card was drawn for; null hides the card. */
  show(payload: PlanCardPayload | null): void {
    this.take(payload);
    // A kept result may be old: the limit may have lifted since. Not told
    // what was showing: a limit found gone by a card opened again later is
    // no news.
    if (payload && isStale(payload, this.now())) void this.look(undefined);
  }

  private take(payload: PlanCardPayload | null): void {
    this.face = payload ? nextPlanFace(this.face, payload) : null;
    this.payload = payload;
    if (payload?.knowledge) this.knowledge = payload.knowledge;
    if (payload?.limit) {
      this.held = {
        limit: payload.limit,
        planId: payload.planId,
        question: payload.question ?? this.held?.question ?? null,
      };
    }
    if (this.face !== "hold") this.comparing = false;
    this.draw();
  }

  /**
   * A press, told to the server for its operators' notes. Never waited on,
   * and what comes back is not drawn: a press changes nothing by itself.
   */
  private pressed(press: PlanPress): void {
    void this.presses
      .watch({ was: this.face ?? undefined, pressed: press })
      .catch(() => {});
  }

  private toElephant(press: PlanPress): void {
    if (!this.payload) return;
    this.pressed(press);
    this.leftForElephantAtMs = this.now();
    this.presses.open(this.payload.link);
  }

  private compare(on: boolean): void {
    this.comparing = on;
    this.draw();
  }

  private watch(): void {
    if (document.visibilityState !== "visible") return;
    if (!shouldWatch(this.face, this.leftForElephantAtMs, this.now())) return;
    void this.look(this.face ?? undefined);
  }

  /** One look. A look that fails changes nothing: the next one may not. */
  private async look(was: PlanShowing | undefined): Promise<void> {
    if (this.looking) return;
    this.looking = true;
    try {
      const payload = readPlanCardPayload(
        await this.presses.watch(was ? { was } : {}),
      );
      if (payload) this.take(payload);
    } catch {
      // Left as it was.
    } finally {
      this.looking = false;
    }
  }

  private draw(): void {
    const { copy, payload, face } = this;
    el("card").hidden = !payload || !face;
    if (!payload || !face) return;
    const numbers = new CardNumbers(this.locale);
    const listing = face === "fit" || (face === "hold" && this.comparing);
    // On again with a question kept, the one thing to do is to ask it.
    const kept = face === "again" ? (this.held?.question ?? null) : null;
    const low = face === "standing" && runningLow(payload);

    el("product").textContent = copy.product;
    el("knowledge").hidden =
      face !== "standing" && !(face === "again" && !kept);
    el("hold").hidden = face !== "hold" || this.comparing;
    el("plans").hidden = !listing;
    el("kept").hidden = !kept;
    el("low").hidden = !low;
    const chip = el("chip");
    chip.classList.toggle(
      "is-clear",
      face === "again" || (face === "standing" && !low),
    );
    chip.classList.toggle("is-low", face === "hold" || low);
    chip.hidden = face === "fit" && !payload.plan;

    const answers: Fact = [
      copy.answersLabel,
      copy.usedOf(numbers.count(payload.used), numbers.count(payload.allowed)),
    ];
    const storage: Fact = [copy.storageLabel, this.storage(payload, numbers)];

    if (face === "standing") {
      this.head(
        low ? copy.lowWord : copy.goodWord,
        copy.knowledgeTitle,
        this.saved(numbers),
      );
      this.facts(answers, storage, "A", low);
      this.know(numbers);
      if (low) this.warn(payload, numbers);
    } else if (face === "hold") {
      this.hold(payload, numbers, storage);
    } else if (face === "again") {
      this.head(copy.againWord, ...this.again(payload, numbers));
      this.facts(answers, storage, "A", runningLow(payload));
      if (kept) {
        el("keptQuestion").textContent = copy.quoted(kept);
        el("askNow").textContent = copy.askItNow;
      } else {
        this.know(numbers);
      }
    } else {
      const saved = numbers.size(payload.storageUsedBytes);
      const paced = payload.perDay !== null && payload.perMonth !== null;
      this.head(
        copy.planChip(payload.plan),
        paced
          ? copy.fitTitle(numbers.count(payload.perMonth ?? 0))
          : copy.noPaceTitle,
        paced
          ? copy.fitText(
              daysObserved(payload),
              numbers.count(payload.perDay ?? 0),
              saved,
            )
          : copy.noPaceText(saved),
      );
      this.facts(
        [copy.includesLabel, numbers.count(payload.allowed)],
        [copy.usedLabel, numbers.count(payload.used)],
        "B",
        runningLow(payload),
      );
    }
    if (listing) this.list(payload, numbers);
  }

  /** The chip's word, the title and the sentence under it. */
  private head(word: string, title: string, sentence: string): void {
    el("chipText").textContent = word;
    el("title").textContent = title;
    el("sentence").textContent = sentence;
    el("sentence").hidden = !sentence;
  }

  /** The two facts, either left out when there is nothing to say, and the meter under one. */
  private facts(
    a: Fact | null,
    b: Fact | null,
    bar: "A" | "B" | null,
    low = false,
  ): void {
    const payload = this.payload;
    for (const [row, fact] of [
      ["A", a],
      ["B", b],
    ] as const) {
      el(`fact${row}Row`).hidden = !fact;
      el(`fact${row}Label`).textContent = fact?.[0] ?? "";
      const value = el(`fact${row}`);
      value.textContent = fact?.[1] ?? "";
      value.classList.toggle("is-low", low && bar === row);
      const meter = el(`bar${row}`);
      meter.hidden = bar !== row;
      meter.classList.toggle("is-low", low);
      if (payload) {
        el(`fill${row}`).style.width =
          `${Math.round(meterShare(payload) * 100)}%`;
      }
    }
    el("facts").hidden = !a && !b;
    el("facts").classList.toggle("ends-in-bar", bar === "B");
  }

  /** "12 of 50 MB", or what is used alone on a plan with no ceiling. */
  private storage(payload: PlanCardPayload, numbers: CardNumbers): string {
    const { storageUsedBytes: used, storageAllowedBytes: allowed } = payload;
    return allowed === null
      ? numbers.size(used)
      : numbers.sizeOf(used, allowed, this.copy.usedOf);
  }

  /** "2 buckets, 20 sources."; nothing when the buckets could not be read. */
  private saved(numbers: CardNumbers): string {
    const known = this.knowledge;
    if (!known) return "";
    if (known.buckets === 0) return this.copy.nothingSaved;
    return this.copy.knowledge(
      known.buckets,
      known.sources,
      numbers.count(known.buckets),
      numbers.count(known.sources),
    );
  }

  /** What the person has saved, one bucket to a row, and the way to it. */
  private know(numbers: CardNumbers): void {
    const { copy } = this;
    const rows = this.knowledge?.rows ?? [];
    el("buckets").replaceChildren(
      ...rows.map((bucket) => {
        const row = part("div", "bucket");
        row.append(
          part("b", "", bucket.name),
          part(
            "span",
            "",
            copy.sources(bucket.sources, numbers.count(bucket.sources)),
          ),
        );
        return row;
      }),
    );
    const more = (this.knowledge?.buckets ?? 0) - rows.length;
    el("moreBuckets").hidden = more <= 0;
    el("moreBuckets").textContent = copy.moreBuckets(numbers.count(more));
    el("openKnowledge").textContent = copy.openKnowledge;
  }

  /** Few answers left: how many, the day they run out, and the question to ask. */
  private warn(payload: PlanCardPayload, numbers: CardNumbers): void {
    const { copy } = this;
    const left = answersLeft(payload);
    const times = new CardTimes(this.locale);
    const at = payload.runsOutAtMs;
    const day = at
      ? ((copy.saysWeekdays ? times.weekday(at, payload.serverNowMs) : null) ??
        times.date(at, payload.serverNowMs))
      : "";
    el("lowNote").textContent = copy.lowNote(left, numbers.count(left), day);
    el("whichPlan").textContent = copy.whichPlan;
  }

  /** On hold: which limit, when it lifts, and the plan put forward. */
  private hold(
    payload: PlanCardPayload,
    numbers: CardNumbers,
    storage: Fact,
  ): void {
    const { copy } = this;
    const { limit, serverNowMs: now } = payload;
    const [title, sentence] =
      limit === "storage"
        ? [
            copy.storageTitle,
            copy.storageText(
              payload.storageAllowedBytes === null
                ? ""
                : numbers.size(payload.storageAllowedBytes),
            ),
          ]
        : limit === "day"
          ? [
              copy.dayTitle,
              copy.dayText(
                payload.allowedToday ? numbers.count(payload.allowedToday) : "",
              ),
            ]
          : [copy.monthTitle, copy.monthText(numbers.count(payload.allowed))];
    this.head(copy.holdWord, title, sentence);
    // A day starts again at an hour, said in the viewer's own zone; the month
    // on a day, the one its limit names: the month is counted in UTC.
    const at = payload.resumesAtMs;
    const resumes: Fact | null = !at
      ? null
      : [
          copy.resumesLabel,
          limit === "day"
            ? new CardTimes(this.locale).when(at, now)
            : new CardTimes(this.locale, "UTC").date(at, now),
        ];
    this.facts(
      payload.question ? [copy.questionLabel, copy.kept] : null,
      limit === "storage" ? storage : resumes,
      null,
    );
    this.offer(payload, numbers);
  }

  /** On again: the title and the sentence, by what was held and whether the plan changed. */
  private again(
    payload: PlanCardPayload,
    numbers: CardNumbers,
  ): [string, string] {
    const { copy, held } = this;
    const moved = Boolean(
      payload.plan && held && held.planId !== payload.planId,
    );
    if (held?.limit === "storage") {
      const allowed = payload.storageAllowedBytes;
      return [
        copy.roomTitle,
        moved && allowed !== null
          ? copy.onPlanNowRoom(payload.plan, numbers.size(allowed))
          : copy.roomNow(this.storage(payload, numbers)),
      ];
    }
    const left = answersLeft(payload);
    return [
      copy.againTitle,
      moved
        ? copy.onPlanNow(payload.plan, numbers.count(payload.allowed))
        : copy.answersLeftNow(left, numbers.count(left)),
    ];
  }

  /** One plan, as a row of text: its name, what it holds and what it costs. */
  private row(
    name: string,
    line: string,
    price: string,
    mark?: { readonly text: string; readonly yours?: boolean },
    small = false,
  ): HTMLElement {
    const row = part("div", small ? "plan is-small" : "plan");
    const what = part("div", "what");
    const title = part("b", "", name);
    if (mark) {
      title.append(
        part("span", mark.yours ? "mark is-yours" : "mark", mark.text),
      );
    }
    what.append(title, part("p", "", line));
    row.append(what, part("div", "price", price));
    return row;
  }

  private planRow(
    plan: OfferedPlan,
    payload: PlanCardPayload,
    numbers: CardNumbers,
  ): HTMLElement {
    const { copy } = this;
    const mark = planMark(plan, payload);
    const line = copy.planLine(
      numbers.count(plan.answers),
      numbers.size(plan.storageBytes),
    );
    return this.row(
      plan.name,
      mark === "small" ? `${line} · ${copy.tooSmall}` : line,
      // A row has a price only when the API sent one.
      plan.priceUsd === null
        ? ""
        : copy.priceAMonth(numbers.usd(plan.priceUsd)),
      mark === "fits"
        ? { text: copy.fitsYou }
        : mark === "yours"
          ? { text: copy.yourPlan, yours: true }
          : undefined,
      mark === "small",
    );
  }

  /**
   * On hold: the one plan put forward, and a pack where one may be added.
   * A pack adds answers to the month, so it is offered for the month alone.
   */
  private offer(payload: PlanCardPayload, numbers: CardNumbers): void {
    const { copy } = this;
    const plan = planToOffer(payload);
    const rows: HTMLElement[] = [];
    if (plan) rows.push(this.planRow(plan, payload, numbers));
    if (payload.pack && payload.limit === "month") {
      rows.push(
        this.row(
          copy.answers(
            payload.pack.answers,
            numbers.count(payload.pack.answers),
          ),
          copy.packLine,
          copy.priceOnce(numbers.usd(payload.pack.priceUsd)),
        ),
      );
    }
    const answersHeld = payload.limit !== "storage";
    el("offer").replaceChildren(...rows);
    el("holdLead").textContent = answersHeld ? copy.keepAsking : copy.addMore;
    el("continue").textContent = copy.continueInElephant;
    el("compare").textContent = copy.compare;
    el("compare").hidden = payload.plans.length < 2;
    // Answers still work with a full storage: there is nothing to hold back.
    el("noGuessing").textContent = copy.noGuessing;
    el("noGuessing").hidden = !answersHeld;
  }

  /** Every paid plan, each marked against the person's own pace. */
  private list(payload: PlanCardPayload, numbers: CardNumbers): void {
    const { copy } = this;
    el("planRows").replaceChildren(
      ...payload.plans.map((plan) => this.planRow(plan, payload, numbers)),
    );
    const offered = planToOffer(payload);
    el("choose").textContent =
      offered && offered.id === payload.fits
        ? copy.choose(offered.name)
        : copy.seePlans;
    el("back").hidden = this.face !== "hold";
    el("back").textContent = copy.back;
  }
}
