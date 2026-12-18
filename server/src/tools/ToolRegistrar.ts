import type { McpServer } from "@modelcontextprotocol/server";
import { CardRegistrar } from "../cards/CardRegistrar.js";
import { ListedSchema } from "./ListedSchema.js";
import type {
  InputShape,
  McpTool,
  ToolAudience,
  ToolRuntime,
} from "./McpTool.js";
import { ToolRound } from "./ToolRound.js";

/** How one tool call went, for whoever wants to hear about it. */
export type ToolCallReport = {
  readonly tool: string;
  /** The caller's own input, as the tool received it. */
  readonly args: unknown;
  readonly outcome: "ok" | "error";
  /**
   * True when the call ended in a question for the person and not a result:
   * the app calls again with the answer, and that call is reported too.
   */
  readonly asked?: true;
  readonly durationMs: number;
  /**
   * Who the tool is for. A card calls its own tool many times a minute, so
   * whoever is told about calls can tell those from a person's.
   */
  readonly audience: ToolAudience;
};

/**
 * Publishes a tool on an MCP server exactly as the tool describes itself.
 *
 * The one place a tool's name, wording, schemas, annotations, file inputs,
 * card and audience are handed to the SDK, so every Calypso server lists its
 * tools the same way. How the inputs are listed is `ListedSchema`'s to say.
 * A tool's card is published with it, and each call is handed the round it
 * is in a tool's exchange with the person. `observe` hears how each call went
 * once it has its result: the tool's own error handling has already turned a
 * failure into an `isError` result, so the outcome is read from that.
 */
export const ToolRegistrar = {
  register<Context extends ToolRuntime>(
    server: McpServer,
    tool: McpTool<Context, InputShape>,
    context: Context,
    observe?: (report: ToolCallReport) => void,
  ): void {
    if (tool.card) CardRegistrar.ensure(server, tool.card);
    const audience: ToolAudience = tool.audience ?? "everyone";
    const meta = ToolRegistrar.meta(tool);
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: ListedSchema.of(tool.inputSchema),
        ...(tool.outputSchema
          ? { outputSchema: ListedSchema.of(tool.outputSchema) }
          : {}),
        annotations: tool.annotations,
        ...(meta ? { _meta: meta } : {}),
      },
      async (args, ctx) => {
        const startedAt = performance.now();
        const result = await tool.call(args, context, ToolRound.of(ctx));
        const asked = !("content" in result);
        observe?.({
          tool: tool.name,
          args,
          outcome: "isError" in result && result.isError ? "error" : "ok",
          durationMs: performance.now() - startedAt,
          audience,
          ...(asked ? { asked: true as const } : {}),
        });
        return result;
      },
    );
  },

  /**
   * What a tool's listing says beyond the standard fields: nothing at all
   * for a tool with no card, no narrowed audience and no file inputs.
   */
  meta<Context extends ToolRuntime>(
    tool: McpTool<Context, InputShape>,
  ): Record<string, unknown> | undefined {
    const ui = {
      ...(tool.card ? { resourceUri: tool.card.uri } : {}),
      ...(tool.audience === "card" ? { visibility: ["app"] } : {}),
    };
    const meta = {
      ...(Object.keys(ui).length ? { ui } : {}),
      ...(tool.fileParams?.length
        ? { "openai/fileParams": [...tool.fileParams] }
        : {}),
    };
    return Object.keys(meta).length ? meta : undefined;
  },
};
