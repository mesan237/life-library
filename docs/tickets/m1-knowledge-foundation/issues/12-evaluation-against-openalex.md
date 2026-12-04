# 12: Evaluation against OpenAlex

Status: ready-for-agent
Blocked by: 09

Spec: [M1 spec](../spec.md) stories 47–52; "Evaluation procedure"; [ADR 0001](../../../adr/0001-evaluations-cite-only-retrieved-evidence.md); [AI spec](../../../AI_SPEC.md) §3.5, §3.6; [UX spec](../../../UX_SPEC.md) §3.7, §5.1.

## What to build

Every Claim is evaluated automatically. The user opens a Claim and sees its Verdict with its one-line meaning, a plain-language explanation, and the Evidence it relied on (title, authors, year, venue, excerpt, link). A *Mixed* Verdict shows the supporting and contradicting Evidence separately. When no research is found the Verdict is *Insufficient evidence*, and nothing is ever invented.

## Acceptance criteria

- [ ] An Evidence search port exists with a scripted fake and an OpenAlex adapter returning candidates (stable id, title, authors, year, venue, abstract, link, provider).
- [ ] One Evaluation runs per Claim, in parallel, after Claims exist: up to 3 queries, at most 10 unique candidates.
- [ ] No candidates: *Insufficient evidence* with an explanation and no assessment call.
- [ ] Candidates are sent with local ids; every check in AI spec §3.6 is enforced, including the dose check. Any failure records the Evaluation as failed with `invalid_output` and no Verdict.
- [ ] Each relied-on candidate is stored as Evidence with provider data, retrieval time and a short excerpt, and which side it supports for *Mixed*.
- [ ] The Claim screen and the Claim list on the Discovery page show the latest Verdict with icon and meaning; Evidence opens the provider page in a new tab.
- [ ] With AI off, nothing is sent to the evidence APIs either.
- [ ] Tests: empty evidence, invented id, *Mixed* with both sides, *Mixed* with one side empty, invented dose, schema failure.
