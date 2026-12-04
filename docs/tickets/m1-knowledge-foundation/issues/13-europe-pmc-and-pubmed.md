# 13: Europe PMC and PubMed

Status: ready-for-agent
Blocked by: 12

Spec: [M1 spec](../spec.md) "Ports to the outside world"; [ADR 0005](../../../adr/0005-m1-evidence-from-scholarly-sources-only.md); [AI spec](../../../AI_SPEC.md) §4.

## What to build

Evaluations search Europe PMC and PubMed as well as OpenAlex, so more Claims find relevant research, including French-language records. If one provider fails, the others' results are still used.

## Acceptance criteria

- [ ] Europe PMC and PubMed adapters implement the Evidence search port.
- [ ] Results from all providers are merged and de-duplicated (by DOI when available), keeping at most 10 candidates.
- [ ] One provider failing is not an error; all providers failing fails the Evaluation with `evidence_search_error` (retried automatically).
- [ ] PubMed requests respect its rate limit.
- [ ] Adapter tests run against recorded fixtures, not live APIs.
