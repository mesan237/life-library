# M1 Evidence comes from scholarly sources only

In M1, Evaluations retrieve Evidence only from OpenAlex, Europe PMC, and PubMed. General web search is not used.

[ADR 0001](0001-evaluations-cite-only-retrieved-evidence.md) requires each piece of Evidence to be stored so the user can open it later. OpenAlex data is CC0, and these three APIs allow storing results at no cost. The cheapest web search API that fits, Brave, prohibits storing results under its terms (research, 2026-12-04).

## Consequences

- When a Claim has no scholarly coverage, such as a lifestyle tip that has never been studied, its Verdict is "Insufficient evidence". This is the honest outcome.
- Evidence search costs nothing in M1.
- Adding web search later requires a provider whose terms allow storing results, or a decision to store only links to them.
