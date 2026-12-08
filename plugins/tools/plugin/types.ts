/**
 * Shapes of the configuration files under `shared/` and `profiles/<p>/`.
 * The loader validates presence of the fields the build depends on; the
 * rules validate everything that ends up in the package.
 */

export type Severity = "error" | "warning";

export interface Finding {
  readonly rule: string;
  readonly severity: Severity;
  readonly message: string;
  readonly path?: string;
}

export interface Author {
  readonly name: string;
  readonly url?: string;
  readonly email?: string;
}

export interface ToolSpec {
  /** Public Elephant tool name, e.g. `elephant-ask`. */
  readonly name: string;
  readonly title: string;
  /** One sentence used in generated skill text. */
  readonly summary: string;
}

/**
 * How the MCP server signs people in, as the plugin directory wants it
 * declared: `extensions["com.openai"].auth` on the server's entry in
 * `.mcp.json`. Endpoints only; a client secret never belongs in a package.
 */
export interface McpAuthConfig {
  readonly type: "none" | "oauth" | "mixed";
  readonly authorizationUrl?: string;
  readonly tokenUrl?: string;
  /** Needed when the client registers itself (`client.mode: "dcr"`). */
  readonly registrationUrl?: string;
  readonly client?: {
    readonly mode: "provided" | "dcr" | "cimd";
    readonly clientId?: string;
  };
  /** The OAuth resource identifier: the MCP endpoint itself. */
  readonly resource?: string;
  readonly defaultScopes?: readonly string[];
}

export interface McpConfig {
  readonly serverName: string;
  readonly url: string;
  readonly scope: string;
  readonly tools: readonly ToolSpec[];
  /** Absent, `.mcp.json` carries only the URL. */
  readonly auth?: McpAuthConfig;
}

export interface InterfaceConfig {
  /** The product name, used in prose, skills and routing. */
  readonly displayName: string;
  /**
   * The title shown in the directory listing (manifest `interface.displayName`).
   * It leads with the product name and then says what the plugin does, in the
   * words people search for. Absent, the product name is the title.
   */
  readonly listingTitle?: string;
  readonly shortDescription: string;
  readonly longDescription: string;
  readonly developerName: string;
  readonly category: string;
  readonly capabilities: readonly string[];
  readonly defaultPrompts: readonly string[];
  readonly brandColor: string;
  readonly brandColorDark: string;
  /** Icon shown in the composer (`interface.composerIcon`). */
  readonly composerIcon: string;
  readonly logo: string;
  readonly websiteURL: string;
  /** Customer support page; the portal requires it for MCP review. */
  readonly supportURL: string;
  readonly privacyPolicyURL: string;
  readonly termsOfServiceURL: string;
}

export type ReviewCaseKind = "positive" | "negative";

export interface ReviewCase {
  readonly id: string;
  readonly kind: ReviewCaseKind;
  /** One line naming the behaviour under test, shown to the reviewer. */
  readonly description: string;
  readonly prompt: string;
  readonly expected_behavior: string;
  /** Positive cases: the tool ChatGPT is expected to call. */
  readonly expected_tool?: string;
  /** Negative cases: where the request belongs instead. */
  readonly routes_to?: string;
}

export interface SmokeTest {
  readonly id: string;
  readonly prompt: string;
  readonly expect: string;
}

export interface ReviewConfig {
  readonly test_cases: readonly ReviewCase[];
  readonly demo_recording_url?: string | null;
}

export interface ListingConfig {
  readonly smokeTests: readonly SmokeTest[];
  readonly releaseState: string;
}

export interface PublicationConfig {
  readonly countries: readonly string[];
  readonly releaseNotes: string;
}

export interface ForbiddenPattern {
  readonly pattern: string;
  readonly flags?: string;
  readonly reason: string;
}

export interface Catalog {
  /** Every public Elephant tool name across all profiles. */
  readonly tools: readonly string[];
  /** Internal Calypso tool ids that must never reach a package. */
  readonly canonicalTools: readonly string[];
  /** Hosts a package may link to. */
  readonly ownedHosts: readonly string[];
}

export interface SkillTemplateUse {
  /** Template directory under `shared/skills/`. */
  readonly template: string;
  /** Skill directory name in the package. */
  readonly as: string;
  readonly vars: Readonly<Record<string, string | readonly string[]>>;
}

export interface ProfileConfig {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly author: Author;
  readonly homepage: string;
  readonly repository?: string;
  readonly license?: string;
  readonly onboardingSkill: string;
  readonly mcp: McpConfig;
  readonly interface: InterfaceConfig;
  readonly listing: ListingConfig;
  readonly review: ReviewConfig;
  readonly publication: PublicationConfig;
  readonly catalog: Catalog;
  readonly forbiddenPatterns: readonly ForbiddenPattern[];
  readonly skillTemplates: readonly SkillTemplateUse[];
  /** Skill directories expected in the package, in order. */
  readonly skills: readonly string[];
}
