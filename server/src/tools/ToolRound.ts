import {
  CLIENT_CAPABILITIES_META_KEY,
  inputResponse,
  type ServerContext,
} from "@modelcontextprotocol/server";
import { z } from "zod";

/** The fields of a question: flat, and of the plain kinds a form can show. */
export type QuestionFields = Record<string, z.ZodType>;

/**
 * A question a tool puts to the person through their own app, before it goes
 * on: the app shows the message and a small form, outside the conversation,
 * and the model can neither see it coming nor answer it.
 */
export type ToolQuestion = {
  /** The name the answer comes back under. */
  readonly key: string;
  readonly message: string;
  /** The form the person fills in. A field's default is what it opens with. */
  readonly fields: QuestionFields;
  /**
   * What the tool needs to recognise when the answer arrives. It travels
   * through the caller and comes back as the caller sent it, so a tool that
   * acts on it signs it first and checks it after.
   */
  readonly state?: string;
};

/** What the person did with a question. */
export type ToolAnswer<Fields extends QuestionFields> =
  | {
      readonly kind: "accepted";
      readonly content: z.output<z.ZodObject<Fields>>;
    }
  | { readonly kind: "declined" }
  | { readonly kind: "cancelled" }
  /** Nothing readable came back: no question was asked yet, or the form was not kept to. */
  | { readonly kind: "none" };

/**
 * Where one call stands in a tool's exchange with the person.
 *
 * A tool that asks is called twice: once to put the question, and once more,
 * by the app, with the answer. Both calls arrive as fresh requests, and the
 * server keeps nothing between them, so everything the second call knows is
 * here: the answer, and the `state` the tool sent out with the question.
 *
 * Only a caller that says, on this very request, that it shows such forms can
 * be asked. That is said on the 2026-07-28 protocol alone. A caller on the
 * handshake protocol is never asked: its answer would arrive at a server that
 * has no memory of the question.
 */
export class ToolRound {
  /** A call with no exchange in it: nothing can be asked, nothing was answered. */
  static readonly PLAIN = new ToolRound(false, undefined, undefined);

  private constructor(
    /** Whether the caller's app can put a question to the person now. */
    readonly canAsk: boolean,
    private readonly answers: Record<string, unknown> | undefined,
    /** The state sent out with the question, exactly as the caller returned it. */
    readonly state: string | undefined,
  ) {}

  /** The round a request is, read from what the library lifted off it. */
  static of(ctx: ServerContext): ToolRound {
    const { envelope, inputResponses, requestState } = ctx.mcpReq;
    const state =
      typeof requestState === "function" ? requestState() : undefined;
    return new ToolRound(
      ToolRound.showsQuestions(envelope),
      inputResponses,
      typeof state === "string" ? state : undefined,
    );
  }

  /** A round as a test, or a caller with no protocol under it, describes it. */
  static with(round: {
    readonly canAsk?: boolean;
    readonly answers?: Record<string, unknown>;
    readonly state?: string;
  }): ToolRound {
    return new ToolRound(round.canAsk ?? false, round.answers, round.state);
  }

  /**
   * What the person answered to the question asked under `key`. An accepted
   * answer is checked against the form it was asked with: the caller sends
   * it, so it is taken on trust no more than a tool's inputs are.
   */
  answer<Fields extends QuestionFields>(
    key: string,
    fields: Fields,
  ): ToolAnswer<Fields> {
    const view = inputResponse(this.answers, key);
    if (view.kind !== "elicit") return { kind: "none" };
    if (view.action === "decline") return { kind: "declined" };
    if (view.action === "cancel") return { kind: "cancelled" };
    const content = z.object(fields).safeParse(view.content ?? {});
    return content.success
      ? { kind: "accepted", content: content.data }
      : { kind: "none" };
  }

  /**
   * Whether a request's own envelope (its `_meta`) says the app shows
   * questions. An app that names no kind of question means forms, as the
   * protocol reads it.
   */
  static showsQuestions(envelope: unknown): boolean {
    const capabilities = ToolRound.record(
      ToolRound.record(envelope)?.[CLIENT_CAPABILITIES_META_KEY],
    );
    const elicitation = ToolRound.record(capabilities?.elicitation);
    if (!elicitation) return false;
    return Object.keys(elicitation).length === 0 || "form" in elicitation;
  }

  private static record(value: unknown): Record<string, unknown> | undefined {
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined;
  }
}
