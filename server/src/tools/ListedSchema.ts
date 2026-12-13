import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import { z } from "zod";
import type { InputShape, ToolArgs } from "./McpTool.js";

type JsonSchema = Record<string, unknown>;
type Direction = "input" | "output";

/** What the MCP library is handed for one tool's inputs or structured output. */
export type Listed<Shape extends InputShape> = StandardSchemaWithJSON<
  z.input<z.ZodObject<Shape>>,
  ToolArgs<Shape>
>;

/** Keys of a schema whose value is a map from a name to a schema. */
const SCHEMA_MAPS = new Set([
  "properties",
  "patternProperties",
  "definitions",
  "$defs",
]);
/** Keys of a schema whose value is data, not a schema to rewrite. */
const DATA = new Set(["enum", "const", "default", "examples", "required"]);
const LARGEST_WHOLE_NUMBER = Number.MAX_SAFE_INTEGER;
const DRAFT_07 = "http://json-schema.org/draft-07/schema#";

/** One schema per shape: a tool is registered again on every request. */
const listed = new WeakMap<InputShape, Listed<InputShape>>();

/**
 * A tool's inputs, or its structured output, as the MCP library takes them:
 * zod checks a call against the shape, and the listing a client reads is
 * written here.
 *
 * The listing stays in the kit's hands so that it does not change when the
 * library, or zod, changes how it writes one. It is JSON Schema draft-07,
 * the way clients have been shown it since the first release.
 */
export const ListedSchema = {
  of<Shape extends InputShape>(shape: Shape): Listed<Shape> {
    const known = listed.get(shape);
    if (known) return known as Listed<Shape>;
    const schema = z.object(shape);
    const listings = new Map<Direction, JsonSchema>();
    const takesNothing = Object.keys(shape).length === 0;
    const listing = (io: Direction): JsonSchema => {
      const written =
        listings.get(io) ??
        (takesNothing && io === "input"
          ? ListedSchema.noInputs()
          : ListedSchema.shown(
              z.toJSONSchema(schema, { target: "draft-7", io }),
            ));
      listings.set(io, written);
      return written;
    };
    const made: Listed<Shape> = {
      "~standard": {
        ...schema["~standard"],
        jsonSchema: {
          input: () => listing("input"),
          output: () => listing("output"),
        },
      },
    };
    listed.set(shape, made as Listed<InputShape>);
    return made;
  },

  /**
   * The listing of a tool that takes no inputs. It names no properties and
   * does not forbid others: that is how such a tool has always been listed,
   * and a host that checks a call against the listing keeps letting through
   * an argument a model made up, which the call then drops.
   */
  noInputs(): JsonSchema {
    return { $schema: DRAFT_07, type: "object", properties: {} };
  },

  /**
   * A schema as zod writes it, said the way a client has always read it:
   *
   * - an object that names its properties takes no others;
   * - a free-form record does not add that its keys are strings;
   * - a string with a format (a date and time, say) does not repeat the
   *   format as a pattern;
   * - a whole number does not state the largest number JavaScript counts to
   *   as its limits.
   *
   * None of these changes what a call is checked against. They keep a
   * listing short, and the same from one release to the next.
   */
  shown(schema: JsonSchema): JsonSchema {
    const out: JsonSchema = {};
    for (const [key, value] of Object.entries(schema)) {
      out[key] = DATA.has(key)
        ? value
        : SCHEMA_MAPS.has(key) && isSchema(value)
          ? Object.fromEntries(
              Object.entries(value).map(([name, inner]) => [
                name,
                isSchema(inner) ? ListedSchema.shown(inner) : inner,
              ]),
            )
          : Array.isArray(value)
            ? value.map((inner) =>
                isSchema(inner) ? ListedSchema.shown(inner) : inner,
              )
            : isSchema(value)
              ? ListedSchema.shown(value)
              : value;
    }
    if (
      out.type === "object" &&
      out.properties &&
      out.additionalProperties === undefined
    ) {
      out.additionalProperties = false;
    }
    if (JSON.stringify(out.propertyNames) === '{"type":"string"}') {
      delete out.propertyNames;
    }
    if (typeof out.format === "string") delete out.pattern;
    if (out.minimum === -LARGEST_WHOLE_NUMBER) delete out.minimum;
    if (out.maximum === LARGEST_WHOLE_NUMBER) delete out.maximum;
    return out;
  },
};

function isSchema(value: unknown): value is JsonSchema {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
