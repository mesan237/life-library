# 07: Sources for manual Discoveries

Status: ready-for-agent
Blocked by: 04

Spec: [M1 spec](../spec.md) stories 14, 15, 66, 67; P20; [UX spec](../../../UX_SPEC.md) §3.3, §3.8.

## What to build

When capturing text, a user can attach an optional Source (a person, a book, a URL or something else), either by picking one they named before or by creating one. Each Source has a page listing its Discoveries, and a Sources list is reachable from the Library.

## Acceptance criteria

- [x] The Capture screen's Source field searches the user's Sources as they type, or creates a new one with a kind (person, book, URL, other).
- [x] A Discovery has at most one Source; one Source can have many Discoveries.
- [x] The Source page shows name, kind, URL if any, and its Discoveries; name and details are editable.
- [x] "Add a Discovery by hand" on a Source opens Capture with the Source pre-filled.
- [x] The Sources list shows name, kind and number of Discoveries, most recently used first.
- [x] The Discovery page links to its Source.
- [x] Tests cover reuse of a Source and isolation between users.

## Comments

**2026-12-04, implementation notes**

- **Search as you type without JavaScript:** the Capture screen's Source field is a text input with a native `<datalist>` of the user's 200 most recently used Sources, which the browser filters while typing. A name that matches one of the user's Sources, ignoring case, reuses it (the most recently used one if several share the name); any other name creates a Source with the chosen kind. Kind and web address only apply to a new Source.
- **Names are not unique.** Two Sources can share a name, for example after a rename, or later two articles with the same title (ticket 15). That is why there is no unique constraint, unlike Categories.
- **A URL Source needs a web address**, enforced by a database check too. If its name is left empty, the address becomes the name. Any kind may carry an address. Only `http`/`https` addresses are accepted, so a stored address is always safe to link to. A bare `www.` address gets `https://` in front.
- **"Most recently used"** is the date of the Source's newest Discovery, or the Source's creation date if it has none, computed by the query rather than stored.
- **The Source page lists its Discoveries newest first, 30 at a time**, like the Library. The UX spec's "extraction order" matters only for URL Sources; ticket 15 can change the order when extraction exists.
- **Deleting a Discovery keeps its Source**, which then shows 0 Discoveries. Sources can't be deleted in M1 (not asked for).
- **Left for ticket 15:** the normalised URL and its per-user uniqueness (P18). A URL Source created by hand here doesn't take part in duplicate detection yet.
- **Verified end to end** on the production build with curl: creating a Source at capture, reusing it by name in another letter case, the datalist, a URL Source without an address refused, the Sources list (kind, count), the Source page, "Add a Discovery by hand" pre-filling the Source, editing the name and address, an unsafe address refused, Library rows showing the Source, and a second user getting 404 on, or unable to attach, the first user's Source. Not verified in a real browser.
