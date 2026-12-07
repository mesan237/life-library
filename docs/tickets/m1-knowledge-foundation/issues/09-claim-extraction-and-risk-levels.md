# 09: Claim extraction and Risk levels

Status: ready-for-agent
Blocked by: 08

Spec: [M1 spec](../spec.md) stories 41, 42, 55–57; "Risk level"; [AI spec](../../../AI_SPEC.md) §3.2, §3.7; [UX spec](../../../UX_SPEC.md) §3.6–3.7, §5.2–5.3.

## What to build

A manual Discovery is split into its Claims, each with a Risk level. The user sees each Claim with its Risk badge; High-risk Claims carry a prominent "consult a health professional" warning, and every Claim screen states that the app is not medical advice. A Discovery that makes no checkable claim simply has none, with an explanation.

## Acceptance criteria

- [x] The Claims step runs `extract_claims` on the Capture text only (not the Note) and stores 0 to 5 Claims with their Risk levels and the Discovery's language.
- [x] When the model sets `risk_uncertain`, the stored level is raised by one.
- [x] A completed step with zero Claims shows "No checkable claims found…" from the UX spec.
- [x] The Discovery page lists Claims with Risk badges; a Claim screen shows the Claim, its Risk message, and the not-medical-advice footer.
- [x] High-risk Claims show the prominent panel and their badge appears on Library rows.
- [x] Risk badges use text and icon, never colour alone.
- [x] Tests: Claims stored, zero Claims, raising the level when uncertain, schema failure.

## Comments

**2026-12-04, implementation notes**

- **Claims step:** a new `claims` step kind runs `extract_claims` on the Capture text only, never the Note, in parallel with the Summary step. Its output (0 to 5 Claims and the language) is saved by Library's `saveClaims` in the transaction that completes the step. For AI-written Discoveries (URL extraction, ticket 15) the step completes without a call, since their Claims come from the extraction run. Migration 0006 gives Discoveries captured earlier a pending Claims step.
- **`risk_uncertain` raises the level by one in code** (`storedRiskLevel`): Low becomes Elevated, and Elevated or High becomes High. The task's schema does this as a transform, so the raised level is the only one ever stored.
- **Schemas:** the strict schema (10 to 300 characters per Claim, at most 5, known Risk levels and languages) is checked in the gateway. The provider gets the same shape without length limits.
- **`processing.steps` now carries step ids**, and the fake model is scripted per task, because Claims and Summary run in parallel.
- **Library rows show the strongest Risk level above Low, so Elevated as well as High.** I followed UX spec §3.5 ("the strongest Risk level among its Claims if above Low"); §5.2 says only that High is "shown on lists too". Raised with the user.
- **Claim screen** (`/claims/[id]`): the High panel at the top, the Claim in an AI panel, the Risk badge (with "Low risk" shown here only), the Elevated message, the Discovery's text, a placeholder for the Evaluation (ticket 12), and the not-medical-advice footer. The disclosure page now carries the full §5.3 notice instead of a shortened one.
- **Badges** use words and an icon (circle, triangle or octagon); colour is never the only signal. A `--warning` colour was added for Elevated, with light and dark values.
- **Worker:** up to 4 steps run at once (`localConcurrency: 4`), since each step mostly waits on the model. Checked on PGlite: 10 steps for 5 Discoveries finished within 5 s.
- **Development stand-in:** `fake:echo` returns the first sentence as a Claim, High if it mentions "medication" and Elevated if it mentions "supplement", so every state can be seen without a key.
- **Verified end to end** on the production build with `fake:echo` and curl: Claims listed on the Discovery page with High and Elevated badges, both badges on Library rows, the Claim screen with the High panel, "You wrote", the Elevated message and the footer, "No checkable claims found…" for a one-word Discovery, the full notice on the disclosure page, and logs without content. Not verified in a real browser or against a real model.
