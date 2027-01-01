const fs = require('fs');
const os = require('os');
const path = require('path');

const LEGACY_CONFIG_DIR = __dirname;
const ROOT = 'oasis';

const FOLDERS = {
  'wallet-addresses.json': 'banking',
  'banking-address-book.json': 'banking',
  'banking-allocations.json': 'banking',
  'banking-eco-history.json': 'banking',
  'banking-epochs.json': 'banking',
  'banking-ubi-notice.json': 'banking',
  'banking-confirm-notice.json': 'banking',
  'banking-ubi-paid.json': 'banking',
  'banking-funds-history.json': 'banking',
  'banking-rebalance-pending.json': 'banking',
  'content_favorites.json': 'content',
  'blob-access.json': 'content',
  'blob-pins.json': 'content',
  'list-layouts.json': 'content',
  'last-page.json': 'content',
  'follow_state.json': 'content',
  'supporters-seen.json': 'content',
  'larp-seen.json': 'content',
  'viewer_hidden.json': 'content',
  'invites-used.json': 'content',
  'invites-pending.json': 'content',
  'agenda-config.json': 'content',
  'tribe-watch.json': 'content',
  'AI-history.json': 'ai',
  'AI-vectors.json': 'ai',
  'AI-search-vectors.json': 'ai',
  'AI-routes-vectors.json': 'ai',
  'AI-knowledge-vectors.json': 'ai',
  'AI-nav-choices.json': 'ai',
  'AI-asides.json': 'ai',
  'fediverse-accounts.json': 'multiverse',
  'nextcloud-account.json': 'multiverse',
  'oasis-backup.json': 'backup',
  'own-feed.json': 'backup',
  'oasis-first-contact': 'flags',
  'clearnet-since.json': 'flags',
  'oasis-mentions-seen': 'flags',
  'oasis-mentions-archived': 'flags',
  'oasis-mentions-deleted': 'flags',
  'oasis-inbox-read': 'flags',
  'oasis-inbox-archived': 'flags',
  'oasis-political-seen': 'flags',
  'gossip_unfollowed.json': 'peers',
  'lan-peers.json': 'peers',
  'peer-health.json': 'peers',
  'phone-history.json': 'phone',
  'phone-seen.json': 'phone',
  'scheduled.json': 'content',
  'snapshot.oasissn': 'content',
  'snapshot-recent.oasissn': 'content'
};

const ALIASES = {
  'oasis-backup.json': ['backup.json']
};

const ssbDir = () => {
  try {
    const resolved = require('../server/ssb_config').statePath('.');
    if (resolved) return path.resolve(resolved);
  } catch (_) {}
  if (process.env.OASIS_STATE_DIR) return process.env.OASIS_STATE_DIR;
  return path.join(os.homedir(), '.ssb');
};

const stateDir = (name) => path.join(ssbDir(), ROOT, FOLDERS[name] || '');

const statePath = (name) => {
  const dir = stateDir(name);
  const target = path.join(dir, name);
  try {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(target)) {
      const candidates = [name, ...(ALIASES[name] || [])]
        .flatMap(n => [path.join(ssbDir(), ROOT, n), path.join(ssbDir(), n), path.join(LEGACY_CONFIG_DIR, n)]);
      const legacy = candidates.find(p => fs.existsSync(p));
      if (legacy) {
        try { fs.renameSync(legacy, target); }
        catch (_) { fs.copyFileSync(legacy, target); try { fs.unlinkSync(legacy); } catch (_) {} }
      }
    }
  } catch (_) {}
  return target;
};

const keysDir = (base = null) => {
  const root = ssbDir();
  if (base && path.resolve(base) !== root) return path.join(base, 'keys');
  const target = path.join(root, ROOT, 'keys');
  try {
    if (!fs.existsSync(target)) {
      fs.mkdirSync(path.dirname(target), { recursive: true });
      const legacy = path.join(root, 'keys');
      if (fs.existsSync(legacy)) fs.renameSync(legacy, target);
      else fs.mkdirSync(target, { recursive: true, mode: 0o700 });
    }
  } catch (_) {}
  return target;
};

const migrateAll = () => {
  for (const name of Object.keys(FOLDERS)) {
    try {
      const legacy = [name, ...(ALIASES[name] || [])]
        .flatMap(n => [path.join(ssbDir(), ROOT, n), path.join(ssbDir(), n), path.join(LEGACY_CONFIG_DIR, n)])
        .find(p => p !== path.join(stateDir(name), name) && fs.existsSync(p));
      if (legacy) statePath(name);
    } catch (_) {}
  }
  for (const name of Object.keys(FOLDERS)) {
    if (FOLDERS[name] !== 'flags' || name.endsWith('.json')) continue;
    const legacy = path.join(ssbDir(), name);
    const target = path.join(stateDir(name), name);
    try { if (fs.existsSync(legacy) && fs.existsSync(target)) fs.unlinkSync(legacy); } catch (_) {}
  }
  for (const leftover of ['keys', 'node_modules']) {
    const dir = path.join(ssbDir(), leftover);
    try { if (fs.statSync(dir).isDirectory() && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir); } catch (_) {}
  }
};

module.exports = { statePath, stateDir, ssbDir, keysDir, migrateAll };
