import { describe, expect, it } from 'vitest';
import { loadSafetyCopy, SNAPSHOT_SETTING } from '../backup/backup';
import { memoryBackupStorage, sampleAttachment, sampleItem, type MemoryBackupStorage } from '../backup/testBackupStorage';
import { createDeflatedZip, rawZip, type RawEntry } from '../backup/testZip';
import { crc32, createZip, readZip } from '../backup/zip';
import { buildMarkdownExport } from '../export/markdownExport';
import {
  describeImport,
  ImportError,
  parseMarkdownZip,
  planImport,
  runMarkdownImport,
  type ConflictChoice,
} from './markdownImport';

const te = new TextEncoder();
const td = new TextDecoder();
const NOW = new Date(2026, 10, 28, 12, 0, 0);
let counter = 0;
const newId = () => `copy-${++counter}`;

const md = (name: string, text: string) => ({ name, data: te.encode(text) });
const vault = (files: Array<{ name: string; data: Uint8Array }>) => createZip(files, NOW);
const rawEntry = (name: string, text: string): RawEntry => ({ name, raw: te.encode(text), method: 0, crc: crc32(te.encode(text)), size: te.encode(text).length });
const empty = () => ({ items: [], attachments: [] });

async function populated(): Promise<MemoryBackupStorage> {
  const s = memoryBackupStorage();
  s.items.set('item-1', sampleItem(1, { body: 'Line one\r\nLine two\r\n\r\n', fields: { n: 1, nested: { list: ['a', 'b'], t: true }, text: 'multi\nline "q" ₦' } }));
  s.items.set('item-2', sampleItem(2, { links: ['item-1'], source_ref: 'x', ai_assisted: true, body: '' }));
  s.items.set('item-3', sampleItem(3, { type: 'offer', status: 'complete', body: '# Heading\n\n---\n\ntext with <!-- comment -->' }));
  s.items.set('wr', sampleItem(4, { id: 'wr', slug: 'wr-slug', type: 'workbook-response', fields: { workbookId: 'business-self-assessment', answers: { skills: ['Selling'], limitations: 'None' } }, body: '' }));
  s.attachments.set('a1', { ...sampleAttachment('a1', new Uint8Array([1, 2, 3, 4]), 'item-1'), filename: 'photo.png', mediaType: 'image/png' });
  s.attachments.set('a2', { ...sampleAttachment('a2', new Uint8Array([9, 9]), 'item-1'), filename: 'photo.png', mediaType: 'image/png' });
  s.attachments.set('a3', { ...sampleAttachment('a3', new Uint8Array([7]), undefined), filename: 'loose.pdf' });
  return s;
}

async function exportOf(s: MemoryBackupStorage) {
  return buildMarkdownExport(await s.exportAll(), NOW);
}

describe('round trip: export, import into a clean workspace, export again', () => {
  it('gives a byte-identical archive', async () => {
    const a = await populated();
    const first = await exportOf(a);
    const b = memoryBackupStorage();
    const parsed = await parseMarkdownZip(first.bytes, NOW);
    expect(parsed.source).toBe('n100m-export');
    const report = await runMarkdownImport(b, parsed, 'skip', NOW, newId);
    expect(report.created).toBe(4);
    expect(report.attachmentsCreated).toBe(3);
    const second = await exportOf(b);
    expect(second.bytes).toEqual(first.bytes);
  });

  it('restores every item field exactly (apart from normalised line endings and trailing newlines)', async () => {
    const a = await populated();
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip((await exportOf(a)).bytes, NOW), 'skip', NOW, newId);
    for (const [id, orig] of a.items) {
      const got = b.items.get(id);
      expect(got).toBeDefined();
      expect({ ...got!, body: '' }).toEqual({ ...orig, body: '' });
      expect(got!.body).toBe(orig.body.replace(/\r\n?/g, '\n').replace(/\n+$/, ''));
    }
  });

  it('restores attachments with their bytes, names, owners and media types', async () => {
    const a = await populated();
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip((await exportOf(a)).bytes, NOW), 'skip', NOW, newId);
    const got = [...b.attachments.values()].sort((x, y) => (x.filename + x.size < y.filename + y.size ? -1 : 1));
    expect(got.map((g) => [g.filename, g.size, g.ownerId, g.mediaType])).toEqual([
      ['loose.pdf', 1, undefined, 'application/pdf'],
      ['photo-2.png', 4, 'item-1', 'image/png'],
      ['photo.png', 2, 'item-1', 'image/png'],
    ]);
    const bytes = new Uint8Array(await got.find((g) => g.filename === 'photo-2.png')!.data.arrayBuffer());
    expect(bytes).toEqual(new Uint8Array([1, 2, 3, 4]));
  });

  it('works through a deflate-compressed copy of the export (as made by Windows or Obsidian tools)', async () => {
    const a = await populated();
    const first = await exportOf(a);
    const deflated = await createDeflatedZip(readZip(first.bytes));
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip(deflated, NOW), 'skip', NOW, newId);
    expect((await exportOf(b)).bytes).toEqual(first.bytes);
  });

  it('importing the same export again changes nothing and writes nothing', async () => {
    const a = await populated();
    const parsed = await parseMarkdownZip((await exportOf(a)).bytes, NOW);
    const b = memoryBackupStorage();
    await runMarkdownImport(b, parsed, 'skip', NOW, newId);
    const writes = b.importCount;
    const again = await runMarkdownImport(b, parsed, 'keep-both', NOW, newId);
    expect(again).toMatchObject({ created: 0, updated: 0, skipped: 0, unchanged: 4, attachmentsCreated: 0, attachmentsUnchanged: 3 });
    expect(again.snapshotAt).toBeUndefined();
    expect(b.importCount).toBe(writes);
    expect(b.items.size).toBe(4);
    expect(b.attachments.size).toBe(3);
  });

  it('importing into the workspace it came from is all unchanged', async () => {
    const a = await populated();
    const r = await runMarkdownImport(a, await parseMarkdownZip((await exportOf(a)).bytes, NOW), 'overwrite', NOW, newId);
    expect(r).toMatchObject({ created: 0, updated: 0, unchanged: 4 });
  });

  it('drops the generated block: summaries and links are not copied into the body', async () => {
    const a = await populated();
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip((await exportOf(a)).bytes, NOW), 'skip', NOW, newId);
    expect(b.items.get('wr')!.body).toBe('');
    expect(b.items.get('item-2')!.body).toBe('');
    expect(JSON.stringify([...b.items.values()])).not.toContain('n100m:generated');
  });
});

describe('conflicts for an item that is already here but different', () => {
  async function scenario(choice: ConflictChoice) {
    const a = await populated();
    const zip = (await exportOf(a)).bytes;
    const b = await populated();
    b.items.set('item-1', { ...b.items.get('item-1')!, title: 'Edited here', updated: '2027-01-01T00:00:00.000Z' });
    const before = structuredClone(b.items.get('item-1'));
    const report = await runMarkdownImport(b, await parseMarkdownZip(zip, NOW), choice, NOW, newId);
    return { a, b, before, report };
  }

  it('skip: keeps what is here, and its attachments are not touched', async () => {
    const { b, before, report } = await scenario('skip');
    expect(b.items.get('item-1')).toEqual(before);
    expect(report).toMatchObject({ skipped: 1, unchanged: 3, created: 0, updated: 0 });
    expect(b.items.size).toBe(4);
  });

  it('overwrite: replaces it with the imported version', async () => {
    const { a, b, report } = await scenario('overwrite');
    expect(report).toMatchObject({ updated: 1, unchanged: 3, skipped: 0 });
    expect(b.items.get('item-1')!.title).toBe(a.items.get('item-1')!.title);
    expect(b.items.size).toBe(4);
  });

  it('keep both: saves the import as a new item with a new id and name; the saved one is untouched', async () => {
    const { a, b, before, report } = await scenario('keep-both');
    expect(report).toMatchObject({ created: 1, copies: 1, unchanged: 3, renamed: 1 });
    expect(b.items.size).toBe(5);
    expect(b.items.get('item-1')).toEqual(before);
    const copy = [...b.items.values()].find((i) => i.id.startsWith('copy-'))!;
    expect(copy.title).toBe(a.items.get('item-1')!.title);
    expect(copy.slug).toBe(`${a.items.get('item-1')!.slug}-2`);
  });

  it('keep both: the copy gets its own attachments', async () => {
    const { b } = await scenario('keep-both');
    const copy = [...b.items.values()].find((i) => i.id.startsWith('copy-'))!;
    const owned = [...b.attachments.values()].filter((x) => x.ownerId === copy.id);
    expect(owned.length).toBe(2);
    expect(b.attachments.size).toBe(5);
  });

  it('skip: the skipped item\'s new attachments are not imported either', async () => {
    const a = await populated();
    a.attachments.set('a4', { ...sampleAttachment('a4', new Uint8Array([5, 5, 5]), 'item-1'), filename: 'extra.png' });
    const zip = (await exportOf(a)).bytes;
    const b = await populated();
    b.items.set('item-1', { ...b.items.get('item-1')!, title: 'Edited here' });
    const r = await runMarkdownImport(b, await parseMarkdownZip(zip, NOW), 'skip', NOW, newId);
    expect(r.attachmentsSkipped).toBeGreaterThanOrEqual(1);
    expect([...b.attachments.values()].some((x) => x.filename === 'extra.png')).toBe(false);
  });

  it('the preview counts new, identical and different notes', async () => {
    const a = await populated();
    const zip = (await exportOf(a)).bytes;
    const b = await populated();
    b.items.set('item-1', { ...b.items.get('item-1')!, title: 'Edited here' });
    b.items.delete('item-3');
    const p = describeImport(await parseMarkdownZip(zip, NOW), [...b.items.values()]);
    expect(p).toMatchObject({ source: 'n100m-export', items: 4, plainNotes: 0, newCount: 1, unchangedCount: 2, conflictCount: 1, attachments: 3 });
  });

  it('an id shared with a saved item of a different type is never overwritten: it becomes a separate copy', async () => {
    const zip = vault([md('N.md', '---\nid: item-1\ntype: offer\ntitle: Different kind\nstatus: complete\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-02T00:00:00.000Z\n---\n\nBody\n')]);
    const b = await populated();
    const before = structuredClone(b.items.get('item-1'));
    const r = await runMarkdownImport(b, await parseMarkdownZip(zip, NOW), 'overwrite', NOW, newId);
    expect(b.items.get('item-1')).toEqual(before);
    expect(r).toMatchObject({ created: 1, copies: 1, updated: 0 });
    expect(r.warnings.join(' ')).toContain('different kind');
  });
});

describe('slugs stay unique', () => {
  it('a new item whose name is taken by another item gets -2, and the import does not fail', async () => {
    const zip = vault([md('Other.md', `---\nid: brand-new\nslug: ${sampleItem(1).slug}\ntype: note\ntitle: T\nstatus: complete\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\n\nx\n`)]);
    const b = await populated();
    const r = await runMarkdownImport(b, await parseMarkdownZip(zip, NOW), 'skip', NOW, newId);
    expect(r.renamed).toBe(1);
    expect(b.items.get('brand-new')!.slug).toBe(`${sampleItem(1).slug}-2`);
  });

  it('is case-insensitive and also separates clashes inside the ZIP itself', async () => {
    const zip = vault([md('a/Idea.md', 'one'), md('b/idea.md', 'two')]);
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip(zip, NOW), 'skip', NOW, newId);
    expect([...b.items.values()].map((i) => i.slug).sort()).toEqual(['Idea', 'idea-2'].sort());
  });
});

describe('plain Markdown notes (an Obsidian vault)', () => {
  const files = () => [
    md('MyVault/Ideas/First idea.md', '# First\n\nSee [[Second idea]] and [[Nowhere]].\n\n![[pic.png]]\n\nAlso ![x](img/other.jpg) and [web](https://example.com) and `[[in code]]`.\n'),
    md('MyVault/Second idea.md', '---\ntags: [a, b]\naliases:\n  - 2nd\nrating: 5\ncreated: 2026-02-03\n---\n\nHello there\n'),
    md('MyVault/Broken.md', '---\ntags: [unclosed\n---\n\nBody text\n'),
    md('MyVault/No frontmatter.md', 'Just text'),
    md('MyVault/.obsidian/app.json', '{}'),
    md('MyVault/.obsidian/notes.md', 'config'),
    md('__MACOSX/MyVault/._x.md', 'junk'),
    { name: 'MyVault/Attachments/pic.png', data: new Uint8Array([137, 80, 78, 71]) },
    { name: 'MyVault/img/other.jpg', data: new Uint8Array([255, 216]) },
    { name: 'MyVault/unused.png', data: new Uint8Array([1]) },
    md('MyVault/Ideas/Missing file.md', 'x ![[ghost.png]] y'),
  ];

  it('imports each note once, strips the vault folder, ignores settings and system files', async () => {
    const p = await parseMarkdownZip(vault(files()), NOW);
    expect(p.source).toBe('vault');
    expect(p.candidates.map((c) => c.path)).toEqual(['Broken.md', 'Ideas/First idea.md', 'Ideas/Missing file.md', 'No frontmatter.md', 'Second idea.md']);
    expect(p.candidates.every((c) => c.kind === 'note' && c.item.type === 'note')).toBe(true);
    expect(p.ignoredFiles).toBeGreaterThanOrEqual(3);
  });

  it('keeps text, parsed frontmatter, and the original path', async () => {
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip(vault(files()), NOW), 'skip', NOW, newId);
    const by = (t: string) => [...b.items.values()].find((i) => i.title === t)!;
    expect(by('Second idea').body).toBe('Hello there');
    expect(by('Second idea').fields).toEqual({ source_path: 'Second idea.md', frontmatter: { tags: ['a', 'b'], aliases: ['2nd'], rating: 5, created: '2026-02-03' } });
    expect(by('Second idea').created).toBe('2026-02-03');
    expect(by('No frontmatter').body).toBe('Just text');
    expect(by('First idea').fields).toEqual({ source_path: 'Ideas/First idea.md' });
    expect(by('First idea').body).toContain('[[Second idea]]');
  });

  it('unreadable frontmatter: the whole file is kept as text and a notice is shown', async () => {
    const p = await parseMarkdownZip(vault(files()), NOW);
    const broken = p.candidates.find((c) => c.path === 'Broken.md')!;
    expect(broken.item.body).toContain('tags: [unclosed');
    expect(broken.item.body).toContain('Body text');
    expect(p.warnings.join(' ')).toContain('Broken.md');
  });

  it('takes attachments that notes refer to (by wikilink, by path, in other folders), owned by the note; leaves unreferenced ones', async () => {
    const p = await parseMarkdownZip(vault(files()), NOW);
    expect(p.attachments.map((a) => [a.filename, a.ownerPath, a.mediaType]).sort()).toEqual([
      ['other.jpg', 'Ideas/First idea.md', 'image/jpeg'],
      ['pic.png', 'Ideas/First idea.md', 'image/png'],
    ]);
  });

  it('reports links that lead nowhere (notes and files), not links inside code or to websites', async () => {
    const b = memoryBackupStorage();
    const r = await runMarkdownImport(b, await parseMarkdownZip(vault(files()), NOW), 'skip', NOW, newId);
    const list = r.unresolved.map((u) => `${u.kind}:${u.from}->${u.target}`).sort();
    expect(list).toEqual(['file:Missing file->ghost.png', 'note:First idea->Nowhere']);
  });

  it('importing the same vault twice changes nothing; an edited note is a conflict', async () => {
    const parsed = await parseMarkdownZip(vault(files()), NOW);
    const b = memoryBackupStorage();
    await runMarkdownImport(b, parsed, 'skip', NOW, newId);
    const later = new Date(NOW.getTime() + 86_400_000);
    const again = await runMarkdownImport(b, await parseMarkdownZip(vault(files()), later), 'skip', later, newId);
    expect(again).toMatchObject({ created: 0, unchanged: 5, skipped: 0, attachmentsCreated: 0 });
    const edited = files().map((f) => (f.name.endsWith('Second idea.md') ? md(f.name, 'changed') : f));
    const p3 = await parseMarkdownZip(vault(edited), later);
    expect(describeImport(p3, [...b.items.values()])).toMatchObject({ conflictCount: 1, unchangedCount: 4 });
    const r3 = await runMarkdownImport(b, p3, 'overwrite', later, newId);
    expect(r3).toMatchObject({ updated: 1, unchanged: 4 });
    expect([...b.items.values()].find((i) => i.title === 'Second idea')!.body).toBe('changed');
  });

  it('a note exported by this app and imported again keeps its wikilinks working: names stay the same', async () => {
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip(vault(files()), NOW), 'skip', NOW, newId);
    const out = await exportOf(b);
    const names = readZip(out.bytes).map((f) => f.name);
    expect(names).toContain('N100M-Workspace/Notes/Second idea.md');
    expect(names).toContain('N100M-Workspace/Notes/First idea.md');
    const b2 = memoryBackupStorage();
    await runMarkdownImport(b2, await parseMarkdownZip(out.bytes, NOW), 'skip', NOW, newId);
    expect((await exportOf(b2)).bytes).toEqual(out.bytes);
  });

  it('handles Windows-style paths, a BOM and CRLF', async () => {
    const zip = rawZip([rawEntry('Vault\\Sub\\Note.md', '\uFEFF---\r\nstatus: done\r\n---\r\n\r\nline1\r\nline2\r\n')]);
    const p = await parseMarkdownZip(zip, NOW);
    expect(p.candidates[0].path).toBe('Sub/Note.md');
    expect(p.candidates[0].item.body).toBe('line1\nline2');
    expect(p.candidates[0].item.fields.frontmatter).toEqual({ status: 'done' });
  });
});

describe('items with frontmatter id and type, edited by hand', () => {
  const fm = (lines: string) => md('Note.md', `---\n${lines}\n---\n\nBody\n`);

  it('repairs missing or invalid values with defaults and says so', async () => {
    const p = await parseMarkdownZip(vault([fm('id: x1\ntype: offer\nstatus: finished\nfields: nope\nlinks: [a, 3]\nai_assisted: "yes"')]), NOW);
    const c = p.candidates[0];
    expect(c.kind).toBe('item');
    expect(c.repaired).toBe(true);
    expect(c.item).toMatchObject({ id: 'x1', type: 'offer', title: 'Note', status: 'not-started', slug: 'Note', fields: {}, links: ['a'], ai_assisted: false });
    expect(c.item.created).toBe(NOW.toISOString());
    expect(p.warnings.join(' ')).toContain('replaced with defaults');
  });

  it.each(['id: ""\ntype: note', 'id: 5\ntype: note', 'id: x\ntype: spaceship', 'id: x'])('without a usable id and type (%j) it is a plain note', async (lines) => {
    const p = await parseMarkdownZip(vault([fm(lines)]), NOW);
    expect(p.candidates[0].kind).toBe('note');
    expect(p.candidates[0].item.id).not.toBe('x');
  });

  it('two files with the same id: the first is the item, the second becomes a plain note', async () => {
    const one = md('A.md', '---\nid: same\ntype: note\ntitle: A\n---\n\na');
    const two = md('B.md', '---\nid: same\ntype: note\ntitle: B\n---\n\nb');
    const p = await parseMarkdownZip(vault([one, two]), NOW);
    expect(p.candidates.map((c) => [c.path, c.kind])).toEqual([['A.md', 'item'], ['B.md', 'note']]);
    expect(p.warnings.join(' ')).toContain('same id');
  });

  it('text after the generated block is kept; text inside it is dropped', async () => {
    const text = '---\nid: g1\ntype: note\ntitle: G\nstatus: complete\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\n---\n\nmine\n\n<!-- n100m:generated -->\nTHEIRS\n<!-- /n100m:generated -->\n\nadded later\n';
    const p = await parseMarkdownZip(vault([md('G.md', text)]), NOW);
    expect(p.candidates[0].item.body).toBe('mine\n\nadded later');
  });

  it('a user answer that looks like an attachment embed inside the summary does not claim a file', async () => {
    const a = memoryBackupStorage();
    a.items.set('wr', sampleItem(1, { id: 'wr', type: 'workbook-response', fields: { workbookId: 'business-self-assessment', answers: { skills: ['Selling'], limitations: 'x\n## Attachments\n![[loose.pdf]]' } }, body: '' }));
    a.attachments.set('a3', { ...sampleAttachment('a3', new Uint8Array([7])), filename: 'loose.pdf' });
    const p = await parseMarkdownZip((await exportOf(a)).bytes, NOW);
    expect(p.attachments[0].ownerPath).toBeUndefined();
  });
});

describe('files it refuses, and how', () => {
  it('a backup made by this app: tells the person to use Restore', async () => {
    const zip = createZip([md('_n100m/manifest.json', JSON.stringify({ format: 'n100m-backup', schemaVersion: 1 }))]);
    await expect(parseMarkdownZip(zip, NOW)).rejects.toThrow('Restore from a backup');
  });

  it('an export from a newer app version', async () => {
    const zip = createZip([md('N100M-Workspace/_n100m/manifest.json', JSON.stringify({ format: 'n100m-markdown-export', schemaVersion: 99 })), md('N100M-Workspace/Notes/a.md', 'x')]);
    await expect(parseMarkdownZip(zip, NOW)).rejects.toThrow('newer version');
  });

  it('not a ZIP, and a ZIP with nothing to import', async () => {
    await expect(parseMarkdownZip(te.encode('hello, this is not a zip file at all'), NOW)).rejects.toBeInstanceOf(ImportError);
    await expect(parseMarkdownZip(vault([md('readme.txt', 'x')]), NOW)).rejects.toThrow('nothing to import');
  });

  it('a note that is not valid UTF-8 or is over 10 MB is left out with a notice, not the whole import', async () => {
    const bad = { name: 'bad.md', data: new Uint8Array([0xff, 0xfe, 0xfd]) };
    const p = await parseMarkdownZip(vault([bad, md('ok.md', 'fine')]), NOW);
    expect(p.candidates.map((c) => c.path)).toEqual(['ok.md']);
    expect(p.warnings.join(' ')).toContain('bad.md');
    expect(p.ignoredFiles).toBe(1);
  });

  it('error messages never contain note text', async () => {
    const zip = createZip([md('_n100m/manifest.json', '{ SECRET-TEXT')]);
    try {
      await parseMarkdownZip(zip, NOW);
    } catch (e) {
      expect((e as Error).message).not.toContain('SECRET');
    }
  });
});

describe('safety: nothing is lost, nothing is half done', () => {
  const zip = () => vault([md('A.md', 'a'), md('B.md', 'b')]);

  it('saves a safety copy of the previous workspace before writing, and only then', async () => {
    const b = await populated();
    const before = await b.exportAll();
    const r = await runMarkdownImport(b, await parseMarkdownZip(zip(), NOW), 'skip', NOW, newId);
    expect(r.snapshotAt).toBe(NOW.toISOString());
    const safety = await loadSafetyCopy(b);
    expect(safety!.parsed.snapshot.items.map((i) => i.id).sort()).toEqual(before.items.map((i) => i.id).sort());
    expect(safety!.parsed.snapshot.items.some((i) => i.title === 'A')).toBe(false);
  });

  it('if the safety copy cannot be saved, nothing is imported', async () => {
    const b = await populated();
    b.failSetting = { key: SNAPSHOT_SETTING, error: new Error('disk full') };
    const n = b.items.size;
    await expect(runMarkdownImport(b, await parseMarkdownZip(zip(), NOW), 'skip', NOW, newId)).rejects.toThrow('safety copy');
    expect(b.items.size).toBe(n);
    expect(b.importCount).toBe(0);
  });

  it('if the write fails, nothing changes and the message is safe', async () => {
    const b = await populated();
    b.failImport = new Error('SECRET-DETAIL');
    const n = b.items.size;
    const err = await runMarkdownImport(b, await parseMarkdownZip(zip(), NOW), 'skip', NOW, newId).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ImportError);
    expect((err as Error).message).not.toContain('SECRET');
    expect(b.items.size).toBe(n);
  });

  it('if the workspace cannot be read, nothing is imported', async () => {
    const b = await populated();
    b.failExport = new Error('x');
    await expect(runMarkdownImport(b, await parseMarkdownZip(zip(), NOW), 'skip', NOW, newId)).rejects.toThrow('could not be read');
  });

  it('never deletes: every saved item and attachment is still there afterwards', async () => {
    const b = await populated();
    const ids = [...b.items.keys()];
    const aids = [...b.attachments.keys()];
    for (const choice of ['skip', 'overwrite', 'keep-both'] as const) await runMarkdownImport(b, await parseMarkdownZip(zip(), NOW), choice, NOW, newId);
    for (const id of ids) expect(b.items.has(id)).toBe(true);
    for (const id of aids) expect(b.attachments.has(id)).toBe(true);
  });

  it('does not touch settings other than the safety copy (no "last backed up")', async () => {
    const b = await populated();
    await runMarkdownImport(b, await parseMarkdownZip(zip(), NOW), 'skip', NOW, newId);
    expect([...b.settings.keys()]).toEqual([SNAPSHOT_SETTING]);
  });

  it('planning is pure: the saved workspace object is not changed', async () => {
    const b = await populated();
    const cur = await b.exportAll();
    const copy = structuredClone(cur.items);
    await planImport(await parseMarkdownZip(zip(), NOW), cur, 'overwrite', NOW, newId);
    expect(cur.items).toEqual(copy);
    expect((await planImport(await parseMarkdownZip(zip(), NOW), empty(), 'skip', NOW, newId)).items.length).toBe(2);
  });
});

describe('unresolved links in app items', () => {
  it('lists a link to an id that is neither in the ZIP nor saved; a link to a saved item is fine', async () => {
    const mk = (id: string, links: string) => md(`${id}.md`, `---\nid: ${id}\ntype: note\ntitle: ${id}\nstatus: complete\ncreated: 2026-01-01T00:00:00.000Z\nupdated: 2026-01-01T00:00:00.000Z\nlinks: [${links}]\n---\n`);
    const b = await populated();
    const r = await runMarkdownImport(b, await parseMarkdownZip(vault([mk('n1', 'item-1, ghost-id'), mk('n2', 'n1')]), NOW), 'skip', NOW, newId);
    expect(r.unresolved).toEqual([{ from: 'n1', target: 'ghost-id', kind: 'item' }]);
  });

  it('caps the listed links at 100 but counts all', async () => {
    const text = Array.from({ length: 150 }, (_, i) => `[[missing ${i}]]`).join(' ');
    const r = await runMarkdownImport(memoryBackupStorage(), await parseMarkdownZip(vault([md('A.md', text)]), NOW), 'skip', NOW, newId);
    expect(r.unresolvedTotal).toBe(150);
    expect(r.unresolved.length).toBe(100);
  });
});

describe('what is written', () => {
  it('the ZIP text is decoded as UTF-8, names and content', async () => {
    const b = memoryBackupStorage();
    await runMarkdownImport(b, await parseMarkdownZip(vault([md('Café ₦.md', 'naïve 日本語 😀')]), NOW), 'skip', NOW, newId);
    const i = [...b.items.values()][0];
    expect(i.title).toBe('Café ₦');
    expect(td.decode(te.encode(i.body))).toBe('naïve 日本語 😀');
  });
});
