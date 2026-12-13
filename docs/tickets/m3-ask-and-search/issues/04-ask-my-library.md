# 04: Ask My Library

Status: ready-for-agent
Blocked by: 02

Spec: [M3 spec](../spec.md) stories 10–19; "Ask My Library"; P52, P60, P61; spec decisions 3, 6, 9; [AI spec](../../../AI_SPEC.md) §3.10; [UX spec](../../../UX_SPEC.md) §8.2.

## What to build

At the top of the Search screen, the user asks a question and gets an Answer written only from their own Discoveries, citing them. Their last 20 questions are kept.

## Acceptance criteria

- [ ] **`library_question` table:** the question (1–500), status, reason, retries, next attempt, Answer, cited ids as JSON, covered, prompt version and timestamps, with ownership.
- [ ] **Asking:**
  - stores the question as `pending` and queues a job at the urgent priority;
  - asking a 21st deletes the oldest.
- [ ] **The job:**
  - finds the 8 best Discoveries the way a search with no filters does (falling back to words);
  - when none is found, it ends with "Nothing in your library matches this question yet." and no AI call;
  - otherwise it runs `ask_library` with local ids d1…d8 (text cut to 1,500 characters, the Summary, Claims with their Risk level and latest Verdict, High ones marked);
  - it follows the M1 step rules, the quota and the sweep.
- [ ] **`ask_library` task and checks** (AI_SPEC §3.10):
  - cited ids and markers come only from those sent;
  - every marker is cited;
  - an Answer that says the library covers the question cites at least one Discovery;
  - every dose in the Answer appears in a Discovery sent;
  - any failure is `invalid_output`, with no retry.
  - The development model answers from the first Discovery sent.
- [ ] **Search page (UX §8.2):**
  - the Ask box, a plain form post;
  - "Reading your library…" with a refresh every 3 s;
  - the Answer in the AI panel, with numbered citations and "From your library:" rows showing Verdict and Risk badges;
  - the Not-medical-advice line when a cited Claim is Elevated or High;
  - Earlier questions;
  - Delete and Delete all;
  - "A deleted Discovery" in place of a deleted cited Discovery;
  - the AI-off, quota and failed messages.
- [ ] **Export and purge** cover questions and Answers.
- [ ] **Tests:**
  - nothing found makes no call;
  - what is sent, and the local ids;
  - each check;
  - AI off and quota used;
  - retry;
  - the 20-question limit;
  - deletion;
  - a cited Discovery deleted later;
  - isolation.
- [ ] **Playwright:** ask a question and read the Answer with its citation; delete it.
