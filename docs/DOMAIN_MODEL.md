# Domain Model

How Life Library's concepts relate, how they change over time, and which rules must always hold. Term definitions live in [GLOSSARY.md](../GLOSSARY.md); this document does not repeat them. It is technology-agnostic: the database design is derived from it, not the other way round.

Status: **draft**. Items marked *(assumption)* are proposals that have not been confirmed.

## Ownership

Every record belongs to exactly one user. No user can read or reach another user's records ([ADR 0002](adr/0002-hosted-multi-user-service.md)). Duplicate detection, search, quotas, and limits all apply within one user's data.

## Relationships

```
User
 ├── Category        (user's own list; seeded with defaults; includes "Uncategorized")
 ├── Tag
 ├── Source          (URL, book, person, other; reusable)
 ├── Capture         (verbatim user input; never modified)
 │    ├── 0..1 Source      (URL Captures)
 │    └── 0..* extraction runs   (URL Captures; first run, "find more", "re-extract")
 └── Discovery ───────── 0..1 Source
      ├── 1 Capture      (the Capture it came from)
      ├── exactly 1 Category
      ├── 0..* Tags
      ├── 0..1 Summary   (AI)
      ├── 0..* Notes     (user)
      └── 0..* Claims
           ├── Risk level
           └── 0..* Evaluations      (history; newest shown by default)
                ├── Verdict
                └── 0..* Evidence    (retrieved during this Evaluation)

M2:
User
 ├── Practice ────────── 0..1 Discovery   (where it came from)
 │    ├── kind: Habit | Action
 │    ├── 0..* Completions
 │    └── (Habit) 0..* Experiments        (re-adoption after "adjust" starts a new one)
 └── Routine ─────────── ordered 1..* Habits
```

A Discovery can have zero Claims: while it waits to be processed, when processing failed or was skipped, and when it was processed successfully but makes no checkable claim, such as a pure opinion. In that last case it has no Evaluation; the AI never invents a Claim (confirmed 2026-12-04).

## Lifecycles

### Discovery: two independent statuses (P16)

```
Processing:  pending ──► running ──► completed
                              ├────► failed    ──(retry)──► pending
                              └────► skipped   (AI off, quota reached, content not retrievable)

Review:      unreviewed ──► kept
                       └──► archived ◄──► kept
```

Neither status affects the other. Deletion is a separate, explicit user action, not a state.

### Extraction run (URL Captures)

An extraction run has the same statuses as a processing step: pending, running, completed, failed, or skipped (with a reason such as "content not retrievable"). Each Discovery it produces then has its own processing status. Deleting a Discovery never deletes its Capture or Source.

### Evaluation

An Evaluation is created when processing finishes or when the user asks for a fresh one. Once it ends with a Verdict it is never changed. A failed Evaluation is recorded as failed, with no Verdict, and does not hide earlier Evaluations.

### Experiment (M2)

```
Adoption ──► active (21 days by default, 7–60) ──► review due ──► integrated → Habit is Established
                                                               ├─► adjusted   → new Experiment
                                                               └─► dropped    → Habit is inactive
                                                                                (can go back into the Adoption Queue)
```

An Experiment becomes *review due* on its last day, in the user's time zone, and counts toward the limit until it is reviewed (P37).

### Action (M2)

```
Adoption Queue ──(Adoption)──► open ──► done
```

## Invariants

1. **What the user entered is never changed.** Their original text, the URL they submitted, and their Notes are never overwritten by AI output. The Capture record holds this input verbatim and is never modified.
2. **An AI failure never loses saved data.** A Discovery exists, and stays, from the moment it is captured, whatever happens to processing.
3. **Evidence is retrieved, never generated.** An Evaluation references only Evidence retrieved during that Evaluation ([ADR 0001](adr/0001-evaluations-cite-only-retrieved-evidence.md)).
4. **Evaluations are append-only.** Re-evaluating adds an Evaluation; it never edits or replaces one.
5. **AI does not create Categories.** It can only choose from the user's list.
6. **Nothing is adopted automatically.** Adoption always requires an explicit user decision.
7. **There are at most N active Experiments per user** (N defaults to 3; the user can set 1 to 10, P39). An Experiment that is *review due* still counts. Established Habits and Actions never count.
8. **Adoption is gated by risk level** (P12). An *Elevated* Claim requires acknowledgment before Adoption; a *High* Claim cannot be adopted.
9. **Extraction is capped per Source**: about 10 Discoveries per extraction run (P19).

10. **A Practice's Risk level is the highest** among the Claims of the Discovery it came from (P27) and the AI check of its own wording (P41). Until that check has run, Adoption is treated as Elevated.
11. **Adopting against the evidence is allowed, with a warning.** A Practice whose Claims are *Not supported* can be adopted after an explicit warning; *High* risk stays blocked (P28).
12. **Deleting a Discovery never deletes Practices.** Practices derived from it keep their history and only lose the link to it (P29).
13. **Account deletion has a 14-day grace period.** The user is offered a data export first and can cancel during the grace period; after it, all their data is permanently deleted (P30).
14. **A Completion belongs to one local date** in the user's time zone, at most one per Habit per date (P36).

## Open domain questions

None at present.
