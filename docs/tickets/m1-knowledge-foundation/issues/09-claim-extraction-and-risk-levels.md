# 09: Claim extraction and Risk levels

Status: ready-for-agent
Blocked by: 08

Spec: [M1 spec](../spec.md) stories 41, 42, 55–57; "Risk level"; [AI spec](../../../AI_SPEC.md) §3.2, §3.7; [UX spec](../../../UX_SPEC.md) §3.6–3.7, §5.2–5.3.

## What to build

A manual Discovery is split into its Claims, each with a Risk level. The user sees each Claim with its Risk badge; High-risk Claims carry a prominent "consult a health professional" warning, and every Claim screen states that the app is not medical advice. A Discovery that makes no checkable claim simply has none, with an explanation.

## Acceptance criteria

- [ ] The Claims step runs `extract_claims` on the Capture text only (not the Note) and stores 0 to 5 Claims with their Risk levels and the Discovery's language.
- [ ] When the model sets `risk_uncertain`, the stored level is raised by one.
- [ ] A completed step with zero Claims shows "No checkable claims found…" from the UX spec.
- [ ] The Discovery page lists Claims with Risk badges; a Claim screen shows the Claim, its Risk message, and the not-medical-advice footer.
- [ ] High-risk Claims show the prominent panel and their badge appears on Library rows.
- [ ] Risk badges use text and icon, never colour alone.
- [ ] Tests: Claims stored, zero Claims, raising the level when uncertain, schema failure.
