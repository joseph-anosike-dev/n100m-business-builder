// Minimal ZIP writer and reader (Task 010). No dependencies.
//
// Writes "stored" (uncompressed) archives, which every unzip tool and Obsidian-style workflow can open.
// `readZip` (synchronous) reads only what the app itself writes: stored entries, no encryption, no ZIP64.
// `readZipAsync` (Task 013) additionally unpacks deflate-compressed entries with the platform's
// DecompressionStream, so a ZIP made by Windows Explorer, macOS or an Obsidian vault tool can be imported.
// Anything else (encryption, ZIP64, other methods) is rejected with a clear message rather than guessed at.

export interface ZipFile {
  /** Path inside the archive, forward slashes, no leading slash. */
  name: string;
  data: Uint8Array;
}

export class ZipError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ZipError';
  }
}

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_END = 0x06054b50;
const FLAG_ENCRYPTED = 0x0001;
const FLAG_UTF8 = 0x0800;
const METHOD_DEFLATE = 8;
const MAX_ENTRIES = 0xffff;
const MAX_SIZE = 0xfffffffe;

const CRC_TABLE: Uint32Array = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function dosDateTime(d: Date): { time: number; date: number } {
  const year = Math.min(Math.max(d.getFullYear(), 1980), 2107);
  return {
    time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date: ((year - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
  };
}

/** Build a ZIP archive. Throws ZipError for names that cannot be stored or archives that are too large. */
export function createZip(files: readonly ZipFile[], now: Date = new Date()): Uint8Array {
  if (files.length > MAX_ENTRIES) throw new ZipError('Too many files for a ZIP archive.');
  const encoder = new TextEncoder();
  const { time, date } = dosDateTime(now);
  const seen = new Set<string>();
  const prepared = files.map((f) => {
    if (f.name === '' || f.name.startsWith('/') || f.name.includes('\\') || f.name.split('/').includes('..'))
      throw new ZipError('A file name inside the archive is not allowed.');
    if (seen.has(f.name)) throw new ZipError('Two files have the same name inside the archive.');
    seen.add(f.name);
    const nameBytes = encoder.encode(f.name);
    if (nameBytes.length > 0xffff) throw new ZipError('A file name inside the archive is too long.');
    return { nameBytes, data: f.data, crc: crc32(f.data) };
  });

  let total = 22;
  for (const p of prepared) total += 30 + p.nameBytes.length + p.data.length + 46 + p.nameBytes.length;
  if (total > MAX_SIZE) throw new ZipError('The archive would be too large (over 4 GB).');

  const out = new Uint8Array(total);
  const view = new DataView(out.buffer);
  let pos = 0;
  const offsets: number[] = [];
  for (const p of prepared) {
    offsets.push(pos);
    view.setUint32(pos, SIG_LOCAL, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, FLAG_UTF8, true);
    view.setUint16(pos + 8, 0, true);
    view.setUint16(pos + 10, time, true);
    view.setUint16(pos + 12, date, true);
    view.setUint32(pos + 14, p.crc, true);
    view.setUint32(pos + 18, p.data.length, true);
    view.setUint32(pos + 22, p.data.length, true);
    view.setUint16(pos + 26, p.nameBytes.length, true);
    view.setUint16(pos + 28, 0, true);
    out.set(p.nameBytes, pos + 30);
    out.set(p.data, pos + 30 + p.nameBytes.length);
    pos += 30 + p.nameBytes.length + p.data.length;
  }
  const centralStart = pos;
  prepared.forEach((p, i) => {
    view.setUint32(pos, SIG_CENTRAL, true);
    view.setUint16(pos + 4, 20, true);
    view.setUint16(pos + 6, 20, true);
    view.setUint16(pos + 8, FLAG_UTF8, true);
    view.setUint16(pos + 10, 0, true);
    view.setUint16(pos + 12, time, true);
    view.setUint16(pos + 14, date, true);
    view.setUint32(pos + 16, p.crc, true);
    view.setUint32(pos + 20, p.data.length, true);
    view.setUint32(pos + 24, p.data.length, true);
    view.setUint16(pos + 28, p.nameBytes.length, true);
    view.setUint16(pos + 30, 0, true);
    view.setUint16(pos + 32, 0, true);
    view.setUint16(pos + 34, 0, true);
    view.setUint16(pos + 36, 0, true);
    view.setUint32(pos + 38, 0, true);
    view.setUint32(pos + 42, offsets[i], true);
    out.set(p.nameBytes, pos + 46);
    pos += 46 + p.nameBytes.length;
  });
  view.setUint32(pos, SIG_END, true);
  view.setUint16(pos + 4, 0, true);
  view.setUint16(pos + 6, 0, true);
  view.setUint16(pos + 8, prepared.length, true);
  view.setUint16(pos + 10, prepared.length, true);
  view.setUint32(pos + 12, pos - centralStart, true);
  view.setUint32(pos + 16, centralStart, true);
  view.setUint16(pos + 20, 0, true);
  return out;
}

interface PendingInflate {
  /** Index in the result list where the inflated file goes. */
  index: number;
  name: string;
  raw: Uint8Array;
  crc: number;
  size: number;
}

/** Largest single file and largest total that readZipAsync will unpack (a guard against ZIP bombs). */
export const MAX_INFLATED_FILE = 100 * 1024 * 1024;
export const MAX_INFLATED_TOTAL = 300 * 1024 * 1024;

/**
 * Shared reader. Stored entries are returned complete and CRC-checked. When `allowInflate` is true, deflated
 * entries are returned as placeholders (data is empty) plus a list of the work still to do.
 */
function readEntries(bytes: Uint8Array, allowInflate: boolean): { files: ZipFile[]; pending: PendingInflate[] } {
  const bad = (why: string) => new ZipError(`This file is not a readable backup archive (${why}).`);
  if (bytes.length < 22) throw bad('too small');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let end = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 22 - 0xffff); i--) {
    if (view.getUint32(i, true) === SIG_END) {
      end = i;
      break;
    }
  }
  if (end < 0) throw bad('no ZIP directory found');

  const count = view.getUint16(end + 10, true);
  const centralSize = view.getUint32(end + 12, true);
  const centralStart = view.getUint32(end + 16, true);
  if (count === 0xffff || centralSize === 0xffffffff || centralStart === 0xffffffff)
    throw new ZipError('This ZIP uses a format that is not supported (ZIP64). Use a backup made by this app.');
  if (centralStart + centralSize > end) throw bad('directory out of range');

  const decoder = new TextDecoder('utf-8', { fatal: true });
  const files: ZipFile[] = [];
  const pending: PendingInflate[] = [];
  const seen = new Set<string>();
  let declaredTotal = 0;
  let pos = centralStart;
  for (let n = 0; n < count; n++) {
    if (pos + 46 > end || view.getUint32(pos, true) !== SIG_CENTRAL) throw bad('damaged directory');
    const flags = view.getUint16(pos + 8, true);
    const method = view.getUint16(pos + 10, true);
    const crc = view.getUint32(pos + 16, true);
    const compressed = view.getUint32(pos + 20, true);
    const size = view.getUint32(pos + 24, true);
    const nameLen = view.getUint16(pos + 28, true);
    const extraLen = view.getUint16(pos + 30, true);
    const commentLen = view.getUint16(pos + 32, true);
    const localOffset = view.getUint32(pos + 42, true);
    if (pos + 46 + nameLen + extraLen + commentLen > end) throw bad('damaged directory');
    if (flags & FLAG_ENCRYPTED) throw new ZipError('This ZIP is password-protected, which is not supported.');
    const deflated = allowInflate && method === METHOD_DEFLATE;
    if (method !== 0 && !deflated)
      throw new ZipError(
        allowInflate
          ? 'This ZIP uses a compression method that is not supported. Re-create it with the normal ZIP option.'
          : 'This ZIP uses compression, which is not supported. Use a backup made by this app.',
      );
    if ((!deflated && compressed !== size) || compressed === 0xffffffff || size === 0xffffffff || localOffset === 0xffffffff)
      throw bad('unsupported entry');

    let name: string;
    try {
      name = decoder.decode(bytes.subarray(pos + 46, pos + 46 + nameLen));
    } catch {
      throw bad('a file name is not valid text');
    }
    if (seen.has(name)) throw bad('duplicate file names');
    seen.add(name);

    if (localOffset + 30 > centralStart || view.getUint32(localOffset, true) !== SIG_LOCAL) throw bad('damaged entry');
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    if (dataStart + compressed > centralStart) throw bad('entry out of range');
    const isDirectory = name.endsWith('/');
    if (deflated) {
      if (size > MAX_INFLATED_FILE)
        throw new ZipError(`A file in this ZIP is too large to open here ("${name.slice(0, 80)}").`);
      declaredTotal += size;
      if (declaredTotal > MAX_INFLATED_TOTAL) throw new ZipError('The files in this ZIP are too large to open here.');
      if (!isDirectory) {
        pending.push({ index: files.length, name, raw: bytes.slice(dataStart, dataStart + compressed), crc, size });
        files.push({ name, data: new Uint8Array(0) });
      }
    } else {
      const data = bytes.slice(dataStart, dataStart + size);
      if (crc32(data) !== crc) throw bad(`checksum mismatch in "${name.slice(0, 80)}"`);
      if (!isDirectory) files.push({ name, data });
    }
    pos += 46 + nameLen + extraLen + commentLen;
  }
  return { files, pending };
}

/**
 * Read a ZIP archive made by this app. Every entry's size and CRC are checked. Throws ZipError with a
 * plain-language message for anything that is not a readable, stored, unencrypted, non-ZIP64 archive.
 */
export function readZip(bytes: Uint8Array): ZipFile[] {
  return readEntries(bytes, false).files;
}

async function inflateRaw(entry: PendingInflate): Promise<Uint8Array> {
  const damaged = () => new ZipError(`This ZIP is damaged: "${entry.name.slice(0, 80)}" could not be unpacked.`);
  if (typeof DecompressionStream === 'undefined')
    throw new ZipError('This device cannot unpack compressed ZIP files. Use a ZIP made with no compression, or a backup made by this app.');
  const stream = new DecompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  // A damaged stream also fails the reader below, which is where the error is reported.
  const written = writer
    .write(entry.raw as BufferSource)
    .then(() => writer.close())
    .catch(() => undefined);
  const reader = stream.readable.getReader();
  const out = new Uint8Array(entry.size);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > entry.size) throw new ZipError(`This ZIP is damaged: "${entry.name.slice(0, 80)}" is larger than it says.`);
      out.set(value, length);
      length += value.length;
    }
  } catch (e) {
    await reader.cancel().catch(() => undefined);
    await written;
    throw e instanceof ZipError ? e : damaged();
  }
  await written;
  if (length !== entry.size) throw damaged();
  if (crc32(out) !== entry.crc) throw new ZipError(`This file is not a readable archive (checksum mismatch in "${entry.name.slice(0, 80)}").`);
  return out;
}

/**
 * Like readZip, but also unpacks deflate-compressed entries (what Windows, macOS and most tools produce).
 * Sizes are bounded (MAX_INFLATED_FILE, MAX_INFLATED_TOTAL) and a file that turns out larger than its header
 * says is rejected, so a crafted archive cannot exhaust memory. Throws ZipError.
 */
export async function readZipAsync(bytes: Uint8Array): Promise<ZipFile[]> {
  const { files, pending } = readEntries(bytes, true);
  for (const entry of pending) files[entry.index] = { name: entry.name, data: await inflateRaw(entry) };
  return files;
}

/** Standard base64 of bytes, built in chunks so large files do not overflow the call stack. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  return btoa(binary);
}
