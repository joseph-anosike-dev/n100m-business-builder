// Builds ZIP archives that createZip cannot: deflate-compressed entries and hand-damaged headers. Tests only.

import { crc32, type ZipFile } from './zip';

async function deflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new CompressionStream('deflate-raw');
  const writer = stream.writable.getWriter();
  void writer.write(data as BufferSource).then(() => writer.close());
  const chunks: Uint8Array[] = [];
  const reader = stream.readable.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
  }
  const out = new Uint8Array(chunks.reduce((n, c) => n + c.length, 0));
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}

export interface RawEntry {
  name: string;
  /** Bytes as stored in the archive (already compressed for method 8). */
  raw: Uint8Array;
  method: 0 | 8 | number;
  /** What the header claims. Defaults to the real values. */
  crc: number;
  size: number;
  flags?: number;
}

/** Write an archive from entries whose header values are given explicitly, so tests can lie in them. */
export function rawZip(entries: RawEntry[]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const e of entries) {
    const name = enc.encode(e.name);
    const local = new Uint8Array(30 + name.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800 | (e.flags ?? 0), true);
    lv.setUint16(8, e.method, true);
    lv.setUint32(14, e.crc, true);
    lv.setUint32(18, e.raw.length, true);
    lv.setUint32(22, e.size, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    const c = new Uint8Array(46 + name.length);
    const cv = new DataView(c.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800 | (e.flags ?? 0), true);
    cv.setUint16(10, e.method, true);
    cv.setUint32(16, e.crc, true);
    cv.setUint32(20, e.raw.length, true);
    cv.setUint32(24, e.size, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    c.set(name, 46);
    parts.push(local, e.raw);
    central.push(c);
    offset += local.length + e.raw.length;
  }
  const centralSize = central.reduce((n, c) => n + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Like createZip, but every file is deflate-compressed, the way Windows, macOS and most tools write ZIPs. */
export async function createDeflatedZip(files: readonly ZipFile[]): Promise<Uint8Array> {
  const entries: RawEntry[] = [];
  for (const f of files)
    entries.push({ name: f.name, raw: await deflateRaw(f.data), method: 8, crc: crc32(f.data), size: f.data.length });
  return rawZip(entries);
}

/** A mix: names listed in `stored` are written uncompressed, the rest deflated. */
export async function createMixedZip(files: readonly ZipFile[], stored: ReadonlySet<string>): Promise<Uint8Array> {
  const entries: RawEntry[] = [];
  for (const f of files)
    entries.push(
      stored.has(f.name)
        ? { name: f.name, raw: f.data, method: 0, crc: crc32(f.data), size: f.data.length }
        : { name: f.name, raw: await deflateRaw(f.data), method: 8, crc: crc32(f.data), size: f.data.length },
    );
  return rawZip(entries);
}

export { deflateRaw };
