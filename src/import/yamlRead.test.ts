import { describe, expect, it } from 'vitest';
import { normalise, toYamlMapping } from '../export/yaml';
import { parseYamlMapping, YamlReadError } from './yamlRead';

const read = parseYamlMapping;

describe('scalars', () => {
  it('reads strings, numbers, booleans and null', () => {
    expect(read('a: hello world\nb: 42\nc: -3.5\nd: 1.0e+21\ne: true\nf: false\ng: null\nh: ~\ni:')).toEqual({
      a: 'hello world', b: 42, c: -3.5, d: 1e21, e: true, f: false, g: null, h: null, i: null,
    });
  });

  it('keeps look-alikes as strings: dates, versions, leading zeros, yes/no/on/off, times', () => {
    expect(read('a: 2026-11-28\nb: 2026-11-28T10:00:00.000Z\nc: 1.2.3\nd: 007\ne: yes\nf: off\ng: 12:30\nh: .5\ni: 0x1f')).toEqual({
      a: '2026-11-28', b: '2026-11-28T10:00:00.000Z', c: '1.2.3', d: '007', e: 'yes', f: 'off', g: '12:30', h: '.5', i: '0x1f',
    });
  });

  it('reads double-quoted text with JSON and YAML escapes', () => {
    expect(read('a: "tab\\there \\"q\\" \\\\ \\u20a6 \\x41 \\n!"')).toEqual({ a: 'tab\there "q" \\ ₦ A \n!' });
  });

  it('reads single-quoted text, where two quotes mean one', () => {
    expect(read("a: 'it''s'\nb: ''")).toEqual({ a: "it's", b: '' });
  });

  it('quoted values stay strings even if they look like other types', () => {
    expect(read('a: "42"\nb: \'true\'\nc: "null"')).toEqual({ a: '42', b: 'true', c: 'null' });
  });

  it('allows a colon, apostrophe or hash inside plain text', () => {
    expect(read("a: Foo: bar\nb: it's fine\nc: a#b\nd: http://x.y/z")).toEqual({ a: 'Foo: bar', b: "it's fine", c: 'a#b', d: 'http://x.y/z' });
  });

  it('strips comments but not # inside quotes', () => {
    expect(read('a: 1 # one\nb: "x # y" # note\n# whole line\nc: \'p # q\'')).toEqual({ a: 1, b: 'x # y', c: 'p # q' });
  });

  it('reads quoted keys', () => {
    expect(read('"a b": 1\n\'c\': 2\n"n": 3')).toEqual({ 'a b': 1, c: 2, n: 3 });
  });

  it('a key named __proto__ is data, not a prototype change', () => {
    const v = read('__proto__: 1\nx: 2') as Record<string, unknown>;
    expect(Object.keys(v)).toEqual(['__proto__', 'x']);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('collections', () => {
  it('reads nested mappings and lists, in both indent styles', () => {
    expect(read('a:\n  b:\n    c: 1\n  d: [1, 2]\nlist:\n- x\n- y\nother:\n  - p\n  -\n    q: 1\n    r: 2\n  - - 1\n    - 2')).toEqual({
      a: { b: { c: 1 }, d: [1, 2] },
      list: ['x', 'y'],
      other: ['p', { q: 1, r: 2 }, [1, 2]],
    });
  });

  it('reads compact list items that start a mapping', () => {
    expect(read('people:\n  - name: Ada\n    age: 36\n  - name: "Bo: B"\n    tags: [a, b]')).toEqual({
      people: [{ name: 'Ada', age: 36 }, { name: 'Bo: B', tags: ['a', 'b'] }],
    });
  });

  it('reads one-line lists and mappings, including quotes, nesting, empties and trailing commas', () => {
    expect(read('a: [a, "b, c", \'d\', 1, true, null]\nb: {x: 1, y: [1, 2], "z w": "q"}\nc: []\nd: {}\ne: [1, 2,]\nf: [[1], {a: 2}]')).toEqual({
      a: ['a', 'b, c', 'd', 1, true, null], b: { x: 1, y: [1, 2], 'z w': 'q' }, c: [], d: {}, e: [1, 2], f: [[1], { a: 2 }],
    });
  });

  it('empty values are null', () => {
    expect(read('a:\nb:\n  c:\nd: [ ]')).toEqual({ a: null, b: { c: null }, d: [] });
  });

  it('reads an empty document as an empty mapping', () => {
    expect(read('')).toEqual({});
    expect(read('\n  \n# only a comment\n')).toEqual({});
  });

  it('accepts CRLF and a leading blank line', () => {
    expect(read('\r\na: 1\r\nb:\r\n  - x\r\n')).toEqual({ a: 1, b: ['x'] });
  });
});

describe('multi-line text', () => {
  it('literal blocks keep line breaks; chomping controls the end', () => {
    expect(read('a: |\n  one\n  two\nb: |-\n  one\n  two\nc: |+\n  one\n\nd: x')).toEqual({ a: 'one\ntwo\n', b: 'one\ntwo', c: 'one\n\n', d: 'x' });
  });

  it('folded blocks join lines with spaces and keep paragraph breaks', () => {
    expect(read('a: >\n  one\n  two\n\n  three\nb: >-\n  x\n  y')).toEqual({ a: 'one two\nthree\n', b: 'x y' });
  });

  it('keeps indentation beyond the block indent, and blank lines inside', () => {
    expect(read('a: |\n  top\n\n    indented\n  end')).toEqual({ a: 'top\n\n  indented\nend\n' });
  });

  it('block text inside a list', () => {
    expect(read('a:\n  - |\n    x\n    y\n  - z')).toEqual({ a: ['x\ny\n', 'z'] });
  });

  it('plain text may continue on the next lines', () => {
    expect(read('a: one\n  two\n\n  three\nb: next')).toEqual({ a: 'one two\nthree', b: 'next' });
  });
});

describe('refusing what it does not understand', () => {
  it.each([
    ['anchor', 'a: &x 1'],
    ['alias', 'a: *x'],
    ['tag', 'a: !!str 1'],
    ['repeated key', 'a: 1\na: 2'],
    ['repeated key in a one-line mapping', 'a: {x: 1, x: 2}'],
    ['tab indent', '\ta: 1'],
    ['a list at the top', '- a\n- b'],
    ['plain text at the top', 'just some words'],
    ['unclosed quote', 'a: "abc'],
    ['unclosed list', 'a: [1, 2'],
    ['unclosed mapping', 'a: {x: 1'],
    ['text after a quote', 'a: "x" y'],
    ['text after a list', 'a: [1] x'],
    ['bad escape', 'a: "\\q"'],
    ['bad unicode escape', 'a: "\\u12"'],
    ['unknown block header', 'a: |2\n  x'],
    ['stray indentation', 'a: 1\n    b: 2'],
    ['mixed list and keys', 'a: 1\n- b'],
    ['block text with a shallow line', 'a: |\n    x\n  y'],
  ])('%s', (_name, text) => {
    expect(() => read(text)).toThrow(YamlReadError);
  });

  it('refuses nesting deeper than 24 levels, so hostile input cannot overflow the stack', () => {
    expect(() => read(`a: ${'['.repeat(40)}${']'.repeat(40)}`)).toThrow(YamlReadError);
    const deep = Array.from({ length: 40 }, (_, i) => `${' '.repeat(i * 2)}k${i}:`).join('\n');
    expect(() => read(deep)).toThrow(YamlReadError);
  });

  it('error messages never contain the text of the note', () => {
    for (const secret of ['TOPSECRET-1', 'TOPSECRET-2', 'TOPSECRET-3']) {
      for (const text of [`a: "${secret}`, `a: &${secret} 1`, `${secret}`, `a: [${secret}`, `a: ${secret}\na: ${secret}`]) {
        try {
          read(text);
        } catch (e) {
          expect((e as Error).message).not.toContain(secret);
        }
      }
    }
  });
});

describe('reads what the exporter writes', () => {
  const roundTrip = (fields: Record<string, unknown>) => {
    const text = toYamlMapping(Object.entries(fields));
    expect(read(text)).toEqual(normalise(fields));
  };

  it('plain values', () => {
    roundTrip({ id: 'abc-1', slug: 'my slug', type: 'note', n: 0, big: 1e21, small: 1e-7, neg: -42.5, t: true, f: false, z: null });
  });

  it('strings that must be quoted', () => {
    roundTrip({
      a: '', b: 'yes', c: 'null', d: '42', e: '2026-11-28T10:00:00.000Z', f: ' padded ', g: 'a: b', h: '# not a comment', i: '- not a list',
      j: 'line1\nline2\r\nline3', k: 'tab\there', l: '"quoted" and \\ backslash', m: 'unicode ₦ é 日本語 😀', n: 'sep\u2028\u2029\u0085', o: '\u0000\u001f',
    });
  });

  it('awkward keys', () => {
    roundTrip({ 'a b': 1, n: 2, '123': 3, 'x:y': 4, '#h': 5, '': 6, 'ünï': 7, yes: 8 });
  });

  it('nested lists and mappings, with empties', () => {
    roundTrip({
      fields: {
        answers: { skills: ['selling', 'sourcing'], note: 'multi\nline', empty: [], em: {} },
        deep: [{ a: 1 }, [1, [2, [3]]], [], {}, null, 'x'],
        matrix: [[1, 2], [3, 4]],
      },
    });
  });

  it('a fuzz set of 300 generated values', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const chars = ['a', 'Z', '0', ' ', ':', '#', '-', '"', "'", '\\', '\n', '\t', '₦', '日', '😀', '[', ']', '{', '}', ',', '&', '*', '!', '|', '>', '%', '@', '`', '?'];
    const str = () => Array.from({ length: Math.floor(rnd() * 12) }, () => chars[Math.floor(rnd() * chars.length)]).join('');
    const value = (depth: number): unknown => {
      const r = rnd();
      if (depth > 3 || r < 0.45) return [str(), Math.floor(rnd() * 1000) - 500, rnd() < 0.5, null, rnd() * 1e6][Math.floor(rnd() * 5)];
      if (r < 0.7) return Array.from({ length: Math.floor(rnd() * 4) }, () => value(depth + 1));
      return Object.fromEntries(Array.from({ length: Math.floor(rnd() * 4) }, () => [str() || 'k', value(depth + 1)]));
    };
    for (let n = 0; n < 300; n++) roundTrip({ id: str() || 'x', fields: value(0) as never, extra: value(0) });
  });
});
