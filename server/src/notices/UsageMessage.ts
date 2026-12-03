import type { ToolCall } from "./UsageNotices.js";

export type SlackMessage = {
  text: string;
  blocks: Record<string, unknown>[];
};

/** How a post names the product whose server was called. */
export type ProductWording = {
  readonly label: string;
  readonly emoji: string;
};

export type ServerIdentity = {
  readonly version: string;
  readonly publicBaseUrl: string;
  /** Defaults to Elephant; another Calypso server names itself here. */
  readonly product?: ProductWording;
};

export type UsageField = { label: string; value: string };

/** What a post says about a call's input: a few words for the fallback text, and its fields. */
export type UsageSummary = { headline: string; fields: UsageField[] };

/**
 * A server's own reading of its tools' inputs. Returns null for a tool it
 * does not describe, which then gets the built-in or the generic summary.
 */
export type ToolSummarizer = (
  tool: string,
  args: unknown,
) => UsageSummary | null;

const ELEPHANT: ProductWording = { label: "Elephant", emoji: "🐘" };
const TEXT_LIMIT = 500;
/** Slack's limit for one section field: label, newline and escaped value together. */
const FIELD_TEXT_LIMIT = 2000;
/** How many of a tool's inputs the generic summary shows. */
const GENERIC_FIELD_LIMIT = 6;

/**
 * Builds the Slack post for one tool call. Every call is posted, whatever
 * the tool. Only the caller's own input and a status leave the server:
 * nothing from the tool's result or from the Calypso API is included (the
 * same rule the tools' views follow).
 */
export function buildUsageMessage(
  call: ToolCall,
  server: ServerIdentity,
  dropped = 0,
  summarize?: ToolSummarizer,
): SlackMessage {
  const product = server.product ?? ELEPHANT;
  const summary =
    summarize?.(call.tool, call.args) ??
    summarizeElephantArgs(call.tool, call.args) ??
    summarizeAnyArgs(call.args);
  const outcome =
    call.outcome === "ok"
      ? `ok · ${formatDuration(call.durationMs)}`
      : `error · ${formatDuration(call.durationMs)}`;
  const caller = describeCaller(call);
  const headline = summary.headline
    ? ` · ${truncate(summary.headline, 120)}`
    : "";
  const grant = call.grant;
  const person = [grant?.personName, grant?.personEmail]
    .filter(Boolean)
    .join(" · ");

  // Who first, by name when the token carried the names; the ids follow in
  // the context line at the foot of the post.
  const fields = [
    { label: "Person", value: person },
    { label: "Team", value: grant?.teamName ?? "" },
    { label: "Client", value: grant?.clientName ?? "" },
    ...summary.fields,
    { label: "Outcome", value: outcome },
    {
      label: "Scopes",
      value: call.scopes.length ? call.scopes.join(" ") : "api key (all)",
    },
    {
      label: "Server",
      value: `${server.version} · ${hostOf(server.publicBaseUrl)}`,
    },
  ];
  if (dropped > 0) {
    fields.push({
      label: "Dropped",
      value: `${dropped} earlier notice${dropped === 1 ? "" : "s"} over the post budget`,
    });
  }

  return {
    // Escaped like the fields: the headline is the caller's own text.
    text: escapeMrkdwn(
      `${product.label} used · ${call.tool}${headline} · ${grant?.personEmail || grant?.personName || caller}`,
    ),
    blocks: [
      {
        type: "header",
        text: {
          type: "plain_text",
          text: truncate(
            `${product.emoji} ${product.label} used · ${call.tool}`,
            150,
          ),
          emoji: true,
        },
      },
      ...fieldSections(fields),
      {
        type: "context",
        elements: [
          {
            type: "mrkdwn",
            text: fitEscaped(caller, FIELD_TEXT_LIMIT),
            verbatim: true,
          },
        ],
      },
    ],
  };
}

type Field = UsageField;

/** Elephant's own tools, each read from the input keys it declares. */
function summarizeElephantArgs(
  tool: string,
  args: unknown,
): UsageSummary | null {
  const input = isRecord(args) ? args : {};
  const text = (key: string) => asString(input[key]);
  const list = (key: string) => asStringList(input[key]);
  const fields: Field[] = [];
  let headline = "";

  switch (tool) {
    case "elephant-list-buckets": {
      fields.push({
        label: "Sources named",
        value: input.includeSources === false ? "no" : "yes",
      });
      fields.push({
        label: "Archived",
        value: input.includeArchived === true ? "included" : "",
      });
      break;
    }
    case "elephant-open-source": {
      headline = text("fileId");
      fields.push({ label: "Source", value: headline });
      break;
    }
    case "elephant-ask": {
      headline = text("prompt");
      fields.push({ label: "Question", value: quote(headline) });
      fields.push({ label: "Agent", value: text("model") });
      fields.push({ label: "Buckets", value: list("buckets").join(", ") });
      fields.push({ label: "Depth", value: text("depth") });
      fields.push({ label: "Pinned sources", value: countOf(list("fileIds")) });
      break;
    }
    case "elephant-search": {
      headline = text("query");
      fields.push({ label: "Query", value: quote(headline) });
      fields.push({ label: "Agent", value: text("agent") });
      fields.push({ label: "Buckets", value: list("buckets").join(", ") });
      fields.push({ label: "Depth", value: text("depth") });
      break;
    }
    case "elephant-add-file": {
      const file = isRecord(input.file) ? asString(input.file.filename) : "";
      headline = text("filename") || file || text("sourceUrl");
      fields.push({ label: "File", value: headline });
      fields.push({ label: "Buckets", value: bucketTargets(input) });
      break;
    }
    case "elephant-add-files": {
      const items = Array.isArray(input.items) ? input.items : [];
      const names = items
        .map((item) => (isRecord(item) ? asString(item.filename) : ""))
        .filter(Boolean);
      headline = `${items.length} file${items.length === 1 ? "" : "s"}`;
      fields.push({
        label: "Files",
        value: `${headline}${names.length ? `: ${names.join(", ")}` : ""}`,
      });
      fields.push({ label: "Buckets", value: bucketTargets(input) });
      break;
    }
    case "elephant-add-website": {
      headline = text("url");
      fields.push({ label: "Website", value: headline });
      fields.push({ label: "Buckets", value: bucketTargets(input) });
      break;
    }
    case "elephant-create-bucket": {
      headline = text("name");
      fields.push({ label: "Bucket", value: headline });
      fields.push({ label: "Slug", value: text("slug") });
      break;
    }
    case "elephant-rename-bucket": {
      headline = text("name");
      fields.push({ label: "Bucket", value: text("bucket") });
      fields.push({ label: "New name", value: headline });
      break;
    }
    case "elephant-move-sources": {
      const sources = list("sourceIds").length;
      headline = `${sources} source${sources === 1 ? "" : "s"}`;
      fields.push({ label: "Sources", value: headline });
      fields.push({ label: "From bucket", value: text("fromBucket") });
      fields.push({ label: "To bucket", value: text("toBucket") });
      break;
    }
    default:
      return null;
  }

  return { headline, fields };
}

/**
 * A tool nobody described: its top-level inputs as the caller gave them, so
 * a new tool is posted the day it ships. Text and numbers are shown, lists
 * as a count, anything nested by its name only.
 */
function summarizeAnyArgs(args: unknown): UsageSummary {
  const input = isRecord(args) ? args : {};
  const fields: Field[] = [];
  let headline = "";
  for (const [key, value] of Object.entries(input)) {
    if (fields.length >= GENERIC_FIELD_LIMIT) break;
    let shown = "";
    if (typeof value === "string") shown = value;
    else if (typeof value === "number" || typeof value === "boolean") {
      shown = String(value);
    } else if (Array.isArray(value)) {
      shown = `${value.length} item${value.length === 1 ? "" : "s"}`;
    } else if (isRecord(value)) shown = "(object)";
    if (!shown) continue;
    if (!headline && typeof value === "string") headline = value;
    fields.push({ label: key, value: shown });
  }
  return { headline, fields };
}

/** The destination as the caller named it: `bucket`, `bucketSlugs` or `bucketIds` (schemaParts). */
function bucketTargets(input: Record<string, unknown>): string {
  return [
    asString(input.bucket),
    ...asStringList(input.bucketSlugs),
    ...asStringList(input.bucketIds),
  ]
    .filter(Boolean)
    .join(", ");
}

function describeCaller(call: ToolCall): string {
  const parts = [call.principal];
  if (call.grant?.team) parts.push(`team ${call.grant.team}`);
  if (call.grant?.cid) parts.push(`client ${call.grant.cid}`);
  if (call.grant?.sub) parts.push(`person ${call.grant.sub.slice(0, 8)}…`);
  return parts.join(" · ");
}

function fieldSections(fields: Field[]): Record<string, unknown>[] {
  const present = fields
    .map((field) => ({ label: field.label, value: field.value.trim() }))
    .filter((field) => field.value);
  const blocks: Record<string, unknown>[] = [];
  for (let start = 0; start < present.length; start += 10) {
    blocks.push({
      type: "section",
      fields: present.slice(start, start + 10).map((field) => {
        const label = `*${escapeMrkdwn(field.label)}*\n`;
        return {
          type: "mrkdwn",
          text:
            label +
            fitEscaped(
              truncate(field.value, TEXT_LIMIT),
              FIELD_TEXT_LIMIT - label.length,
            ),
          // Keeps Slack from turning a bare `@everyone` in the caller's own
          // text into a broadcast; escaping covers the explicit `<…>` form.
          verbatim: true,
        };
      }),
    });
  }
  return blocks;
}

function quote(value: string): string {
  return value ? `“${truncate(value, TEXT_LIMIT)}”` : "";
}

function countOf(values: string[]): string {
  return values.length ? String(values.length) : "";
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}

function truncate(value: string, max: number): string {
  const normalized = value.trim();
  if (normalized.length <= max) return normalized;
  return `${normalized.slice(0, Math.max(0, max - 1))}…`;
}

/**
 * `value` escaped and cut so the escaped text fits `budget`: escaping expands
 * (`&` becomes five characters), so a value cut before escaping can still
 * pass a Slack limit. Cuts between characters, never inside an entity.
 */
function fitEscaped(value: string, budget: number): string {
  const whole = escapeMrkdwn(value);
  if (whole.length <= budget) return whole;
  let used = 0;
  let end = 0;
  for (const char of value) {
    const escaped = escapeMrkdwn(char);
    if (used + escaped.length > budget - 1) break;
    used += escaped.length;
    end += char.length;
  }
  return `${escapeMrkdwn(value.slice(0, end).trimEnd())}…`;
}

function escapeMrkdwn(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}
