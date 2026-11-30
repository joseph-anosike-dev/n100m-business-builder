# N100M Business Builder: Roadmap

Practical and current, not a wish list. What exists is in `product-state.md`; why decisions were made is in `decision-log.md`. Requirements live in the specification and are not repeated here.

## NEXT ACTION: owner decisions of 2026-11-30 (items 1 and 2 built in Task 018; item 3 is next)

The owner answered the three open questions and added a fourth topic. Items 1 and 2 were done in Task 018 (direction agreed and applied to the shell and Dashboard, D-24; fifth More item, D-21). **Before item 3, ask the owner to look at the new look on a phone and a desktop and say what to change; it has not been seen yet.** Then do the rest in this order.

**1. Styling discussion: DONE in Task 018 (direction in D-24; first pass applied; owner review pending).** Original note: The owner finds the app looks like a generic AI product and says changing the palette colours does not fix that. Do not just recolour it, and do not start a restyle on your own. Open a conversation about what feels generic (layout, typography, shapes and density, imagery, tone of the copy, motion, personality) and agree a direction with the owner before touching CSS. Look at the real screens first and ask what the owner wants it to feel like. The eight palette colours (D-12) remain the brand constraint; the problem is everything around them. Record the agreed direction as a decision (D-24 will be updated from Open).

**2. Fifth bottom-bar item "More": DONE in Task 018.** Original note: Add More as a fifth item in the mobile bottom bar. It holds Scaling Roadmap, My Business, Knowledge Library and Settings. Remove the interim top-bar More button so there are not two (the owner confirmed this). Mostly a change in `src/app/navigation.ts` (see its comment on the current four-item bar and `MORE_MENU`), plus the sheet and its tests. Do it after, or together with, the styling direction, because the bar is part of the look. See D-21.

**3. Profile editing (S13), split by kind of field.** Answer-based fields (those derived from the Business Self-Assessment) are edited on the profile but written back to the workbook answers, so the answers stay the single truth. Fields that are not derived from answers (for example `start_choice`, notes) are edited directly on the stored profile item. The sync that rebuilds the stored item must keep preserving the direct fields (as it does for `start_choice`). Build after the styling direction so the edit screen is not designed twice. See D-22.

**4. S12 Discovery result and "Recommended next": ON HOLD, discuss file upload first.** Do not build, and do not invent the path or result rules. When the owner is ready, the first conversation is how files would be uploaded and how they are used (including the bundling-permission question in spec 1.3 and 22). Only after that agreement are the path and result rules defined from the owner's material. Until then Dashboard "Recommended next" stays as it is. See D-23.

## Done recently
- Task 018, fifth More item and first restyle (D-21, D-24, D-25): five-item bottom bar, journey strip, panel Dashboard, hairline styling, motion. Sandbox checks passed (741 tests); not seen in a browser or on a phone.
- Task 017, Currency setting (spec 11.4, D9): stored `currency` setting, Settings control, display helper (D-20). Owner-run checks passed (731 tests).
- Task 016, stricter storage input rules: the adapter rejects items with no slug, unknown type or unknown status (D-19). Owner-run checks passed (709 tests, commit `8251a9b`).
- Task 015, S10 start choice (spec S10, J1, J2): stored as `fields.start_choice` on the stored profile item; see `product-state.md` and D-18. The choice is not yet used by anything.

## Next milestone
Owner review of the Task 018 look (apply the changes asked for, including restyling the remaining screens: workbook, profile, Settings), then profile editing (S13, D-22). S12 is on hold until the file-upload discussion.

## After that, in order
1. **Styling direction**, then the fifth More item, then profile editing (the NEXT ACTION above, in that order).
2. **File upload discussion, then S12 and "Recommended next".** On hold by the owner (D-23). The rules are where `start_choice` will first be used.
3. ~~Currency setting~~: done in Task 017.
4. The technical-debt items below can be done any time without the owner.

## Blocked on supplied source materials (spec 1.3, 22)
Offers, Leads, Money Models, Scaling Roadmap, My Business views and the Knowledge Library cannot be built meaningfully without the framework content. Bundling permission for that content is also unresolved. Do not invent curriculum.

## Open decisions for the owner
- Wording of the S10 choices and their descriptions (Task 015, D-18).
- ~~D14 mobile access~~: decided 2026-11-30, fifth bottom-bar item More (D-21).
- The visual direction (D-24): agreed in principle, first pass built; needs the owner's review of the real screens.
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
