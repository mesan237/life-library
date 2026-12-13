# UX Spec (M1)

The screens of M1, how the user moves between them, the states each one shows, and the wording for errors, Verdicts and risk. It is written for whoever builds the SvelteKit pages and components.

Vocabulary follows [GLOSSARY.md](../GLOSSARY.md); the interface uses the same terms. This document refines the [M1 spec](tickets/m1-knowledge-foundation/spec.md) and the [AI spec](AI_SPEC.md) and does not override them or [PRODUCT.md](PRODUCT.md). Decisions it adds are listed at the end.

Status: **accepted** by the user on 2026-12-04. Wording marked for Product HQ review may still change.

## 1. Principles

1. **Capture first.** Capture is reachable in one tap from every signed-in screen and works offline (P14).
2. **AI never blocks.** Every Discovery is usable whatever its processing status. A processing problem is shown where it happened, with one action that fixes it.
3. **AI text and user text never look alike** (P24). AI-written text (Discovery text from extraction, Summaries, explanations) sits in a tinted panel marked "AI" with a small icon. The user's own text (Capture text, Notes) is plain, marked "You wrote". This holds on every screen, including search results.
4. **Labels, not scores** (P22). Verdicts and Risk levels are shown as words with an icon; colour is never the only signal.
5. **Light pages.** Mobile first (360 px wide upwards), no web fonts, system font stack, no images other than icons, server-rendered pages with progressive enhancement. First load within about 200 KB of compressed JavaScript (P14).
6. **English interface** (P7). User content and AI text may be French.

## 2. Navigation

A bottom bar on mobile, a left rail from 768 px:

| Item | Goes to |
|---|---|
| **Library** | Library screen (default after sign-in) |
| **Capture** | Capture screen; visually the primary button |
| **Today** (M2) | Today screen (§7.1) |
| **Search** | Search screen |
| **Settings** | Settings screen |

Sources and Categories are reached from the Library (a "Sources" and a "Categories" link at the top) and from any Discovery.

A thin banner under the header appears when the device is offline ("You're offline. Captures are saved on this device and sent later.") and when queued captures exist ("2 captures waiting to be sent" → opens the queue).

## 3. Screens

### 3.1 Sign-up

Fields: invitation code, email, password (minimum 10 characters), or "Continue with Google" (which asks for the code first).

Before the account is created, a **disclosure panel** (story 7), not a link:

> Life Library uses AI to process what you capture. Your Discoveries are sent to **Anthropic** (AI) and search queries based on your Claims are sent to **OpenAlex, Europe PMC and PubMed**. They don't train models on your data. You can turn AI off at any time in Settings; everything else keeps working. [Full list of services we use]

A checkbox "I understand" is required. The full list page names Fly.io, Resend and Google sign-in too.

| State | Message |
|---|---|
| No code / invalid code | "Life Library is in a private beta, open by invitation only. Check your code or ask the person who invited you." |
| Code already used | "This invitation has already been used." |
| Email taken | "An account with this email already exists. [Sign in]" |

### 3.2 Sign-in, password reset, sign-out

Standard forms. Sessions last 30 days and renew on use (story 4). Reset sends an email with a link valid for 1 hour; the confirmation message is the same whether or not the email exists. Too many attempts: "Too many attempts. Try again in a few minutes." Sign-out is in Settings.

If the account is scheduled for deletion, sign-in leads to a page: "Your account will be deleted on 18 December 2026. [Cancel deletion] [Sign out]".

### 3.3 Capture

One text box that accepts either text or a URL. The screen adapts to what was typed:

- **Text:** shows optional fields "Source" (search-as-you-type over the user's Sources, or create one with a kind: person, book, URL, other) and "Note".
- **A single URL:** shows "Note" only. For a YouTube URL it also shows a "Transcript (optional)" field with the help text "Paste the video's transcript to get Discoveries from it. On YouTube: ⋯ › Show transcript."

Buttons: **Capture**. After capturing:

| Case | Result |
|---|---|
| Text | Goes to the new Discovery. Toast: "Captured." |
| New URL | Goes to the new Source, which shows the extraction run in progress. |
| URL already captured (P18) | Goes to the existing Source with the banner "You captured this on 3 December. [Re-extract]". No quota is used. |
| Offline | Stays on Capture, clears the box. Toast: "Saved on this device. It will be sent when you're back online." |

The Android **share target** opens this screen pre-filled with the shared URL or text, with the keyboard closed, so the user can tap Capture at once or add a Note first.

### 3.4 Capture queue

A list of captures stored on the device and not yet sent: first line of text or URL, time captured, and "Waiting" or "Sending…". Each can be deleted from the device. A capture that the server rejected (for example an expired session) shows "Couldn't send. [Sign in to send]". Sent captures disappear from the list.

### 3.5 Library

A list of Discoveries, newest first, with tabs **Unreviewed · Kept · Archived · All** (Unreviewed is the default when it is not empty; story 60).

Each row: the Discovery's first line (Capture text, or AI-written text marked with the AI icon), Category, Source name, the strongest Risk level among its Claims if above Low, and a processing indicator only when it is not *completed*. Rows load 30 at a time.

Swipe or row menu: Keep, Archive. Filters as on Search (§3.9).

Empty state: "Nothing here yet. Capture something you learned today." with a Capture button.

### 3.6 Discovery

Top to bottom:

1. **The Discovery.** For a manual Capture: the user's text under "You wrote". For a URL Discovery: the AI-written text under "AI, from [Source]".
2. **Review:** Keep / Archive buttons showing the current status; Delete in the overflow menu with a confirmation ("Delete this Discovery? Its Claims, Evaluations and Notes are deleted too. The Source stays.").
3. **Summary** (AI panel), or its step status (§4).
4. **Claims.** Each Claim shows its text, Risk level badge, and the latest Verdict with its icon. Tap to open the Claim (§3.7). If processing completed with no Claims: "No checkable claims found. This reads as an opinion or personal experience, so there is nothing to evaluate."
5. **Notes.** The user's Notes, newest first, each editable and deletable, and "Add a Note".
6. **Category and Tags.** Category as a picker from the user's list; Tags as chips with ×, plus an input. AI-suggested Tags look the same once saved: the user can remove any of them (story 46).
7. **Source** link, if any.
8. **Processing** (collapsed when everything completed): one line per step with its status and, when failed or skipped, the reason and a Retry button.

### 3.7 Claim and Evaluation

- The Claim text and Risk level with its message (§5.2).
- **Latest Evaluation:** Verdict, its one-line meaning (§5.1), the explanation (AI panel), and the Evidence list.
- **Evidence:** each piece shows title, authors (first three, then "et al."), year, venue, and a short excerpt, and opens the provider's page in a new tab. For a *Mixed* Verdict, the list is split under "Supports the claim" and "Contradicts the claim".
- **Evaluate again** button (uses quota), then **Earlier Evaluations**: a dated list (Verdict, date), each expandable.
- A footer on every Claim screen: the not-medical-advice notice (§5.3).

### 3.8 Source

Name, kind, URL (opens in a new tab), and for URL Sources the extraction status. Editable name and details (story 67).

- **Discoveries from this Source**, in extraction order.
- **Find more** (when extraction completed) and **Re-extract** (always, with a confirmation that it uses quota and keeps existing Discoveries).
- **Add a Discovery by hand** (story 23), which opens Capture with the Source pre-filled.
- If content was not retrievable: the reason (§4) and "You can still add what you learned by hand."
- The Sources list (from the Library) shows name, kind, and number of Discoveries, sorted by most recent use.

### 3.9 Search

A search box and filters: Category, Tag, Source, Verdict, review status. Filters show as removable chips; they combine with the keywords (story 71). Results use the Library row layout, with the matching words highlighted.

Empty result: "No Discoveries match. Try fewer words or remove a filter."

### 3.10 Categories

The user's list with rename, delete and add. "Uncategorized" cannot be renamed or deleted. Deleting asks: "Delete 'Sleep'? Its 12 Discoveries move to Uncategorized."

Defaults for new accounts: Sleep, Nutrition, Exercise, Mental health, Productivity, Relationships, Money, Learning, Uncategorized.

### 3.11 Settings

- **AI processing:** on/off switch. Turning it off: "New Discoveries won't be processed and nothing is sent to AI or search services. Everything you've already got stays. When you turn AI back on, earlier Discoveries are processed only if you retry them."
- **Language for AI text:** English / Français.
- **AI quota:** a bar and text, "You've used 34% of this month's AI budget. It resets on 1 January." At 80%: a notice on the Library too.
- **Export my data:** downloads one JSON file.
- **Delete my account:** first offers the export, then asks to type DELETE. Afterwards: "Your account will be deleted on [date]. Sign in before then to cancel." The user is signed out.
- **Services we use** (the disclosure page), **Sign out**.

## 4. Processing states

The Discovery-level status (P16) and each step's status use the same words:

| Status | Shown as |
|---|---|
| pending | "Waiting" (clock icon) |
| running | "Working…" (spinner); the page refreshes the status every 5 s while open, without a full reload |
| completed | nothing at Discovery level; a check in the step list |
| failed | "Couldn't finish" (warning icon) + reason + **Retry** |
| skipped | "Not processed" (dash icon) + reason + action |

Reason wording, by code ([AI spec §4](AI_SPEC.md#4-reason-codes)):

| Code | Message | Action |
|---|---|---|
| `ai_off` | "AI is turned off." | [Turn on in Settings], then Retry |
| `quota_reached` | "You've used this month's AI budget. It resets on 1 January." | Retry (available after reset) |
| `global_cap_reached` | (stays *Waiting*) "Processing is paused for everyone for a while. Your Discovery is safe." | none |
| `content_not_found` | "This page doesn't exist any more." | Add a Discovery by hand |
| `content_blocked` | "This page is behind a paywall or login, so we can't read it." | Add a Discovery by hand |
| `content_unsupported` | "We can't read this kind of link yet." For YouTube: "Paste the transcript to get Discoveries from this video." | Add a Discovery by hand / [Paste transcript] |
| `content_too_large` | "This document is too large to read." | Add a Discovery by hand |
| `content_no_text` | "This PDF has no readable text (it may be scanned)." | Add a Discovery by hand |
| `content_timeout` | "The page took too long to load." | Retry |
| `provider_error` | "The AI service didn't respond." | Retry |
| `evidence_search_error` | "The research databases didn't respond." | Retry |
| `invalid_output` | "The AI gave an answer we couldn't trust, so we didn't keep it." | Retry |
| `model_refused` | "The AI declined to process this." | none; Retry stays available |

## 5. Wording

### 5.1 Verdicts

Each Verdict has an icon, its label, and a one-line meaning shown under it:

| Verdict | Meaning shown |
|---|---|
| **Well supported** | Several good studies agree with this claim. |
| **Some support** | Some research points this way, but it is limited. |
| **Mixed** | Studies disagree. Both sides are shown below. |
| **Not supported** | The research found no effect, or the opposite. |
| **Insufficient evidence** | We found too little research to judge this claim. That doesn't mean it's false. |

Below every Verdict, in small text: "Based on [n] studies found automatically on [date]. Open them to check for yourself."

### 5.2 Risk levels

| Risk level | Badge | Message on the Claim screen |
|---|---|---|
| Low | none on lists; "Low risk" on the Claim screen | none |
| Elevated | "Elevated risk" (caution icon) | "This involves supplements, diet or demanding exercise. Talk to a health professional before you try it, especially if you take medication or have a health condition." |
| High | "High risk" (stop icon), shown on lists too | A prominent panel at the top: "**Do not act on this without a health professional.** It involves medication, fasting or treating a medical condition, which can cause serious harm." |

### 5.3 Not medical advice

Footer on Claim screens and on the disclosure page:

> Life Library is not medical advice. Verdicts summarise research found automatically and can be wrong or out of date. Talk to a health professional before changing your medication, diet, supplements or exercise.

The Risk and medical wording needs Product HQ review, and ideally review by someone with a medical or legal background (P12).

## 6. Accessibility and performance

- WCAG 2.2 AA: contrast, focus visible, every control reachable by keyboard and labelled for screen readers; status changes announced through a polite live region.
- Touch targets at least 44 × 44 px.
- Respects `prefers-reduced-motion` and `prefers-color-scheme` (light and dark).
- Lists paginate; nothing loads all of a library at once.
- Dates are shown in the device's locale and time zone.

## 7. M2: Practices

Screens for the [M2 spec](tickets/m2-practice/spec.md). The principles, accessibility and performance rules of §1 and §6 apply.

### 7.1 Today

Header: "Today", with the date in the device's format, and a switch "Today · Yesterday · 2 days ago".

1. **Reviews due** (if any): "Your Experiment with 'Magnesium every evening' has ended. [Review it]".
2. **Habits for the day**, grouped under each Routine's name in order, then "Other Habits". Each row: a large checkbox (at least 44 × 44 px) labelled with the title, and for a Habit in an Experiment a small "Day 5 of 21". Checking it records a Completion; unchecking removes it. Works as a form post before the JavaScript loads.
3. **Actions:** open Actions, each with a "Done" checkbox.
4. **"Adoption Queue (3)"** link, and "Add a Practice".

Empty states:
- No Practices at all: "Nothing here yet. Turn a Discovery into a Practice, or [add one]."
- Nothing scheduled that day: "No Habits scheduled for this day."

### 7.2 Practices

Tabs or sections: **Adoption Queue**, **In an Experiment**, **Established**, **Actions** (open, then done), **Inactive**. Each row shows the title, the kind, the Risk badge (Elevated or High, as in §5.2), and for a Habit its schedule ("Every day", "Mon, Wed, Fri"). "Add a Practice" and "Routines" links at the top.

### 7.3 Practice form (create and edit)

Fields: **Title** (required), **Kind** (Habit / Action), **Schedule** for a Habit (Every day / chosen weekdays as seven toggles), **Why** (optional, "Why do you want to do this?"), and, when it came from a Discovery, a link to it. For an adopted Practice, the title is shown read-only with "You can change the title when you review the Experiment."

### 7.4 Practice

Title, kind, state, schedule, Why, the Discovery link (or "From a deleted Discovery" when the link is gone), the Risk badge with its message (§5.2), and the evidence warning when it applies (§7.8).

- **Queued:** [Adopt] and [Edit], [Delete].
- **In an Experiment:** progress ("Day 5 of 21 · done on 4 of 5 scheduled days"), [Review now], [Change schedule], Routine picker.
- **Established:** done count over the last 30 scheduled days, [Change schedule], [Stop this Habit], Routine picker.
- **Inactive:** [Put back in the Adoption Queue], [Delete].
- **Risk check:** "Checking risk…" while it runs; when skipped or failed, "We couldn't check this Practice's risk, so adopting it asks you to confirm first." with Retry when failed.

Delete asks: "Delete this Practice? Its Experiments and Completions are deleted too."

### 7.5 Adoption

A short page or dialog, in this order:

1. **High risk:** the block message (§7.8) and no Adopt button.
2. **Limit reached** (Habits): the limit message and links to the active Experiments.
3. **Elevated risk:** the §5.2 Elevated message and a required checkbox "I understand".
4. **Not supported:** the warning (§7.8) and a required checkbox "I understand".
5. For a Habit: "Experiment length" (7 to 60 days, default 21) and the dates it covers.
6. [Adopt this Habit] / [Adopt this Action].

### 7.6 Experiment review

"How did 'Magnesium every evening' go?" Then: the dates, "done on 17 of 21 scheduled days", the user's Why, an optional note ("What did you notice?"), and three choices:

- **Keep it** (integrate): "It becomes an Established Habit and no longer counts toward your limit."
- **Adjust and try again**: shows the schedule and the title for editing and the length for the new Experiment.
- **Drop it**: "It stops appearing on Today. You can put it back in the Adoption Queue later."

### 7.7 Routines

The user's Routines in order, each with its Habits in order: rename, reorder (up and down buttons, no drag needed), delete ("Delete the Routine 'Evening'? Its Habits stay."), and "Add a Routine". A Habit is added to a Routine from the Practice screen.

### 7.8 Wording (Product HQ review, with §5.2)

| Situation | Message |
|---|---|
| High risk | "This can't be adopted in Life Library: it involves medication, fasting or treating a medical condition. Talk to a health professional." |
| Not supported | "The research found no effect for this, or the opposite. You can still try it as an Experiment." |
| Limit reached | "You already have 3 Habits in an Experiment. Review or end one first, or raise the limit in Settings." |
| Suggestions unavailable, AI off | "Suggestions need AI, which is turned off. [Turn on in Settings]" |
| Suggestions unavailable, quota | "You've used this month's AI budget. Suggestions are available again on {date}." |
| No suggestions returned | "No Practices to suggest: this Discovery doesn't contain something to act on." |
| Reminder | "2 Habits left today" (singular: "1 Habit left today") |
| Reminders on iPhone in the browser | "On iPhone, reminders work once Life Library is on your home screen (iOS 16.4 or later): Share → Add to Home Screen." |

### 7.9 On the Discovery screen

A **Practices** section after Claims: the Practices made from this Discovery (title, state), [Make this a Practice], and [Suggest Practices] with its status: "Suggesting…", the suggestions (each with title, kind, schedule, why and [Add to my queue], which opens the form pre-filled), or the reasons in §7.8. Suggestions are labelled as AI, like the Summary.

### 7.10 Settings additions

- **Time zone:** a picker, pre-set from the device.
- **Habits in an Experiment at once:** 1 to 10 (default 3).
- **Daily reminder:** off, or a time in 15-minute steps; [Turn on reminders on this device] / [Turn off on this device].

The services page adds: "Apple, Google and Mozilla push services, only if you turn on reminders. They deliver an encrypted message that contains only how many Habits are left."

## 8. M3: Ask and search

Screens for the [M3 spec](tickets/m3-ask-and-search/spec.md). The principles, accessibility and performance rules of §1 and §6 apply.

### 8.1 Search

The Search screen (§3.9) gains, above the search box:

1. **Ask your library** (§8.2).
2. The search box and filters, as in §3.9. Results merge word and meaning matches in one list (P58). Word matches keep their highlights; a Discovery found only by meaning shows a small "Close in meaning" label.

When search by meaning is off on the server, the screen looks as in M1, without the label.

### 8.2 Ask your library

- A text box, "Ask your library" (up to 500 characters), with the hint "Answers come only from your own Discoveries." and an **Ask** button. Works as a form post before the JavaScript loads.
- While it runs: "Reading your library…", refreshed every 3 s.
- **The Answer**, in an "AI" panel (as the Summary, §4): the question in bold, the Answer text with numbered citations (1, 2…) that link to the Discoveries, then "From your library:" and the cited Discoveries as rows, each with its Claims' Verdict badges and Risk badges. When a cited Claim is Elevated or High, the Not-medical-advice line (§5.3) follows. [Delete].
- **Earlier questions:** the last 20, newest first, each opening its Answer. [Delete all questions] asks "Delete all your questions and Answers?".

| Situation | Message |
|---|---|
| Nothing found | "Nothing in your library matches this question yet." |
| Not covered (the AI found nothing that answers it) | The Answer says so in its own words, with no citations |
| AI off | "Ask My Library needs AI, which is turned off. [Turn on in Settings]" |
| Quota used | "You've used this month's AI budget. Ask My Library is available again on {date}." |
| Failed | The §4 reason, with [Try again] |
| A cited Discovery was deleted | "A deleted Discovery" in its place |

### 8.3 Related Discoveries

On the Discovery screen (§3.6), after Claims: **Related Discoveries**, up to 5 rows in the Library row layout. The section is hidden when there are none (P59).

### 8.4 Settings

The AI setting's text (§3.11) adds: "Search by meaning and Related Discoveries keep working, because they run on our own server." Shown only when search by meaning is on.

## Decisions this document adds (confirmed 2026-12-04)

1. **Navigation:** four items (Library, Capture, Search, Settings); Sources and Categories reached from the Library.
2. **One Capture box** that detects text or URL, with the transcript field shown only for YouTube links.
3. **Default Categories:** Sleep, Nutrition, Exercise, Mental health, Productivity, Relationships, Money, Learning, Uncategorized.
4. **AI and user text** distinguished by an "AI" tinted panel versus "You wrote".
5. **Unreviewed is the default Library tab** when it has Discoveries in it.
6. **Status refresh by polling** every 5 s while a Discovery or Source page is open and something is running, rather than live push.
7. **Turning AI back on does not retry skipped steps automatically.** The user retries what they want, so quota is never spent by surprise.
8. **Sessions last 30 days**, renewed on use; reset links last 1 hour; passwords are at least 10 characters.
9. **Account deletion is confirmed by typing DELETE.**
10. **All wording in §4 and §5**, with the Risk and medical wording subject to Product HQ review.
11. **Deleting a Note needs no confirmation.** Only deleting a Discovery asks, because it also deletes Claims, Evaluations and Notes (story 63).
12. **Review status does not go back to Unreviewed.** A Discovery that is Kept or Archived can move between those two only.
