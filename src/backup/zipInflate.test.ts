import { describe, expect, it } from 'vitest';
import { crc32, createZip, MAX_INFLATED_FILE, readZip, readZipAsync, ZipError } from './zip';
import { createDeflatedZip, createMixedZip, deflateRaw, rawZip } from './testZip';

const te = new TextEncoder();
const td = new TextDecoder();
const text = (s: string) => te.encode(s);

const files = [
  { name: 'a.md', data: text('# Hello\n'.repeat(500)) },
  { name: 'dir/b.md', data: text('é ₦ 日本語') },
  { name: 'empty.txt', data: new Uint8Array(0) },
  { name: '_attachments/bin.dat', data: new Uint8Array(5000).map((_, i) => (i * 31) & 0xff) },
];

describe('readZipAsync: deflate-compressed archives', () => {
  it('reads a deflated archive back to the original files', async () => {
    const zip = await createDeflatedZip(files);
    const out = await readZipAsync(zip);
    expect(out.map((f) => f.name)).toEqual(files.map((f) => f.name));
    out.forEach((f, i) => expect(f.data).toEqual(files[i].data));
  });

  it('the deflated archive is really smaller (so the test exercises compression)', async () => {
    const zip = await createDeflatedZip([files[0]]);
    expect(zip.length).toBeLessThan(files[0].data.length / 2);
  });

  it('reads archives that mix stored and deflated entries, in order', async () => {
    const zip = await createMixedZip(files, new Set(['dir/b.md', 'empty.txt']));
    const out = await readZipAsync(zip);
    expect(out.map((f) => f.name)).toEqual(files.map((f) => f.name));
    out.forEach((f, i) => expect(f.data).toEqual(files[i].data));
  });

  it('also reads the archives this app writes (stored)', async () => {
    const out = await readZipAsync(createZip(files));
    out.forEach((f, i) => expect(f.data).toEqual(files[i].data));
  });

  it('the synchronous readZip still refuses compression, with its original message', async () => {
    const zip = await createDeflatedZip([files[1]]);
    expect(() => readZip(zip)).toThrow('uses compression');
  });

  it('skips directory entries', async () => {
    const dir = { name: 'folder/', raw: new Uint8Array(0), method: 0, crc: 0, size: 0 };
    const f = files[1];
    const zip = rawZip([dir, { name: 'folder/b.md', raw: await deflateRaw(f.data), method: 8, crc: crc32(f.data), size: f.data.length }]);
    expect((await readZipAsync(zip)).map((x) => x.name)).toEqual(['folder/b.md']);
  });
});

describe('readZipAsync: damaged and hostile archives', () => {
  const good = async () => {
    const data = text('x'.repeat(2000));
    return { data, raw: await deflateRaw(data) };
  };

  it('rejects compressed data that is cut short', async () => {
    const { data, raw } = await good();
    const zip = rawZip([{ name: 'a.md', raw: raw.slice(0, Math.floor(raw.length / 2)), method: 8, crc: crc32(data), size: data.length }]);
    await expect(readZipAsync(zip)).rejects.toBeInstanceOf(ZipError);
  });

  it('rejects compressed data that is garbage', async () => {
    const zip = rawZip([{ name: 'a.md', raw: new Uint8Array(200).fill(0xff), method: 8, crc: 1, size: 500 }]);
    await expect(readZipAsync(zip)).rejects.toBeInstanceOf(ZipError);
  });

  it('rejects a file that unpacks larger than its header says (decompression bomb)', async () => {
    const { data, raw } = await good();
    const zip = rawZip([{ name: 'a.md', raw, method: 8, crc: crc32(data), size: 10 }]);
    await expect(readZipAsync(zip)).rejects.toThrow('larger than it says');
  });

  it('rejects a file that unpacks smaller than its header says', async () => {
    const { data, raw } = await good();
    const zip = rawZip([{ name: 'a.md', raw, method: 8, crc: crc32(data), size: data.length + 50 }]);
    await expect(readZipAsync(zip)).rejects.toBeInstanceOf(ZipError);
  });

  it('rejects a wrong checksum', async () => {
    const { data, raw } = await good();
    const zip = rawZip([{ name: 'a.md', raw, method: 8, crc: crc32(data) ^ 1, size: data.length }]);
    await expect(readZipAsync(zip)).rejects.toThrow('checksum mismatch');
  });

  it('rejects a header that declares a file over the size limit, without unpacking anything', async () => {
    const zip = rawZip([{ name: 'big.bin', raw: new Uint8Array(10), method: 8, crc: 0, size: MAX_INFLATED_FILE + 1 }]);
    await expect(readZipAsync(zip)).rejects.toThrow('too large');
  });

  it('rejects archives whose declared total is over the limit', async () => {
    const n = 4;
    const each = Math.floor(MAX_INFLATED_FILE * 0.9);
    const zip = rawZip(Array.from({ length: n }, (_, i) => ({ name: `f${i}.bin`, raw: new Uint8Array(4), method: 8, crc: 0, size: each })));
    await expect(readZipAsync(zip)).rejects.toThrow('too large');
  });

  it('rejects methods it cannot unpack', async () => {
    const zip = rawZip([{ name: 'a.md', raw: new Uint8Array(4), method: 12, crc: 0, size: 4 }]);
    await expect(readZipAsync(zip)).rejects.toThrow('compression method');
  });

  it('rejects password-protected entries', async () => {
    const { data, raw } = await good();
    const zip = rawZip([{ name: 'a.md', raw, method: 8, crc: crc32(data), size: data.length, flags: 1 }]);
    await expect(readZipAsync(zip)).rejects.toThrow('password');
  });

  it('only ever throws ZipError for 150 randomly corrupted deflated archives', async () => {
    const base = await createDeflatedZip(files);
    let seed = 12345;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let n = 0; n < 150; n++) {
      const copy = base.slice();
      for (let k = 0; k < 1 + Math.floor(rnd() * 4); k++) copy[Math.floor(rnd() * copy.length)] ^= 1 << Math.floor(rnd() * 8);
      try {
        await readZipAsync(copy);
      } catch (e) {
        expect(e).toBeInstanceOf(ZipError);
      }
    }
  });

  it('text is decoded as UTF-8 by callers: names survive', async () => {
    const zip = await createDeflatedZip([{ name: 'é/日本.md', data: text('x') }]);
    expect(td.decode((await readZipAsync(zip))[0].data)).toBe('x');
    expect((await readZipAsync(zip))[0].name).toBe('é/日本.md');
  });
});
