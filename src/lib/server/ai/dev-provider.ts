// "fake:echo": a stand-in model for local development without an API key.
// Only accepted with a PGlite database (see ../app.ts); never in production.
import type { ModelProvider } from "./provider";

function between(text: string, tag: string): string {
  const start = text.indexOf(`<${tag}>`);
  const end = text.indexOf(`</${tag}>`);
  return start >= 0 && end > start ? text.slice(start + tag.length + 2, end).trim() : "";
}

export const echoProvider: ModelProvider = {
  generate(request) {
    const usage = { inputTokens: 0, outputTokens: 0 };
    if (request.task === "summarize") {
      const idea = between(request.prompt, "discovery").replace(/\s+/g, " ").slice(0, 300);
      const summary = `Development stand-in, not written by AI. The idea: ${idea}`;
      return Promise.resolve({ ok: true, output: { summary: summary.slice(0, 400) }, usage });
    }
    if (request.task === "extract_claims") {
      // The first sentence, if it is long enough to be a Claim. To show every Risk level
      // during development: "medication" makes it High and "supplement" makes it Elevated.
      const first =
        between(request.prompt, "discovery")
          .split(/(?<=[.!?])\s/)[0]
          ?.trim() ?? "";
      const lower = first.toLowerCase();
      const risk = lower.includes("medication")
        ? "high"
        : lower.includes("supplement")
          ? "elevated"
          : "low";
      const claims =
        first.length >= 10 && first.length <= 300
          ? [{ text: first, risk, risk_uncertain: false }]
          : [];
      return Promise.resolve({ ok: true, output: { language: "other", claims }, usage });
    }
    if (request.task === "categorize") {
      // A Category whose name appears in the idea, otherwise Uncategorized.
      const idea = between(request.prompt, "discovery").toLowerCase();
      const options = between(request.prompt, "categories")
        .split("\n")
        .map((line) => {
          const [id = "", ...name] = line.split(": ");
          return { id, name: name.join(": ") };
        });
      const chosen =
        options.find((o) => o.name !== "Uncategorized" && idea.includes(o.name.toLowerCase())) ??
        options.find((o) => o.name === "Uncategorized");
      return Promise.resolve({
        ok: true,
        output: { category_id: chosen?.id ?? "", tags: [] },
        usage,
      });
    }
    return Promise.resolve({ ok: false, failure: "invalid_output", usage });
  },
};
