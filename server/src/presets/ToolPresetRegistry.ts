import { AddFilesTool } from "../tools/AddFilesTool.js";
import { AddFileTool } from "../tools/AddFileTool.js";
import { AddWebsiteTool } from "../tools/AddWebsiteTool.js";
import { AskTool } from "../tools/AskTool.js";
import { ConnectSourceTool } from "../tools/ConnectSourceTool.js";
import { CreateBucketTool } from "../tools/CreateBucketTool.js";
import { ListBucketsTool } from "../tools/ListBucketsTool.js";
import { ListConnectionsTool } from "../tools/ListConnectionsTool.js";
import { MoveSourcesTool } from "../tools/MoveSourcesTool.js";
import { OpenSourceTool } from "../tools/OpenSourceTool.js";
import { RenameBucketTool } from "../tools/RenameBucketTool.js";
import { SearchTool } from "../tools/SearchTool.js";
import { ToolGroup } from "./ToolGroup.js";
import { ToolPreset } from "./ToolPreset.js";

/**
 * Elephant by Calypso: everything in one place. Asking and searching for
 * every caller; saving and organising for those who allowed it.
 */
const elephant = new ToolPreset({
  id: "elephant",
  path: "/elephant/mcp",
  serverName: "elephant",
  displayName: "Elephant by Calypso",
  scope: ToolGroup.read.scope,
  instructions: [
    "Elephant answers from the user's knowledge — the documents, websites and images they have saved — and cites every source. Their knowledge may be one person's or a whole company's; call it theirs, and name no product or company other than Elephant.",
    "Answers and searches have a depth. Start shallow and go one step deeper only when a result is thin or says the knowledge does not cover something the user expects: `depth` on elephant-ask (`fast`, `balanced`, `deep`) and on elephant-search (`fast`, `thorough`, with `alsoSearchFor`).",
    "When the knowledge does not cover a question, say so instead of answering from general knowledge.",
  ].join(" "),
  tools: [
    new AskTool(),
    new SearchTool(),
    new ListBucketsTool(),
    new OpenSourceTool(),
    new AddFileTool(),
    new AddFilesTool(),
    new AddWebsiteTool(),
    new CreateBucketTool(),
    new RenameBucketTool(),
    new MoveSourcesTool(),
    new ListConnectionsTool(),
    new ConnectSourceTool(),
  ],
  hatches: true,
});

/**
 * Elephant Builder by Calypso — adds sources and buckets.
 *
 * Kept for the connections that already use it. Elephant now offers the same
 * tools on its own endpoint, so nothing new is built on this one.
 */
const elephantBuilder = new ToolPreset({
  id: "elephant-builder",
  path: "/elephant/builder/mcp",
  serverName: "elephant-builder",
  displayName: "Elephant Builder by Calypso",
  scope: ToolGroup.add.scope,
  instructions: [
    "Elephant Builder adds files and websites to the user's knowledge buckets and creates new buckets.",
    "It does not answer questions; use Elephant to ask about the knowledge once it is added.",
  ].join(" "),
  tools: [
    new AddFileTool(),
    new AddFilesTool(),
    new AddWebsiteTool(),
    new CreateBucketTool(),
  ],
});

const ALL: readonly ToolPreset[] = [elephant, elephantBuilder];

/** Every published surface, declared explicitly. */
export const ToolPresetRegistry = Object.freeze({
  elephant,
  elephantBuilder,
  all: (): ToolPreset[] => [...ALL],
  byId: (id: string): ToolPreset | undefined =>
    ALL.find((preset) => preset.id === id),
});
