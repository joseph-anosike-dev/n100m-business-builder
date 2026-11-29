# N100M Business Builder: Roadmap

Practical and current, not a wish list. What exists is in `product-state.md`; why decisions were made is in `decision-log.md`. Requirements live in the specification and are not repeated here.

## Done recently
- Task 015, S10 start choice (spec S10, J1, J2): stored as `fields.start_choice` on the stored profile item; see `product-state.md` and D-18. The choice is not yet used by anything.

## Next milestone
**Task 016: stricter storage input rules** (reject items with no slug, unknown type or status at the adapter or in a validating layer), because imports carry outside data and today an item without a slug escapes the unique-slug index. This is the highest-priority unblocked item: it is data integrity, it needs no source material and it does not depend on an owner decision. Decide first where the rule belongs (adapter versus a validating layer; see `product-state.md` known defects) and keep the Markdown import's own validation working. Verify with adapter tests, import and restore tests, and the owner's local checks.

## After that, in order
1. **Profile editing (S13 "viewable and editable").** The stored item exists, so an edit screen is possible. BLOCKED on one owner decision: edits to derived answers versus the workbook (see open decisions). `start_choice` is user-owned and can be edited directly.
2. **S12 Discovery result and the Dashboard "Recommended next" card.** BLOCKED: needs the recommended-path definition and result rules from the source materials (spec 1.3). Ask the owner for them before starting. These rules are where `start_choice` will first be used.
3. **Currency setting** (spec 11.4), small and independent.
4. **D14 mobile access** to Roadmap, My Business, Library: build the owner's chosen option once decided (a one-line change in `src/app/navigation.ts` either way).

## Blocked on supplied source materials (spec 1.3, 22)
Offers, Leads, Money Models, Scaling Roadmap, My Business views and the Knowledge Library cannot be built meaningfully without the framework content. Bundling permission for that content is also unresolved. Do not invent curriculum.

## Open decisions for the owner
- Wording of the S10 choices and their descriptions (Task 015, D-18).
- D14: how mobile reaches Roadmap, My Business, Library (interim: a More button in the top bar).
- Backup reminder threshold (7 days) and wording (spec 22 item 6).
- Whether restore should offer skip / overwrite / keep both like import does (today restore is additive upsert with a safety copy).
- Import decisions listed under "Known defects and limitations" in `product-state.md`, and whether to fold the Task 012 and 013 behaviours into a specification v1.2.
- Whether to reserve or auto-suffix the `business-profile` slug.
- Clean-up of the orphaned demo workbook response.

## Technical debt worth scheduling
- Tests for React hooks and routed screens (needs a DOM test setup; none exists).
- Real-IndexedDB and on-device verification of storage, backup, export and import.
- A committed Gradle wrapper and a generated-versus-hand-written Android project check on the first clean local build.
