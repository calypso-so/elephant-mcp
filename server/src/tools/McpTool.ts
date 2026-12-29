import {
  type CallToolResult,
  type InputRequiredResult,
  inputRequired,
  type ToolAnnotations,
} from "@modelcontextprotocol/server";
import { z } from "zod";

import type { McpCard } from "../cards/McpCard.js";
import type { ToolGroup } from "../presets/ToolGroup.js";
import { ErrorView } from "../views/ErrorView.js";
import type { ToolLogger } from "./ToolLogger.js";
import { type ToolQuestion, ToolRound } from "./ToolRound.js";

export type InputShape = Record<string, z.ZodType>;
/** A tool's inputs once checked: what `run` is handed. */
export type ToolArgs<Shape extends InputShape> = z.output<z.ZodObject<Shape>>;

/** A picture a tool hands the person, beside its words: PNG bytes, base64 or raw. */
export type ToolImage = {
  readonly data: Buffer | string;
  readonly mimeType: "image/png";
};

/**
 * Who may call a tool: everyone (the model, and a card), or only the tool's
 * card, in which case the model is never offered it.
 */
export type ToolAudience = "everyone" | "card";

/**
 * What a tool produced: a JSON payload, or text, plus optional structure, and
 * optionally a picture. The picture goes first in the result, where a client
 * that shows images puts what the person looks at; the words follow for the
 * model to read.
 *
 * `forCard` is the part only the tool's card receives (the result's
 * `_meta`). A host hands it to the card and keeps it from the model. It is
 * hidden, not protected: it is no place for a token or a key.
 */
export type ToolOutput =
  | {
      readonly json: unknown;
      readonly structured?: Record<string, unknown>;
      readonly image?: ToolImage;
      readonly forCard?: Record<string, unknown>;
    }
  | {
      readonly text: string;
      readonly image?: ToolImage;
      readonly forCard?: Record<string, unknown>;
    };

/**
 * What a tool returns in place of a result when it has a question for the
 * person first, put through their app. The app calls the tool again with the
 * answer, and that call's `round` carries it. A tool asks only when its round
 * says it can.
 */
export type ToolAsk = { readonly ask: ToolQuestion };

/** What every tool is handed, whatever else its product adds: a logger. */
export type ToolRuntime = { readonly log: ToolLogger };

/**
 * One MCP tool: its public name, wording and inputs, and what it does.
 *
 * Each subclass owns everything a client sees about it, so there is no second
 * layer that renames or rewrites tools on the way out. `call` turns failures
 * into tool errors the model can read and act on, instead of protocol errors
 * it cannot. `Context` is what the product hands its tools per request.
 */
export abstract class McpTool<
  Context extends ToolRuntime,
  Shape extends InputShape = InputShape,
> {
  abstract readonly name: string;
  abstract readonly title: string;
  abstract readonly description: string;
  abstract readonly inputSchema: Shape;
  /** What the tool does, which decides who is offered it. */
  abstract readonly group: ToolGroup;
  /**
   * The three hints a directory review reads are stated outright on every
   * tool, never left to a default: whether it only reads, whether it can
   * destroy anything, and whether it reaches beyond the caller's own
   * knowledge (a public URL, say). The reading tools answer true, false,
   * false.
   */
  abstract readonly annotations: ToolAnnotations & {
    readOnlyHint: boolean;
    destructiveHint: boolean;
    openWorldHint: boolean;
  };
  readonly outputSchema?: InputShape;
  /**
   * Top-level inputs that take a file the user attached in ChatGPT, declared
   * in `_meta["openai/fileParams"]`.
   */
  readonly fileParams?: readonly string[];
  /**
   * The card a host draws beside this tool's result, where the host draws
   * cards (`_meta.ui.resourceUri`). The result must still answer in full
   * without it.
   */
  readonly card?: McpCard;
  /**
   * Who may call the tool. A tool for its card alone is declared
   * `_meta.ui.visibility: ["app"]`: the host calls it for the card and never
   * offers it to the model.
   */
  readonly audience: ToolAudience = "everyone";

  /** First words of the error a failed call returns. */
  protected abstract readonly failure: string;

  /**
   * `round` is where the call stands in an exchange with the person: whether
   * the caller's app can be asked a question, and the answer to one already
   * asked. A tool that never asks leaves it out.
   */
  protected abstract run(
    args: ToolArgs<Shape>,
    context: Context,
    round: ToolRound,
  ): Promise<ToolOutput | ToolAsk>;

  /**
   * The whole text of a failure a product words itself, or null to keep the
   * usual `Error: <failure> <message>`. A product overrides this for the few
   * failures a person must act on (a plan limit, say); the default words none.
   * `context` is the failed call's own, for wording that depends on what the
   * caller is offered.
   */
  protected failureText(_error: unknown, _context?: Context): string | null {
    return null;
  }

  async call(
    args: ToolArgs<Shape>,
    context: Context,
    round: ToolRound = ToolRound.PLAIN,
  ): Promise<CallToolResult | InputRequiredResult> {
    try {
      const output = await this.run(args, context, round);
      if ("ask" in output) return McpTool.question(output.ask, round);
      return McpTool.result(output);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      const worded = this.failureText(error, context);
      const message = worded ?? ErrorView.of(detail);
      await context.log.event(
        "error",
        `${this.name} failed.`,
        { tool: this.name, error: message },
        { detail },
      );
      return {
        isError: true,
        content: [
          { type: "text", text: worded ?? `Error: ${this.failure} ${message}` },
        ],
      };
    }
  }

  /**
   * The question, in the form the caller's app is handed it. Asking an app
   * that cannot show it would leave the call with no answer at all, so that
   * is the tool's failure, said here, and not a request left hanging.
   */
  private static question(
    ask: ToolQuestion,
    round: ToolRound,
  ): InputRequiredResult {
    if (!round.canAsk) {
      throw new Error("The app cannot put a question to the person.");
    }
    return inputRequired({
      inputRequests: {
        [ask.key]: inputRequired.elicit({
          message: ask.message,
          requestedSchema: z.object(ask.fields),
        }),
      },
      ...(ask.state === undefined ? {} : { requestState: ask.state }),
    });
  }

  private static result(output: ToolOutput): CallToolResult {
    const picture: CallToolResult["content"] = output.image
      ? [
          {
            type: "image",
            data: Buffer.isBuffer(output.image.data)
              ? output.image.data.toString("base64")
              : output.image.data,
            mimeType: output.image.mimeType,
          },
        ]
      : [];
    const forCard = output.forCard ? { _meta: output.forCard } : {};
    if ("text" in output) {
      return {
        content: [...picture, { type: "text", text: output.text }],
        ...forCard,
      };
    }
    return {
      content: [
        ...picture,
        { type: "text", text: JSON.stringify(output.json, null, 2) },
      ],
      ...(output.structured ? { structuredContent: output.structured } : {}),
      ...forCard,
    };
  }
}
