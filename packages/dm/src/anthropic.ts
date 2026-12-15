/**
 * Claude as the Dungeon Master. Server-side only (needs an API key).
 *
 * Structured outputs guarantee the reply matches `dmTurnSchema`; the game then
 * validates every action against the rules before anything changes.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { renderDmInput, type DmInput } from "./context.js";
import { DM_SYSTEM_PROMPT } from "./prompt.js";
import type { DmProvider } from "./provider.js";
import { dmTurnSchema, type DmTurn } from "./schema.js";

export interface ClaudeDmOptions {
  /** Defaults to Claude Opus 5.5. */
  model?: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  client?: Anthropic;
}

export class DmRefusedError extends Error {}

export class ClaudeDm implements DmProvider {
  readonly name: string;
  private client: Anthropic;
  private model: string;
  private effort: NonNullable<ClaudeDmOptions["effort"]>;

  constructor(opts: ClaudeDmOptions = {}) {
    this.client = opts.client ?? new Anthropic();
    this.model = opts.model ?? "claude-opus-5-5";
    this.effort = opts.effort ?? "medium";
    this.name = `claude:${this.model}`;
  }

  async takeTurn(input: DmInput, signal?: AbortSignal): Promise<DmTurn> {
    const response = await this.client.beta.messages.parse(
      {
        model: this.model,
        max_tokens: 16000,
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
        // The brief never changes, so it is cached across turns and campaigns.
        system: [{ type: "text", text: DM_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        messages: [{ role: "user", content: renderDmInput(input) }],
        output_config: { effort: this.effort, format: betaZodOutputFormat(dmTurnSchema) },
      },
      signal ? { signal } : undefined,
    );
    if (response.stop_reason === "refusal") {
      throw new DmRefusedError(response.stop_details?.explanation ?? "The DM declined this turn.");
    }
    if (!response.parsed_output)
      throw new Error(`DM reply could not be parsed (${response.stop_reason})`);
    return response.parsed_output;
  }
}
