# 04: Ask My Library

Status: done
Blocked by: 02

Spec: [M3 spec](../spec.md) stories 10–19; "Ask My Library"; P52, P60, P61; spec decisions 3, 6, 9; [AI spec](../../../AI_SPEC.md) §3.10; [UX spec](../../../UX_SPEC.md) §8.2.

## What to build

At the top of the Search screen, the user asks a question and gets an Answer written only from their own Discoveries, citing them. Their last 20 questions are kept.

## Acceptance criteria

- [x] **`library_question` table:** the question (1–500), status, reason, retries, next attempt, Answer, cited ids as JSON, covered, prompt version and timestamps, with ownership.
- [x] **Asking:**
  - stores the question as `pending` and queues a job at the urgent priority;
  - asking a 21st deletes the oldest.
- [x] **The job:**
  - finds the 8 best Discoveries the way a search with no filters does (falling back to words);
  - when none is found, it ends with "Nothing in your library matches this question yet." and no AI call;
  - otherwise it runs `ask_library` with local ids d1…d8 (text cut to 1,500 characters, the Summary, Claims with their Risk level and latest Verdict, High ones marked);
  - it follows the M1 step rules, the quota and the sweep.
- [x] **`ask_library` task and checks** (AI_SPEC §3.10):
  - cited ids and markers come only from those sent;
  - every marker is cited;
  - an Answer that says the library covers the question cites at least one Discovery;
  - every dose in the Answer appears in a Discovery sent;
  - any failure is `invalid_output`, with no retry.
  - The development model answers from the first Discovery sent.
- [x] **Search page (UX §8.2):**
  - the Ask box, a plain form post;
  - "Reading your library…" with a refresh every 3 s;
  - the Answer in the AI panel, with numbered citations and "From your library:" rows showing Verdict and Risk badges;
  - the Not-medical-advice line when a cited Claim is Elevated or High;
  - Earlier questions;
  - Delete and Delete all;
  - "A deleted Discovery" in place of a deleted cited Discovery;
  - the AI-off, quota and failed messages.
- [x] **Export and purge** cover questions and Answers.
- [x] **Tests:**
  - nothing found makes no call;
  - what is sent, and the local ids;
  - each check;
  - AI off and quota used;
  - retry;
  - the 20-question limit;
  - deletion;
  - a cited Discovery deleted later;
  - isolation.
- [x] **Playwright:** ask a question and read the Answer with its citation; delete it.

## Comments

Implemented on `feat/m3-04-ask-my-library`.

- **Table** `library_questions`, migration `0025`. The Answer is stored with its markers renumbered `[1]`, `[2]`… in the order of `cited_ids`, which hold the stored Discovery ids.
- **AI task** `ai/tasks/ask-library.ts`:
  - Discoveries are sent with local ids d1…d8, each Claim with its Risk level (High written as HIGH) and its latest Verdict.
  - `answerIsValid` enforces the checks of AI_SPEC §3.10.
  - The development model answers from the first Discovery and cites it.
- **Retrieval `ask.ts`:**
  - `askQuestion` keeps the 20 latest in the same transaction.
  - `runQuestion` follows the M1 step rules, the quota and retries. With nothing found it ends with `NOTHING_FOUND` and no AI call.
  - Also `listQuestions`, `getQuestion`, `deleteQuestion`, `deleteAllQuestions`, `retryQuestion` (Try again), `sweepQuestions`, and `answerSources` (cited rows, with deleted ones marked).
  - Job kind `question` at the urgent priority.
- **Finding Discoveries:** `rankDiscoveries` (factored out of `searchLibrary`) merges words and meaning.
  - For questions, word search matches **any** of the words (`rankWordMatches({ anyWord })`, which joins them with "or" for `websearch_to_tsquery`). A question as a sentence almost never contains every word of a Discovery, so all-words matching would find nothing when search by meaning is off.
  - In the worker, the query embedding comes from the worker's own embedder.
- **Search page:** `AskPanel.svelte`, following UX §8.2:
  - the Ask box (a plain form post);
  - "Reading your library…" with a refresh every 3 s;
  - the Answer in the AI panel, with numbered citation links and "From your library:" rows showing Verdict and Risk badges;
  - the Not-medical-advice line when a cited Claim is Elevated or High;
  - Earlier questions;
  - Delete, Try again, and Delete all (confirmed);
  - the AI-off and quota messages.
- **Export:** `libraryQuestions`. The purge guard lists the table, and `seedLibrary` adds a question.
- **Found by the browser suite, fixed here (told to the user):**
  1. **Invitation slots.** This was the 21st e2e test, but the helper gave each repeat only 20 slots, so slot 20 reused slot 0's code. Now 40 per repeat and 400 per retry, from 1,000 codes.
  2. **The suggestions test waited over 30 s for its Claim again.** Normal steps still waited when the 4 general slots were busy with Evaluations. The reserved worker slot now takes urgent and processing jobs (`minPriority` 5), never an Evaluation.
- **Tests:** `retrieval/ask.test.ts` (13): nothing found, what is sent and the citation numbering, each check, an allowed dose and "not covered", AI off and quota, retry and Try again, limits, deletion, isolation.
- **E2E:** `e2e/ask-my-library.spec.ts` (slot 20).
