const fs = require('fs');
const path = require('path');

const WRITE_DELAY_MS = 1500;
const MAX_URL = 2000;
const MAX_APPS = 5;
const USE_DECAY = 0.95;
const USE_FLOOR = 0.01;
const SKIP_RE = /^\/(?:assets|blob|image|avatar|qr|qr-invite|qr-invite-code|qr-public|qr-action|c|pdf\/page|pdf\/embed|player|phone\/video|robots\.txt)(?:\/|$)/;
const DROP_PARAMS = ['layout', 'error', 'errsig', 'keep'];

const keepable = (pathname) => {
  const p = String(pathname || '');
  return p.startsWith('/') && !p.startsWith('//') && p !== '/' && !SKIP_RE.test(p);
};

const urlOf = (pathname, querystring) => {
  const q = new URLSearchParams(String(querystring || ''));
  for (const k of DROP_PARAMS) q.delete(k);
  const s = q.toString();
  return `${pathname}${s ? `?${s}` : ''}`;
};

module.exports = ({ file }) => {
  const read = () => {
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      const url = v && typeof v.url === 'string' ? v.url : '';
      return keepable(url.split('?')[0]) && url.length <= MAX_URL ? url : null;
    } catch (_) { return null; }
  };
  const readApps = () => {
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      return (Array.isArray(v && v.apps) ? v.apps : [])
        .filter(x => x && typeof x.key === 'string' && x.key && typeof x.url === 'string' && keepable(x.url.split('?')[0]) && x.url.length <= MAX_URL)
        .filter((x, i, all) => all.findIndex(y => y.key === x.key) === i)
        .slice(-MAX_APPS);
    } catch (_) { return []; }
  };
  const readUses = () => {
    try {
      const v = JSON.parse(fs.readFileSync(file, 'utf8'));
      const out = {};
      for (const [key, n] of Object.entries(v && v.uses && typeof v.uses === 'object' ? v.uses : {})) {
        if (key && Number.isFinite(Number(n)) && Number(n) > USE_FLOOR) out[key] = Number(n);
      }
      return out;
    } catch (_) { return {}; }
  };
  let last = read();
  let pending = last;
  let apps = readApps();
  let uses = readUses();
  let lastApp;
  let timer = null;
  const write = () => {
    timer = null;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, JSON.stringify({ url: last, at: Date.now(), apps, uses }));
    } catch (_) {}
  };
  const later = () => { if (!timer) { timer = setTimeout(write, WRITE_DELAY_MS); if (timer.unref) timer.unref(); } };
  return {
    apps() {
      return apps.slice();
    },
    uses() {
      return { ...uses };
    },
    visit(key) {
      const app = String(key || '');
      const entered = lastApp !== undefined && app && app !== lastApp;
      lastApp = app;
      if (!entered) return;
      const next = {};
      for (const [name, n] of Object.entries(uses)) {
        if (n * USE_DECAY > USE_FLOOR) next[name] = n * USE_DECAY;
      }
      next[app] = (next[app] || 0) + 1;
      uses = next;
      later();
    },
    openApp(key, pathname, querystring) {
      if (!key || !keepable(pathname)) return;
      const url = urlOf(pathname, querystring);
      if (url.length > MAX_URL) return;
      const newest = apps[apps.length - 1];
      if (newest && newest.key === key && newest.url === url) return;
      apps = [...apps.filter(x => x.key !== key), { key, url }].slice(-MAX_APPS);
      later();
    },
    closeApp(key) {
      if (!apps.some(x => x.key === key)) return;
      apps = apps.filter(x => x.key !== key);
      later();
    },
    record(pathname, querystring) {
      if (!keepable(pathname)) return;
      const url = urlOf(pathname, querystring);
      if (url.length > MAX_URL) return;
      pending = null;
      if (url === last) return;
      last = url;
      later();
    },
    takeRestore() {
      const url = pending;
      pending = null;
      return url;
    },
    flush() {
      if (timer) { clearTimeout(timer); write(); }
    }
  };
};
module.exports.keepable = keepable;
module.exports.urlOf = urlOf;
module.exports.MAX_APPS = MAX_APPS;
