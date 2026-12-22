/**
 * Claude as the Dungeon Master. Server-side only (needs an API key).
 *
 * Structured outputs guarantee the reply matches `dmTurnSchema`; the game then
 * validates every action against the rules before anything changes.
 */
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { renderBook, renderDmInput, type DmInput } from "./context.js";
import { DM_SYSTEM_PROMPT } from "./prompt.js";
import type { DmProvider } from "./provider.js";
import { dmTurnSchema, type DmTurn } from "./schema.js";

export interface ClaudeDmOptions {
  /** Defaults to Claude Opus 5.5. */
  model?: string;
  effort?: "low" | "medium" | "high" | "xhigh" | "max";
  client?: Anthropic;
  /**
   * Call from a browser with the key its owner typed in on that device. It is
   * sent to Anthropic and nowhere else; never put a shared key in a web page.
   */
  browserKey?: string;
}

export class DmRefusedError extends Error {}

export class ClaudeDm implements DmProvider {
  readonly name: string;
  private client: Anthropic;
  private model: string;
  private effort: NonNullable<ClaudeDmOptions["effort"]>;

  constructor(opts: ClaudeDmOptions = {}) {
    this.client =
      opts.client ??
      (opts.browserKey
        ? new Anthropic({
            apiKey: opts.browserKey,
            dangerouslyAllowBrowser: true,
            timeout: 90_000,
          })
        : new Anthropic());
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
        // The brief never changes, and the book only from chapter to chapter: both are cached.
        system: [
          { type: "text", text: DM_SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
          ...(input.book
            ? [
                {
                  type: "text" as const,
                  text: renderBook(input.book, input.state.chapter ?? 0),
                  cache_control: { type: "ephemeral" as const },
                },
              ]
            : []),
        ],
        messages: [{ role: "user", content: renderDmInput(input, { book: false }) }],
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
