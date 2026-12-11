// What an AI task is, shared by the gateway and the task files.
import type * as z from "zod";

export type Language = "en" | "fr";

/** Who the call is for: their id for metering, and the settings that shape the call. */
export type UserContext = {
  id: string;
  aiEnabled: boolean;
  preferredLanguage: Language;
  /** The account is scheduled for deletion: no AI work runs (ticket 22). */
  deletionScheduled?: boolean;
};

/** A named task: its prompt, the schemas for its output, and its budget. */
export type TaskDefinition<Input, Output> = {
  name: string;
  /** Stored with the result so a change in output can be traced (AI spec §2, rule 7). */
  promptVersion: string;
  /** Sent to the provider. Kept free of length limits, which some providers reject. */
  wireSchema: z.ZodType;
  /** The full schema the output must pass before anything is saved. */
  schema: z.ZodType<Output>;
  maxOutputTokens: number;
  reasoning: "low" | "medium";
  prompt(input: Input, user: UserContext): { system: string; prompt: string };
  /** The task's own checks (AI spec §3), run after the schema; false means invalid output. */
  check?: (output: Output, input: Input) => boolean;
};

/**
 * Places untrusted text inside a delimited block (AI spec §2, rule 1). A closing
 * tag inside the text is broken up so the text cannot end the block early.
 */
export function contentBlock(name: string, text: string): string {
  const safe = text.replaceAll(`</${name}>`, `</ ${name}>`);
  return `<${name}>\n${safe}\n</${name}>`;
}
