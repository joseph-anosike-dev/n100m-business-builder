# N100M Business Builder: Product State

The actual current condition of the project. Planned work is in `roadmap.md`, reasons for decisions in `decision-log.md`, per-task detail in `task-history.md` (archive). Where this file and the code disagree, the code wins; fix this file.

**Position:** after Task 019 (source notes, documentation only) and Task 018 (fifth More item and first restyle), on top of Task 017 (currency setting), Task 016 (storage input rules), Task 015 (S10 start choice), Task 014 (stored Business Profile item) and the ASDOS documentation migration. Master Product Specification v0.3.1 (`../static/master-specification.md`).

## Evidence levels used below
- **Implemented:** the code exists.
- **Tested:** automated tests exist and passed on a real toolchain (`npm test`).
- **Owner-verified:** the owner ran typecheck, tests and build locally, and/or tried it on a phone.
- **Deployed:** a green GitHub Actions debug APK for that code. Nothing is "deployed" beyond debug APKs; there is no release build or store listing.

## Latest verification
- **Owner machine, Task 013 (commit `6ff5828`):** `npm run typecheck` clean, `npm test` 30 files and 629 tests passed (Vitest 4.1.12), `npm run build` succeeded (Vite 7.3.8). Owner-reported phone test of Markdown export, import and re-import: good.
- **Owner machine, Task 015 (S10 start choice), 2026-11-29:** `npm run typecheck` clean, `npm test` 32 files and 665 tests passed (Vitest 4.1.12), `npm run build` succeeded (Vite 7.3.8, 114 modules). This also covers Task 014 and the documentation migration, whose code was in the same tree. Earlier sandbox-only runs (a stand-in runner, a partial `tsc`, a headless-browser check of S10 at 360 and 820 px) are superseded by this. **Owner-confirmed afterwards (commit `c7cd2fa`):** the S10 start choice works on a phone, and the GitHub Actions "Android debug APK" workflow is green. Details of what was tried on the phone were not itemised, so treat anything beyond the S10 flow as still unconfirmed.
- **Task 014 and this documentation migration (superseded by the Task 015 run above):** had not been run locally when written. Task 014 was run only in a stand-in runner (28 files, 573 tests, all passing except one path artefact of the runner); 14 new tests are expected to bring the real total to 31 files and 643 tests. Record the real result here after the owner runs the checks.
- **GitHub Actions "Android debug APK":** green for the three most recent pushes, `82650d4`, `2a65e69` and `0989016` (owner-run `gh run list`, 2026-11-29). These contain the Task 016 code, so Task 016 is deployed as a debug APK build. No run was listed for `8251a9b` itself. Earlier: green for `c7cd2fa` (Task 015).

- **Owner machine, Task 016 (storage input rules), commit `8251a9b`, 2026-11-29:** `npm run typecheck` clean, `npm test` 33 files and 709 tests passed (Vitest 4.1.12; 44 more than the 665 before), `npm run build` succeeded (Vite 7.3.8, 115 modules). Pushed to `main`. Re-run on the final tree (`0989016`, 2026-11-29, after three docs-only commits): typecheck clean, 33 files and 709 tests passed, build succeeded (115 modules), working tree identical to `origin/main`.

## Task 017 verification (currency setting)
- **Owner machine, 2026-11-29:** `npm run typecheck` clean, `npm test` 36 files and 731 tests passed (Vitest 4.1.12; 22 more than the 709 before), `npm run build` succeeded (Vite 7.3.8, 119 modules). Not yet confirmed: Settings > Currency on a phone (choose a currency, close and reopen the app, check it is kept) and the GitHub Actions debug APK for this commit.

## Task 018 verification (More item and restyle)
- **Owner machine, 2026-11-30, commit `026e062`:** `npm run typecheck` clean, `npm test` 37 files and 741 tests passed (Vitest 4.1.12; 10 more than 731), `npm run build` succeeded (Vite 7.3.8, 121 modules). Pushed to `main`. The earlier sandbox run (Node 22) gave the same totals. Not confirmed: the GitHub Actions debug APK for `026e062`.
- **Owner review of the look:** the fifth More button "works fine" (owner, 2026-11-30). The restyle was rejected as still the generic card layout and nothing like TradingView; the owner deferred all restyling until after Offers, Leads and Models (D-24).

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
| Stored `business-profile` item kept in sync with saved answers (Task 014) | Implemented | Tested (owner-run suite passed); hook wiring untested; not seen on a phone |
| S10 start choice (`/discovery/start`; `fields.start_choice` on the stored profile item; Dashboard Start opens it, Continue and Review unchanged; reachable later from the Discovery page link) (Task 015) | Implemented | Logic, view and export round trip tested (owner-run suite passed); route component and hook untested (no DOM tests); owner confirmed the flow on a phone |
| Storage item rules (Task 016): `put-item` in `batch`, `putItem` and `importAll` rejects an item with no id, no non-empty text slug, an unknown type or an unknown status, before any write, with a `StorageError` that names the rule and never the data (`src/domain/itemValidation.ts`, D-19) | Implemented | Tested (owner-run suite passed, 14 domain and 30 adapter tests added); no device check needed |
| Backup and restore (ZIP, settings card, safety copy before restore, 7-day reminder card, storage status card) | Implemented | Tested; owner-verified through Task 013 runs; phone behaviour of the share sheet and file picker not individually confirmed |
| Markdown export (Obsidian-compatible ZIP, `Business-Profile/`, `Workbooks/`, `Notes/`, `_attachments/`, generated summaries) | Implemented | Tested; owner phone test good |
| Markdown import (ZIP of notes or an export; skip / overwrite / keep both; safety copy; deflate ZIPs; stable ids; report) | Implemented | Tested; owner phone test good |
| Android: Capacitor 7 project, GitHub Actions debug APK, back-button handling | Implemented | APK from early tasks tried on a phone; later builds not confirmed |
| Mobile bottom bar: Dashboard, Offers, Leads, Models and a fifth More tab that opens the sheet (Task 018, D-21); the top-bar More button is gone | Implemented | Config and `isInMoreMenu` tested; tab component and sheet wiring untested (no DOM tests); owner confirmed it works |
| First restyle pass (Task 018, D-24): Dashboard of panels with a twelve-stage journey strip (stage 1 tracked from the assessment, D-25), hairline surfaces, smaller radii, serif titles with uppercase labels, short motion; other screens inherit tokens only | Implemented, but owner judged it not the wanted look; further restyling deferred (D-24) | Strip logic and markup tested; seen by the owner, not checked in a browser by the author |
| Offers, Leads, Models, Roadmap, My Business, Library | Placeholder screens only | n/a |
| Dashboard "Recommended next" and "Continue where you left off" | Static placeholders | n/a |
| Currency setting (Task 017): `currency` setting (code, default NGN) chosen in Settings > General; `CurrencyProvider` / `useCurrency`; `formatAmount` display helper; 8 codes (NGN, USD, GBP, EUR, GHS, KES, ZAR, CAD) (`src/domain/currency.ts`, `src/settings/`) | Implemented | Tested (owner-run suite passed); provider and Settings wiring untested (no DOM tests); not seen on a phone |
| AI, S12 Discovery result, profile editing | Not built | n/a |
| Any use of the start choice (recommended path, result rules, Roadmap stage) | Not built; the choice is stored only | n/a |

## Test suite
Vitest, `src/**/*.test.ts`, node environment (no DOM; views are rendered to static markup). Last owner-run total: 36 files, 731 tests. Not covered: React hooks and routed screens, the router, theme settings, DOM parts of `androidBack.ts`, real IndexedDB, any Android device behaviour.

## Known defects and limitations
- **The restyle is a first pass that missed (D-24).** The owner found the Dashboard still a stack of generic cards and unlike TradingView, and deferred restyling until after Offers, Leads and Models. Do not restyle in the meantime. Only the shell and Dashboard were touched; other screens just pick up the new tokens. The journey strip tracks only stage 1 (D-25); the 12 stage names are not in the specification. The More tab is untested beyond configuration (the owner confirmed it works).
- **Currency setting (Task 017) has no consumer yet.** Nothing stores or shows an amount, so the setting only changes the example line in Settings. The Business Self-Assessment's start-up capital ranges are fixed naira labels (they are range buckets, not amounts, and re-labelling them in another currency would change their meaning); the Settings help text says so. Settings are not in backup or export (by design, architecture Storage), so the currency choice is not carried by a restore or an import. The list of 8 currencies is the implementer's choice, not from the specification. `formatAmount` uses the platform `Intl`; symbols (for example `GH₵`, `KES 2,500`, `R 2,500`) vary by WebView and were checked only in Node 22.
- **Storage input is validated only for the envelope (Task 016).** The adapter now rejects a missing or empty slug, an unknown type or status and a missing id. It does not check `title`, `created`, `updated`, `fields`, `body`, `links` or `ai_assisted`; backup (`validItem`) and Markdown import still do their own fuller checks. The type and status lists exist in three places (`domain/itemValidation.ts`, `backup/backup.ts`, `import/markdownImport.ts`), each exhaustive, so a new type fails the type check in all three. Items already stored before Task 016 are not scanned or repaired; an old item with a bad slug stays readable and exportable but cannot be saved again.
- **Device behaviour is unconfirmed** for: system-bar icon styles, safe-area handling on old WebViews, Android back from the profile, the file picker and share sheet in the WebView, compressed-ZIP unpacking (`DecompressionStream`, needs Chrome/WebView 80+).
- **Android project was hand-written**, not generated; no Gradle wrapper is committed (local builds need Gradle 8.11.1 or `gradle wrapper --gradle-version 8.11.1` once in `android/`). App id `com.n100m.businessbuilder` and the launcher icon are placeholders. CI debug keys are generated per run, so successive CI APKs may not install over each other (uninstall first).
- **Large data:** the whole archive and every unpacked file are held in memory for backup, export and import; large attachments and ZIPs and storage quota in the WebView are untested.
- **Routes are flat**, so "up one level" has no effect yet.
- **Start choice (Task 015):** stored but not used by anything yet. The S10 labels and descriptions are provisional wording (D-18). There is no way to change it from the Business Profile screen; it is changed from the link on the `/discovery` page or by the Dashboard Start button while the assessment is not started. Saving it creates the stored profile item even with no answers, so an item with `answered: 0` can exist and will appear in a Markdown export (a profile file holding only the choice) and in a backup. The `start` route id is reserved like `profile`, but nothing enforces it in `validateDefinition`; a test checks the registered workbooks. The Dashboard card's read-error notice still says opening "the assessment" is safe; it now opens S10 first, which is equally read-only.
- **Business Profile slug:** the stored profile item owns the slug `business-profile`. An imported plain note with that file name makes the profile sync fail quietly until the name is freed.
- **Import decisions awaiting confirmation:** plain notes get status `complete`; "keep both" changes the slug and id but not the title; a vault's folders are flattened into `Notes/` (original path kept in `fields.source_path`); an attachment with the same owner, name and size but different bytes is added as a second file; tags and canvas files are not imported as such; wikilinks in plain notes stay text and are not converted to `links`.
- **Safety copy after an import** appears on the Backup card only after reopening Settings; restoring it later keeps items an import added (same rule as any restore).
- **Orphaned demo data:** a saved response of the retired demo workbook (`workbook-response:business-self-check`) may exist on old devices and is left untouched.
- Error messages are English only; a `StorageError.cause` is the raw IndexedDB error and must not be shown to users unchecked.
- Visual colour review was done in a desktop browser only.

- **Source notes are selective (Task 019, D-27).** `my-markdown/static/source-notes/` holds condensed working notes of the three books written from a partial read: Offers (Value Equation, building steps and enhancers read closely, pricing chapters only partly), Money Models (all plays except the free goodwill offer), Leads (contents, lead magnets, More/Better/New, Rule of 100 and the end summary only). The README lists the gaps. Percentages and multiples in the notes are the author's rules of thumb, to be checked against the chapter before they become validation rules.
- **Calculated fields are unverified.** The workbook engine's field types were last described as six, with no computed or calculated field; this was not re-checked in Task 018 or 019. Money Models (30-day profit, refund and cancellation rates, anchor and rollover multiples) will probably need one; check `src/workbooks` before designing that screen.

## Immediate next steps
**Read "NEXT ACTION" in `roadmap.md` and D-21 to D-27 in `decision-log.md` first.** The owner's main job for the app is the framework content from the three books, part by part (D-26): start with the first part of the first book (Offers unless the owner changes the order), after checking what the workbook engine can express and getting the owner's approval of a short design. Use the notes in `my-markdown/static/source-notes/` and open the PDF (owner uploads it) at the named chapter when the reasoning is needed. Do not copy book text into the app. Restyling is deferred until after Offers, Leads and Money Models: do not restyle. Profile editing (D-22) is available if the owner prefers it first. S12 stays on hold until the file-upload discussion.

Still owed by the owner from Task 017: try Settings > Currency on a phone (choose a currency, close and reopen the app, check it is kept) and confirm the CI APK is green.
