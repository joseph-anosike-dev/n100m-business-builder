import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { randomId, sha256, stableId, toHex } from './hash';

const te = new TextEncoder();

describe('sha256', () => {
  it.each([
    ['', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'],
    ['abc', 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'],
    ['abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq', '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1'],
  ])('matches the published vector for %j', (input, hex) => {
    expect(toHex(sha256(te.encode(input)))).toBe(hex);
  });

  it('matches node:crypto for every length around the 55, 56, 63, 64 and 65 byte padding boundaries', () => {
    for (let n = 0; n <= 200; n++) {
      const data = new Uint8Array(n).map((_, i) => (i * 7 + n) & 0xff);
      expect(toHex(sha256(data))).toBe(createHash('sha256').update(data).digest('hex'));
    }
  });

  it('matches node:crypto for a large input (3 MB)', () => {
    const data = new Uint8Array(3 * 1024 * 1024).map((_, i) => (i * 13) & 0xff);
    expect(toHex(sha256(data))).toBe(createHash('sha256').update(data).digest('hex'));
  });

  it('hashing several parts equals hashing their concatenation', () => {
    const a = te.encode('hello ');
    const b = te.encode('world');
    expect(toHex(sha256(a, b))).toBe(toHex(sha256(te.encode('hello world'))));
  });
});

describe('stableId', () => {
  it('is the same for the same input and has the UUID shape with version 5 and variant bits', () => {
    const id = stableId('note', 'Projects/Idea.md');
    expect(id).toBe(stableId('note', 'Projects/Idea.md'));
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('differs when any part differs, including bytes', () => {
    const base = stableId('a', 'b', new Uint8Array([1, 2, 3]));
    expect(stableId('a', 'c', new Uint8Array([1, 2, 3]))).not.toBe(base);
    expect(stableId('a', 'b', new Uint8Array([1, 2, 4]))).not.toBe(base);
    expect(stableId('x', 'b', new Uint8Array([1, 2, 3]))).not.toBe(base);
  });

  it('cannot be confused by moving text between parts', () => {
    expect(stableId('ab', 'c')).not.toBe(stableId('a', 'bc'));
    expect(stableId('', 'abc')).not.toBe(stableId('abc', ''));
  });

  it('treats a string and its UTF-8 bytes alike', () => {
    expect(stableId('é')).toBe(stableId(te.encode('é')));
  });
});

describe('randomId', () => {
  it('returns distinct version 4 UUIDs', () => {
    const ids = new Set(Array.from({ length: 200 }, () => randomId()));
    expect(ids.size).toBe(200);
    for (const id of ids) expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});
