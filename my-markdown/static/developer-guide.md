# N100M Business Builder: Developer Guide

How to understand, set up, run, test, troubleshoot and develop the project, and how work is handed over. Product intent is in `product-vision.md`, requirements in `master-specification.md`, technical design in `architecture.md`, current condition in `../dynamic/product-state.md`, plans in `../dynamic/roadmap.md`, reasons in `../dynamic/decision-log.md`, per-task history in `../dynamic/task-history.md`.

## Documentation map
```
my-markdown/
  static/                  master-prompt (owner-only), product-vision, master-specification, architecture, developer-guide
  static/source-notes/     working summaries of the three source books (offers, money models, leads) and a README; development use only, not app content
  dynamic/                 product-state, roadmap, decision-log, task-history (archive)
```
Documentation is knowledge, not proof: compare it with the code, tests and configuration, and fix whichever is wrong. `static/master-prompt.md` (and the root `START-HERE.md` that points to it) is tracked in Git, travels inside every AI input ZIP and must not be listed in `.gitignore`. Only the owner changes either file; agents never create, edit, rename or delete them, and never put them in the change-only handover ZIP. They must contain no secrets, because they are stored in the repository. If the master prompt is ever found in `.gitignore`, alert the owner.

## Prerequisites
- Node 20.19 or newer (`package.json` engines). CI uses Node 22. npm 10 or 11.
- Git. VS Code is the usual editor (Windows).
- Only for building the Android app locally: Java 21 and Gradle 8.11.1 (no Gradle wrapper is committed; run `gradle wrapper --gradle-version 8.11.1` once in `android/`). The normal way to get an APK is the GitHub Actions workflow.

## Setup and daily commands
```
npm ci                 install exactly what package-lock.json says
npm run dev            development server (Vite)
npm run typecheck      tsc --noEmit
npm test               Vitest, single run (use npm run test:watch while developing)
npm run build          typecheck, then production build into dist/
npm run android:sync   build, then cap sync android (copies dist/ into the Android project)
```
Run `npm run typecheck`, `npm test` and `npm run build` before any handover. The "Android debug APK" workflow (`.github/workflows/android-debug-apk.yml`) builds a debug APK on every push to `main` and uploads it as an artifact; it needs no secrets. Debug APKs from different CI runs may not install over each other: uninstall first.

## Project layout (short)
`src/app` shell, router, navigation. `src/pages` screens. `src/settings` Settings cards and theme. `src/storage` the `StorageAdapter` and IndexedDB implementation. `src/workbooks` workbook engine, definitions, profile. `src/backup`, `src/export`, `src/import` backup/restore, Markdown export, Markdown import. `src/native` Capacitor-facing code. `src/styles` design tokens and CSS. `android/` the Capacitor Android project. Full description: `architecture.md`.

## Testing rules
- Tests use Vitest and live next to the code as `*.test.ts` (included from `src/`). The environment is `node`; there is no DOM. Views are tested by rendering to static markup with `react-dom/server`.
- Storage tests run `IndexedDbStorage` against `fake-indexeddb`. Give every test a new `IDBFactory` so tests never share data. Never point a test at a real browser database.
- A test for a known, unfixed defect uses `it.fails` with a comment naming where the gap is recorded; change it to `it` when the defect is fixed.
- Test the real implementation. Do not change production behaviour to make a test pass. Never report a test as passing unless it was actually run, and say which environment ran it.
- Where a milestone adds behaviour that protects data (import, restore, sync), also break the code on purpose (mutation check) to confirm a test fails, then revert.
- Vitest 5 needs Node 22.12+; the project supports Node >=20.19, so stay on Vitest 4 until the minimum Node version is raised.

## Working rules
- One coherent milestone at a time; respect the architecture; no unrelated refactoring; no new dependency without a real need (the runtime dependencies are deliberately few; see decision D-11 and D-16).
- Do not remove features silently. Preserve user data and portability. Do not commit secrets, keys or credentials.
- Obsidian-compatible Markdown import and export is essential; export, import, export must give equivalent files.
- Files in this repository use CRLF line endings; keep them when editing.
- Ask the owner before changing product direction, scope, the specification, fundamental architecture or anything security-sensitive.

## Session start (any developer or AI session)
0. Read `START-HERE.md`, then `my-markdown/static/master-prompt.md`, before any other project file, and follow it. If code execution is available, compute and note its SHA-256 now.
1. Read the documentation map above, newest `product-state.md` first.
2. Inspect the real source, tests, `package.json`, configuration and Git state; list where documentation and code disagree.
3. Decide what is implemented, incomplete, tested and deployed. Do not trust a previous session's description.
4. State the recommended milestone, why, what will change and how it will be verified, then proceed within delegated authority.

## Delivery and handover
The owner uses Claude's website, not Claude Code, and integrates changes by hand. The owner commits and pushes; agents never do.
1. Return ONE ZIP containing only new and modified files, with exact project-relative paths, so it can be extracted over the project root. Never a full-project ZIP, never unchanged files, never `.git`, `node_modules`, `dist`, caches, `my-markdown/static/master-prompt.md` or `START-HERE.md`. Before building the ZIP, compute the master prompt's SHA-256 again and confirm it is unchanged. Verify the ZIP's contents before presenting it.
2. List deleted files explicitly in the brief (a ZIP cannot express deletions), with the `git rm` commands.
3. Update the documents the change affects: at least `product-state.md`, `roadmap.md`, `decision-log.md`; static documents only when they became inaccurate or requirements changed (specification changes need the owner's approval).
4. Finish with the post-implementation brief: milestone completed; changes made; tests and verification (what was actually run and where, what was not, the master prompt integrity result (unchanged, or "not verified" when code execution was unavailable; never claim a check that was not run), what the owner must run locally, with exact commands including `git add` and `git commit -m "subject" -m "detail"`); documentation updated; outstanding issues; deletions; handover; Git next step.
5. After the owner integrates, tests locally, commits and pushes, the clean AI input clone is refreshed (`git pull origin main`), zipped without `.git`, checked for secrets, and given to the next session; the master prompt and `START-HERE.md` are already inside it. Commit messages matter as project reference, so write each one with care.
A handover is not acceptance. A defect found locally goes back for correction and another validation cycle.

## Troubleshooting
- **`npm ci` says the lockfile is out of sync or crashes under npm 10:** the lockfile was written with npm 11; `npm ci` under npm 10.9 accepts it. Delete `node_modules` and retry, or upgrade npm.
- **npm warns that `esbuild` has install scripts not covered by `allowScripts`:** a notice from newer npm; the build and tests work. Approve it with `npm install-scripts approve esbuild` if the warning bothers you.
- **A test fails only on your machine:** run `npm ci` again, then `npm test`; check the Node version (`node -v`, must be 20.19 or newer).
- **Android build fails locally:** confirm Java 21 and Gradle 8.11.1, run `npm run android:sync` first, and compare with the CI workflow, which is the reference build.
- **The app shows old data or odd storage behaviour in a browser:** IndexedDB is per origin; use the browser's site-data tools. Never test against a real database you care about.
- **Backup, export or import looks wrong:** read the matching section of `architecture.md`; the three formats are intentionally different (backup is for restoring, export is for Obsidian, import reads both).
