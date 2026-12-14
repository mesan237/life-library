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
    if (request.task === "assess_practice_risk") {
      // Same development rule as Claims: "medication" is High, "supplement" is Elevated.
      const text = (
        between(request.prompt, "practice") +
        " " +
        between(request.prompt, "why")
      ).toLowerCase();
      const risk_level = text.includes("medication")
        ? "high"
        : text.includes("supplement")
          ? "elevated"
          : "low";
      return Promise.resolve({ ok: true, output: { risk_level, risk_uncertain: false }, usage });
    }
    if (request.task === "ask_library") {
      // An Answer from the first Discovery sent, so the flow can be tried without a model.
      const first = /\[(d\d+)\] ([^\n]+)/.exec(between(request.prompt, "library"));
      const output = first
        ? {
            covered: true,
            answer: `A stand-in Answer from the development model, from: ${(first[2] ?? "").slice(0, 200)} [${first[1] ?? ""}]`,
            cited: [first[1]],
          }
        : { covered: false, answer: "Your library doesn't cover this yet.", cited: [] };
      return Promise.resolve({ ok: true, output, usage });
    }
    if (request.task === "suggest_practices") {
      // One Habit from the first Claim sent, so the flow can be tried without a model.
      const first = /\[(k\d+)\] ([^\n]+?) \(risk:/.exec(between(request.prompt, "claims"));
      const suggestions = first
        ? [
            {
              title: `Try this: ${(first[2] ?? "").slice(0, 100)}`,
              kind: "habit",
              schedule: "every_day",
              why: "A stand-in suggestion from the development model.",
              claim_ids: [first[1]],
            },
          ]
        : [];
      return Promise.resolve({ ok: true, output: { suggestions }, usage });
    }
    if (request.task === "extract_discoveries") {
      // The page's first three substantial paragraphs, marked as a stand-in.
      const discoveries = between(request.prompt, "content")
        .split("\n\n")
        .map((paragraph) => paragraph.trim())
        .filter((paragraph) => paragraph.length >= 40)
        .slice(0, 3)
        .map((paragraph) => ({ text: `Stand-in: ${paragraph}`.slice(0, 600), claims: [] }));
      return Promise.resolve({ ok: true, output: { language: "other", discoveries }, usage });
    }
    if (request.task === "write_queries") {
      // The Claim's words as one query: real OpenAlex results, no AI.
      const query = between(request.prompt, "claim")
        .replace(/[^\p{L}\p{N} ]/gu, " ")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 120);
      return Promise.resolve({ ok: true, output: { queries: [query] }, usage });
    }
    if (request.task === "assess_claim") {
      // Relies on the first candidate, if any, without judging it.
      const found = request.prompt.includes("[c1]");
      return Promise.resolve({
        ok: true,
        output: {
          verdict: found ? "some_support" : "insufficient_evidence",
          explanation:
            "Development stand-in, not written by AI. It did not read the studies below and its Verdict means nothing: open them to judge for yourself.",
          relied_on: found ? ["c1"] : [],
          supporting: [],
          contradicting: [],
        },
        usage,
      });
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
