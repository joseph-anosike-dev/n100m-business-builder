# N100M Business Builder: Decision Log

Significant product, architectural and technical decisions with reasons and consequences. Trivial choices are not recorded. Entries before the ASDOS migration were reconstructed from the old `PROJECT_STATE.md`; the task that made each decision is named instead of a date. Newest entries last. Status: **Decided**, **Provisional** (works, owner has not confirmed) or **Open**.

## Product and data
**D-01 Local-first, one workspace, no accounts.** Decided (spec). All data stays on the device; no mandatory registration; AI is optional. Consequence: backup and export are the user's only protection against device loss, which drives Tasks 010 to 013.

**D-02 IndexedDB behind a storage interface.** Decided (spec 12.1, Task 001). The UI only talks to `StorageAdapter`, so a native store can replace IndexedDB later. Consequence: tests run against fake-indexeddb; real-browser behaviour is a known unverified area.

**D-03 Workbook answers are one item per workbook with a derived id.** Decided (Task 005). `workbook-response:<workbookId>` means concurrent saves replace one record. Answers a changed definition no longer understands are kept under `fields.preserved`, never destroyed (Task 005.1). Consequence: the retired demo workbook's record is orphaned but harmless.

**D-04 Business Profile is derived for display and also stored.** Decided (Tasks 009, 014). The screen derives from answers on every read so it cannot disagree with the workbook and shows unsaved in-memory answers. A stored `business-profile` item is synced from the SAVED answers for My Business, search and export. On sync only derived parts are rewritten; the user's body, other fields, extra links, `ai_assisted`, slug and creation date are kept. Consequence: profile editing needs its own rule for edits versus answers (open, see roadmap); the item owns the slug `business-profile`.

**D-05 Backup and Markdown export are separate formats.** Decided (Tasks 010, 012). Spec 14.5 describes one ZIP; the backup is a faithful workspace dump with a manifest, the export is human-readable Obsidian Markdown. Consequence: the Backup and Export cards say plainly which is which; a spec update is the owner's call.

**D-06 Restore is additive and always saves a safety copy first.** Decided (Tasks 010, 011). One latest safety copy, kept in settings. Consequence: restoring never deletes items created since; restoring the safety copy itself saves a new one first.

**D-07 Markdown export keeps everything in frontmatter and derives the body.** Decided (Task 012). Frontmatter holds every item field losslessly; the app's generated block (summaries, wikilinks, attachment embeds) sits between marker comments and is rebuilt each export. Attachments are named in order of file name, size, owner, then id, and listed in name order (Task 013 change) so a re-export does not depend on ids.

**D-08 Markdown import merges by id, never deletes, never conflicts on identical content.** Decided (Task 013). Files with an `id` and known `type` become that item; all other notes become plain notes with ids derived from their path; attachment ids derive from owner, name and bytes. Conflicts offer skip (default), overwrite, keep both; a same-id item of a different type is always kept as a separate copy. The generated block is dropped on import, which makes export, import, export byte-identical. Consequence: repeated imports are safe.

**D-09 Plain imported notes are status `complete`, folders are flattened.** Provisional (Task 013). Original path kept in `fields.source_path`. Revisit when My Business views exist.

**D-10 Backup reminder after 7 days.** Provisional (Task 011). A passive card, not a notification; wording awaiting the owner's confirmation (spec 22 item 6).

**D-18 Start choice is one field on the stored Business Profile item.** Decided for the storage, Provisional for the wording (Task 015). `fields.start_choice` is `'from-zero'` or `'existing-business'`. Saving it creates the profile item if needed, so the item can exist with no answers (`answered: 0`, status `not-started`); the Business Profile screen is unaffected because it derives from the answers. The labels and one-line descriptions on S10 are the implementer's wording, not from the specification, and await the owner's confirmation. Nothing reads the choice yet: S12 and the recommended path are blocked on source material. Consequence: when profile editing is designed (open decision under D-04), `start_choice` is a user-owned field, not a derived one.

**D-19 The adapter enforces the item envelope.** Decided (Task 016). The rule lives in the storage adapter (`validateOps`, backed by `src/domain/itemValidation.ts`), not in a separate layer, because every write (`putItem`, `batch`, `importAll`) already passes through it, so no caller can bypass it. It checks only what the indexes depend on: id, a non-empty text slug (unique index), a known type and a known status. Deeper validation stays with the code that reads outside data (backup, Markdown import), which keeps its own checks. A rejected batch writes nothing. Messages name the rule, never stored data. Consequence: an item already stored with a bad slug cannot be re-saved until fixed; no migration or scan was added.

**D-20 Currency is a display preference stored as a setting; it never converts.** Decided for the behaviour (spec 11.4), Provisional for the list (Task 017). Setting key `currency` holds a code from a fixed list of 8 (NGN default; USD, GBP, EUR, GHS, KES, ZAR, CAD). Invalid or missing stored values fall back to NGN. `formatAmount(amount, code)` is the one display helper and never throws. Settings are outside backup and export (existing rule), so the choice is per installation. The Self-Assessment's start-up capital ranges stay naira: they are fixed buckets with stable values, and changing the symbol would silently change their meaning, which spec 11.4 forbids. Consequence: when the first amount field is built it must store `{ amount, currency }` with the code in force at entry (spec 11.4) and use `formatAmount` for display. The list of currencies awaits the owner's confirmation.

**D-21 Mobile "More" is a fifth bottom-bar item (spec D14, option 1).** Decided by the owner, 2026-11-30; not yet built. More holds Scaling Roadmap, My Business, Knowledge Library and Settings. The interim top-bar More button of D-13 is to be removed so there is one entry point. Supersedes D-13 once built. Note: the specification (5.3, table row D14, section 22) still says Open; update it in the next specification revision. Not to be confused with D-14 in this log (Capacitor).

**D-22 Profile editing splits by kind of field (spec S13).** Decided by the owner, 2026-11-30; not yet built. Answer-based fields are edited on the profile and written back to the workbook answers (one truth). Non-derived fields (for example `start_choice`, notes) are edited directly on the stored profile item. Consequence: the edit screen needs a clear map of which profile fields are derived and which are direct; `syncProfileItem` must keep preserving the direct ones. Refines D-04.

**D-23 S12 and "Recommended next" are on hold until files are discussed.** Decided by the owner, 2026-11-30. The first step, when the owner is ready, is to discuss how files are uploaded and used (and the bundling-permission question, spec 1.3 and 22). Path and result rules come only after that, from the owner's material. Nothing is invented meanwhile.

**D-24 Visual direction is Open.** The owner finds the current look generic and says the palette alone does not change that (2026-11-30). To be agreed in conversation before any restyle. D-12 (the eight palette colours) stands; the open question is layout, type, shape, density, tone and personality. Provisional until the owner agrees a direction.

## Architecture and tooling
**D-11 Stack.** Decided (Task 001). React 19, strict TypeScript, Vite 7, plain CSS tokens, an in-repo hash router; runtime dependencies are `react` and `react-dom` plus Capacitor. Reason: smallest thing that works offline in a WebView; fewer moving parts to maintain.

**D-12 Brand palette only.** Decided (Task 001.1). Eight official values, declared once in `src/styles/tokens.css`; components use semantic tokens. No `color-mix()` (older Android WebViews).

**D-13 Mobile navigation.** Bottom bar of Dashboard, Offers, Leads, Models; Discovery from the Dashboard card; interim "More" button in the top bar for the rest. Provisional (Task 001). D14 was decided on 2026-11-30 in favour of a fifth bottom-bar item: see D-21.

**D-14 Capacitor 7, debug APK only, standard debug keystore.** Decided (Tasks 002, 007 reset). App id `com.n100m.businessbuilder` is a placeholder; changing it later means a new app identity on devices. A custom persistent debug-signing system (Tasks 004.2 and 007) was built and then removed because it needed repository secrets and was brittle. Consequence: successive CI APKs may not install over each other.

**D-15 Vitest 4, not 5.** Decided (Task 003). Vitest 5 needs Node 22.12+; `package.json` allows Node >=20.19. Revisit when the minimum Node version is raised.

**D-16 No dependency for ZIP, YAML, hashing or inflate.** Decided (Tasks 010 to 013). A small ZIP writer and reader, a YAML writer and reader, a pure-JS SHA-256 (no `crypto.subtle`, which needs a secure context) and the platform `DecompressionStream` for deflate keep the dependency list short. Consequence: these are in-repo code that must be tested against external references (done in tests; reader cross-checked against PyYAML).

## Process
**D-17 ASDOS documentation structure adopted (after Task 014).** Decided by the owner. All authoritative docs live in `my-markdown/` (`static/` and `dynamic/`); the owner's private `my-markdown/.master-prompt.md` is git-ignored, supplied separately each session, and never created, edited, deleted or zipped by agents. Deviation from the standard layout, by agent judgement: the old per-task history is kept verbatim in `dynamic/task-history.md` instead of being condensed away, so no recorded detail is lost while `product-state.md` stays short. Old paths (`docs/`, `PROJECT_STATE.md`, `DEVELOPER_GUIDE.md`) were removed.
