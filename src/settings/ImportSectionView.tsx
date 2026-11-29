import { useRef } from 'react';
import type { ConflictChoice, ImportPreview, ImportReport } from '../import/markdownImport';
import { formatWhen } from './BackupSectionView';

export type ImportStatus =
  | { kind: 'idle' }
  | { kind: 'working'; what: 'read' | 'import' }
  | { kind: 'confirm'; fileName: string; preview: ImportPreview }
  | { kind: 'imported'; report: ImportReport }
  | { kind: 'error'; message: string };

function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

const CHOICES: Array<{ value: ConflictChoice; label: string; help: string }> = [
  { value: 'skip', label: 'Skip', help: 'Keep what is here. The imported version is not saved.' },
  { value: 'overwrite', label: 'Overwrite', help: 'Replace what is here with the imported version.' },
  { value: 'keep-both', label: 'Keep both', help: 'Save the imported version as a separate copy.' },
];

const SHOWN_WARNINGS = 5;
const SHOWN_LINKS = 10;

export interface ImportSectionViewProps {
  status: ImportStatus;
  choice: ConflictChoice;
  onChoice: (choice: ConflictChoice) => void;
  onChooseFile: (file: File) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Presentation only, so every state can be rendered in tests. */
export function ImportSectionView(p: ImportSectionViewProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const busy = p.status.kind === 'working';
  const confirming = p.status.kind === 'confirm';
  return (
    <section className="card" aria-labelledby="import-title">
      <h2 id="import-title" className="card__title">
        Import Markdown
      </h2>
      <p className="muted">
        Bring in a ZIP of Markdown notes: an export from this app, or a folder of notes from Obsidian or another
        notes app. Notes made by this app are matched to what is already here. Any other note is added as a new note.
        Nothing is ever deleted, and a copy of your current data is saved first.
      </p>
      <p className="muted">This is not how you restore a backup. Use Restore from a backup for that.</p>
      <div className="backup__actions">
        <button type="button" className="btn" onClick={() => inputRef.current?.click()} disabled={busy || confirming}>
          {p.status.kind === 'working' && p.status.what === 'read' ? 'Reading the ZIP…' : 'Import Markdown ZIP'}
        </button>
        <input
          ref={inputRef}
          type="file"
          hidden
          accept=".zip,application/zip,application/x-zip-compressed"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) p.onChooseFile(file);
          }}
        />
      </div>

      {p.status.kind === 'working' && p.status.what === 'import' ? (
        <p role="status" className="muted">
          Importing…
        </p>
      ) : null}

      {p.status.kind === 'confirm' ? <Confirm {...p} status={p.status} /> : null}

      {p.status.kind === 'imported' ? <Done report={p.status.report} /> : null}

      {p.status.kind === 'error' ? (
        <div className="wb-banner" role="alert">
          <p>{p.status.message}</p>
        </div>
      ) : null}
    </section>
  );
}

function Confirm(p: ImportSectionViewProps & { status: Extract<ImportStatus, { kind: 'confirm' }> }) {
  const { fileName, preview } = p.status;
  const total = preview.items + preview.plainNotes;
  return (
    <div className="wb-banner" role="alertdialog" aria-labelledby="import-confirm-title">
      <p id="import-confirm-title">
        <strong>Import {fileName}?</strong>
      </p>
      <p>
        {preview.source === 'n100m-export'
          ? `An export from this app${preview.exportedAt ? `, made on ${formatWhen(preview.exportedAt)}` : ''}. `
          : 'A ZIP of Markdown notes. '}
        It holds {plural(total, 'note', 'notes')}
        {preview.plainNotes > 0 && preview.items > 0
          ? ` (${preview.items} from this app, ${preview.plainNotes} other)`
          : ''}
        {preview.attachments > 0 ? ` and ${plural(preview.attachments, 'attachment', 'attachments')}` : ''}.
      </p>
      <ul>
        <li>{plural(preview.newCount, 'note is', 'notes are')} not here yet and will be added.</li>
        <li>
          {plural(preview.unchangedCount, 'note is', 'notes are')} already here and identical, so nothing changes for{' '}
          {preview.unchangedCount === 1 ? 'it' : 'them'}.
        </li>
        <li>
          {plural(preview.conflictCount, 'note is', 'notes are')} already here but different.
        </li>
      </ul>
      {preview.ignoredFiles > 0 ? (
        <p className="muted">
          {plural(preview.ignoredFiles, 'other file is', 'other files are')} not notes or attachments and will be left
          out.
        </p>
      ) : null}
      {preview.warnings.slice(0, SHOWN_WARNINGS).map((w) => (
        <p key={w} className="muted">
          {w}
        </p>
      ))}
      {preview.warnings.length > SHOWN_WARNINGS ? (
        <p className="muted">and {preview.warnings.length - SHOWN_WARNINGS} more notices.</p>
      ) : null}
      {preview.conflictCount > 0 ? (
        <fieldset className="wb-options">
          <legend>For notes that are already here but different:</legend>
          {CHOICES.map((c) => (
            <label key={c.value} className="wb-option">
              <input
                type="radio"
                name="import-conflict"
                value={c.value}
                checked={p.choice === c.value}
                onChange={() => p.onChoice(c.value)}
              />
              <span>
                <strong>{c.label}.</strong> {c.help}
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <div className="backup__actions">
        <button type="button" className="btn btn--primary" onClick={p.onConfirm}>
          Import
        </button>
        <button type="button" className="btn" onClick={p.onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function Done({ report }: { report: ImportReport }) {
  const attachments = report.attachmentsCreated;
  return (
    <div className="wb-complete" role="status">
      <p>
        <strong>Import finished.</strong> {plural(report.created, 'note', 'notes')} added
        {report.copies > 0 ? ` (${plural(report.copies, 'copy', 'copies')})` : ''}, {plural(report.updated, 'note', 'notes')}{' '}
        replaced, {plural(report.skipped, 'note', 'notes')} skipped, {plural(report.unchanged, 'note', 'notes')} already
        here and unchanged. {plural(attachments, 'attachment', 'attachments')} added.
        {report.snapshotAt
          ? ` A copy of what was here before was saved first (${formatWhen(report.snapshotAt)}).`
          : ' Nothing needed to be written, so nothing was changed.'}
      </p>
      {report.renamed > 0 ? (
        <p>
          {plural(report.renamed, 'note was', 'notes were')} given a new name because the name was already in use.
        </p>
      ) : null}
      {report.attachmentsSkipped > 0 ? (
        <p>{plural(report.attachmentsSkipped, 'attachment was', 'attachments were')} skipped along with the note {report.attachmentsSkipped === 1 ? 'it belongs' : 'they belong'} to.</p>
      ) : null}
      {report.unresolvedTotal > 0 ? (
        <div>
          <p>
            {plural(report.unresolvedTotal, 'link leads', 'links lead')} to something that is not in the ZIP or in your
            saved notes. They were kept as they are:
          </p>
          <ul>
            {report.unresolved.slice(0, SHOWN_LINKS).map((u, i) => (
              <li key={`${u.from}|${u.target}|${i}`}>
                {u.from} &rarr; {u.target}
              </li>
            ))}
          </ul>
          {report.unresolvedTotal > SHOWN_LINKS ? <p>and {report.unresolvedTotal - SHOWN_LINKS} more.</p> : null}
        </div>
      ) : null}
      {report.warnings.slice(0, SHOWN_WARNINGS).map((w) => (
        <p key={w}>{w}</p>
      ))}
    </div>
  );
}
