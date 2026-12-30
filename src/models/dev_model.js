const fs = require('fs');
const path = require('path');
const pull = require('../server/node_modules/pull-stream');
const { getConfig } = require('../configs/config-manager.js');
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
  if (n.toLowerCase().startsWith('.git')) return true;
  if (DENIED_SEGMENTS.has(n)) return true;
  if (DENIED_NAMES.has(n)) return true;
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

function resolveSafe(rel) {
  const segments = splitPath(rel);
  if (segments.some(s => s === '..')) throw new Error('Invalid path');
  if (segments.some(isDeniedEntry)) throw new Error('Path not available');
  if (segments.length) {
    const head = segments[0];
    const isRootFile = segments.length === 1 && ALLOWED_ROOT_FILES.includes(head);
    if (!ALLOWED_ROOTS.includes(head) && !isRootFile) throw new Error('Path not available');
  }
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
const patchTarget = (ref, refKind) => PATCH_REF_KINDS.includes(refKind) && MSG_KEY_RE.test(String(ref || '')) ? { ref, refKind } : {};

const patchError = (code, detail = '') => Object.assign(new Error(code), { code, detail });

function patchPath(rel) {
  let segments = [];
  try { segments = splitPath(rel); } catch (_) { throw patchError('devPatchPath', rel); }
  const head = segments[0];
  const rootFile = segments.length === 1 && ALLOWED_ROOT_FILES.includes(head);
  const inTree = segments.length > 1 && ALLOWED_ROOTS.includes(head);
  const confined = segments.join('/') === rel && !segments.some(s => s === '..' || isDeniedEntry(s));
  if (!confined || (!rootFile && !inTree) || !isViewable(segments[segments.length - 1])) throw patchError('devPatchPath', rel);
  return rel;
}

function readHunk(lines, start, match, file) {
  let oldLeft = match[2] === undefined ? 1 : Number(match[2]);
  let newLeft = match[4] === undefined ? 1 : Number(match[4]);
  const hunk = { header: lines[start], oldStart: Number(match[1]), newStart: Number(match[3]), lines: [] };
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
      file = { from: patchPath(m[1]), to: patchPath(m[2]), head: [line], hunks: [], added: 0, removed: 0, created: false, deleted: false };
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
    .filter(f => f.hunks.length || f.created || f.deleted || f.from !== f.to)
    .map(f => ({ ...f, path: f.deleted ? f.from : f.to }));
  if (!files.length) throw patchError('devPatchInvalid');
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

const oasisVersion = () => {
  try { return String(JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'server', 'package.json'), 'utf8')).version || ''); } catch (_) { return ''; }
};

const hasLocalFile = (rel) => {
  try { return fs.statSync(resolveSafe(rel).abs).isFile(); } catch (_) { return false; }
};

module.exports = {
  ROOT,
  PAGE_LINES,
  GROUPS,
  PATCH_MAX_BYTES,
  PATCH_MAX_FILES,
  PATCH_REF_KINDS,
  parsePatch,

  listGroup(key) {
    const roots = GROUPS[String(key || '')];
    if (!roots) throw new Error('Not found');
    const dirs = [];
    const files = [];
    for (const rel of roots) {
      let listing;
      try { listing = module.exports.listTree(rel); } catch (_) { continue; }
      dirs.push(...listing.dirs);
      files.push(...listing.files);
    }
    dirs.sort((a, b) => a.name.localeCompare(b.name));
    files.sort((a, b) => a.name.localeCompare(b.name));
    return { group: String(key), path: '', parents: [], dirs, files, hidden: 0 };
  },

  listTree(relPath) {
    const segments = splitPath(relPath);
    if (!segments.length) return rootListing();
    const target = resolveSafe(relPath);
    const stat = fs.statSync(target.abs);
    if (!stat.isDirectory()) throw new Error('Not a directory');
    const entries = fs.readdirSync(target.abs, { withFileTypes: true });
    const dirs = [];
    const files = [];
    let hidden = 0;
    for (const e of entries) {
      if (isDeniedEntry(e.name) || e.isSymbolicLink()) { hidden++; continue; }
      const rel = `${target.rel}/${e.name}`;
      if (e.isDirectory()) { dirs.push({ name: e.name, path: rel }); continue; }
      if (!e.isFile()) { hidden++; continue; }
      let size = 0;
      try { size = fs.statSync(path.join(target.abs, e.name)).size; } catch (_) { size = 0; }
      files.push({ name: e.name, path: rel, size, ext: extOf(e.name), viewable: isViewable(e.name) });
    }
    dirs.sort((a, b) => a.name.localeCompare(b.name));
    files.sort((a, b) => a.name.localeCompare(b.name));
    return { path: target.rel, parents: parentsOf(target.segments), dirs, files, hidden };
  },

  readFile(relPath, opts = {}) {
    const target = resolveSafe(relPath);
    const stat = fs.statSync(target.abs);
    if (!stat.isFile()) throw new Error('Not a file');
    if (!isViewable(path.basename(target.abs))) throw new Error('This file type cannot be displayed');
    if (stat.size > MAX_VIEW_BYTES) throw new Error('This file is too large to be displayed');
    const all = fs.readFileSync(target.abs, 'utf8').split('\n');
    const totalLines = all.length;
    const requested = parseInt(opts.from, 10);
    const from = Math.min(Math.max(Number.isFinite(requested) ? requested : 1, 1), Math.max(1, totalLines));
    const to = Math.min(from + PAGE_LINES - 1, totalLines);
    const lines = [];
    for (let n = from; n <= to; n++) lines.push({ n, text: all[n - 1] });
    return {
      path: target.rel,
      parents: parentsOf(target.segments),
      name: path.basename(target.abs),
      size: stat.size,
      totalLines,
      from,
      to,
      pageLines: PAGE_LINES,
      hasPrev: from > 1,
      hasNext: to < totalLines,
      lines
    };
  },

  rawFile(relPath) {
    const target = resolveSafe(relPath);
    const stat = fs.statSync(target.abs);
    if (!stat.isFile()) throw new Error('Not a file');
    if (!isViewable(path.basename(target.abs))) throw new Error('This file type cannot be displayed');
    if (stat.size > MAX_VIEW_BYTES) throw new Error('This file is too large to be displayed');
    return { name: path.basename(target.abs), content: fs.readFileSync(target.abs, 'utf8') };
  },

  searchCode(query, opts = {}) {
    const q = String(query || '').trim();
    if (q.length < 2) return { query: q, results: [], truncated: false, scanned: 0 };
    const wanted = String(opts.ext || '').trim().toLowerCase();
    const max = Math.min(Math.max(parseInt(opts.max, 10) || SEARCH_MAX, 1), SEARCH_MAX);
    const needle = q.toLowerCase();
    const results = [];
    let scanned = 0;
    let truncated = false;
    for (const root of ALLOWED_ROOTS) {
      if (truncated) break;
      walkFiles(root, (rel, name) => {
        if (!isViewable(name)) return true;
        if (wanted && extOf(name) !== wanted) return true;
        let stat;
        try { stat = fs.statSync(path.resolve(ROOT, rel)); } catch (_) { return true; }
        if (stat.size > MAX_VIEW_BYTES) return true;
        scanned++;
        let content;
        try { content = fs.readFileSync(path.resolve(ROOT, rel), 'utf8'); } catch (_) { return true; }
        if (content.toLowerCase().indexOf(needle) < 0) return true;
        const lines = content.split('\n');
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].toLowerCase().indexOf(needle) < 0) continue;
          results.push({ path: rel, line: i + 1, text: lines[i].trim().slice(0, SEARCH_SNIPPET) });
          if (results.length >= max) { truncated = true; return false; }
        }
        return true;
      });
    }
    return { query: q, results, truncated, scanned };
  },

  moduleMap() {
    const cfg = getConfig();
    const mods = Object.keys((cfg && cfg.modules) || {}).map(k => k.replace(/Mod$/, '')).sort();
    let backend = '';
    try { backend = fs.readFileSync(path.join(ROOT, 'src', 'backend', 'backend.js'), 'utf8'); } catch (_) { backend = ''; }
    const modelFiles = fs.existsSync(path.join(ROOT, 'src', 'models')) ? fs.readdirSync(path.join(ROOT, 'src', 'models')) : [];
    const viewFiles = fs.existsSync(path.join(ROOT, 'src', 'views')) ? fs.readdirSync(path.join(ROOT, 'src', 'views')) : [];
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
    const modsDir = path.join(ROOT, 'test', 'mods');
    const indexTests = (dir, prefix) => {
      let entries;
      try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }
      for (const e of entries) {
        if (!e.isDirectory()) continue;
        const rel = `${prefix}/${e.name}`;
        if (!testsIndex.has(e.name)) testsIndex.set(e.name, rel);
        indexTests(path.join(dir, e.name), rel);
      }
    };
    indexTests(modsDir, 'test/mods');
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

  projectStats() {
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
    statsCache = { files, lines, bytes, modules, languages, testMods, version: oasisVersion(), node: process.version };
    statsCacheAt = now;
    return statsCache;
  }
};

module.exports.patches = ({ cooler }) => {
  let ssb;
  const openSsb = async () => { if (!ssb) ssb = await cooler.open(); return ssb; };
  const logLimit = getConfig().ssbLogStream?.limit || 1000;

  const publish = (client, content) => new Promise((resolve, reject) => client.publish(content, (err, msg) => err ? reject(err) : resolve(msg)));
  const addBlob = (client, buffer) => new Promise((resolve, reject) => pull(pull.values([buffer]), client.blobs.add((err, ref) => err ? reject(err) : resolve(ref))));
  const hasBlob = (client, ref) => new Promise((resolve) => client.blobs.has(ref, (err, has) => resolve(!err && !!has)));
  const getBlob = (client, ref) => new Promise((resolve, reject) => pull(client.blobs.get(ref), pull.collect((err, chunks) => err ? reject(err) : resolve(Buffer.concat(chunks)))));
  const fitsBlob = (client, ref) => new Promise((resolve) => typeof client.blobs.size === 'function' ? client.blobs.size(ref, (err, size) => resolve(err || !(size > PATCH_MAX_BYTES))) : resolve(true));

  const readAll = async (client) => {
    const messages = await readTyped(client, [PATCH_TYPE, 'tombstone', longText.CHUNK_TYPE], { limit: logLimit });
    const tomb = buildValidatedTombstoneSet(messages);
    const lookup = longText.lookupIn(longText.indexChunks(messages));
    return messages
      .filter(m => m && m.value && m.value.content && m.value.content.type === PATCH_TYPE && !tomb.has(m.key) && BLOB_REF_RE.test(String(m.value.content.patch || '')))
      .map(m => {
        const c = longText.resolveField(m.value.content, 'description', m.value.author, lookup);
        return {
          id: m.key,
          author: m.value.author,
          title: String(c.title || '').slice(0, PATCH_TITLE_MAX),
          description: String(c.description || ''),
          base: String(c.base || ''),
          patch: c.patch,
          ref: null,
          refKind: null,
          ...patchTarget(c.ref, c.refKind),
          files: Number(c.files) || 0,
          added: Number(c.added) || 0,
          removed: Number(c.removed) || 0,
          createdAt: c.createdAt || new Date(m.value.timestamp || 0).toISOString()
        };
      })
      .sort((a, b) => (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0));
  };

  const readDiff = async (client, ref) => {
    if (!(await hasBlob(client, ref))) { try { client.blobs.want(ref, () => {}); } catch (_) {} return null; }
    if (!(await fitsBlob(client, ref))) return null;
    try {
      const diff = parsePatch((await getBlob(client, ref)).toString('utf8'));
      return { ...diff, files: diff.files.map(f => ({ ...f, local: !f.deleted && hasLocalFile(f.path) })) };
    } catch (_) { return null; }
  };

  return {
    type: PATCH_TYPE,

    async create({ title, description, text, ref, refKind }) {
      const cleanTitle = String(title || '').trim().slice(0, PATCH_TITLE_MAX);
      const cleanDescription = String(description || '').trim();
      if (!cleanTitle) throw new Error('Title required');
      if (longText.tooLong(cleanDescription)) throw new Error('Text too long');
      const parsed = parsePatch(text);
      const client = await openSsb();
      const data = Buffer.from(parsed.text, 'utf8');
      const content = await longText.chunkContent({
        type: PATCH_TYPE,
        title: cleanTitle,
        description: cleanDescription,
        base: oasisVersion(),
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

    async list() {
      return readAll(await openSsb());
    },

    async get(id) {
      const client = await openSsb();
      const item = (await readAll(client)).find(x => x.id === id);
      if (!item) throw new Error('Not found');
      return { ...item, diff: await readDiff(client, item.patch) };
    },

    async remove(id) {
      const client = await openSsb();
      const item = (await readAll(client)).find(x => x.id === id);
      if (!item) throw new Error('Not found');
      if (item.author !== client.id) throw new Error('Not the author');
      return publish(client, { type: 'tombstone', target: id, deletedAt: new Date().toISOString(), author: client.id });
    },

    fileOf(item) {
      if (!item || !item.diff) throw new Error('Not found');
      const slug = foldAccents(item.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
      const notes = [item.title, '', ...String(item.description || '').split('\n'), '', `Oasis ${item.base}`].map(l => (`# ${l}`).trimEnd());
      return { name: `oasis-${slug || 'patch'}.patch`, content: `${notes.join('\n')}\n\n${item.diff.text}` };
    }
  };
};
