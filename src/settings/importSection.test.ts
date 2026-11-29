import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ImportPreview, ImportReport } from '../import/markdownImport';
import { ImportSectionView, type ImportStatus } from './ImportSectionView';

const noop = () => {};
const view = (status: ImportStatus, choice: 'skip' | 'overwrite' | 'keep-both' = 'skip') =>
  renderToStaticMarkup(
    createElement(ImportSectionView, { status, choice, onChoice: noop, onChooseFile: noop, onConfirm: noop, onCancel: noop }),
  );

const preview = (o: Partial<ImportPreview> = {}): ImportPreview => ({
  source: 'vault', items: 0, plainNotes: 3, attachments: 2, ignoredFiles: 0, newCount: 3, unchangedCount: 0, conflictCount: 0, warnings: [], ...o,
});
const report = (o: Partial<ImportReport> = {}): ImportReport => ({
  created: 2, updated: 1, skipped: 0, unchanged: 4, copies: 0, renamed: 0, attachmentsCreated: 1, attachmentsUnchanged: 0,
  attachmentsSkipped: 0, unresolved: [], unresolvedTotal: 0, ignoredFiles: 0, warnings: [], snapshotAt: '2026-11-28T10:00:00.000Z', ...o,
});

describe('Import section', () => {
  it('idle: explains itself, says it is not a restore, never deletes, and offers an enabled button', () => {
    const html = view({ kind: 'idle' });
    expect(html).toContain('Import Markdown');
    expect(html).toContain('Import Markdown ZIP');
    expect(html).toContain('Nothing is ever deleted');
    expect(html).toContain('Restore from a backup');
    expect(html).toContain('accept=".zip');
    expect(html).not.toContain('disabled');
    expect(html).not.toContain('role="alert"');
  });

  it('working: disables the button and says what is happening', () => {
    expect(view({ kind: 'working', what: 'read' })).toContain('Reading the ZIP');
    const importing = view({ kind: 'working', what: 'import' });
    expect(importing).toContain('Importing…');
    expect(importing).toContain('disabled');
  });

  it('confirm: shows counts, what happens to each group, and no choice when nothing conflicts', () => {
    const html = view({ kind: 'confirm', fileName: 'vault.zip', preview: preview() });
    expect(html).toContain('Import vault.zip?');
    expect(html).toContain('3 notes');
    expect(html).toContain('2 attachments');
    expect(html).toContain('3 notes are not here yet');
    expect(html).toContain('role="alertdialog"');
    expect(html).not.toContain('type="radio"');
    expect(html).toContain('>Import<');
    expect(html).toContain('>Cancel<');
  });

  it('confirm with conflicts: offers skip, overwrite and keep both, with the chosen one checked', () => {
    const html = view({ kind: 'confirm', fileName: 'a.zip', preview: preview({ conflictCount: 2, newCount: 1 }) }, 'overwrite');
    expect(html.match(/type="radio"/g)?.length).toBe(3);
    for (const w of ['Skip.', 'Overwrite.', 'Keep both.']) expect(html).toContain(w);
    expect(html.match(/checked=""/g)?.length).toBe(1);
    expect(html).toMatch(/value="overwrite"[^>]*checked=""|checked=""[^>]*value="overwrite"/);
    expect(html).toContain('2 notes are already here but different');
  });

  it('confirm for an export from this app: says so, with the date and the split of notes', () => {
    const html = view({ kind: 'confirm', fileName: 'e.zip', preview: preview({ source: 'n100m-export', exportedAt: '2026-03-09T10:00:00.000Z', items: 2, plainNotes: 1 }) });
    expect(html).toContain('An export from this app');
    expect(html).toContain('2 from this app, 1 other');
  });

  it('confirm: singular wording, ignored files and warnings, and a cap on notices', () => {
    const html = view({
      kind: 'confirm', fileName: 'x.zip',
      preview: preview({ plainNotes: 1, attachments: 0, newCount: 1, ignoredFiles: 1, warnings: ['w1', 'w2', 'w3', 'w4', 'w5', 'w6', 'w7'] }),
    });
    expect(html).toContain('1 note ');
    expect(html).toContain('1 note is not here yet');
    expect(html).toContain('1 other file is not notes');
    expect(html).toContain('w5');
    expect(html).not.toContain('w6');
    expect(html).toContain('and 2 more notices');
  });

  it('imported: reports each count and the safety copy', () => {
    const html = view({ kind: 'imported', report: report() });
    expect(html).toContain('Import finished.');
    expect(html).toContain('2 notes added');
    expect(html).toContain('1 note');
    expect(html).toContain('4 notes already');
    expect(html).toContain('1 attachment added');
    expect(html).toContain('A copy of what was here before was saved first');
    expect(html).toContain('role="status"');
  });

  it('imported with nothing to write: says nothing was changed', () => {
    const html = view({ kind: 'imported', report: report({ created: 0, updated: 0, snapshotAt: undefined }) });
    expect(html).toContain('Nothing needed to be written');
    expect(html).not.toContain('saved first (');
  });

  it('imported: renamed notes, skipped attachments and copies are explained', () => {
    const html = view({ kind: 'imported', report: report({ renamed: 2, attachmentsSkipped: 1, copies: 1 }) });
    expect(html).toContain('2 notes were given a new name');
    expect(html).toContain('1 attachment was skipped');
    expect(html).toContain('(1 copy)');
  });

  it('imported: lists unresolved links, at most ten, with the true total', () => {
    const unresolved = Array.from({ length: 12 }, (_, i) => ({ from: `From ${i}`, target: `Target ${i}`, kind: 'note' as const }));
    const html = view({ kind: 'imported', report: report({ unresolved, unresolvedTotal: 15 }) });
    expect(html).toContain('15 links lead to something');
    expect(html).toContain('From 9');
    expect(html).not.toContain('From 10');
    expect(html).toContain('and 5 more');
  });

  it('escapes text from files (titles, link targets, warnings, file names)', () => {
    const evil = '<img src=x onerror=alert(1)>';
    const html = view({
      kind: 'imported',
      report: report({ unresolved: [{ from: evil, target: evil, kind: 'note' }], unresolvedTotal: 1, warnings: [evil] }),
    }) + view({ kind: 'confirm', fileName: evil, preview: preview({ warnings: [evil] }) });
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img');
  });

  it('error: shows the message as an alert', () => {
    const html = view({ kind: 'error', message: 'This file is a backup.' });
    expect(html).toContain('role="alert"');
    expect(html).toContain('This file is a backup.');
  });
});
