# N100M Business Builder: Product State

The actual current condition of the project. Planned work is in `roadmap.md`, reasons for decisions in `decision-log.md`, per-task detail in `task-history.md` (archive). Where this file and the code disagree, the code wins; fix this file.

**Position:** after Task 014 (stored Business Profile item), plus the ASDOS documentation migration. Master Product Specification v0.3.1 (`../static/master-specification.md`).

## Evidence levels used below
- **Implemented:** the code exists.
- **Tested:** automated tests exist and passed on a real toolchain (`npm test`).
- **Owner-verified:** the owner ran typecheck, tests and build locally, and/or tried it on a phone.
- **Deployed:** a green GitHub Actions debug APK for that code. Nothing is "deployed" beyond debug APKs; there is no release build or store listing.

## Latest verification
- **Owner machine, Task 013 (commit `6ff5828`):** `npm run typecheck` clean, `npm test` 30 files and 629 tests passed (Vitest 4.1.12), `npm run build` succeeded (Vite 7.3.8). Owner-reported phone test of Markdown export, import and re-import: good.
- **Task 014 and this documentation migration:** NOT reported to the session as run locally. Task 014 was run only in a stand-in runner (28 files, 573 tests, all passing except one path artefact of the runner); 14 new tests are expected to bring the real total to 31 files and 643 tests. Record the real result here after the owner runs the checks.
- **GitHub Actions "Android debug APK":** last confirmed green long ago; not confirmed for Tasks 009 to 014.

## What exists
| Area | State | Evidence |
|---|---|---|
| App shell, hash router, responsive navigation (bottom bar of four, More sheet, tablet rail, desktop sidebar) | Implemented | Tested (navigation config, back rules); layouts checked in a headless browser; earlier APK tried on a phone |
| Design tokens, brand palette only, light/dark/system theme | Implemented | Contrast checked in a browser; theme persists in IndexedDB |
| Storage layer: `StorageAdapter` over IndexedDB (items, attachments, settings, atomic batch, `exportAll`, `importAll`) | Implemented | Tested against fake-indexeddb only, never real IndexedDB or the Android WebView |
| Workbook engine (six field types, validation, autosave, data-safety rules, definition-change safety) | Implemented | Tested; owner-verified through Task 013 runs |
| Business Self-Assessment workbook (`/discovery/business-self-assessment`) | Implemented | Tested |
| Dashboard Discovery card (Start / Continue / Review) | Implemented | Tested (pure logic and views) |
| Business Profile screen (`/discovery/profile`), read-only, derived from the answers | Implemented | Tested (logic, views); not seen on a phone |
| Stored `business-profile` item kept in sync with saved answers (Task 014) | Implemented | Tested only in the stand-in runner; hook wiring untested; not owner-verified |
| Backup and restore (ZIP, settings card, safety copy before restore, 7-day reminder card, storage status card) | Implemented | Tested; owner-verified through Task 013 runs; phone behaviour of the share sheet and file picker not individually confirmed |
| Markdown export (Obsidian-compatible ZIP, `Business-Profile/`, `Workbooks/`, `Notes/`, `_attachments/`, generated summaries) | Implemented | Tested; owner phone test good |
| Markdown import (ZIP of notes or an export; skip / overwrite / keep both; safety copy; deflate ZIPs; stable ids; report) | Implemented | Tested; owner phone test good |
| Android: Capacitor 7 project, GitHub Actions debug APK, back-button handling | Implemented | APK from early tasks tried on a phone; later builds not confirmed |
| Offers, Leads, Models, Roadmap, My Business, Library | Placeholder screens only | n/a |
| Dashboard "Recommended next" and "Continue where you left off" | Static placeholders | n/a |
| Currency setting, AI, S10 start choice, S12 Discovery result, profile editing | Not built | n/a |

## Test suite
Vitest, `src/**/*.test.ts`, node environment (no DOM; views are rendered to static markup). Last owner-run total: 30 files, 629 tests. Not covered: React hooks and routed screens, the router, theme settings, DOM parts of `androidBack.ts`, real IndexedDB, any Android device behaviour.

## Known defects and limitations
- **Storage input is not validated deeply.** `importAll` and `putItem` check structure only; a missing `slug`, unknown `type` or `status` is accepted (an item without a slug escapes the unique-slug index). The Markdown import validates items itself; the adapter does not. Open decision on where the rule belongs.
- **Device behaviour is unconfirmed** for: system-bar icon styles, safe-area handling on old WebViews, Android back from the profile, the file picker and share sheet in the WebView, compressed-ZIP unpacking (`DecompressionStream`, needs Chrome/WebView 80+).
- **Android project was hand-written**, not generated; no Gradle wrapper is committed (local builds need Gradle 8.11.1 or `gradle wrapper --gradle-version 8.11.1` once in `android/`). App id `com.n100m.businessbuilder` and the launcher icon are placeholders. CI debug keys are generated per run, so successive CI APKs may not install over each other (uninstall first).
- **Large data:** the whole archive and every unpacked file are held in memory for backup, export and import; large attachments and ZIPs and storage quota in the WebView are untested.
- **Routes are flat**, so "up one level" has no effect yet.
- **Business Profile slug:** the stored profile item owns the slug `business-profile`. An imported plain note with that file name makes the profile sync fail quietly until the name is freed.
- **Import decisions awaiting confirmation:** plain notes get status `complete`; "keep both" changes the slug and id but not the title; a vault's folders are flattened into `Notes/` (original path kept in `fields.source_path`); an attachment with the same owner, name and size but different bytes is added as a second file; tags and canvas files are not imported as such; wikilinks in plain notes stay text and are not converted to `links`.
- **Safety copy after an import** appears on the Backup card only after reopening Settings; restoring it later keeps items an import added (same rule as any restore).
- **Orphaned demo data:** a saved response of the retired demo workbook (`workbook-response:business-self-check`) may exist on old devices and is left untouched.
- Error messages are English only; a `StorageError.cause` is the raw IndexedDB error and must not be shown to users unchecked.
- Visual colour review was done in a desktop browser only.

## Immediate next steps
1. Owner: run the local checks for Task 014 and for this migration (commands are in the handover brief), commit, push, confirm the debug APK workflow is green, then update "Latest verification" above.
2. Then Task 015 as described in `roadmap.md`.
