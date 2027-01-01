const fs = require('fs');
const crypto = require('crypto');
const path = require('path');
const pull = require('../server/node_modules/pull-stream');
const vm = require('vm');
const Module = require('module');
const { getConfig, isMobileNode } = require('../configs/config-manager.js');
const appliedCode = require('../configs/applied-code');
const longText = require('../backend/long_text');
const { foldAccents } = require('../backend/word_chars');
const { readTyped } = require('./typed_log');
const { buildValidatedTombstoneSet } = require('./tombstone_validator');

const ROOT = path.resolve(__dirname, '..', '..');

const ALLOWED_ROOTS = ['src', 'docs', 'scripts', 'test'];
const ALLOWED_ROOT_FILES = ['README.md', 'LICENSE', 'install.sh', 'oasis.sh'];
const DENIED_SEGMENTS = new Set(['node_modules', '.git', '.ssb', 'packages', 'configs', 'embeddings', 'tiles', 'cache', 'results']);
const DENIED_NAMES = new Set(['secret', '.env', '.npmrc', 'package-lock.json']);
const DENIED_EXTENSIONS = new Set(['.gguf', '.jks', '.keystore', '.enc', '.pem', '.key', '.p12', '.crt']);
const VIEWABLE_EXTENSIONS = new Set(['.js', '.mjs', '.json', '.css', '.md', '.sh', '.html', '.txt', '.yml', '.yaml']);

const STATS_TTL = 60 * 1000;
let statsCache = null;
let statsCacheAt = 0;

const MAX_VIEW_BYTES = 2 * 1024 * 1024;
const PAGE_LINES = 500;
const SEARCH_MAX = 200;
const SEARCH_SNIPPET = 200;

const extOf = (name) => {
  const i = String(name || '').lastIndexOf('.');
  return i > 0 ? String(name).slice(i).toLowerCase() : '';
};

const isDeniedEntry = (name) => {
  const n = String(name || '');
  if (!n || n === '.' || n === '..') return true;
  const low = n.toLowerCase();
  if (low.startsWith('.git')) return true;
  if (DENIED_SEGMENTS.has(low)) return true;
  if (DENIED_NAMES.has(low)) return true;
  if (DENIED_EXTENSIONS.has(extOf(n))) return true;
  return false;
};

const PLAIN_TEXT_NAME = /^[A-Z][A-Z0-9_-]*$/;

const isViewable = (name) => (VIEWABLE_EXTENSIONS.has(extOf(name)) || PLAIN_TEXT_NAME.test(String(name || ''))) && !isDeniedEntry(name);

function realRoot() {
  try { return fs.realpathSync(ROOT); } catch (_) { return ROOT; }
}

function splitPath(rel) {
  const raw = String(rel || '');
  for (let i = 0; i < raw.length; i++) { if (raw.charCodeAt(i) < 32) throw new Error('Invalid path'); }
  return raw.replace(/^[/\\]+/, '').split(/[/\\]+/).filter(s => s && s !== '.');
}

function safeSegments(rel) {
  const segments = splitPath(rel);
  if (segments.some(s => s === '..')) throw new Error('Invalid path');
  if (segments.some(isDeniedEntry)) throw new Error('Path not available');
  if (segments.length) {
    const head = segments[0];
    const isRootFile = segments.length === 1 && ALLOWED_ROOT_FILES.includes(head);
    if (!ALLOWED_ROOTS.includes(head) && !isRootFile) throw new Error('Path not available');
  }
  return segments;
}

function resolveSafe(rel) {
  const segments = safeSegments(rel);
  const target = path.resolve(ROOT, segments.join(path.sep));
  let real;
  try { real = fs.realpathSync(target); } catch (_) { throw new Error('Not found'); }
  const base = realRoot();
  if (real !== base && !real.startsWith(base + path.sep)) throw new Error('Path not available');
  return { abs: real, rel: segments.join('/'), segments };
}

function parentsOf(segments) {
  const out = [];
  let acc = '';
  for (const s of segments) {
    acc = acc ? `${acc}/${s}` : s;
    out.push({ name: s, path: acc });
  }
  return out;
}

function rootListing() {
  const dirs = [];
  const files = [];
  for (const name of ALLOWED_ROOTS) {
    const abs = path.join(ROOT, name);
    if (fs.existsSync(abs) && fs.statSync(abs).isDirectory()) dirs.push({ name, path: name });
  }
  for (const name of ALLOWED_ROOT_FILES) {
    const abs = path.join(ROOT, name);
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) continue;
    files.push({ name, path: name, size: fs.statSync(abs).size, ext: extOf(name), viewable: isViewable(name) });
  }
  return { path: '', parents: [], dirs, files, hidden: 0 };
}

function walkFiles(relDir, onFile) {
  let entries;
  try { entries = fs.readdirSync(path.resolve(ROOT, relDir), { withFileTypes: true }); } catch (_) { return true; }
  for (const e of entries) {
    if (isDeniedEntry(e.name)) continue;
    const rel = relDir ? `${relDir}/${e.name}` : e.name;
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) { if (walkFiles(rel, onFile) === false) return false; continue; }
    if (!e.isFile()) continue;
    if (onFile(rel, e.name) === false) return false;
  }
  return true;
}

const MODULE_ALIASES = {
  ai: { model: 'src/AI/ai_service.mjs', view: 'src/views/AI_view.js' },
  aiNav: { model: 'src/AI/routes_index.js', view: 'src/views/AI_view.js', paths: ['/ai/ask'] },
  docs: { paths: ['/documents'] },
  blogs: { model: 'src/models/blog_model.js', view: 'src/views/blog_view.js', paths: ['/blogs'] },
  polls: { model: 'src/models/polls_model.js', view: 'src/views/polls_view.js', paths: ['/polls'] },
  data: { model: 'src/models/data_model.js', view: 'src/views/data_view.js', paths: ['/data'] },
  invites: { model: 'src/models/main_models.js', view: 'src/views/invites_view.js' },
  graphos: { model: 'src/models/main_models.js', view: 'src/views/graphos_view.js' }
};

const GROUPS = {
  translations: ['src/client/assets/translations'],
  styles: ['src/client/assets/styles', 'src/client/assets/themes'],
  tests: ['test']
};

const PATCH_TYPE = 'devPatch';
const VERIFY_TYPE = 'devVerify';
const VERIFY_NOTE_MAX = 500;
const MAIN = 'main';
const BRANCH_NAME_MAX = 30;
const BRANCH_NAME_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const BRANCH_MAX_STEPS = 200;
const VERSION_RE = /^\d{1,4}(?:\.\d{1,4}){1,3}$/;
const HASH_RE = /^[0-9a-f]{64}$/;
const PATH_SEGMENT_RE = /^[A-Za-z0-9._-]+$/;
const LOCKED_PATHS = ['src/server/package.json', 'install.sh', 'oasis.sh'];
const COUNT_MAX = 1000000;
const AUTHOR_MAX_MESSAGES = 1000;
const EDIT_MAX_BYTES = 512 * 1024;
const NO_EOL = '\n\\ No newline at end of file';
const DIFF_CONTEXT = 3;
const DIFF_MAX_EDITS = 1000;
const DIFF_MAX_LINES = 40000;
const BRANCH_MAX_BYTES = 32 * 1024 * 1024;
const CODE_CACHE_BYTES = 8 * 1024 * 1024;
const INCLUDED_CACHE_MAX = 500;
const CHANGES_MAX_FILES = 100;
const CODE_CACHE_MAX = 4;
const PATCH_MAX_BYTES = 512 * 1024;
const PATCH_MAX_FILES = 50;
const PATCH_TITLE_MAX = 100;
const PATCH_HEAD_RE = /^diff --git a\/(\S+) b\/(\S+)$/;
const PATCH_HUNK_RE = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/;
const PATCH_MODE_RE = /^(new|deleted) file mode \d{6}$/;
const PATCH_SIMILARITY_RE = /^similarity index \d+%$/;
const BLOB_REF_RE = /^&[A-Za-z0-9+/]{43}=\.sha256$/;
const MSG_KEY_RE = /^%[A-Za-z0-9+/]{43}=?\.sha256$/;
const PATCH_REF_KINDS = ['reports', 'tasks'];
const textOf = (v) => (typeof v === 'string' ? v : '');
const lineOf = (v) => textOf(v).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();
const countOf = (v) => (Number.isInteger(v) && v >= 0 ? Math.min(v, COUNT_MAX) : 0);
const versionOf = (v) => (VERSION_RE.test(textOf(v)) ? v : '');
const whenOf = (claimed, stamped, received) => {
  const top = Number.isFinite(received) && received > 0 ? received : Date.now();
  const said = typeof claimed === 'string' ? Date.parse(claimed) : NaN;
  const at = Number.isFinite(said) ? said : Number.isFinite(stamped) ? stamped : 0;
  return new Date(Math.max(0, Math.min(at, top))).toISOString();
};
const patchTarget = (ref, refKind) => PATCH_REF_KINDS.includes(refKind) && MSG_KEY_RE.test(textOf(ref)) ? { ref, refKind } : {};

const patchError = (code, detail = '') => Object.assign(new Error(code), { code, detail });

function patchPath(rel) {
  let segments = [];
  try { segments = splitPath(rel); } catch (_) { throw patchError('devPatchPath', rel); }
  const head = segments[0];
  const rootFile = segments.length === 1 && ALLOWED_ROOT_FILES.includes(head);
  const inTree = segments.length > 1 && ALLOWED_ROOTS.includes(head);
  const confined = segments.join('/') === rel && segments.every(s => PATH_SEGMENT_RE.test(s) && s !== '..' && !isDeniedEntry(s));
  if (!confined || LOCKED_PATHS.includes(rel) || (!rootFile && !inTree) || !isViewable(segments[segments.length - 1])) throw patchError('devPatchPath', rel);
  return rel;
}

function readHunk(lines, start, match, file) {
  const olds = match[2] === undefined ? 1 : Number(match[2]);
  const news = match[4] === undefined ? 1 : Number(match[4]);
  let oldLeft = olds;
  let newLeft = news;
  const oldStart = Number(match[1]);
  const newStart = (olds ? oldStart : oldStart + 1) + file.shift - (news ? 0 : 1);
  if (Number(match[3]) !== newStart) throw patchError('devPatchInvalid');
  file.shift += news - olds;
  const hunk = { header: `@@ -${oldStart},${olds} +${newStart},${news} @@`, oldStart, newStart, lines: [] };
  let i = start + 1;
  while (i < lines.length && (oldLeft > 0 || newLeft > 0)) {
    const line = lines[i] === '' ? ' ' : lines[i];
    const sign = line[0];
    if (sign === '+') { newLeft--; file.added++; }
    else if (sign === '-') { oldLeft--; file.removed++; }
    else if (sign === ' ') { oldLeft--; newLeft--; }
    else if (sign !== '\\') throw patchError('devPatchInvalid');
    hunk.lines.push(line);
    i++;
  }
  if (oldLeft !== 0 || newLeft !== 0) throw patchError('devPatchInvalid');
  if (i < lines.length && lines[i][0] === '\\') { hunk.lines.push(lines[i]); i++; }
  file.hunks.push(hunk);
  return i;
}

function readHeader(line, file) {
  if (line === 'GIT binary patch' || /^Binary files .* differ$/.test(line)) throw patchError('devPatchBinary');
  const expected = [`--- a/${file.from}`, `+++ b/${file.to}`, `rename from ${file.from}`, `rename to ${file.to}`];
  if (line === '--- /dev/null' || line.startsWith('new file mode ')) file.created = true;
  else if (line === '+++ /dev/null' || line.startsWith('deleted file mode ')) file.deleted = true;
  else if (/^(--- |\+\+\+ |rename from |rename to )/.test(line) && !expected.includes(line)) throw patchError('devPatchInvalid');
  const kept = line === '--- /dev/null' || line === '+++ /dev/null' || expected.includes(line) || PATCH_MODE_RE.test(line) || PATCH_SIMILARITY_RE.test(line);
  if (kept) file.head.push(line);
}

function parsePatch(input) {
  const text = String(input == null ? '' : input).replace(/\r\n/g, '\n');
  if (Buffer.byteLength(text, 'utf8') > PATCH_MAX_BYTES) throw patchError('devPatchTooBig');
  if (text.includes('\u0000')) throw patchError('devPatchBinary');
  const lines = text.split('\n');
  const found = [];
  let file = null;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith('diff --git ')) {
      const m = PATCH_HEAD_RE.exec(line);
      if (!m) throw patchError('devPatchInvalid');
      if (m[1] !== m[2] || found.length >= PATCH_MAX_FILES) throw patchError(m[1] !== m[2] ? 'devPatchInvalid' : 'devPatchTooMany');
      if (found.some(f => f.to === m[2])) throw patchError('devPatchInvalid');
      file = { from: patchPath(m[1]), to: patchPath(m[2]), head: [line], hunks: [], added: 0, removed: 0, shift: 0, created: false, deleted: false };
      found.push(file);
      i++;
      continue;
    }
    if (!file) { i++; continue; }
    const hunk = PATCH_HUNK_RE.exec(line);
    if (hunk) { i = readHunk(lines, i, hunk, file); continue; }
    if (file.hunks.length) file = null;
    else readHeader(line, file);
    i++;
  }
  const files = found
    .filter(f => f.hunks.length || f.created || f.deleted)
    .map(f => ({ ...f, path: f.to }));
  if (!files.length || files.some(f => (f.created && f.removed) || (f.deleted && f.added) || (f.created && f.deleted))) throw patchError('devPatchInvalid');
  const fileCount = new Set(files.map(f => f.path)).size;
  if (fileCount > PATCH_MAX_FILES) throw patchError('devPatchTooMany');
  return {
    files,
    fileCount,
    added: files.reduce((n, f) => n + f.added, 0),
    removed: files.reduce((n, f) => n + f.removed, 0),
    text: files.map(f => [...f.head, ...f.hunks.flatMap(h => [h.header, ...h.lines])].join('\n')).join('\n') + '\n'
  };
}

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
const blobOf = (text) => `&${crypto.createHash('sha256').update(Buffer.from(text, 'utf8')).digest('base64')}.sha256`;

const branchName = (name) => {
  const clean = String(name || '').trim().toLowerCase();
  if (!clean) return '';
  if (clean.length > BRANCH_NAME_MAX || !BRANCH_NAME_RE.test(clean) || clean === MAIN) throw patchError('devBranchName');
  return clean;
};

const knownBranch = (name) => {
  try { return branchName(name); } catch (_) { return ''; }
};

const isFileStep = (c) => {
  if (!c || typeof c.path !== 'string' || !(c.deleted === true || BLOB_REF_RE.test(textOf(c.file)))) return false;
  try { patchPath(c.path); return true; } catch (_) { return false; }
};

const diskText = (rel) => {
  try {
    const target = resolveSafe(rel);
    return fs.statSync(target.abs).isFile() ? fs.readFileSync(target.abs, 'utf8') : null;
  } catch (_) { return null; }
};

let appliedCache;
const readApplied = () => {
  if (appliedCache !== undefined) return appliedCache;
  const found = appliedCode.read();
  appliedCache = found
    ? { base: String(found.base), author: String(found.author || ''), name: knownBranch(found.name), state: String(found.state || ''), files: found.files.filter(f => f && isFileStep({ path: f.path, deleted: true })).map(f => ({ path: f.path, existed: f.existed === true })) }
    : null;
  return appliedCache;
};

const mainText = (rel) => {
  const applied = readApplied();
  const kept = applied ? applied.files.find(f => f.path === rel) : null;
  if (!kept) return diskText(rel);
  if (!kept.existed) return null;
  try { return fs.readFileSync(appliedCode.keptFile(rel), 'utf8'); } catch (_) { return null; }
};

const mainOver = () => {
  const applied = readApplied();
  if (!applied) return undefined;
  const over = new Map();
  for (const f of applied.files) {
    const text = mainText(f.path);
    over.set(f.path, text == null ? { deleted: true } : { content: text });
  }
  return over;
};

function targetOf(rel) {
  const abs = path.resolve(ROOT, ...patchPath(rel).split('/'));
  let dir = path.dirname(abs);
  while (!fs.existsSync(dir)) dir = path.dirname(dir);
  const real = fs.realpathSync(dir), base = realRoot();
  if (real !== base && !real.startsWith(base + path.sep)) throw new Error('Path not available');
  if (fs.existsSync(abs) && !fs.lstatSync(abs).isFile()) throw new Error('Path not available');
  return abs;
}

const compiles = (rel, text) => {
  try {
    if (extOf(rel) === '.json') JSON.parse(text);
    else if (extOf(rel) === '.js') new vm.Script(Module.wrap(String(text).replace(/^#!.*/, '')));
    return true;
  } catch (_) { return false; }
};

const linesOf = (text) => {
  if (!text) return [];
  const lines = String(text).split('\n');
  if (lines[lines.length - 1] === '') lines.pop();
  else lines[lines.length - 1] += NO_EOL;
  return lines;
};

const patchText = (file) => `${[
  `diff --git a/${file.path} b/${file.path}`,
  ...(file.created ? ['new file mode 100644', '--- /dev/null', `+++ b/${file.path}`] : file.deleted ? ['deleted file mode 100644', `--- a/${file.path}`, '+++ /dev/null'] : [`--- a/${file.path}`, `+++ b/${file.path}`]),
  ...file.hunks.flatMap(h => [h.header, ...h.lines])
].join('\n')}\n`;

const fileSlug = (text) => foldAccents(String(text || '')).toLowerCase().replace(/[^a-z0-9.]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);

function editScript(x, y) {
  const n = x.length, m = y.length, max = Math.min(n + m, DIFF_MAX_EDITS), off = max + 1;
  const v = new Int32Array(2 * max + 3);
  const trace = [];
  for (let d = 0; d <= max; d++) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let i = (k === -d || (k !== d && v[off + k - 1] < v[off + k + 1])) ? v[off + k + 1] : v[off + k - 1] + 1;
      let j = i - k;
      while (i < n && j < m && x[i] === y[j]) { i++; j++; }
      v[off + k] = i;
      if (i !== n || j !== m) continue;
      const ops = [];
      for (let step = d; step > 0; step--) {
        const was = trace[step], at = i - j;
        const from = (at === -step || (at !== step && was[off + at - 1] < was[off + at + 1])) ? at + 1 : at - 1;
        const pi = was[off + from], pj = pi - from;
        while (i > pi && j > pj) { ops.push(` ${x[--i]}`); j--; }
        if (i === pi) ops.push(`+${y[--j]}`); else ops.push(`-${x[--i]}`);
      }
      while (i > 0 && j > 0) { ops.push(` ${x[--i]}`); j--; }
      return ops.reverse();
    }
  }
  return [...x.map(l => `-${l}`), ...y.map(l => `+${l}`)];
}

const lineCount = (text) => {
  let n = 0;
  for (let i = text.indexOf('\n'); i >= 0; i = text.indexOf('\n', i + 1)) n++;
  return n;
};

function diffFile(rel, before, after, exact = false) {
  const shape = { path: rel, from: rel, to: rel, head: [], created: before == null, deleted: after == null };
  const olds = before == null ? 0 : lineCount(before);
  const news = after == null ? 0 : lineCount(after);
  if (olds > DIFF_MAX_LINES || news > DIFF_MAX_LINES) return { ...shape, hunks: [], added: before == null ? news : 0, removed: after == null ? olds : 0, big: true };
  const eol = !exact && before != null && after != null && before.includes('\r\n') !== after.includes('\r\n');
  const plain = (text) => (eol ? text.replace(/\r\n/g, '\n') : text);
  const a = before == null ? [] : linesOf(plain(before));
  const b = after == null ? [] : linesOf(plain(after));
  let head = 0;
  while (head < a.length && head < b.length && a[head] === b[head]) head++;
  let tailA = a.length, tailB = b.length;
  while (tailA > head && tailB > head && a[tailA - 1] === b[tailB - 1]) { tailA--; tailB--; }
  const lead = Math.min(head, DIFF_CONTEXT);
  const all = [
    ...a.slice(head - lead, head).map(l => ` ${l}`),
    ...editScript(a.slice(head, tailA), b.slice(head, tailB)),
    ...a.slice(tailA, tailA + DIFF_CONTEXT).map(l => ` ${l}`)
  ];
  let oldNo = head - lead + 1, newNo = head - lead + 1;
  const rows = all.map(line => {
    const row = { line, oldNo, newNo };
    if (line[0] !== '+') oldNo++;
    if (line[0] !== '-') newNo++;
    return row;
  });
  const hunks = [];
  let added = 0, removed = 0, done = 0, i = 0;
  while (i < rows.length) {
    if (rows[i].line[0] === ' ') { i++; continue; }
    let last = i;
    for (let j = i + 1; j < rows.length && j - last <= 2 * DIFF_CONTEXT; j++) if (rows[j].line[0] !== ' ') last = j;
    const part = rows.slice(Math.max(done, i - DIFF_CONTEXT), Math.min(rows.length, last + DIFF_CONTEXT + 1));
    const olds = part.filter(r => r.line[0] !== '+').length, news = part.filter(r => r.line[0] !== '-').length;
    const oldStart = olds ? part[0].oldNo : part[0].oldNo - 1, newStart = news ? part[0].newNo : part[0].newNo - 1;
    hunks.push({ header: `@@ -${oldStart},${olds} +${newStart},${news} @@`, oldStart, newStart, lines: part.map(r => r.line) });
    added += part.length - olds;
    removed += part.length - news;
    i = done = Math.min(rows.length, last + DIFF_CONTEXT + 1);
  }
  return { ...shape, hunks, added, removed, eol };
}

function applyHunks(text, file) {
  const src = String(text).split('\n');
  const out = [];
  let pos = 0;
  for (const hunk of file.hunks) {
    const lines = hunk.lines.filter(l => l[0] !== '\\');
    const at = lines.some(l => l[0] !== '+') ? hunk.oldStart - 1 : hunk.oldStart;
    if (at < pos || at > src.length) return null;
    for (; pos < at; pos++) out.push(src[pos]);
    for (const line of lines) {
      if (line[0] === '+') { out.push(line.slice(1)); continue; }
      if (pos >= src.length || src[pos] !== line.slice(1)) return null;
      if (line[0] === ' ') out.push(src[pos]);
      pos++;
    }
  }
  for (; pos < src.length; pos++) out.push(src[pos]);
  return out.join('\n');
}

function overlaid(listing, over) {
  const prefix = listing.path ? `${listing.path}/` : '';
  const dirs = listing.dirs.map(d => ({ ...d }));
  const files = listing.files.map(f => ({ ...f }));
  for (const [rel, entry] of over) {
    if (!rel.startsWith(prefix)) continue;
    const rest = rel.slice(prefix.length), cut = rest.indexOf('/');
    if (cut >= 0) {
      const name = rest.slice(0, cut);
      const dir = dirs.find(d => d.name === name);
      if (dir) dir.changed = true;
      else if (!entry.deleted) dirs.push({ name, path: `${prefix}${name}`, changed: true });
      continue;
    }
    const at = files.findIndex(f => f.name === rest);
    if (entry.deleted) { if (at >= 0) files.splice(at, 1); continue; }
    const file = { name: rest, path: rel, size: entry.content == null ? 0 : Buffer.byteLength(entry.content, 'utf8'), ext: extOf(rest), viewable: entry.content != null && isViewable(rest), changed: true };
    if (at >= 0) files[at] = file; else files.push(file);
  }
  dirs.sort((a, b) => a.name.localeCompare(b.name));
  files.sort((a, b) => a.name.localeCompare(b.name));
  return { ...listing, dirs, files };
}

function fileText(relPath, over) {
  const segments = safeSegments(relPath);
  const rel = segments.join('/');
  const name = segments[segments.length - 1];
  const entry = over ? over.get(rel) : null;
  if (entry) {
    if (entry.deleted || entry.content == null) throw new Error('Not found');
    if (!isViewable(name)) throw new Error('This file type cannot be displayed');
    return { rel, segments, name, text: entry.content, size: Buffer.byteLength(entry.content, 'utf8'), changed: true };
  }
  const target = resolveSafe(relPath);
  const stat = fs.statSync(target.abs);
  if (!stat.isFile()) throw new Error('Not a file');
  if (!isViewable(path.basename(target.abs))) throw new Error('This file type cannot be displayed');
  if (stat.size > MAX_VIEW_BYTES) throw new Error('This file is too large to be displayed');
  return { rel: target.rel, segments: target.segments, name: path.basename(target.abs), text: fs.readFileSync(target.abs, 'utf8'), size: stat.size, changed: false };
}

const oasisVersion = () => {
  try { return String(JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'server', 'package.json'), 'utf8')).version || ''); } catch (_) { return ''; }
};

const hasLocalFile = (rel) => {
  try { return fs.statSync(resolveSafe(rel).abs).isFile(); } catch (_) { return false; }
};

const mainPaths = () => {
  const found = new Map();
  const add = (rel, name) => {
    if (isViewable(name) && !(found.get(name) || []).includes(rel)) found.set(name, [...(found.get(name) || []), rel]);
    return true;
  };
  for (const root of ALLOWED_ROOTS) walkFiles(root, add);
  for (const name of ALLOWED_ROOT_FILES) if (hasLocalFile(name)) add(name, name);
  for (const [rel, entry] of mainOver() || []) {
    const name = rel.split('/').pop();
    if (entry.deleted) found.set(name, (found.get(name) || []).filter(x => x !== rel));
    else add(rel, name);
  }
  return found;
};

module.exports = {
  ROOT,
  MAIN,
  canChange: () => !isMobileNode(getConfig()),
  hasTests: () => fs.existsSync(path.join(ROOT, 'test')),
  mainOver,
  runningCode: () => `${oasisVersion()}-${MAIN}`,
  PAGE_LINES,
  GROUPS,
  FILE_MAX_BYTES: MAX_VIEW_BYTES,
  EDIT_MAX_BYTES,
  BRANCH_NAME_MAX,
  diffFile,
  applyHunks,
  patchText,
  codeName: (branch) => `oasis-${branch ? `${fileSlug(branch.base)}-${fileSlug(branch.name) || 'branch'}` : module.exports.runningCode()}`,

  codeFiles(over) {
    const found = [];
    const seen = new Set();
    const add = (rel) => {
      seen.add(rel);
      const entry = over ? over.get(rel) : null;
      if (!entry) found.push({ path: rel, abs: path.resolve(ROOT, rel) });
      else if (!entry.deleted && entry.content != null) found.push({ path: rel, content: entry.content });
      return true;
    };
    for (const root of ALLOWED_ROOTS) walkFiles(root, add);
    for (const name of ALLOWED_ROOT_FILES) if (hasLocalFile(name)) add(name);
    for (const [rel, entry] of over || []) if (!seen.has(rel) && !entry.deleted && entry.content != null) found.push({ path: rel, content: entry.content });
    return found;
  },

  PATCH_MAX_BYTES,
  PATCH_MAX_FILES,
  PATCH_REF_KINDS,
  parsePatch,

  listGroup(key, over) {
    const roots = GROUPS[String(key || '')];
    if (!roots) throw new Error('Not found');
    const dirs = [];
    const files = [];
    for (const rel of roots) {
      let listing;
      try { listing = module.exports.listTree(rel, over); } catch (_) { continue; }
      dirs.push(...listing.dirs);
      files.push(...listing.files);
    }
    dirs.sort((a, b) => a.name.localeCompare(b.name));
    files.sort((a, b) => a.name.localeCompare(b.name));
    return { group: String(key), path: '', parents: [], dirs, files, hidden: 0 };
  },

  listTree(relPath, over) {
    const segments = safeSegments(relPath);
    if (!segments.length) return over ? overlaid(rootListing(), over) : rootListing();
    const rel = segments.join('/');
    let target = null;
    try { target = resolveSafe(relPath); } catch (e) {
      if (!over || ![...over.keys()].some(p => p.startsWith(`${rel}/`))) throw e;
    }
    const dirs = [];
    const files = [];
    let hidden = 0;
    if (target) {
      const stat = fs.statSync(target.abs);
      if (!stat.isDirectory()) throw new Error('Not a directory');
      for (const e of fs.readdirSync(target.abs, { withFileTypes: true })) {
        if (isDeniedEntry(e.name) || e.isSymbolicLink()) { hidden++; continue; }
        const entry = `${rel}/${e.name}`;
        if (e.isDirectory()) { dirs.push({ name: e.name, path: entry }); continue; }
        if (!e.isFile()) { hidden++; continue; }
        let size = 0;
        try { size = fs.statSync(path.join(target.abs, e.name)).size; } catch (_) { size = 0; }
        files.push({ name: e.name, path: entry, size, ext: extOf(e.name), viewable: isViewable(e.name) });
      }
    }
    dirs.sort((a, b) => a.name.localeCompare(b.name));
    files.sort((a, b) => a.name.localeCompare(b.name));
    const listing = { path: rel, parents: parentsOf(segments), dirs, files, hidden };
    return over ? overlaid(listing, over) : listing;
  },

  readFile(relPath, opts = {}, over) {
    const target = fileText(relPath, over);
    const all = target.text.split('\n');
    const totalLines = all.length;
    const requested = parseInt(opts.from, 10);
    const from = Math.min(Math.max(Number.isFinite(requested) ? requested : 1, 1), Math.max(1, totalLines));
    const to = Math.min(from + PAGE_LINES - 1, totalLines);
    const lines = [];
    for (let n = from; n <= to; n++) lines.push({ n, text: all[n - 1] });
    return {
      path: target.rel,
      parents: parentsOf(target.segments),
      name: target.name,
      size: target.size,
      changed: target.changed,
      totalLines,
      from,
      to,
      pageLines: PAGE_LINES,
      hasPrev: from > 1,
      hasNext: to < totalLines,
      lines
    };
  },

  rawFile(relPath, over) {
    const target = fileText(relPath, over);
    return { name: target.name, content: target.text };
  },

  searchCode(query, opts = {}, over) {
    const q = String(query || '').trim();
    if (q.length < 2) return { query: q, results: [], truncated: false, scanned: 0 };
    const wanted = String(opts.ext || '').trim().toLowerCase();
    const max = Math.min(Math.max(parseInt(opts.max, 10) || SEARCH_MAX, 1), SEARCH_MAX);
    const needle = q.toLowerCase();
    const results = [];
    let scanned = 0;
    let truncated = false;
    const seen = new Set();
    const scan = (rel, name, entry) => {
      seen.add(rel);
      if (!isViewable(name)) return true;
      if (wanted && extOf(name) !== wanted) return true;
      let content;
      if (entry) {
        if (entry.deleted || entry.content == null) return true;
        content = entry.content;
      } else {
        let stat;
        try { stat = fs.statSync(path.resolve(ROOT, rel)); } catch (_) { return true; }
        if (stat.size > MAX_VIEW_BYTES) return true;
        try { content = fs.readFileSync(path.resolve(ROOT, rel), 'utf8'); } catch (_) { return true; }
      }
      scanned++;
      if (content.toLowerCase().indexOf(needle) < 0) return true;
      const lines = content.split('\n');
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].toLowerCase().indexOf(needle) < 0) continue;
        results.push({ path: rel, line: i + 1, text: lines[i].trim().slice(0, SEARCH_SNIPPET) });
        if (results.length >= max) { truncated = true; return false; }
      }
      return true;
    };
    for (const root of ALLOWED_ROOTS) {
      if (truncated) break;
      walkFiles(root, (rel, name) => scan(rel, name, over ? over.get(rel) : null));
    }
    for (const [rel, entry] of over || []) {
      if (truncated) break;
      if (!seen.has(rel)) scan(rel, rel.split('/').pop(), entry);
    }
    return { query: q, results, truncated, scanned };
  },

  moduleMap(over) {
    const cfg = getConfig();
    const mods = Object.keys((cfg && cfg.modules) || {}).map(k => k.replace(/Mod$/, '')).sort();
    const namesIn = (rel) => {
      try { return module.exports.listTree(rel, over).files.map(f => f.name); } catch (_) { return []; }
    };
    let backend = '';
    try { backend = fileText('src/backend/backend.js', over).text; } catch (_) { backend = ''; }
    const modelFiles = namesIn('src/models');
    const viewFiles = namesIn('src/views');
    const stem = (s) => String(s || '').toLowerCase().replace(/s$/, '');
    const pick = (files, name, suffixes) => {
      for (const suf of suffixes) {
        const exact = files.find(f => f.toLowerCase() === `${name.toLowerCase()}${suf}`);
        if (exact) return exact;
      }
      const singular = name.replace(/s$/, '');
      for (const suf of suffixes) {
        const short = files.find(f => f.toLowerCase() === `${singular.toLowerCase()}${suf}`);
        if (short) return short;
      }
      const target = stem(name);
      return files.find(f => {
        const suf = suffixes.find(x => f.toLowerCase().endsWith(x));
        if (!suf) return false;
        const base = stem(f.slice(0, f.length - suf.length));
        return base.startsWith(target) || target.startsWith(base);
      }) || null;
    };
    const testsIndex = new Map();
    const indexTests = (rel) => {
      let listing;
      try { listing = module.exports.listTree(rel, over); } catch (_) { return; }
      for (const dir of listing.dirs) {
        if (!testsIndex.has(dir.name)) testsIndex.set(dir.name, dir.path);
        indexTests(dir.path);
      }
    };
    indexTests('test/mods');
    return mods.map(name => {
      const alias = MODULE_ALIASES[name] || {};
      const routePaths = Array.isArray(alias.paths) && alias.paths.length ? alias.paths : [`/${name}`];
      let routes = 0;
      for (const routePath of routePaths) {
        const escaped = routePath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const re = new RegExp(`\\.(get|post)\\(\\s*["'\`]${escaped}(?=["'/?])`, 'g');
        routes += backend ? (backend.match(re) || []).length : 0;
      }
      const model = alias.model !== undefined ? alias.model : (pick(modelFiles, name, ['_model.js', '_models.js']) ? `src/models/${pick(modelFiles, name, ['_model.js', '_models.js'])}` : null);
      const view = alias.view !== undefined ? alias.view : (pick(viewFiles, name, ['_view.js', '_views.js']) ? `src/views/${pick(viewFiles, name, ['_view.js', '_views.js'])}` : null);
      return {
        name,
        enabled: (cfg.modules || {})[`${name}Mod`] !== 'off',
        model,
        view,
        routes,
        tests: testsIndex.get(name) || testsIndex.get(name.replace(/s$/, '')) || (() => {
          const target = stem(name);
          for (const [dir, rel] of testsIndex) {
            const base = stem(dir);
            if (base.startsWith(target) || target.startsWith(base)) return rel;
          }
          return null;
        })()
      };
    });
  },

  projectStats(over) {
    const main = module.exports.mainStats();
    if (!over) return main;
    const stats = { ...main };
    for (const [rel, entry] of over) {
      if (!isViewable(rel.split('/').pop())) continue;
      const before = diskText(rel);
      if (before != null && Buffer.byteLength(before, 'utf8') <= MAX_VIEW_BYTES) {
        stats.files--;
        stats.bytes -= Buffer.byteLength(before, 'utf8');
        stats.lines -= before.split('\n').length;
      }
      if (entry.content != null) {
        stats.files++;
        stats.bytes += Buffer.byteLength(entry.content, 'utf8');
        stats.lines += entry.content.split('\n').length;
      }
    }
    return stats;
  },

  mainStats() {
    const now = Date.now();
    if (statsCache && now - statsCacheAt < STATS_TTL) return statsCache;
    let files = 0;
    let lines = 0;
    let bytes = 0;
    for (const root of ALLOWED_ROOTS) {
      walkFiles(root, (rel, name) => {
        if (!isViewable(name)) return true;
        try {
          const abs = path.resolve(ROOT, rel);
          const stat = fs.statSync(abs);
          if (stat.size > MAX_VIEW_BYTES) return true;
          files++;
          bytes += stat.size;
          lines += fs.readFileSync(abs, 'utf8').split('\n').length;
        } catch (_) {}
        return true;
      });
    }
    const cfg = getConfig();
    const modules = Object.keys((cfg && cfg.modules) || {}).length;
    const translations = path.join(ROOT, 'src', 'client', 'assets', 'translations');
    const languages = fs.existsSync(translations) ? fs.readdirSync(translations).filter(f => /^oasis_[a-z]{2}\.js$/.test(f)).length : 0;
    const testsDir = path.join(ROOT, 'test', 'mods');
    const testMods = fs.existsSync(testsDir) ? fs.readdirSync(testsDir).length : 0;
    statsCache = { files, lines, bytes, modules, languages, testMods, version: oasisVersion(), codename: MAIN, node: process.version };
    statsCacheAt = now;
    return statsCache;
  }
};

module.exports.patches = ({ cooler, hidden, trusted }) => {
  let ssb;
  const openSsb = async () => { if (!ssb) ssb = await cooler.open(); return ssb; };
  const logLimit = getConfig().ssbLogStream?.limit || 1000;

  const publish = (client, content) => new Promise((resolve, reject) => client.publish(content, (err, msg) => err ? reject(err) : resolve(msg)));
  const addBlob = (client, buffer) => new Promise((resolve, reject) => pull(pull.values([buffer]), client.blobs.add((err, ref) => err ? reject(err) : resolve(ref))));
  const hasBlob = (client, ref) => new Promise((resolve) => client.blobs.has(ref, (err, has) => resolve(!err && !!has)));
  const getBlob = (client, ref) => new Promise((resolve, reject) => pull(client.blobs.get(ref), pull.collect((err, chunks) => err ? reject(err) : resolve(Buffer.concat(chunks)))));
  const fitsBlob = (client, ref, max = PATCH_MAX_BYTES) => new Promise((resolve) => typeof client.blobs.size === 'function' ? client.blobs.size(ref, (err, size) => resolve(err || !(size > max))) : resolve(true));
  const blobText = async (client, ref, max, { want = true } = {}) => {
    if (!(await hasBlob(client, ref))) {
      if (want) { try { client.blobs.want(ref, () => {}); } catch (_) {} }
      return null;
    }
    if (!(await fitsBlob(client, ref, max))) return null;
    try { return (await getBlob(client, ref)).toString('utf8'); } catch (_) { return null; }
  };
  const codeCache = new Map();
  const includedCache = new Map();
  let applying = false;
  const skipped = async () => {
    try { return typeof hidden === 'function' ? await hidden() : new Set(); } catch (_) { return new Set(); }
  };
  const counting = async () => {
    if (typeof trusted !== 'function') return null;
    try { return await trusted(); } catch (_) { return new Set(); }
  };
  const within = (messages, type) => {
    const seen = new Map();
    const kept = [];
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      const c = m && m.value && m.value.content;
      if (!c || c.type !== type || typeof m.key !== 'string' || typeof m.value.author !== 'string') continue;
      const n = (seen.get(m.value.author) || 0) + 1;
      seen.set(m.value.author, n);
      if (n <= AUTHOR_MAX_MESSAGES) kept.push(m);
    }
    return kept;
  };
  const sound = (code) => code.mountable && !code.failed.length && ![...code.files.values()].some(e => !e.deleted && e.content == null);

  const stepOf = (m, lookup) => {
    const c = longText.resolveField(m.value.content, 'description', m.value.author, lookup);
    const whole = isFileStep(c);
    if (!whole && !BLOB_REF_RE.test(textOf(c.patch))) return null;
    return {
      id: m.key,
      author: m.value.author,
      title: (lineOf(c.title) || (whole ? c.path : '')).slice(0, PATCH_TITLE_MAX),
      description: textOf(c.description),
      base: versionOf(c.base),
      branch: knownBranch(c.branch),
      replaces: MSG_KEY_RE.test(textOf(c.replaces)) ? c.replaces : null,
      kind: whole ? 'file' : 'patch',
      path: whole ? c.path : null,
      file: whole && c.deleted !== true ? c.file : null,
      from: whole && HASH_RE.test(textOf(c.from)) ? c.from : null,
      deleted: whole && c.deleted === true,
      patch: whole ? null : c.patch,
      ref: null,
      refKind: null,
      ...patchTarget(c.ref, c.refKind),
      files: countOf(c.files),
      added: countOf(c.added),
      removed: countOf(c.removed),
      createdAt: whenOf(c.createdAt, m.value.timestamp, m.timestamp)
    };
  };

  const readAll = async (client) => {
    const messages = await readTyped(client, [PATCH_TYPE, 'tombstone', longText.CHUNK_TYPE], { limit: logLimit });
    const tomb = buildValidatedTombstoneSet(messages);
    const lookup = longText.lookupIn(longText.indexChunks(messages));
    const found = [];
    for (const m of within(messages, PATCH_TYPE)) {
      if (tomb.has(m.key)) continue;
      try {
        const step = stepOf(m, lookup);
        if (step) found.push(step);
      } catch (_) {}
    }
    return found.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  };

  const withVersions = (items) => {
    const byId = new Map(items.map(x => [x.id, x]));
    const earlier = (x) => { const prev = x.replaces ? byId.get(x.replaces) : null; return prev && prev.author === x.author ? prev : null; };
    const later = new Map();
    for (const x of [...items].reverse()) if (earlier(x)) later.set(x.replaces, x);
    const latestOf = (x) => { let cur = x; const seen = new Set(); while (later.has(cur.id) && !seen.has(cur.id)) { seen.add(cur.id); cur = later.get(cur.id); } return cur; };
    return items.map(x => {
      let first = x, version = 1;
      const seen = new Set([x.id]);
      while (earlier(first) && !seen.has(first.replaces)) { first = earlier(first); seen.add(first.id); version++; }
      return { ...x, base: first.base, branch: first.branch, version, firstId: first.id, firstAt: first.createdAt, latest: latestOf(x).id };
    });
  };
  const current = (items) => items.filter(x => x.latest === x.id);

  const minVerifications = () => getConfig().dev.minVerifications;
  const versionParts = (version) => String(version).split('.').map(n => Number(n) || 0);
  const newerFirst = (a, b) => {
    const x = versionParts(a), y = versionParts(b);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (y[i] || 0) - (x[i] || 0);
    return 0;
  };

  const readVerifications = async (client) => {
    const messages = await readTyped(client, [VERIFY_TYPE, 'tombstone'], { limit: logLimit });
    const tomb = buildValidatedTombstoneSet(messages);
    const found = [];
    for (const m of within(messages, VERIFY_TYPE)) {
      const c = m.value.content;
      if (tomb.has(m.key)) continue;
      found.push({ id: m.key, verifier: m.value.author, author: textOf(c.author), base: versionOf(c.base), branch: knownBranch(c.branch), state: HASH_RE.test(textOf(c.state)) ? c.state : '', note: textOf(c.note).slice(0, VERIFY_NOTE_MAX), createdAt: whenOf(c.createdAt, m.value.timestamp, m.timestamp) });
    }
    return found;
  };

  const released = () => {
    try { return new Set((fs.readFileSync(path.join(ROOT, 'docs', 'devs', 'CHANGELOG.txt'), 'utf8').match(/OASIS \d+(?:\.\d+){1,3}/g) || []).map(x => x.slice(6))); } catch (_) { return new Set(); }
  };
  const available = () => {
    try { return versionOf((require('../backend/updater').readUpdateInfo() || {}).version); } catch (_) { return ''; }
  };

  const branchesOf = (patches, verifications, skip = new Set(), trust = null) => {
    const groups = new Map();
    const now = oasisVersion();
    const known = released();
    const next = available();
    const real = (base) => base === now || base === next || (known.size ? known.has(base) : newerFirst(base, now) >= 0);
    for (const patch of current(withVersions(patches))) {
      if (!patch.base || !real(patch.base)) continue;
      const key = `${patch.base}\n${patch.author}\n${patch.branch}`;
      if (!groups.has(key)) groups.set(key, { author: patch.author, base: patch.base, name: patch.branch, steps: [] });
      groups.get(key).steps.push(patch);
    }
    return [...groups.values()].map(group => {
      group.steps.sort((a, b) => Date.parse(a.firstAt) - Date.parse(b.firstAt));
      const state = crypto.createHash('sha256').update(group.steps.map(step => step.id).join('\n')).digest('hex');
      const seen = new Set();
      const valid = verifications
        .filter(v => v.author === group.author && v.base === group.base && v.branch === group.name && v.state === state && v.verifier !== group.author && !skip.has(v.verifier))
        .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
        .filter(v => !seen.has(v.verifier) && seen.add(v.verifier))
        .map(v => ({ ...v, counts: !trust || trust.has(v.verifier) }));
      const counted = valid.filter(v => v.counts).length;
      return {
        ...group,
        root: group.steps[0].firstId,
        state,
        oversize: group.steps.length > BRANCH_MAX_STEPS,
        updatedAt: group.steps.reduce((at, step) => (Date.parse(step.createdAt) > Date.parse(at) ? step.createdAt : at), group.steps[0].createdAt),
        files: group.steps.reduce((n, step) => n + step.files, 0),
        added: group.steps.reduce((n, step) => n + step.added, 0),
        removed: group.steps.reduce((n, step) => n + step.removed, 0),
        verifications: valid,
        counted,
        verified: counted >= minVerifications()
      };
    }).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  };

  const isApplied = (branch) => {
    const applied = readApplied();
    return !!applied && applied.base === branch.base && applied.author === branch.author && applied.name === branch.name;
  };

  const isOutdated = (branch) => isApplied(branch) && readApplied().state !== branch.state;

  const undone = (file) => ({ hunks: file.hunks.map(h => ({ oldStart: h.newStart, lines: h.lines.map(l => (l[0] === '+' ? `-${l.slice(1)}` : l[0] === '-' ? `+${l.slice(1)}` : l)) })) });

  const inMain = async (client, step, now) => {
    if (step.kind === 'file') {
      const text = now(step.path);
      return step.deleted ? text == null : text != null && blobOf(text) === step.file;
    }
    const diff = await readDiff(client, step.patch, { want: false });
    if (!diff) return null;
    return diff.files.every(file => {
      const text = now(file.path);
      return file.deleted ? text == null : text != null && applyHunks(text, undone(file)) != null;
    });
  };

  const included = async (client, branch) => {
    if (branch.base === oasisVersion() || branch.oversize) return false;
    if (includedCache.has(branch.state)) return includedCache.get(branch.state);
    const texts = new Map();
    const now = (rel) => {
      if (!texts.has(rel)) texts.set(rel, mainText(rel));
      return texts.get(rel);
    };
    let all = true;
    for (const step of branch.steps) {
      const inside = await inMain(client, step, now);
      if (inside == null) return false;
      if (!inside) { all = false; break; }
    }
    includedCache.set(branch.state, all);
    if (includedCache.size > INCLUDED_CACHE_MAX) includedCache.delete(includedCache.keys().next().value);
    return all;
  };

  const readBranches = async (client) => branchesOf(await readAll(client), await readVerifications(client), await skipped(), await counting());

  const branchOf = async (client, author, base, name) => {
    let wanted;
    try { wanted = branchName(name); } catch (_) { throw new Error('Not found'); }
    const found = (await readBranches(client)).find(b => b.author === author && b.base === base && b.name === wanted);
    if (!found) throw new Error('Not found');
    return found;
  };

  const readWhole = async (client, item) => {
    const after = item.deleted ? null : await blobText(client, item.file, MAX_VIEW_BYTES);
    if (!item.deleted && after == null) return null;
    const before = mainText(item.path);
    if (before == null ? item.from != null : sha256(before) !== item.from) return { files: [], text: after, stale: true };
    const file = diffFile(item.path, before, after);
    const exact = file.eol ? diffFile(item.path, before, after, true) : file;
    return { files: [{ ...file, local: !file.deleted }], fileCount: 1, added: file.added, removed: file.removed, text: after, patch: exact.big ? null : patchText(exact) };
  };

  const readDiff = async (client, ref, opts) => {
    const text = await blobText(client, ref, PATCH_MAX_BYTES, opts);
    if (text == null) return null;
    try {
      const diff = parsePatch(text);
      return { ...diff, files: diff.files.map(f => ({ ...f, local: !f.deleted && hasLocalFile(f.path) })) };
    } catch (_) { return null; }
  };

  return {
    type: PATCH_TYPE,
    minVerifications,

    async create({ title, description, text, ref, refKind, replaces, branch }) {
      const cleanTitle = String(title || '').trim().slice(0, PATCH_TITLE_MAX);
      const cleanDescription = String(description || '').trim();
      if (!cleanTitle) throw new Error('Title required');
      if (longText.tooLong(cleanDescription)) throw new Error('Text too long');
      const parsed = parsePatch(text);
      const client = await openSsb();
      const before = replaces ? current(withVersions(await readAll(client))).find(x => x.id === replaces) : null;
      if (replaces && (!before || before.author !== client.id)) throw new Error('Not the author');
      const name = before ? before.branch : branchName(branch);
      const data = Buffer.from(parsed.text, 'utf8');
      const content = await longText.chunkContent({
        type: PATCH_TYPE,
        title: cleanTitle,
        description: cleanDescription,
        base: before ? before.base : oasisVersion(),
        ...(name ? { branch: name } : {}),
        ...(before ? { replaces: before.id } : {}),
        patch: await addBlob(client, data),
        size: data.length,
        files: parsed.fileCount,
        added: parsed.added,
        removed: parsed.removed,
        ...patchTarget(ref, refKind),
        createdAt: new Date().toISOString()
      }, 'description', { publish: (c) => publish(client, c) });
      return publish(client, content);
    },

    async putFile({ path: rel, branch, text, typed, title, description, ref, refKind }) {
      let where;
      try { where = patchPath(String(rel || '')); } catch (_) { throw patchError('devFilePath', String(rel || '')); }
      const name = branchName(branch);
      const main = mainText(where);
      const raw = String(text == null ? '' : text);
      const content = !typed ? raw : String(main || '').includes('\r\n') ? raw.replace(/\r?\n/g, '\r\n') : raw.replace(/\r\n/g, '\n');
      if (content.includes('\u0000')) throw patchError('devFileBinary');
      const data = Buffer.from(content, 'utf8');
      if (data.length > MAX_VIEW_BYTES) throw patchError('devFileTooBig');
      if (main === content) throw patchError('devFileSame');
      const cleanDescription = String(description || '').trim();
      if (longText.tooLong(cleanDescription)) throw new Error('Text too long');
      const client = await openSsb();
      const base = oasisVersion();
      const before = current(withVersions(await readAll(client))).find(x => x.author === client.id && x.base === base && x.branch === name && x.kind === 'file' && x.path === where);
      const diff = diffFile(where, main, content);
      const file = await addBlob(client, data);
      if (before && before.file === file) throw patchError('devFileSame');
      const body = await longText.chunkContent({
        type: PATCH_TYPE,
        title: (String(title || '').trim() || (before ? before.title : where)).slice(0, PATCH_TITLE_MAX),
        description: cleanDescription,
        base,
        ...(name ? { branch: name } : {}),
        ...(before ? { replaces: before.id } : {}),
        path: where,
        file,
        ...(main == null ? {} : { from: sha256(main) }),
        size: data.length,
        files: 1,
        added: diff.added,
        removed: diff.removed,
        ...patchTarget(ref || (before && before.ref), refKind || (before && before.refKind)),
        createdAt: new Date().toISOString()
      }, 'description', { publish: (c) => publish(client, c) });
      return { ...(await publish(client, body)), branch: { base, author: client.id, name } };
    },

    async dropFile({ path: rel, branch, ref, refKind }) {
      let where;
      try { where = patchPath(String(rel || '')); } catch (_) { throw patchError('devFilePath', String(rel || '')); }
      const name = branchName(branch);
      const client = await openSsb();
      const base = oasisVersion();
      const before = current(withVersions(await readAll(client))).find(x => x.author === client.id && x.base === base && x.branch === name && x.kind === 'file' && x.path === where);
      const main = mainText(where);
      const done = { branch: { base, author: client.id, name } };
      if (main == null) {
        if (!before) throw new Error('Not found');
        await this.remove(before.id);
        return done;
      }
      if (before && before.deleted) return done;
      await publish(client, {
        type: PATCH_TYPE,
        title: before ? before.title : where.slice(0, PATCH_TITLE_MAX),
        description: '',
        base,
        ...(name ? { branch: name } : {}),
        ...(before ? { replaces: before.id } : {}),
        path: where,
        deleted: true,
        from: sha256(main),
        size: 0,
        files: 1,
        added: 0,
        removed: linesOf(main).length,
        ...patchTarget(ref || (before && before.ref), refKind || (before && before.refKind)),
        createdAt: new Date().toISOString()
      });
      return done;
    },

    async putFiles({ branch, files, description, ref, refKind }) {
      const name = branchName(branch);
      if (files.length > PATCH_MAX_FILES) throw patchError('devFilesTooMany');
      const client = await openSsb();
      const base = oasisVersion();
      const places = mainPaths();
      for (const step of current(withVersions(await readAll(client)))) {
        if (step.author !== client.id || step.base !== base || step.branch !== name || step.kind !== 'file' || step.deleted) continue;
        const file = step.path.split('/').pop();
        if (!(places.get(file) || []).includes(step.path)) places.set(file, [...(places.get(file) || []), step.path]);
      }
      const done = [];
      const unplaced = [];
      for (const file of files) {
        const found = places.get(String(file.name || '')) || [];
        if (found.length !== 1) { unplaced.push(String(file.name || '')); continue; }
        try {
          const made = await this.putFile({ path: found[0], branch: name, text: file.text, description, ref, refKind });
          done.push({ id: made.key, title: found[0] });
        } catch (e) {
          if (!e || e.code !== 'devFileSame') unplaced.push(String(file.name || ''));
        }
      }
      return { done, unplaced, branch: { base, author: client.id, name } };
    },

    async list() {
      return current(withVersions(await readAll(await openSsb())));
    },

    async myBranches() {
      const client = await openSsb();
      const base = oasisVersion();
      return [...new Set(current(withVersions(await readAll(client))).filter(x => x.author === client.id && x.base === base).map(x => x.branch))];
    },

    async codeOf(branch) {
      const none = { mountable: false, files: new Map(), failed: [] };
      if (branch.base !== oasisVersion() || branch.oversize) return none;
      if (codeCache.has(branch.state)) return codeCache.get(branch.state);
      const client = await openSsb();
      const files = new Map();
      const failed = [];
      let complete = true;
      let bytes = 0;
      const textIn = (staged, rel) => {
        const entry = staged.has(rel) ? staged.get(rel) : files.get(rel);
        return entry ? (entry.deleted || entry.content == null ? null : entry.content) : mainText(rel);
      };
      for (const step of branch.steps) {
        if (step.kind === 'file') {
          const text = step.deleted ? null : await blobText(client, step.file, MAX_VIEW_BYTES);
          if (!step.deleted && text == null) complete = false;
          if (text != null) bytes += text.length;
          files.set(step.path, step.deleted ? { deleted: true } : { content: text });
        } else {
          const diff = await readDiff(client, step.patch);
          if (!diff) { complete = false; failed.push(step.id); continue; }
          const staged = new Map();
          let fits = true;
          for (const file of diff.files) {
            const here = textIn(staged, file.path);
            if (file.deleted) {
              if (here == null || applyHunks(here, file) !== '') { fits = false; break; }
              staged.set(file.path, { deleted: true });
              continue;
            }
            const result = file.created ? (here == null ? applyHunks('', file) : null) : here == null ? null : applyHunks(here, file);
            if (result == null) { fits = false; break; }
            bytes += result.length;
            staged.set(file.path, { content: result });
          }
          if (!fits) { failed.push(step.id); continue; }
          for (const [rel, entry] of staged) files.set(rel, entry);
        }
        if (bytes > BRANCH_MAX_BYTES) return none;
      }
      const code = { mountable: true, files, failed };
      if (complete && bytes <= CODE_CACHE_BYTES) {
        codeCache.set(branch.state, code);
        if (codeCache.size > CODE_CACHE_MAX) codeCache.delete(codeCache.keys().next().value);
      }
      return code;
    },

    async tree() {
      const client = await openSsb();
      const found = [];
      for (const b of await readBranches(client)) found.push({ ...b, applied: isApplied(b), outdated: isOutdated(b), included: await included(client, b) });
      const versions = [...new Set([oasisVersion(), ...found.map(b => b.base)].filter(Boolean))].sort(newerFirst);
      return { current: oasisVersion(), main: MAIN, needed: minVerifications(), applied: !!readApplied(), versions: versions.map(version => ({ version, branches: found.filter(b => b.base === version) })) };
    },

    async branch(author, base, name) {
      const client = await openSsb();
      const found = await branchOf(client, author, base, name);
      return { ...found, main: MAIN, needed: minVerifications(), applied: isApplied(found), outdated: isOutdated(found), busy: !!readApplied(), included: await included(client, found) };
    },

    mounted(code) {
      return new Map([...(mainOver() || []), ...code.files]);
    },

    async apply(author, base, name, state) {
      if (applying) throw patchError('devApplyBusy');
      applying = true;
      try {
        const client = await openSsb();
        const branch = await branchOf(client, author, base, name);
        if (readApplied()) throw patchError('devApplyBusy');
        if (branch.state !== state) throw patchError('devBranchChanged');
        if (branch.author !== client.id && !branch.verified) throw patchError('devApplyUnverified');
        const code = await this.codeOf(branch);
        if (!sound(code)) throw patchError('devApplyUnfit');
        for (const step of branch.steps) {
          if (step.kind !== 'file') continue;
          const now = diskText(step.path);
          if (now == null ? step.from != null : sha256(now) !== step.from) throw patchError('devApplyUnfit');
        }
        for (const [rel, entry] of code.files) {
          const now = diskText(rel);
          if (!entry.deleted && now != null && compiles(rel, now) && !compiles(rel, entry.content)) throw patchError('devApplySyntax', rel);
        }
        const files = [...code.files.keys()].sort().map(rel => {
          const entry = code.files.get(rel);
          return { path: rel, abs: targetOf(rel), existed: diskText(rel) != null, applied: entry.deleted ? null : sha256(entry.content) };
        });
        const manifest = { base: branch.base, author: branch.author, name: branch.name, state: branch.state, appliedAt: new Date().toISOString(), pid: process.pid, files: files.map(f => ({ path: f.path, existed: f.existed, applied: f.applied })) };
        appliedCode.clear();
        for (const f of files) if (f.existed) appliedCode.keep(f.path);
        appliedCode.write({ ...manifest, pending: true });
        appliedCache = undefined;
        try {
          for (const f of files) {
            const entry = code.files.get(f.path);
            if (entry.deleted) { if (f.existed) fs.unlinkSync(f.abs); continue; }
            fs.mkdirSync(path.dirname(f.abs), { recursive: true });
            fs.writeFileSync(f.abs, entry.content);
          }
        } catch (e) {
          appliedCode.restore();
          appliedCache = undefined;
          throw e;
        }
        appliedCode.write(manifest);
        appliedCache = undefined;
        return branch;
      } finally {
        applying = false;
      }
    },

    revert() {
      if (applying) throw patchError('devApplyBusy');
      const done = appliedCode.restore();
      appliedCache = undefined;
      if (!done) throw new Error('Not found');
    },

    async verify({ author, base, name, note, state }) {
      const client = await openSsb();
      const found = await branchOf(client, author, base, name);
      if (author === client.id) throw new Error('devVerifyOwn');
      if (found.state !== state) throw patchError('devBranchChanged');
      if (!sound(await this.codeOf(found))) throw patchError('devApplyUnfit');
      if (found.verifications.some(v => v.verifier === client.id)) return null;
      return publish(client, { type: VERIFY_TYPE, author, base, ...(found.name ? { branch: found.name } : {}), state: found.state, note: String(note || '').trim().slice(0, VERIFY_NOTE_MAX), createdAt: new Date().toISOString() });
    },

    async unverify({ author, base, name }) {
      const client = await openSsb();
      const found = await branchOf(client, author, base, name);
      const mine = (await readVerifications(client)).filter(v => v.verifier === client.id && v.author === found.author && v.base === found.base && v.branch === found.name);
      let last = null;
      for (const v of mine) last = await publish(client, { type: 'tombstone', target: v.id, deletedAt: new Date().toISOString(), author: client.id });
      return last;
    },

    async get(id) {
      const client = await openSsb();
      const item = withVersions(await readAll(client)).find(x => x.id === id);
      if (!item) throw new Error('Not found');
      return { ...item, diff: item.kind === 'file' ? await readWhole(client, item) : await readDiff(client, item.patch) };
    },

    async remove(id) {
      const client = await openSsb();
      const all = await readAll(client);
      const item = all.find(x => x.id === id);
      if (!item) throw new Error('Not found');
      if (item.author !== client.id) throw new Error('Not the author');
      const versions = [];
      for (let cur = item; cur && cur.author === client.id && !versions.includes(cur.id); cur = cur.replaces ? all.find(x => x.id === cur.replaces) : null) versions.push(cur.id);
      let last = null;
      for (const target of versions) last = await publish(client, { type: 'tombstone', target, deletedAt: new Date().toISOString(), author: client.id });
      return last;
    },

    async removeBranch(base, name) {
      const client = await openSsb();
      const mine = withVersions(await readAll(client)).filter(x => x.author === client.id && x.base === String(base) && x.branch === knownBranch(name));
      if (!mine.length) throw new Error('Not found');
      let last = null;
      for (const item of mine) last = await publish(client, { type: 'tombstone', target: item.id, deletedAt: new Date().toISOString(), author: client.id });
      return last;
    },

    async changes(branch) {
      const code = await this.codeOf(branch);
      if (!sound(code)) return null;
      const files = [];
      for (const rel of [...code.files.keys()].sort()) {
        const entry = code.files.get(rel);
        const before = mainText(rel);
        const after = entry.deleted ? null : entry.content;
        if (before === after) continue;
        files.push(files.length < CHANGES_MAX_FILES ? diffFile(rel, before, after) : { path: rel, from: rel, to: rel, head: [], hunks: [], added: 0, removed: 0, created: before == null, deleted: after == null, big: true });
      }
      return files;
    },

    async branchPatch(branch) {
      const code = await this.codeOf(branch);
      if (!sound(code)) throw new Error('Not found');
      const parts = [];
      for (const rel of [...code.files.keys()].sort()) {
        const entry = code.files.get(rel);
        const before = mainText(rel);
        const after = entry.deleted ? null : entry.content;
        if (before === after) continue;
        const file = diffFile(rel, before, after, true);
        if (file.big) throw new Error('Not found');
        parts.push(patchText(file));
      }
      return { name: `${module.exports.codeName(branch)}.patch`, content: parts.join('') };
    },

    fileOf(item) {
      if (!item || !item.diff || item.diff.stale) throw new Error('Not found');
      const text = item.kind === 'file' ? item.diff.patch : item.diff.text;
      if (text == null) throw new Error('Not found');
      const notes = [lineOf(item.title), '', ...textOf(item.description).split(/\r?\n|[\r\u2028\u2029]/), '', `Oasis ${versionOf(item.base)}`].map(l => (`# ${l}`).trimEnd());
      return { name: `oasis-${fileSlug(item.title).replace(/\./g, '-') || 'patch'}.patch`, content: `${notes.join('\n')}\n\n${text}` };
    },

    wholeOf(item) {
      if (!item || item.kind !== 'file' || !item.diff || item.diff.text == null) throw new Error('Not found');
      return { name: item.path.split('/').pop(), content: item.diff.text };
    }
  };
};
