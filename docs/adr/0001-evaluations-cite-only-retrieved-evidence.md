# Evaluations cite only retrieved Evidence

An Evaluation may cite only documents that the system actually retrieved from an external search (for example PubMed, Semantic Scholar, or a web search API) during that Evaluation. The model reasons over those documents; it never names studies from its own memory. When retrieval returns nothing relevant, the verdict is "insufficient evidence found", not a model opinion.

## Considered Options

- **Model judgment only, labelled as unverified**: cheapest, but it gives users a verdict with nothing to check, and models routinely invent plausible-looking citations.
- **Deep multi-step research per Claim**: higher quality, but expensive and slow; deferred to M3 ("advanced research").

## Consequences

- M1 needs at least one search integration, and each Evaluation is limited to a fixed number of searches so cost and latency stay predictable.
- Every piece of Evidence stores where and when it was retrieved, so a user can open the original.
- Output validation must reject any citation that does not match a retrieved document.
