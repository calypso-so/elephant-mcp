import { AgentResponses } from "./AgentResponses.js";
import { BucketEdits } from "./BucketEdits.js";
import { BucketSources } from "./BucketSources.js";
import { CalypsoApiClient } from "./CalypsoApiClient.js";
import type { CalypsoApiConfig } from "./CalypsoApiConfig.js";
import { KnowledgeBatches } from "./KnowledgeBatches.js";
import { KnowledgeBuckets } from "./KnowledgeBuckets.js";
import { KnowledgeFiles } from "./KnowledgeFiles.js";
import { KnowledgeSearch } from "./KnowledgeSearch.js";
import { KnowledgeUsage } from "./KnowledgeUsage.js";
import { KnowledgeWebsites } from "./KnowledgeWebsites.js";

/**
 * The Calypso API as one caller sees it, grouped by resource.
 *
 * Tools take this instead of a key and a base URL so that none of them can
 * build a request by hand: everything a tool does to Calypso is a named
 * operation on one of these resources.
 */
export class CalypsoApi {
  readonly agent: AgentResponses;
  readonly batches: KnowledgeBatches;
  readonly buckets: KnowledgeBuckets;
  readonly bucketEdits: BucketEdits;
  readonly bucketSources: BucketSources;
  readonly files: KnowledgeFiles;
  readonly search: KnowledgeSearch;
  readonly usage: KnowledgeUsage;
  readonly websites: KnowledgeWebsites;

  /** `userAgent` identifies this server on agent calls. */
  constructor(config: CalypsoApiConfig, userAgent: string) {
    const client = new CalypsoApiClient(config);
    this.agent = new AgentResponses(config, userAgent);
    this.batches = new KnowledgeBatches(client);
    this.buckets = new KnowledgeBuckets(client);
    this.bucketEdits = new BucketEdits(client);
    this.bucketSources = new BucketSources(client);
    this.files = new KnowledgeFiles(client);
    this.search = new KnowledgeSearch(client);
    this.usage = new KnowledgeUsage(client);
    this.websites = new KnowledgeWebsites(client);
  }
}
