# N100M Business Builder: Roadmap

Practical and current, not a wish list. What exists is in `product-state.md`; why decisions were made is in `decision-log.md`. Requirements live in the specification and are not repeated here.

## NEXT ACTION: build the framework content from the three books (D-26); restyle deferred

On 2026-11-30 the owner said the three books (Offers, Leads, Money Models) plus the scaling framework are the reason the app exists, and that they are to be worked part by part, one book and screen at a time (D-26). The owner has supplied the three PDFs; condensed notes are in `my-markdown/static/source-notes/` (D-27). **The next session starts with the first part of the first book**, using the working method in D-26: read the part and the notes, list what a user does with it, check what the workbook engine can express (a computed or calculated field is probably needed for Money Models and perhaps Offers; the engine's field types have not been re-checked since Task 018), and bring the owner a short design to approve before building. Confirm the order first; the owner's list was Offers, then Leads, then Money Models, then the scaling framework.

Owner decisions of 2026-11-30 that still stand:


The owner answered the three open questions and added a fourth topic. The fifth More item was built in Task 018 and the owner confirmed it works (D-21). The restyle first pass was judged not to be the wanted look, and **the owner has deferred all restyling until after Offers, Leads and Models are dealt with: do not restyle until told** (D-24). Offers, Leads and Models need the owner's framework content (see "Blocked on supplied source materials" below); do not invent it. Which piece of work comes next is the owner's call.

**1. Styling: DEFERRED by the owner until after Offers, Leads and Models (D-24).** First pass built in Task 018 and rejected as still generic; a structural redesign has been proposed but not agreed. Original note: The owner finds the app looks like a generic AI product and says changing the palette colours does not fix that. Do not just recolour it, and do not start a restyle on your own. Open a conversation about what feels generic (layout, typography, shapes and density, imagery, tone of the copy, motion, personality) and agree a direction with the owner before touching CSS. Look at the real screens first and ask what the owner wants it to feel like. The eight palette colours (D-12) remain the brand constraint; the problem is everything around them. Record the agreed direction as a decision (D-24 will be updated from Open).

**2. Fifth bottom-bar item "More": DONE in Task 018, owner confirmed it works.** Original note: Add More as a fifth item in the mobile bottom bar. It holds Scaling Roadmap, My Business, Knowledge Library and Settings. Remove the interim top-bar More button so there are not two (the owner confirmed this). Mostly a change in `src/app/navigation.ts` (see its comment on the current four-item bar and `MORE_MENU`), plus the sheet and its tests. Do it after, or together with, the styling direction, because the bar is part of the look. See D-21.

**3. Profile editing (S13), split by kind of field. Available whenever the owner chooses it.** Answer-based fields (those derived from the Business Self-Assessment) are edited on the profile but written back to the workbook answers, so the answers stay the single truth. Fields that are not derived from answers (for example `start_choice`, notes) are edited directly on the stored profile item. The sync that rebuilds the stored item must keep preserving the direct fields (as it does for `start_choice`). Because restyling is deferred, the edit screen would be styled twice; the owner decides whether to wait. See D-22.

**4. S12 Discovery result and "Recommended next": ON HOLD, discuss file upload first.** Do not build, and do not invent the path or result rules. When the owner is ready, the first conversation is how files would be uploaded and how they are used (including the bundling-permission question in spec 1.3 and 22). Only after that agreement are the path and result rules defined from the owner's material. Until then Dashboard "Recommended next" stays as it is. See D-23.

## Done recently
- Task 019, source notes (documentation only, no code): three condensed notes of the owner's books and a README in `my-markdown/static/source-notes/` (D-27). Selective coverage; see the README.
- Task 018, fifth More item and first restyle (D-21, D-24, D-25), commit `026e062`: five-item bottom bar (owner confirmed it works), journey strip, panel Dashboard, hairline styling, motion (owner judged the look not what was wanted; restyle deferred). Owner-run checks passed (741 tests).
- Task 017, Currency setting (spec 11.4, D9): stored `currency` setting, Settings control, display helper (D-20). Owner-run checks passed (731 tests).
- Task 016, stricter storage input rules: the adapter rejects items with no slug, unknown type or unknown status (D-19). Owner-run checks passed (709 tests, commit `8251a9b`).
- Task 015, S10 start choice (spec S10, J1, J2): stored as `fields.start_choice` on the stored profile item; see `product-state.md` and D-18. The choice is not yet used by anything.

## Next milestone
The first part of the first source book as a real screen (D-26), starting with Offers unless the owner changes the order. Profile editing (S13, D-22) can go first if the owner prefers. Restyling comes after Offers, Leads and Models. S12 is on hold until the file-upload discussion.

## After that, in order
1. **Offers, Leads and Money Models, then the scaling framework** (owner's order, D-26), part by part; profile editing may go first if the owner prefers. Then the restyle (D-24).
2. **File upload discussion, then S12 and "Recommended next".** On hold by the owner (D-23). The rules are where `start_choice` will first be used.
3. ~~Currency setting~~: done in Task 017.
4. The technical-debt items below can be done any time without the owner.

## Source materials (spec 1.3, 22)
The owner has supplied the PDFs for Offers, Leads and Money Models and has them locally; they are not in the repository (D-27). Still not supplied: the scaling framework, and anything for the My Business views and the Knowledge Library. Bundling permission for book-derived content is unresolved, so write framework content in our own words and do not copy book text. Do not invent curriculum for anything not supplied.

## Open decisions for the owner
- Wording of the S10 choices and their descriptions (Task 015, D-18).
- ~~D14 mobile access~~: decided 2026-11-30, fifth bottom-bar item More (D-21).
- The visual direction (D-24): deferred until after Offers, Leads and Models; the first pass was rejected and no new direction is agreed.
- Whether book-derived content may be bundled in the distributed app (spec 1.3 and 22), and what the owner will supply for the scaling framework.
- Confirm the build order: Offers, Leads, Money Models, scaling framework (D-26).
- How files are uploaded and used, including bundling permission (D-23): open, to be discussed before S12.
- Backup reminder threshold (7 days) and wording (spec 22 item 6).
- Whether restore should offer skip / overwrite / keep both like import does (today restore is additive upsert with a safety copy).
- Import decisions listed under "Known defects and limitations" in `product-state.md`, and whether to fold the Task 012 and 013 behaviours into a specification v1.2.
- Whether to reserve or auto-suffix the `business-profile` slug.
- Clean-up of the orphaned demo workbook response.

## Technical debt worth scheduling
- Item type and status lists live in three files (`domain/itemValidation.ts`, `backup/backup.ts`, `import/markdownImport.ts`); folding backup and import onto the domain module is a small, safe clean-up.
- Tests for React hooks and routed screens (needs a DOM test setup; none exists).
- Real-IndexedDB and on-device verification of storage, backup, export and import.
- A committed Gradle wrapper and a generated-versus-hand-written Android project check on the first clean local build.
