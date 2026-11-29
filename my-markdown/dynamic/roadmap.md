# N100M Business Builder: Roadmap

Practical and current, not a wish list. What exists is in `product-state.md`; why decisions were made is in `decision-log.md`. Requirements live in the specification and are not repeated here.

## Next milestone
**Task 015: S10 start choice.** Let the user say "starting from zero" or "existing business" (spec S10, journeys J1 and J2) and store it as a field on the stored `business-profile` item. The Task 014 sync already preserves fields it does not own, so the choice survives answer changes. Small, no new dependency, no spec change. Verify with unit tests for the field and its survival across a sync, a view test, and the owner's local checks.

## After that, in order
1. **Profile editing (S13 "viewable and editable").** The stored item now exists, so an edit screen is possible. Needs one decision first: edits to derived answers versus the workbook (see open decisions).
2. **S12 Discovery result and the Dashboard "Recommended next" card.** BLOCKED: needs the recommended-path definition and result rules from the source materials (spec 1.3). Ask the owner for them before starting.
3. **Stricter storage input rules** (reject items with no slug, unknown type or status at the adapter or in a validating layer), because imports carry outside data.
4. **Currency setting** (spec 11.4), small and independent.
5. **D14 mobile access** to Roadmap, My Business, Library: build the owner's chosen option once decided (a one-line change in `src/app/navigation.ts` either way).

## Blocked on supplied source materials (spec 1.3, 22)
Offers, Leads, Money Models, Scaling Roadmap, My Business views and the Knowledge Library cannot be built meaningfully without the framework content. Bundling permission for that content is also unresolved. Do not invent curriculum.

## Open decisions for the owner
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
