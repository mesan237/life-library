# Life Library

A personal knowledge and lifestyle improvement system: people capture what they learn, check how well it holds up, and gradually turn chosen recommendations into practices.

## Language

### Knowledge

**Capture**:
Saving something worth keeping, either by writing it manually or by submitting a URL; also the stored record of exactly what the user entered (text or URL, optional Note, optional pasted transcript). A Capture is never modified. A manual Capture yields one Discovery; a URL Capture yields a Source and the Discoveries extracted from it.
_Avoid_: Import, add, save

**Source**:
Where a Discovery came from: a web page, video, PDF, book, podcast, or person. A Discovery has at most one Source; one Source can yield many Discoveries.
_Avoid_: Link, URL, origin, reference

**Discovery**:
A single idea worth keeping, captured by the user or proposed by AI from a Source. It is the unit that is filed, searched, evaluated, and eventually adopted.
_Avoid_: Entry, item, tip, insight

**Claim**:
One checkable assertion contained in a Discovery, such as "magnesium glycinate shortens time to fall asleep". A Discovery has zero or more Claims; one that makes no checkable claim, such as a pure opinion, has none.
_Avoid_: Statement, fact, assertion

**Summary**:
A short, plain-language explanation of a Discovery written by AI: what it says and why it might matter.
_Avoid_: Abstract, description, overview

**Note**:
The user's own commentary on a Discovery. It is always kept apart from AI-written text.
_Avoid_: Comment, annotation, memo

**Category**:
The single subject area a Discovery belongs to, such as Sleep or Nutrition, chosen from the user's own list.
_Avoid_: Topic, folder, section, area

**Tag**:
A free-form label attached to a Discovery. A Discovery can have any number of Tags.
_Avoid_: Label, keyword

### Verification

**Evaluation**:
An assessment of one Claim against the Evidence found for it, ending in a Verdict. A Claim can accumulate several Evaluations over time.
_Avoid_: Verification, fact-check, rating, score

**Evidence**:
A real document retrieved from an external source (a study, review, or article) and used in an Evaluation. Evidence is never produced by the AI itself.
_Avoid_: Citation, proof, research

**Verdict**:
The conclusion of an Evaluation. It is one of: Well supported, Some support, Mixed, Not supported, or Insufficient evidence.
_Avoid_: Score, rating, confidence, truth value

**Risk level**:
How much harm acting on a Claim could cause: Low, Elevated, or High.
_Avoid_: Safety score, danger, severity

### Practice (M2)

**Practice**:
Something the user does in their life, possibly derived from a Discovery. Every Practice is either a Habit or an Action.
_Avoid_: Recommendation, task, goal

**Habit**:
A Practice that repeats on a schedule, such as "magnesium every evening".
_Avoid_: Recurring task, ritual

**Action**:
A Practice done once, such as "buy blackout curtains".
_Avoid_: One-time task, to-do, step

**Routine**:
An ordered group of Habits done together, such as an evening wind-down.
_Avoid_: Stack, sequence, program

**Adoption Queue**:
The Practices the user is considering but has not yet adopted.
_Avoid_: Backlog, wishlist, inbox

**Adoption**:
The user's explicit decision to take on a Practice, which moves it out of the Adoption Queue. Nothing is ever adopted automatically.
_Avoid_: Activation, enrollment

**Experiment**:
A time-boxed trial of an adopted Habit, 21 days by default, that ends with a review: integrate, adjust, or drop. A Habit in an Experiment counts as newly introduced.
_Avoid_: Trial, test, challenge

**Established**:
The state of a Habit that has been integrated after an Experiment. Established Habits never count as newly introduced.
_Avoid_: Mastered, completed, permanent

**Completion**:
A record that a Habit was done on a given day, or that an Action was done.
_Avoid_: Check-in, log, tick

### Asking and finding (M3)

**Search by meaning**:
Finding Discoveries whose meaning is close to the words searched for, even when they share no words, in French or English. It works alongside word search, in the same search box.
_Avoid_: Semantic search (in the interface), smart search, AI search

**Related Discoveries**:
Up to five of the user's own Discoveries whose meaning is closest to the one being read.
_Avoid_: Similar items, recommendations, see also

**Ask My Library**:
Asking a question in plain words and getting an Answer written from the user's own Discoveries only.
_Avoid_: Chat, assistant, conversation

**Answer**:
What Ask My Library writes in reply to a question: written by AI from the user's own Discoveries, citing the ones it used. It is never outside knowledge and never advice.
_Avoid_: Response, reply, result, recommendation
