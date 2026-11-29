// Small YAML reader for note frontmatter (Task 013). Input only; src/export/yaml.ts is the writer.
//
// It reads everything the writer produces, plus the YAML that people and Obsidian's Properties panel normally
// write: nested mappings and lists (block and one-line flow style), plain, 'single' and "double" quoted
// scalars, `|` and `>` block text, comments, and plain text that continues on the next line.
//
// Deliberately NOT supported (rejected with a YamlReadError, never guessed at): anchors, aliases, tags,
// multiple documents, complex keys, quoted text that spans lines, tab indentation, block-scalar indentation
// indicators. A note whose frontmatter cannot be read is imported as a plain note with its text kept
// (see markdownImport.ts), so rejecting is always safe.
//
// Values come back as JSON-like data. Dates and timestamps stay strings, so what was written is what is read.

const MAX_DEPTH = 24;

export class YamlReadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'YamlReadError';
  }
}

interface Cursor {
  lines: string[];
  i: number;
}

interface Line {
  indent: number;
  /** The line without indentation and without a trailing comment. */
  text: string;
}

function fail(what: string, cur?: Cursor): never {
  throw new YamlReadError(cur ? `Line ${Math.min(cur.i + 1, cur.lines.length)}: ${what}.` : `${what}.`);
}

function indentOf(raw: string, cur: Cursor): number {
  let n = 0;
  while (n < raw.length && raw[n] === ' ') n++;
  if (raw[n] === '\t') fail('tabs cannot be used for indentation', cur);
  return n;
}

/** Cut a trailing ` # comment`, ignoring # inside quotes. */
function stripComment(s: string): string {
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quote === '"') {
      if (c === '\\') i++;
      else if (c === '"') quote = null;
    } else if (quote === "'") {
      if (c === "'") {
        if (s[i + 1] === "'") i++;
        else quote = null;
      }
    } else if ((c === '"' || c === "'") && (i === 0 || /[\s:[{,-]/.test(s[i - 1]))) {
      quote = c;
    } else if (c === '#' && (i === 0 || /\s/.test(s[i - 1]))) {
      return s.slice(0, i).trimEnd();
    }
  }
  return s.trimEnd();
}

/** The next line that has content (blank and comment-only lines are skipped). Does not consume it. */
function peek(cur: Cursor): Line | undefined {
  while (cur.i < cur.lines.length) {
    const raw = cur.lines[cur.i];
    if (raw.trim() === '' || raw.trimStart().startsWith('#')) {
      cur.i++;
      continue;
    }
    return { indent: indentOf(raw, cur), text: stripComment(raw.trimStart()) };
  }
  return undefined;
}

function isSeqEntry(text: string): boolean {
  return text === '-' || text.startsWith('- ');
}

const DOUBLE_ESCAPES: Record<string, string> = {
  '0': '\0', a: '\x07', b: '\b', t: '\t', n: '\n', v: '\v', f: '\f', r: '\r', e: '\x1b', ' ': ' ',
  '"': '"', '/': '/', '\\': '\\', N: '\u0085', _: '\u00a0', L: '\u2028', P: '\u2029',
};

/** A "double quoted" scalar starting at s[pos] === '"'. Returns the text and the index after the closing quote. */
function readDouble(s: string, pos: number): { value: string; end: number } {
  let out = '';
  let i = pos + 1;
  while (i < s.length) {
    const c = s[i];
    if (c === '"') return { value: out, end: i + 1 };
    if (c !== '\\') {
      out += c;
      i++;
      continue;
    }
    const e = s[i + 1];
    if (e === undefined) break;
    if (Object.hasOwn(DOUBLE_ESCAPES, e)) {
      out += DOUBLE_ESCAPES[e];
      i += 2;
    } else if (e === 'x' || e === 'u' || e === 'U') {
      const len = e === 'x' ? 2 : e === 'u' ? 4 : 8;
      const hex = s.slice(i + 2, i + 2 + len);
      if (hex.length !== len || !/^[0-9a-fA-F]+$/.test(hex)) fail('a quoted text has a bad \\ escape');
      const code = parseInt(hex, 16);
      if (code > 0x10ffff) fail('a quoted text has a bad \\ escape');
      out += String.fromCodePoint(code);
      i += 2 + len;
    } else {
      fail('a quoted text has an unknown \\ escape');
    }
  }
  return fail('a quoted text is not closed on the same line');
}

/** A 'single quoted' scalar starting at s[pos] === "'". */
function readSingle(s: string, pos: number): { value: string; end: number } {
  let out = '';
  let i = pos + 1;
  while (i < s.length) {
    if (s[i] === "'") {
      if (s[i + 1] === "'") {
        out += "'";
        i += 2;
        continue;
      }
      return { value: out, end: i + 1 };
    }
    out += s[i];
    i++;
  }
  return fail('a quoted text is not closed on the same line');
}

function readQuoted(s: string, pos: number): { value: string; end: number } {
  return s[pos] === '"' ? readDouble(s, pos) : readSingle(s, pos);
}

const NUMBER = /^[-+]?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][-+]?\d+)?$/;

function resolvePlain(text: string): unknown {
  if (text === '' || text === '~' || /^(?:null|Null|NULL)$/.test(text)) return null;
  if (/^(?:true|True|TRUE)$/.test(text)) return true;
  if (/^(?:false|False|FALSE)$/.test(text)) return false;
  if (NUMBER.test(text)) {
    const n = Number(text);
    if (Number.isFinite(n)) return n;
  }
  return text;
}

/** `key: rest` or `"key": rest`. Undefined if the text is not a mapping entry. */
function findKey(text: string): { key: string; rest: string } | undefined {
  if (text[0] === '[' || text[0] === '{') return undefined;
  if (text[0] === '"' || text[0] === "'") {
    const q = readQuoted(text, 0);
    let j = q.end;
    while (text[j] === ' ') j++;
    if (text[j] !== ':' || (j + 1 < text.length && text[j + 1] !== ' ')) return undefined;
    return { key: q.value, rest: text.slice(j + 1).trim() };
  }
  for (let i = 0; i < text.length; i++) {
    if (text[i] === ':' && (i + 1 === text.length || text[i + 1] === ' ')) {
      const key = text.slice(0, i).trimEnd();
      return key === '' ? undefined : { key, rest: text.slice(i + 1).trim() };
    }
  }
  return undefined;
}

// ---- flow style: [a, b] and {a: 1} on one line ----

function skipSpaces(s: string, pos: number): number {
  while (pos < s.length && s[pos] === ' ') pos++;
  return pos;
}

function readFlow(s: string, pos: number, depth: number): { value: unknown; end: number } {
  if (depth > MAX_DEPTH) fail('the value is nested too deeply');
  pos = skipSpaces(s, pos);
  const c = s[pos];
  if (c === '[') {
    const items: unknown[] = [];
    pos = skipSpaces(s, pos + 1);
    while (s[pos] !== ']') {
      if (pos >= s.length) fail('a [list] is not closed on the same line');
      const r = readFlow(s, pos, depth + 1);
      items.push(r.value);
      pos = skipSpaces(s, r.end);
      if (s[pos] === ',') pos = skipSpaces(s, pos + 1);
      else if (s[pos] !== ']') fail('a [list] has something unexpected in it');
    }
    return { value: items, end: pos + 1 };
  }
  if (c === '{') {
    const entries: Array<[string, unknown]> = [];
    const seen = new Set<string>();
    pos = skipSpaces(s, pos + 1);
    while (s[pos] !== '}') {
      if (pos >= s.length) fail('a {mapping} is not closed on the same line');
      let key: string;
      if (s[pos] === '"' || s[pos] === "'") {
        const q = readQuoted(s, pos);
        key = q.value;
        pos = skipSpaces(s, q.end);
      } else {
        let j = pos;
        while (j < s.length && !(s[j] === ':' && (j + 1 === s.length || /[ ,}]/.test(s[j + 1])))) {
          if (s[j] === ',' || s[j] === '}') fail('a {mapping} entry has no value');
          j++;
        }
        key = s.slice(pos, j).trim();
        pos = j;
      }
      if (key === '' || s[pos] !== ':') fail('a {mapping} entry is not valid');
      if (seen.has(key)) fail('a key is repeated');
      seen.add(key);
      pos = skipSpaces(s, pos + 1);
      if (s[pos] === ',' || s[pos] === '}') {
        entries.push([key, null]);
      } else {
        const r = readFlow(s, pos, depth + 1);
        entries.push([key, r.value]);
        pos = skipSpaces(s, r.end);
      }
      if (s[pos] === ',') pos = skipSpaces(s, pos + 1);
      else if (s[pos] !== '}') fail('a {mapping} has something unexpected in it');
    }
    return { value: Object.fromEntries(entries), end: pos + 1 };
  }
  if (c === '"' || c === "'") {
    const q = readQuoted(s, pos);
    return { value: q.value, end: q.end };
  }
  let j = pos;
  while (j < s.length && !/[,\]}]/.test(s[j])) j++;
  const text = s.slice(pos, j).trim();
  if (/^[&*!%@`|>]/.test(text)) fail('this YAML feature is not supported');
  return { value: resolvePlain(text), end: j };
}

/** A value written on one line: flow collection, quoted text or plain text. */
function parseInline(text: string): unknown {
  const c = text[0];
  if (c === '[' || c === '{') {
    const r = readFlow(text, 0, 0);
    if (skipSpaces(text, r.end) !== text.length) fail('there is extra text after a [list] or {mapping}');
    return r.value;
  }
  if (c === '"' || c === "'") {
    const q = readQuoted(text, 0);
    if (q.end !== text.length) fail('there is extra text after a quoted text');
    return q.value;
  }
  if (/^[&*!%@`]/.test(text)) fail('this YAML feature is not supported');
  return resolvePlain(text);
}

// ---- block scalars: | and > ----

function blockScalar(cur: Cursor, header: string, parentIndent: number): string {
  const m = /^([|>])([+-]?)$/.exec(header);
  if (!m) return fail('this block text header is not supported', cur);
  const folded = m[1] === '>';
  const chomp = m[2];
  const raw: string[] = [];
  while (cur.i < cur.lines.length) {
    const line = cur.lines[cur.i];
    if (line.trim() !== '' && indentOf(line, cur) <= parentIndent) break;
    raw.push(line);
    cur.i++;
  }
  const first = raw.findIndex((l) => l.trim() !== '');
  if (first < 0) return chomp === '+' ? '\n'.repeat(raw.length) : '';
  const contentIndent = indentOf(raw[first], cur);
  let lines = raw.map((l) => {
    if (l.trim() === '') return '';
    if (indentOf(l, cur) < contentIndent) fail('block text is not indented consistently', cur);
    return l.slice(contentIndent);
  });
  let trailingBlank = 0;
  while (lines.length > 0 && lines[lines.length - 1] === '') {
    lines = lines.slice(0, -1);
    trailingBlank++;
  }
  let text: string;
  if (!folded) {
    text = lines.join('\n');
  } else {
    text = '';
    let breaks = 0;
    let started = false;
    for (const l of lines) {
      if (l === '') {
        breaks++;
        continue;
      }
      text += started ? (breaks > 0 ? '\n'.repeat(breaks) : ' ') + l : l;
      started = true;
      breaks = 0;
    }
  }
  if (chomp === '-') return text;
  if (chomp === '+') return `${text}\n${'\n'.repeat(trailingBlank)}`;
  return `${text}\n`;
}

// ---- block structure ----

function parseBlock(cur: Cursor, indent: number, depth: number): unknown {
  if (depth > MAX_DEPTH) fail('the value is nested too deeply', cur);
  const line = peek(cur);
  if (!line) return null;
  if (isSeqEntry(line.text)) return parseSeq(cur, indent, depth);
  if (findKey(line.text)) return parseMap(cur, indent, depth);
  cur.i++;
  return parseInline(line.text);
}

/** The value after `key:` once the key's line has been consumed. */
function valueAfterKey(cur: Cursor, rest: string, indent: number, depth: number): unknown {
  if (rest === '') {
    const next = peek(cur);
    if (next && next.indent > indent) return parseBlock(cur, next.indent, depth);
    if (next && next.indent === indent && isSeqEntry(next.text)) return parseSeq(cur, indent, depth);
    return null;
  }
  if (rest[0] === '|' || rest[0] === '>') return blockScalar(cur, rest, indent);
  const value = parseInline(rest);
  // Plain text may continue on following, more indented lines.
  if (typeof value === 'string' && !/^["'[{]/.test(rest)) {
    let text = rest;
    let blanks = 0;
    for (let j = cur.i; j < cur.lines.length; j++) {
      const raw = cur.lines[j];
      if (raw.trim() === '') {
        blanks++;
        continue;
      }
      if (raw.trimStart().startsWith('#') || indentOf(raw, cur) <= indent) break;
      text += (blanks > 0 ? '\n'.repeat(blanks) : ' ') + stripComment(raw.trim());
      blanks = 0;
      cur.i = j + 1;
    }
    return resolvePlain(text);
  }
  return value;
}

function parseMap(cur: Cursor, indent: number, depth: number): Record<string, unknown> {
  const entries: Array<[string, unknown]> = [];
  const seen = new Set<string>();
  for (;;) {
    const line = peek(cur);
    if (!line || line.indent < indent) break;
    if (line.indent > indent) fail('unexpected indentation', cur);
    if (isSeqEntry(line.text)) fail('a list item appears where a key was expected', cur);
    const kv = findKey(line.text);
    if (!kv) fail('expected "key: value"', cur);
    if (seen.has(kv.key)) fail('a key is repeated', cur);
    seen.add(kv.key);
    cur.i++;
    entries.push([kv.key, valueAfterKey(cur, kv.rest, indent, depth + 1)]);
  }
  return Object.fromEntries(entries);
}

function parseSeq(cur: Cursor, indent: number, depth: number): unknown[] {
  const items: unknown[] = [];
  for (;;) {
    const line = peek(cur);
    if (!line || line.indent < indent) break;
    if (line.indent > indent) fail('unexpected indentation', cur);
    if (!isSeqEntry(line.text)) break;
    const afterDash = line.text.slice(1);
    const spaces = afterDash.length - afterDash.trimStart().length;
    const rest = afterDash.trimStart();
    if (rest === '') {
      cur.i++;
      const next = peek(cur);
      items.push(next && next.indent > indent ? parseBlock(cur, next.indent, depth + 1) : null);
    } else if (rest[0] === '|' || rest[0] === '>') {
      cur.i++;
      items.push(blockScalar(cur, rest, indent));
    } else if (isSeqEntry(rest) || findKey(rest)) {
      // "- key: value" or "- - x": the entry starts right after the dash, so re-read this line from there.
      const column = indent + 1 + spaces;
      cur.lines[cur.i] = ' '.repeat(column) + cur.lines[cur.i].slice(column);
      items.push(parseBlock(cur, column, depth + 1));
    } else {
      cur.i++;
      items.push(parseInline(rest));
    }
  }
  return items;
}

/**
 * Parse frontmatter text (the lines between the `---` fences) into a mapping. Empty text gives an empty
 * mapping. Throws YamlReadError, with a message that never contains the note's text.
 */
export function parseYamlMapping(text: string): Record<string, unknown> {
  const cur: Cursor = { lines: text.replace(/\r\n?/g, '\n').split('\n'), i: 0 };
  const first = peek(cur);
  if (!first) return {};
  const value = parseBlock(cur, first.indent, 0);
  if (peek(cur)) fail('unexpected content', cur);
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail('the frontmatter is not a set of "key: value" lines');
  return value as Record<string, unknown>;
}
