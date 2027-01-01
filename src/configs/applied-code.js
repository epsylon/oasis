const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const profiles = require('./profiles');

const ROOT = path.resolve(__dirname, '..', '..');
const BACK_FLAG = '--main';
const QUIET_FLAGS = ['-h', '--help', '-help', 'help'];

const hashOf = (data) => crypto.createHash('sha256').update(data).digest('hex');
const realRoot = () => {
  try { return fs.realpathSync(ROOT); } catch (_) { return ROOT; }
};

const dir = () => path.join(profiles.rootDir(), 'oasis', 'dev', hashOf(realRoot()).slice(0, 16));
const manifestFile = () => path.join(dir(), 'applied.json');
const keptFile = (rel) => path.join(dir(), 'files', ...String(rel).split('/'));

const inside = (rel) => {
  const abs = path.resolve(ROOT, ...String(rel).split('/'));
  if (!abs.startsWith(ROOT + path.sep)) throw new Error('Path not available');
  return abs;
};

const diskHash = (rel) => {
  try { return hashOf(fs.readFileSync(inside(rel))); } catch (_) { return null; }
};

const ours = (f) => !!f && typeof f.path === 'string' && diskHash(f.path) === (typeof f.applied === 'string' ? f.applied : null);

const clear = () => fs.rmSync(dir(), { recursive: true, force: true });

const runningVersion = () => {
  try { return String(JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'server', 'package.json'), 'utf8')).version || ''); } catch (_) { return ''; }
};

const load = () => {
  try {
    const found = JSON.parse(fs.readFileSync(manifestFile(), 'utf8'));
    if (!found || !Array.isArray(found.files)) return null;
    const running = runningVersion();
    if (running && found.base && String(found.base) !== running) { clear(); return null; }
    return found;
  } catch (_) { return null; }
};

const read = () => {
  const manifest = load();
  if (!manifest || manifest.pending) return manifest;
  const files = manifest.files.filter(ours);
  if (files.length) return { ...manifest, files };
  clear();
  return null;
};

const write = (manifest) => {
  fs.mkdirSync(dir(), { recursive: true });
  fs.writeFileSync(manifestFile(), JSON.stringify(manifest));
};

const keep = (rel) => {
  fs.mkdirSync(path.dirname(keptFile(rel)), { recursive: true });
  fs.copyFileSync(inside(rel), keptFile(rel));
};

const restore = () => {
  const manifest = load();
  if (!manifest) return false;
  for (const f of manifest.files) {
    if (!ours(f)) continue;
    try {
      const abs = inside(f.path);
      if (f.existed) {
        fs.mkdirSync(path.dirname(abs), { recursive: true });
        fs.copyFileSync(keptFile(f.path), abs);
        continue;
      }
      if (!fs.existsSync(abs)) continue;
      fs.unlinkSync(abs);
      for (let at = path.dirname(abs); at !== ROOT && fs.readdirSync(at).length === 0; at = path.dirname(at)) fs.rmdirSync(at);
    } catch (_) {}
  }
  clear();
  return true;
};

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0 || pid === process.pid) return false;
  try { process.kill(pid, 0); return true; } catch (e) { return !!e && e.code === 'EPERM'; }
};

const guard = () => {
  const manifest = load();
  if (!manifest || QUIET_FLAGS.some(flag => process.argv.includes(flag))) return;
  if (process.argv.includes(BACK_FLAG)) {
    restore();
    return profiles.relaunch();
  }
  if (alive(manifest.pid)) return;
  if (manifest.booting || manifest.pending) {
    restore();
    return profiles.relaunch();
  }
  write({ ...manifest, booting: true, pid: process.pid });
};

const settled = () => {
  const manifest = load();
  if (manifest && manifest.booting && manifest.pid === process.pid) write({ ...manifest, booting: false });
};

module.exports = { BACK_FLAG, read, write, keep, keptFile, clear, restore, guard, settled };
