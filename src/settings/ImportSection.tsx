import { useState } from 'react';
import {
  describeImport,
  ImportError,
  parseMarkdownZip,
  runMarkdownImport,
  type ConflictChoice,
  type ParsedMarkdownImport,
} from '../import/markdownImport';
import { getStorage } from '../storage';
import { ImportSectionView, type ImportStatus } from './ImportSectionView';

function messageOf(e: unknown, fallback: string): string {
  return e instanceof ImportError ? e.message : fallback;
}

export function ImportSection() {
  const [status, setStatus] = useState<ImportStatus>({ kind: 'idle' });
  const [choice, setChoice] = useState<ConflictChoice>('skip');
  // Kept outside the status so the confirm screen can render from plain data.
  const [parsed, setParsed] = useState<ParsedMarkdownImport | undefined>(undefined);

  const onChooseFile = (file: File) => {
    setStatus({ kind: 'working', what: 'read' });
    setChoice('skip');
    file
      .arrayBuffer()
      .then(async (buf) => {
        const result = await parseMarkdownZip(new Uint8Array(buf));
        const saved = await getStorage().queryItems();
        setParsed(result);
        setStatus({ kind: 'confirm', fileName: file.name, preview: describeImport(result, saved) });
      })
      .catch((e: unknown) =>
        setStatus({ kind: 'error', message: messageOf(e, 'That file could not be read. Nothing was changed.') }),
      );
  };

  const onConfirm = () => {
    if (status.kind !== 'confirm' || !parsed) return;
    setStatus({ kind: 'working', what: 'import' });
    runMarkdownImport(getStorage(), parsed, choice)
      .then((report) => {
        setParsed(undefined);
        setStatus({ kind: 'imported', report });
      })
      .catch((e: unknown) => setStatus({ kind: 'error', message: messageOf(e, 'The import failed. Nothing was changed.') }));
  };

  return (
    <ImportSectionView
      status={status}
      choice={choice}
      onChoice={setChoice}
      onChooseFile={onChooseFile}
      onConfirm={onConfirm}
      onCancel={() => {
        setParsed(undefined);
        setStatus({ kind: 'idle' });
      }}
    />
  );
}
