// Obsidian-compatible Markdown import (Task 013; spec 14.4 and J7).
//
// Reads a ZIP of Markdown notes (including one made by the Task 012 export) and merges it into the single
// workspace. Three stages, so the screen can show what will happen before anything changes:
//
//   parseMarkdownZip   read and understand the ZIP. Pure: touches no storage.
//   describeImport     count what is new, identical and in conflict with what is already saved.
//   runMarkdownImport  take the safety copy, then write. Additive and atomic; nothing is ever deleted.
//
// Rules (spec 14.4):
// - A file whose frontmatter has an `id` and a known `type` becomes that item (created, or compared with the saved
//   one with the same id). Every other `.md` file becomes a plain note and keeps its text, its frontmatter
//   (under fields.frontmatter, or as text if the YAML cannot be read), its links and its attachments.
// - Conflict choice for an id that already exists with different content: skip, overwrite, or keep both.
//   Identical content is never a conflict ("unchanged"), so importing the same ZIP twice changes nothing.
// - The content between GENERATED_START and GENERATED_END (written by the export) is dropped; it is rebuilt on
//   the next export. That is what makes export, import, export give equivalent files.
// - Ids are stable: a plain note's id comes from its path in the ZIP and an attachment's from its owner, name and
//   bytes, so repeated imports update rather than duplicate.
// - Slugs stay unique: a clash is resolved by adding -2, -3, ... and is reported.

import type { Item, ItemStatus, ItemType } from '../domain/types';
import { GENERATED_END, GENERATED_START, sanitizeStem } from '../export/markdownExport';
import { saveSafetyCopy } from '../backup/backup';
import { readZipAsync, ZipError, type ZipFile } from '../backup/zip';
import type { Attachment, StorageAdapter, WorkspaceSnapshot } from '../storage/types';
import { randomId, stableId } from './hash';
import { parseYamlMapping } from './yamlRead';

export type ImportStorage = Pick<StorageAdapter, 'exportAll' | 'importAll' | 'putSetting'>;
export type ConflictChoice = 'skip' | 'overwrite' | 'keep-both';

/** The format written by the Task 012 export. Duplicated here as text so this file does not depend on its manifest type. */
const EXPORT_FORMAT = 'n100m-markdown-export';
const BACKUP_FORMAT = 'n100m-backup';
const SUPPORTED_EXPORT_SCHEMA = 1;
const MAX_NOTE_BYTES = 10 * 1024 * 1024;
const MAX_FRONTMATTER_CHARS = 1_000_000;
const MAX_LISTED = 100;
const MAX_WARNINGS = 20;

/** An error whose message is safe to show to the user. Never contains the text of a note. */
export class ImportError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ImportError';
  }
}

// Exhaustive on purpose, like the lists in backup.ts: a new ItemType or ItemStatus fails the type check until placed.
const ITEM_TYPES: Record<ItemType, true> = {
  'business-profile': true,
  'discovery-assessment': true,
  offer: true,
  'lead-plan': true,
  'money-model': true,
  roadmap: true,
  note: true,
  'workbook-response': true,
};
const ITEM_STATUSES: Record<ItemStatus, true> = { 'not-started': true, 'in-progress': true, complete: true };

const MEDIA_TYPES: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
  bmp: 'image/bmp', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', json: 'application/json',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg', mp4: 'video/mp4', webm: 'video/webm',
  mov: 'video/quicktime', zip: 'application/zip', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function lc(s: string): string {
  return s.toLowerCase();
}

function dirOf(path: string): string {
  const i = path.lastIndexOf('/');
  return i < 0 ? '' : path.slice(0, i);
}

function baseOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function stemOf(path: string): string {
  const base = baseOf(path);
  return /\.md$/i.test(base) ? base.slice(0, -3) : base;
}

function extOf(path: string): string {
  const base = baseOf(path);
  const dot = base.lastIndexOf('.');
  return dot <= 0 ? '' : base.slice(dot + 1).toLowerCase();
}

function normalizeText(text: string): string {
  return text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
}

/** Resolve "a/./b/../c" relative parts. Returns undefined if it climbs out of the root. */
function joinPath(dir: string, rel: string): string | undefined {
  const out = dir === '' ? [] : dir.split('/');
  for (const part of rel.split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return undefined;
      out.pop();
    } else out.push(part);
  }
  return out.join('/');
}

// ---------------------------------------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------------------------------------

export interface ImportCandidate {
  /** Path inside the package (after the package root is removed). */
  path: string;
  /** `item`: the frontmatter had an id and a known type. `note`: any other Markdown file. */
  kind: 'item' | 'note';
  item: Item;
  /** File name without .md; what an Obsidian `[[link]]` to this note uses. */
  stem: string;
  /** Targets of `[[wikilinks]]` and links to other notes in the text. Used only for the unresolved-link report. */
  noteLinks: string[];
  /** Some values were missing or invalid in the frontmatter and were replaced with defaults. */
  repaired: boolean;
}

export interface AttachmentCandidate {
  path: string;
  filename: string;
  mediaType: string;
  bytes: Uint8Array;
  /** Path of the candidate that owns it, if any. */
  ownerPath?: string;
}

export interface MissingReference {
  /** Path of the note that refers to it. */
  fromPath: string;
  target: string;
}

export interface ParsedMarkdownImport {
  /** `n100m-export`: made by this app. `vault`: any other ZIP of Markdown notes. */
  source: 'n100m-export' | 'vault';
  exportedAt?: string;
  candidates: ImportCandidate[];
  attachments: AttachmentCandidate[];
  missingFiles: MissingReference[];
  /** Files that are neither notes nor attachments (Obsidian settings, system files, unreferenced files). */
  ignoredFiles: number;
  warnings: string[];
}

export interface ImportPreview {
  source: ParsedMarkdownImport['source'];
  exportedAt?: string;
  /** Notes in the ZIP that carry an id and type (items) and those that do not (plain notes). */
  items: number;
  plainNotes: number;
  attachments: number;
  ignoredFiles: number;
  /** Of all notes: how many are not saved here yet, identical to what is saved, or differ from what is saved. */
  newCount: number;
  unchangedCount: number;
  conflictCount: number;
  warnings: string[];
}

export interface UnresolvedLink {
  from: string;
  target: string;
  kind: 'note' | 'file' | 'item';
}

export interface ImportReport {
  created: number;
  updated: number;
  skipped: number;
  unchanged: number;
  /** Of `created`: copies made by "keep both". */
  copies: number;
  /** Notes whose name (slug) was already in use and was changed. */
  renamed: number;
  attachmentsCreated: number;
  attachmentsUnchanged: number;
  attachmentsSkipped: number;
  unresolved: UnresolvedLink[];
  unresolvedTotal: number;
  ignoredFiles: number;
  warnings: string[];
  /** When the safety copy of the previous workspace was taken. Undefined if nothing needed writing. */
  snapshotAt?: string;
}

// ---------------------------------------------------------------------------------------------------------
// Reading the ZIP
// ---------------------------------------------------------------------------------------------------------

function hidden(path: string): boolean {
  const parts = path.split('/');
  return (
    parts.some((p) => p.startsWith('.') || p === '__MACOSX') ||
    /^(thumbs\.db|desktop\.ini)$/i.test(baseOf(path))
  );
}

function decodeUtf8(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** Split `---` frontmatter from the rest. `rest` starts right after the closing fence line. */
function splitFrontmatter(text: string): { frontmatter?: string; rest: string } {
  if (!text.startsWith('---')) return { rest: text };
  const firstEnd = text.indexOf('\n');
  if (firstEnd < 0 || text.slice(0, firstEnd).trimEnd() !== '---') return { rest: text };
  const lines: string[] = [];
  let pos = firstEnd + 1;
  while (pos <= text.length) {
    const nl = text.indexOf('\n', pos);
    const line = nl < 0 ? text.slice(pos) : text.slice(pos, nl);
    const t = line.trimEnd();
    if (t === '---' || t === '...') return { frontmatter: lines.join('\n'), rest: nl < 0 ? '' : text.slice(nl + 1) };
    if (nl < 0) break;
    lines.push(line);
    pos = nl + 1;
  }
  return { rest: text };
}

interface Refs {
  notes: string[];
  files: string[];
}

/** Links and embeds in Markdown text, outside code. File references have a non-.md extension. */
function extractRefs(markdown: string): Refs {
  const text = markdown
    .replace(/^ {0,3}(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:\n {0,3}\1[`~]*[ \t]*(?=\n|$)|$)/gm, '')
    .replace(/`[^`\n]*`/g, '');
  const notes: string[] = [];
  const files: string[] = [];
  const add = (target: string) => {
    if (target === '') return;
    const e = extOf(target);
    if (e !== '' && e !== 'md' && /^[a-z0-9]{1,8}$/.test(e)) files.push(target);
    else notes.push(target.replace(/\.md$/i, ''));
  };
  for (const m of text.matchAll(/!?\[\[([^\]\n]+?)\]\]/g)) {
    const target = m[1].split('|')[0].split('#')[0].split('^')[0].trim();
    add(target);
  }
  for (const m of text.matchAll(/!?\[[^\]\n]*\]\(([^)\n]+)\)/g)) {
    let target = m[1].trim();
    if (target.startsWith('<')) target = target.slice(1, target.indexOf('>') < 0 ? undefined : target.indexOf('>'));
    else target = target.split(/\s+["']/)[0];
    if (target === '' || target.startsWith('#') || target.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(target)) continue;
    target = target.split('#')[0].split('?')[0];
    try {
      target = decodeURIComponent(target);
    } catch {
      /* keep the text as written */
    }
    add(target);
  }
  return { notes, files };
}

/** Embeds listed under the exporter's own "## Attachments" heading inside the generated block. */
function generatedAttachmentNames(generated: string): string[] {
  const at = generated.lastIndexOf('\n## Attachments\n');
  const section = at >= 0 ? generated.slice(at) : generated.startsWith('## Attachments\n') ? generated : '';
  return [...section.matchAll(/^!\[\[([^\]\n|#^]+)\]\]$/gm)].map((m) => m[1].trim());
}

interface FileEntry {
  zip: ZipFile;
  path: string;
}

function packageRoot(files: ZipFile[]): { root: string; source: ParsedMarkdownImport['source']; exportedAt?: string } {
  for (const f of files) {
    const name = f.name.replace(/\\/g, '/');
    if (name === '_n100m/manifest.json' || name.endsWith('/_n100m/manifest.json')) {
      const text = decodeUtf8(f.data);
      let m: unknown;
      try {
        m = text === undefined ? undefined : JSON.parse(text);
      } catch {
        m = undefined;
      }
      if (!isRecord(m)) continue;
      if (m.format === BACKUP_FORMAT)
        throw new ImportError('This file is a backup, not a Markdown export. Use "Restore from a backup" for it instead.');
      if (m.format !== EXPORT_FORMAT) continue;
      if (typeof m.schemaVersion === 'number' && m.schemaVersion > SUPPORTED_EXPORT_SCHEMA)
        throw new ImportError('This export was made by a newer version of the app. Update the app, then try again.');
      return {
        root: name.slice(0, name.length - '_n100m/manifest.json'.length),
        source: 'n100m-export',
        ...(typeof m.exportedAt === 'string' && !Number.isNaN(Date.parse(m.exportedAt)) ? { exportedAt: m.exportedAt } : {}),
      };
    }
  }
  return { root: '', source: 'vault' };
}

function validDate(v: unknown): v is string {
  return typeof v === 'string' && v.trim() !== '' && !Number.isNaN(Date.parse(v));
}

/**
 * Read a ZIP of Markdown notes. Touches no storage. Throws ImportError (safe message) for a file that is not a
 * readable ZIP, is a backup, or holds nothing to import.
 */
export async function parseMarkdownZip(bytes: Uint8Array, now: Date = new Date()): Promise<ParsedMarkdownImport> {
  let zipFiles: ZipFile[];
  try {
    zipFiles = await readZipAsync(bytes);
  } catch (e) {
    if (e instanceof ZipError) throw new ImportError(e.message, { cause: e });
    throw new ImportError('That file could not be read as a ZIP.', { cause: e });
  }
  const pkg = packageRoot(zipFiles);

  // Relative paths, with the package root (or the single folder a vault was zipped from) removed.
  let entries: FileEntry[] = zipFiles
    .map((zip) => ({ zip, path: zip.name.replace(/\\/g, '/').replace(/^\.?\/+/, '') }))
    .filter((e) => e.path.startsWith(pkg.root));
  entries = entries.map((e) => ({ ...e, path: e.path.slice(pkg.root.length) })).filter((e) => e.path !== '');
  let ignoredFiles = zipFiles.length - entries.length;
  const visible = entries.filter((e) => !hidden(e.path) && !e.path.startsWith('_n100m/'));
  ignoredFiles += entries.length - visible.length;
  if (pkg.source === 'vault' && visible.length > 0 && visible.every((e) => e.path.includes('/'))) {
    const first = visible[0].path.split('/')[0];
    if (visible.every((e) => e.path.split('/')[0] === first)) for (const e of visible) e.path = e.path.slice(first.length + 1);
  }
  visible.sort((a, b) => compare(a.path, b.path));

  const warnings: string[] = [];
  const warn = (msg: string) => {
    if (warnings.length < MAX_WARNINGS) warnings.push(msg);
  };

  // 1. Notes.
  const candidates: ImportCandidate[] = [];
  const generatedNames = new Map<string, string[]>();
  const bodyRefs = new Map<string, Refs>();
  const usedIds = new Set<string>();
  const nowIso = now.toISOString();
  for (const e of visible.filter((f) => /\.md$/i.test(f.path))) {
    if (e.zip.data.length > MAX_NOTE_BYTES) {
      ignoredFiles++;
      warn(`"${baseOf(e.path)}" was left out because it is larger than 10 MB.`);
      continue;
    }
    const decoded = decodeUtf8(e.zip.data);
    if (decoded === undefined) {
      ignoredFiles++;
      warn(`"${baseOf(e.path)}" was left out because it is not valid text.`);
      continue;
    }
    const text = normalizeText(decoded);
    const stem = stemOf(e.path);
    const split = splitFrontmatter(text);
    let fm: Record<string, unknown> | undefined;
    let unreadable = false;
    if (split.frontmatter !== undefined) {
      if (split.frontmatter.length > MAX_FRONTMATTER_CHARS) unreadable = true;
      else {
        try {
          fm = parseYamlMapping(split.frontmatter);
        } catch {
          unreadable = true;
        }
      }
    }
    if (unreadable) warn(`The properties at the top of "${baseOf(e.path)}" could not be read, so the whole file was kept as text.`);

    const isItem =
      fm !== undefined &&
      typeof fm.id === 'string' && fm.id.trim() !== '' &&
      typeof fm.type === 'string' && Object.hasOwn(ITEM_TYPES, fm.type) &&
      !usedIds.has(fm.id);
    if (fm !== undefined && typeof fm.id === 'string' && usedIds.has(fm.id))
      warn(`"${baseOf(e.path)}" has the same id as another file, so it was imported as a plain note.`);

    if (isItem && fm) {
      const id = fm.id as string;
      usedIds.add(id);
      let rest = split.rest;
      let generated = '';
      const gs = rest.indexOf(GENERATED_START);
      if (gs >= 0) {
        const ge = rest.indexOf(GENERATED_END, gs);
        generated = rest.slice(gs + GENERATED_START.length, ge < 0 ? undefined : ge);
        const after = ge < 0 ? '' : rest.slice(ge + GENERATED_END.length).trim();
        const before = rest.slice(0, gs).replace(/\n+$/, '');
        rest = after === '' ? before : `${before.replace(/^\n/, '')}${before.replace(/^\n/, '') === '' ? '' : '\n\n'}${after}\n`;
        if (after !== '') rest = `\n${rest}`;
      }
      const body = (rest.startsWith('\n') ? rest.slice(1) : rest).replace(/\n+$/, '');
      let repaired = false;
      const status = typeof fm.status === 'string' && Object.hasOwn(ITEM_STATUSES, fm.status) ? (fm.status as ItemStatus) : ((repaired = true), 'not-started' as const);
      const created = validDate(fm.created) ? fm.created : ((repaired = true), nowIso);
      const updated = validDate(fm.updated) ? fm.updated : ((repaired = true), nowIso);
      const title = typeof fm.title === 'string' ? fm.title : ((repaired = true), stem);
      const item: Item = {
        id,
        slug: typeof fm.slug === 'string' && fm.slug.trim() !== '' ? fm.slug : sanitizeStem(stem),
        type: fm.type as ItemType,
        title,
        status,
        created,
        updated,
        fields: isRecord(fm.fields) ? fm.fields : {},
        body,
        links: Array.isArray(fm.links) ? fm.links.filter((l): l is string => typeof l === 'string') : [],
        ai_assisted: fm.ai_assisted === true,
        ...(typeof fm.source_ref === 'string' ? { source_ref: fm.source_ref } : {}),
      };
      if (fm.fields !== undefined && !isRecord(fm.fields)) repaired = true;
      if (repaired) warn(`Some properties of "${baseOf(e.path)}" were missing or not valid and were replaced with defaults.`);
      const refs = extractRefs(body);
      bodyRefs.set(e.path, refs);
      generatedNames.set(e.path, generatedAttachmentNames(generated));
      candidates.push({ path: e.path, kind: 'item', item, stem, noteLinks: refs.notes, repaired });
    } else {
      const bodyText = (unreadable || split.frontmatter === undefined ? text : split.rest).replace(/^\n+/, '').replace(/\n+$/, '');
      const fields: Record<string, unknown> = { source_path: e.path };
      if (fm && Object.keys(fm).length > 0) fields.frontmatter = fm;
      const item: Item = {
        id: stableId('n100m-note', e.path),
        slug: sanitizeStem(stem),
        type: 'note',
        title: stem,
        status: 'complete',
        created: validDate(fm?.created) ? fm.created : nowIso,
        updated: validDate(fm?.updated) ? fm.updated : nowIso,
        fields,
        body: bodyText,
        links: [],
        ai_assisted: false,
      };
      const refs = extractRefs(bodyText);
      bodyRefs.set(e.path, refs);
      candidates.push({ path: e.path, kind: 'note', item, stem, noteLinks: refs.notes, repaired: false });
    }
  }

  // 2. Attachments: everything under an _attachments folder, plus any other file a note refers to.
  const files = visible.filter((f) => !/\.md$/i.test(f.path));
  const byPath = new Map(files.map((f) => [lc(f.path), f]));
  const byName = new Map<string, FileEntry>();
  for (const f of files) if (!byName.has(lc(baseOf(f.path)))) byName.set(lc(baseOf(f.path)), f);
  const resolveFile = (from: string, target: string): FileEntry | undefined => {
    const direct = byPath.get(lc(target));
    if (direct) return direct;
    const relative = joinPath(dirOf(from), target);
    const viaRel = relative === undefined ? undefined : byPath.get(lc(relative));
    return viaRel ?? byName.get(lc(baseOf(target)));
  };
  const owner = new Map<string, string>();
  const wanted = new Set<string>(files.filter((f) => f.path.split('/').includes('_attachments')).map((f) => f.path));
  const missingFiles: MissingReference[] = [];
  const claim = (file: FileEntry, ownerPath: string) => {
    wanted.add(file.path);
    if (!owner.has(file.path)) owner.set(file.path, ownerPath);
  };
  for (const c of candidates) {
    if (c.kind === 'item') {
      for (const name of generatedNames.get(c.path) ?? []) {
        const f = resolveFile(c.path, name);
        if (f) claim(f, c.path);
        else missingFiles.push({ fromPath: c.path, target: name });
      }
    }
    for (const target of bodyRefs.get(c.path)?.files ?? []) {
      const f = resolveFile(c.path, target);
      if (!f) {
        missingFiles.push({ fromPath: c.path, target });
      } else if (c.kind === 'note' || !f.path.split('/').includes('_attachments')) {
        claim(f, c.path);
      } else {
        wanted.add(f.path);
      }
    }
  }
  const attachments: AttachmentCandidate[] = files
    .filter((f) => wanted.has(f.path))
    .map((f) => ({
      path: f.path,
      filename: baseOf(f.path),
      mediaType: MEDIA_TYPES[extOf(f.path)] ?? 'application/octet-stream',
      bytes: f.zip.data,
      ...(owner.has(f.path) ? { ownerPath: owner.get(f.path) } : {}),
    }));
  ignoredFiles += files.length - attachments.length;

  if (candidates.length === 0 && attachments.length === 0)
    throw new ImportError('No Markdown notes were found in this ZIP, so there is nothing to import.');

  return {
    source: pkg.source,
    ...(pkg.exportedAt !== undefined ? { exportedAt: pkg.exportedAt } : {}),
    candidates,
    attachments,
    missingFiles,
    ignoredFiles,
    warnings,
  };
}

// ---------------------------------------------------------------------------------------------------------
// Comparing with what is saved, and planning the writes
// ---------------------------------------------------------------------------------------------------------

function canonical(v: unknown): string {
  if (v === undefined) return 'undefined';
  if (v === null || typeof v !== 'object') return JSON.stringify(v) ?? 'null';
  if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
  const o = v as Record<string, unknown>;
  return `{${Object.keys(o)
    .filter((k) => o[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonical(o[k])}`)
    .join(',')}}`;
}

function trimBody(body: string): string {
  return body.replace(/\r\n?/g, '\n').replace(/\n+$/, '');
}

/**
 * Same content? Items from the app compare on everything. A plain note's dates and status come from the import
 * time, not the file, so they are left out, which lets the same vault be imported twice without conflicts.
 */
function sameContent(saved: Item, incoming: Item, kind: ImportCandidate['kind']): boolean {
  const pick = (i: Item) => ({
    id: i.id, slug: i.slug, type: i.type, title: i.title, ai_assisted: i.ai_assisted, links: i.links,
    source_ref: i.source_ref, fields: i.fields, body: trimBody(i.body),
    ...(kind === 'item' ? { status: i.status, created: i.created, updated: i.updated } : {}),
  });
  return canonical(pick(saved)) === canonical(pick(incoming));
}

type Outcome = 'new' | 'unchanged' | 'conflict' | 'type-clash';

function classify(c: ImportCandidate, saved: Map<string, Item>): Outcome {
  const s = saved.get(c.item.id);
  if (!s) return 'new';
  if (s.type !== c.item.type) return 'type-clash';
  return sameContent(s, c.item, c.kind) ? 'unchanged' : 'conflict';
}

/** What an import would do, from the items already saved. Pure. Used for the confirm screen. */
export function describeImport(parsed: ParsedMarkdownImport, savedItems: readonly Item[]): ImportPreview {
  const saved = new Map(savedItems.map((i) => [i.id, i]));
  let newCount = 0;
  let unchangedCount = 0;
  let conflictCount = 0;
  for (const c of parsed.candidates) {
    const o = classify(c, saved);
    if (o === 'new') newCount++;
    else if (o === 'unchanged') unchangedCount++;
    else conflictCount++;
  }
  return {
    source: parsed.source,
    ...(parsed.exportedAt !== undefined ? { exportedAt: parsed.exportedAt } : {}),
    items: parsed.candidates.filter((c) => c.kind === 'item').length,
    plainNotes: parsed.candidates.filter((c) => c.kind === 'note').length,
    attachments: parsed.attachments.length,
    ignoredFiles: parsed.ignoredFiles,
    newCount,
    unchangedCount,
    conflictCount,
    warnings: parsed.warnings,
  };
}

export interface ImportPlan {
  items: Item[];
  attachments: Attachment[];
  report: ImportReport;
}

/**
 * Decide exactly what to write. Pure (reads the bytes already in `parsed`). `newId` makes the ids for "keep both"
 * copies; it is a parameter so tests are deterministic.
 */
export async function planImport(
  parsed: ParsedMarkdownImport,
  current: WorkspaceSnapshot,
  choice: ConflictChoice,
  now: Date = new Date(),
  newId: () => string = randomId,
): Promise<ImportPlan> {
  const saved = new Map(current.items.map((i) => [i.id, i]));
  const slugOwner = new Map(current.items.map((i) => [lc(i.slug), i.id]));
  const warnings = [...parsed.warnings];
  const warn = (msg: string) => {
    if (warnings.length < MAX_WARNINGS) warnings.push(msg);
  };
  const claimSlug = (desired: string, id: string): string => {
    let slug = desired;
    let n = 1;
    while (slugOwner.has(lc(slug)) && slugOwner.get(lc(slug)) !== id) slug = `${desired}-${++n}`;
    slugOwner.set(lc(slug), id);
    return slug;
  };

  const items: Item[] = [];
  const finalId = new Map<string, string | undefined>();
  const report: ImportReport = {
    created: 0, updated: 0, skipped: 0, unchanged: 0, copies: 0, renamed: 0,
    attachmentsCreated: 0, attachmentsUnchanged: 0, attachmentsSkipped: 0,
    unresolved: [], unresolvedTotal: 0, ignoredFiles: parsed.ignoredFiles, warnings,
  };
  const stems = new Set<string>();
  for (const c of parsed.candidates) {
    stems.add(lc(c.stem));
    stems.add(lc(c.item.slug));
  }

  for (const c of parsed.candidates) {
    const outcome = classify(c, saved);
    const inc = c.item;
    const write = (item: Item, desiredSlug: string) => {
      const slug = claimSlug(desiredSlug, item.id);
      if (slug !== desiredSlug) report.renamed++;
      items.push({ ...item, slug });
    };
    if (outcome === 'unchanged') {
      report.unchanged++;
      finalId.set(c.path, inc.id);
    } else if (outcome === 'new') {
      write(inc, inc.slug);
      report.created++;
      finalId.set(c.path, inc.id);
    } else if (outcome === 'type-clash' || choice === 'keep-both') {
      if (outcome === 'type-clash') warn(`"${c.stem}" has the same id as a saved item of a different kind, so it was kept as a separate copy.`);
      const id = newId();
      write({ ...inc, id }, inc.slug);
      report.created++;
      report.copies++;
      finalId.set(c.path, id);
    } else if (choice === 'overwrite') {
      write(inc, inc.slug);
      report.updated++;
      finalId.set(c.path, inc.id);
    } else {
      report.skipped++;
      finalId.set(c.path, undefined);
    }
  }

  // Attachments follow their owner. Ids come from owner, name and bytes, so importing again finds them.
  const savedAttachments = new Set(current.attachments.map((a) => a.id));
  const savedBySize = new Map<string, Attachment[]>();
  for (const a of current.attachments) {
    const k = `${a.ownerId ?? ''}|${a.size}`;
    savedBySize.set(k, [...(savedBySize.get(k) ?? []), a]);
  }
  const attachments: Attachment[] = [];
  const planned = new Set<string>();
  for (const a of parsed.attachments) {
    const ownerKnown = a.ownerPath !== undefined && finalId.has(a.ownerPath);
    const ownerId = ownerKnown ? finalId.get(a.ownerPath as string) : undefined;
    if (ownerKnown && ownerId === undefined) {
      report.attachmentsSkipped++;
      continue;
    }
    const id = stableId('n100m-attachment', ownerId ?? '', a.filename, a.bytes);
    // Already saved under another id (for example from a backup)? Same owner and identical bytes count as the same file.
    let sameBytes = false;
    for (const s of savedBySize.get(`${ownerId ?? ''}|${a.bytes.length}`) ?? []) {
      const saved = new Uint8Array(await s.data.arrayBuffer());
      if (saved.every((v, i) => v === a.bytes[i])) {
        sameBytes = true;
        break;
      }
    }
    if (sameBytes || savedAttachments.has(id) || planned.has(id)) {
      report.attachmentsUnchanged++;
      continue;
    }
    planned.add(id);
    attachments.push({
      id,
      filename: a.filename,
      mediaType: a.mediaType,
      size: a.bytes.length,
      created: now.toISOString(),
      ...(ownerId !== undefined ? { ownerId } : {}),
      data: new Blob([a.bytes as BlobPart], { type: a.mediaType }),
    });
    report.attachmentsCreated++;
  }

  // Links that lead nowhere. Nothing is changed for them; the report lists them.
  const allIds = new Set([...saved.keys(), ...parsed.candidates.map((c) => c.item.id)]);
  for (const s of current.items) stems.add(lc(s.slug));
  const list = (from: string, target: string, kind: UnresolvedLink['kind']) => {
    report.unresolvedTotal++;
    if (report.unresolved.length < MAX_LISTED) report.unresolved.push({ from, target, kind });
  };
  const titleOf = new Map(parsed.candidates.map((c) => [c.path, c.item.title || c.stem]));
  for (const c of parsed.candidates) {
    const from = titleOf.get(c.path) ?? c.stem;
    if (c.kind === 'item') for (const id of c.item.links) if (!allIds.has(id)) list(from, id, 'item');
    for (const t of [...new Set(c.noteLinks)]) {
      const stem = baseOf(t);
      if (!stems.has(lc(stem)) && !stems.has(lc(sanitizeStem(stem)))) list(from, t, 'note');
    }
  }
  for (const m of parsed.missingFiles) list(titleOf.get(m.fromPath) ?? baseOf(m.fromPath), m.target, 'file');

  return { items, attachments, report };
}

// ---------------------------------------------------------------------------------------------------------
// Doing it
// ---------------------------------------------------------------------------------------------------------

/**
 * Import now. Reads the workspace, works out the writes, and only if there is something to write: saves a safety
 * copy of the current workspace (if that fails, nothing is imported) and then writes everything in one atomic,
 * additive step. Rejects with an ImportError whose message is safe to show. Nothing is deleted.
 */
export async function runMarkdownImport(
  storage: ImportStorage,
  parsed: ParsedMarkdownImport,
  choice: ConflictChoice,
  now: Date = new Date(),
  newId: () => string = randomId,
): Promise<ImportReport> {
  let current: WorkspaceSnapshot;
  try {
    current = await storage.exportAll();
  } catch (e) {
    throw new ImportError('Your current data could not be read, so nothing was imported and nothing was changed.', { cause: e });
  }
  let plan: ImportPlan;
  try {
    plan = await planImport(parsed, current, choice, now, newId);
  } catch (e) {
    throw new ImportError('The import could not be prepared, and nothing was changed.', { cause: e });
  }
  if (plan.items.length === 0 && plan.attachments.length === 0) return plan.report;

  try {
    await saveSafetyCopy(storage, current, now);
  } catch (e) {
    throw new ImportError('Your current data could not be saved as a safety copy, so nothing was imported and nothing was changed.', { cause: e });
  }
  try {
    await storage.importAll({ items: plan.items, attachments: plan.attachments });
  } catch (e) {
    throw new ImportError('The import could not be completed, and nothing was changed.', { cause: e });
  }
  return { ...plan.report, snapshotAt: now.toISOString() };
}
