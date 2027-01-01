const { a, img, video, audio, span, strong, em, u, s: strike, code, div, textarea, object } = require("../server/node_modules/hyperaxe");
const i18nBase = require("../client/assets/translations/i18n");
const { WIKILINK_RE, slugify, linkTarget, placeOf } = require("../models/wiki_model");
const nameCache = require("./nameCache");
const { WORD_CHARS } = require("./word_chars");

let zoomSeq = 0;

function getI18n() {
  try {
    const { i18n } = require("../views/main_views");
    return i18n;
  } catch (_) {
    return i18nBase['en'] || {};
  }
}

const ESCAPE_RE = /\\([\\*_~`#>\-\[\]!])/g;
const CODE_BLOCK_RE = /```([\s\S]*?)```[ \t]*(?:\n(?:[ \t]*\n)*|$)/g;
const RULE_RE = /^[ \t]*---[ \t]*(?:\n(?:[ \t]*\n)*|$)/gm;
const HEADER_CLOSED_RE = /^[ \t]*(#{1,6})[ \t]*([^\n]{1,200}?)[ \t]*\1[ \t]*(?:\n(?:[ \t]*\n)*|$)/gm;
const HEADER_SPACED_RE = /^[ \t]*(#{1,6})[ \t]+([^\n]{1,200}?)[ \t]*#*[ \t]*(?:\n(?:[ \t]*\n)*|$)/gm;
const QUOTE_RE = /^[ \t]*>[ \t]?([^\n]*)(?:\n(?:[ \t]*\n)*|$)/gm;
const BULLET_RE = /^([ \t]*)-[ \t]+([^\n]+)(?:\n(?:[ \t]*\n)*|$)/gm;
const NUMBER_RE = /^([ \t]*)(\d{1,3})([.)])[ \t]+([^\n]+)(?:\n(?:[ \t]*\n)*|$)/gm;
const ITEM_GAP_RE = /\n[ \t]*\n/;
const BOLD_RE = /\*\*(?!\s)((?:[^*\n]|\*(?!\*))+?)(?<!\s)\*\*/g;
const UNDERLINE_RE = /(?<![A-Za-z0-9])__(?!\s)((?:[^_\n]|_(?!_))+?)(?<!\s)__(?![A-Za-z0-9])/g;
const STRIKE_RE = /~~(?!\s)([^~\n]+?)(?<!\s)~~/g;
const ITALIC_RE = /\*(?!\s)((?:[^*\n]|\*\*)+?)(?<!\s)\*(?!\*)/g;
const INLINE_CODE_RE = /`([^`\n]+)`/g;
const BLOB_IMAGE_RE = /!\[([^\]\[\n]{0,160})\]\(\s*(&[^)\s]{1,120}\.sha256|\/blob\/sealed\/[^)\s]{1,600})\s*\)/g;
const BLOB_VIDEO_RE = /\[video:([^\]\[\n]{0,160})\]\(\s*(&[^)\s]{1,120}\.sha256|\/blob\/sealed\/[^)\s]{1,600})\s*\)/g;
const BLOB_AUDIO_RE = /\[audio:([^\]\[\n]{0,160})\]\(\s*(&[^)\s]{1,120}\.sha256|\/blob\/sealed\/[^)\s]{1,600})\s*\)/g;
const BLOB_PDF_RE = /\[pdf:([^\]\[\n]{0,160})\]\(\s*(&[^)\s]{1,120}\.sha256|\/blob\/sealed\/[^)\s]{1,600})\s*\)/g;
const BLOB_TORRENT_RE = /\[torrent:([^\]\[\n]{0,160})\]\(\s*(&[^)\s]{1,120}\.sha256|\/blob\/sealed\/[^)\s]{1,600})\s*\)/g;
const BLOB_FILE_RE = /(?<!!)\[(?!(?:video|audio|pdf|torrent):)([^\]\n]{1,160})\]\(\s*(&[^)\s]+\.sha256|\/blob\/sealed\/[^)\s]{1,600})\s*\)/g;
const MD_MENTION_RE = /\[@([^\]\[\n]{1,120})\]\(@?([A-Za-z0-9+/=.\-]{1,120}\.ed25519)\)/g;
const RAW_MENTION_RE = /@([A-Za-z0-9+/]{43}=\.ed25519)/g;
const BARE_MENTION_RE = new RegExp(`(^|[^${WORD_CHARS}\\[\\]/@])@([${WORD_CHARS}.\\-]{1,64})(?=$|[^${WORD_CHARS}/+=@])`, 'g');
let mentionResolver = null;
const setMentionResolver = (fn) => { mentionResolver = typeof fn === 'function' ? fn : null; };
const AGENT = require('../AI/identity');
const agentSaid = (text) => {
  const found = new RegExp(AGENT_SAYS_RE.source, 'i').exec(String(text || ''));
  return found ? found.index + found[1].length : -1;
};
const AGENT_SAYS_RE = new RegExp(`(^|\\n)@${AGENT.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:[ \\t]?([\\s\\S]*)$`, 'gi');
const bareMentionName = (token) => (/\.ed25519$/i.test(token) ? '' : token.replace(/[.\-]+$/, ''));
const MENTION_EXTRA_WORDS = 3;
const NEXT_NAME_WORD_RE = new RegExp(`^ ([${WORD_CHARS}.\\-]{1,64})`);
const mentionCandidates = (name, resolver = mentionResolver) => typeof resolver === 'function' ? [...new Set([].concat(resolver(name) || []).filter(Boolean).map(String))] : [];
const pickMention = (feeds, near) => {
  if (feeds.length === 1) return feeds[0];
  for (const tier of [].concat(near || [])) {
    if (!tier || typeof tier.has !== 'function') continue;
    const close = feeds.filter(f => tier.has(f));
    if (close.length === 1) return close[0];
    if (close.length > 1) return null;
  }
  return null;
};
const MENTION_TAG_RE = new RegExp(`^${nameCache.TAG_SEPARATOR}([A-Za-z0-9]{${nameCache.TAG_MIN},${nameCache.TAG_MAX}})(?![A-Za-z0-9])`);
const mentionTagAt = (text, at) => {
  const found = MENTION_TAG_RE.exec(text.slice(at, at + nameCache.TAG_MAX + 2));
  return found ? found[1] : '';
};
const resolveBareMention = (text, nameStart, token, resolver = mentionResolver, near = null) => {
  const first = bareMentionName(token);
  if (!first || typeof resolver !== 'function') return null;
  const names = [first];
  let acc = token;
  let p = nameStart + token.length;
  for (let i = 0; i < MENTION_EXTRA_WORDS; i++) {
    const w = NEXT_NAME_WORD_RE.exec(text.slice(p, p + 70));
    if (!w) break;
    acc += ` ${w[1]}`;
    p += w[0].length;
    const name = bareMentionName(acc);
    if (name) names.push(name);
  }
  for (const name of names.reverse()) {
    const feeds = mentionCandidates(name, resolver);
    if (!feeds.length) continue;
    const tag = mentionTagAt(text, nameStart + name.length).toLowerCase();
    const among = tag ? feeds.filter(f => nameCache.tagOf(f).startsWith(tag)) : feeds;
    const length = tag ? name.length + nameCache.TAG_SEPARATOR.length + tag.length : name.length;
    if (!among.length) return { name, none: true, length };
    const feedId = pickMention(among, near);
    return feedId ? { name, feedId, length } : { name, feeds: among, length };
  }
  return null;
};
const MENTION_MASK = '@oasis';
const maskMentions = (value, mask = MENTION_MASK) => {
  if (typeof value !== 'string' || value.indexOf('@') === -1) return value;
  const tagAfterMask = new RegExp(`${mask.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${MENTION_TAG_RE.source.slice(1)}`, 'g');
  const src = value.replace(MD_MENTION_RE, mask).replace(RAW_MENTION_RE, mask).replace(tagAfterMask, mask);
  let out = '';
  let last = 0;
  for (const m of src.matchAll(BARE_MENTION_RE)) {
    const at = m.index + m[1].length;
    if (at < last) continue;
    const hit = resolveBareMention(src, at + 1, m[2]);
    if (!hit) continue;
    out += src.slice(last, at) + mask;
    last = at + 1 + hit.length;
  }
  return out + src.slice(last);
};
const MSG_REF_RE = /%[A-Za-z0-9+/=]{44}\.sha256/g;
const MD_LINK_RE = /!?\[([^\]\n]{1,160})\]\((https?:\/\/[^)\s]+|\/(?![\/\\])[^)\s]*)\)/g;
const URL_RE = /\b(?:https?:\/\/|www\.|(?:localhost|127\.0\.0\.1):\d{2,5}\/)[^\s<>"'`]+/gi;
const EMAIL_RE = /\b[A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@(?:[A-Za-z0-9-]{1,63}\.)+[A-Za-z]{2,24}\b/g;
const HASHTAG_RE = new RegExp(`#[${WORD_CHARS}]{1,32}(?![${WORD_CHARS}])`, 'g');
const URL_TAIL_RE = /[.,;:!?»"')\]}>]+$/;
const SELF_HOST_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i;
const INTERNAL_PLACES = {
  activity: 'activityTitle', agenda: 'agendaTitle', ai: 'ai', audios: 'audiosLabel', author: 'inhabitantsLabel', backup: 'backupTitle', banking: 'bankingTitle',
  blockexplorer: 'blockchain', blogs: 'blogTitle', bookmarks: 'bookmarksLabel', calendars: 'calendarsTitle', campaigns: 'campaignsTitle', changelog: 'changelogTitle',
  chats: 'chatsTitle', cipher: 'cipher', courts: 'courtsTitle', cv: 'cvTitle', data: 'dataTitle', dev: 'developer', documents: 'docsLabel', emergencies: 'emergenciesTitle',
  events: 'eventsLabel', favorites: 'favoritesTitle', feed: 'feedTitle', fediverse: 'fediverseTimeline', files: 'filesLabel', forum: 'forumTitle', games: 'gamesTitle',
  graphos: 'graphos', hashtag: 'tagsLabel', housing: 'housingTitle', images: 'imagesLabel', industry: 'industryTitle', inbox: 'inbox', inhabitant: 'inhabitantsLabel',
  inhabitants: 'inhabitantsLabel', invites: 'invites', jobs: 'jobsTitle', larp: 'larpTitle', logistics: 'logisticsTitle', logs: 'logsTitle', mailing: 'mailingTitle',
  maps: 'mapsLabel', market: 'marketTitle', melody: 'melodyTitle', mentions: 'mentions', modules: 'modules', multiverse: 'multiverse', opinions: 'opinionsTitle',
  pads: 'padsTitle', parliament: 'parliamentTitle', rooms: 'roomsTitle', peers: 'peers', phone: 'phoneTitle', pixelia: 'pixeliaTitle', pm: 'private', podcasts: 'podcastsTitle',
  polls: 'pollsTitle', profile: 'profile', projects: 'projectsTitle', publish: 'publish', reports: 'reportsTitle', school: 'schoolTitle', search: 'searchTitle',
  settings: 'settings', shops: 'shopsTitle', stats: 'statistics', tags: 'tagsLabel', tasks: 'tasksTitle', thread: 'threads', torrents: 'torrentsLabel', transfers: 'transfersTitle',
  trending: 'trendingLabel', tribes: 'tribesTitle', tribe: 'tribesTitle', videos: 'videosLabel', votes: 'votationsTitle', wallet: 'wallet', wiki: 'wikiTitle',
};
const INTERNAL_PATHS = Object.keys(INTERNAL_PLACES);
const NAMED_PLACES = new Set(['wiki', 'hashtag']);
const ASKED_PARAMS = ['query', 'q', 'search', 'path'];
const INTERNAL_PATH_SET = new Set(INTERNAL_PATHS);
const SSB_ID_RE = /^(?:%[A-Za-z0-9+/=]{20,}\.sha256|@[A-Za-z0-9+/=]{20,}\.ed25519|&[A-Za-z0-9+/=]{20,}\.sha256)$/;
const INTERNAL_PATH_RE = /(^|[\s(\[])(\/([A-Za-z][A-Za-z0-9-]*)(?:[/?#][^\s<>"'`]*)?)/g;

const safeDecode = (seg) => { try { return decodeURIComponent(seg); } catch (_) { return seg; } };

const internalPathOf = (raw) => {
  const token = String(raw).replace(URL_TAIL_RE, '');
  const m = /^\/([A-Za-z][A-Za-z0-9-]*)(\/[^?#]*)?([?#].*)?$/.exec(token);
  if (!m || !INTERNAL_PATH_SET.has(m[1].toLowerCase())) return null;
  const rest = (m[2] || '').slice(1);
  const whole = SSB_ID_RE.test(rest) ? rest : safeDecode(rest);
  const segments = SSB_ID_RE.test(whole) ? [whole] : rest.split('/').filter(Boolean).map(safeDecode);
  const id = segments.find(seg => SSB_ID_RE.test(seg)) || segments[0] || '';
  const href = `/${m[1]}${segments.map(seg => `/${encodeURIComponent(seg)}`).join('')}${m[3] || ''}`;
  return { token, kind: m[1].toLowerCase(), id, href };
};

const internalTargetOf = (url) => {
  let parsed = null;
  try { parsed = new URL(url); } catch (_) { return null; }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
  const segments = parsed.pathname.split('/').filter(Boolean).map(seg => { try { return decodeURIComponent(seg); } catch (_) { return seg; } });
  if (!segments.length || !INTERNAL_PATH_SET.has(segments[0].toLowerCase())) return null;
  const sameHost = SELF_HOST_RE.test(url);
  const hasSsbId = segments.slice(1).some(seg => SSB_ID_RE.test(seg));
  if (!sameHost && !hasSsbId) return null;
  const id = segments.slice(1).find(seg => SSB_ID_RE.test(seg)) || segments[1] || '';
  return { href: `${parsed.pathname}${parsed.search}${parsed.hash}`, kind: segments[0].toLowerCase(), id };
};

const selfPath = (url) => {
  try { const u = new URL(url); return `${u.pathname}${u.search}${u.hash}`; } catch (_) { return url; }
};

const shortInternalId = (id) => {
  const value = String(id || '');
  if (!value) return '';
  const sigil = /^[%@&]/.test(value) ? value[0] : '';
  const body = sigil ? value.slice(1) : value;
  return body.length > 8 ? `${sigil}${body.slice(0, 8)}…` : `${sigil}${body}`;
};

const placeTitle = (id) => {
  const value = String(id || '');
  if (value.startsWith('@')) { const name = nameCache.get(value); return name ? `@${nameCache.tagged(value, name)}` : ''; }
  if (!value.startsWith('%')) return '';
  try { return require('../models/typed_log').titleOf(value) || ''; } catch (_) { return ''; }
};
const placeName = (kind) => {
  const key = INTERNAL_PLACES[String(kind || '').toLowerCase()];
  return String((key && getI18n()[key]) || kind || '').toUpperCase();
};
const placeLink = (href, kind, title, id) => a({ href, class: 'internal-link', ...(title ? { title } : {}) },
  span({ class: 'internal-link-kind' }, placeName(kind)),
  title ? span({ class: 'internal-link-title' }, title) : id ? span({ class: 'internal-link-id' }, shortInternalId(id)) : null
);
const askedIn = (href) => {
  const at = String(href).indexOf('?');
  if (at < 0) return '';
  const params = new URLSearchParams(String(href).slice(at + 1).split('#')[0]);
  return String(ASKED_PARAMS.map(name => params.get(name)).find(v => v && v.trim()) || '').trim();
};
const internalLink = (href, kind, id) => {
  const value = String(id || '');
  if (SSB_ID_RE.test(value)) return placeLink(href, kind, placeTitle(value), value);
  const named = value && NAMED_PLACES.has(kind) ? (kind === 'hashtag' ? `#${value}` : value) : '';
  return placeLink(href, kind, named || askedIn(href));
};

const mentionLabel = (feedId, name) => {
  const given = String(name || '').trim();
  const known = nameCache.get(feedId) || (given && !/\.ed25519$/i.test(given) ? given : '');
  return known ? `@${nameCache.tagged(feedId, known)}` : shortInternalId(feedId);
};

const mentionLink = (feedId, name) => a({ href: `/author/${encodeURIComponent(feedId)}`, class: 'user-link mention-link' }, mentionLabel(feedId, name));
const blankOut = (found) => ' '.repeat(found.length);
const withoutCode = (text) => String(text || '').replace(CODE_BLOCK_RE, blankOut).replace(INLINE_CODE_RE, blankOut);
const MAX_DEPTH = 8;

const headerLevel = (hashes) => Math.min(3, String(hashes || '#').length);

const indentLevel = (indent) => {
  const width = String(indent || '').replace(/\t/g, '    ').length;
  return Math.min(4, Math.floor(width / 2) + 1);
};

const codeBlockBody = (raw) => {
  const s = String(raw);
  const nl = s.indexOf('\n');
  if (nl === -1) return s;
  return s.slice(nl + 1).replace(/\n[ \t]*$/, '');
};

function renderStyledText(value, opts = {}) {
  if (typeof value !== 'string') return value === null || value === undefined ? [] : [String(value)];
  const text = value.indexOf('\r') === -1 ? value : value.replace(/\r\n?/g, '\n');
  const depth = Number(opts.depth) || 0;
  if (depth > MAX_DEPTH) return [text];
  const allMatches = [];
  const push = (m, extra) => allMatches.push({ index: m.index, length: m[0].length, ...extra });
  const styled = opts.linksOnly !== true;
  if (styled) for (const m of text.matchAll(AGENT_SAYS_RE)) allMatches.push({ index: m.index + m[1].length, length: m[0].length - m[1].length, type: 'agent-says', body: m[2] });
  if (styled) for (const m of text.matchAll(ESCAPE_RE)) push(m, { type: 'escaped', body: m[1] });
  for (const m of text.matchAll(WIKILINK_RE)) {
    const place = placeOf(m[1]);
    push(m, place
      ? { type: 'md-link', label: (m[2] || place).trim(), href: place }
      : { type: 'wikilink', target: linkTarget(m[1]), label: (m[2] || linkTarget(m[1])).trim() });
  }
  if (styled) {
    for (const m of text.matchAll(CODE_BLOCK_RE)) push(m, { type: 'code-block', body: codeBlockBody(m[1]) });
    for (const m of text.matchAll(RULE_RE)) push(m, { type: 'rule' });
    for (const m of text.matchAll(HEADER_CLOSED_RE)) push(m, { type: 'header', level: headerLevel(m[1]), body: m[2] });
    for (const m of text.matchAll(HEADER_SPACED_RE)) push(m, { type: 'header', level: headerLevel(m[1]), body: m[2] });
    for (const m of text.matchAll(QUOTE_RE)) push(m, { type: 'quote', body: m[1] });
    for (const m of text.matchAll(BULLET_RE)) push(m, { type: 'bullet', level: indentLevel(m[1]), body: m[2], gap: ITEM_GAP_RE.test(m[0]) });
    for (const m of text.matchAll(NUMBER_RE)) push(m, { type: 'number', level: indentLevel(m[1]), marker: `${m[2]}${m[3]}`, body: m[4], gap: ITEM_GAP_RE.test(m[0]) });
    for (const m of text.matchAll(BLOB_IMAGE_RE)) push(m, { type: 'blob-image', name: m[1], blob: m[2] });
    for (const m of text.matchAll(BLOB_VIDEO_RE)) push(m, { type: 'blob-video', name: m[1], blob: m[2] });
    for (const m of text.matchAll(BLOB_AUDIO_RE)) push(m, { type: 'blob-audio', name: m[1], blob: m[2] });
    for (const m of text.matchAll(BLOB_PDF_RE)) push(m, { type: 'blob-pdf', name: m[1], blob: m[2] });
    for (const m of text.matchAll(BLOB_TORRENT_RE)) push(m, { type: 'blob-file', name: m[1], blob: m[2] });
    for (const m of text.matchAll(BLOB_FILE_RE)) push(m, { type: 'blob-file', name: m[1], blob: m[2] });
  }
  for (const m of text.matchAll(MD_MENTION_RE)) push(m, { type: 'md-mention', name: m[1], feedId: m[2] });
  for (const m of text.matchAll(RAW_MENTION_RE)) push(m, { type: 'raw-mention', feedId: m[1] });
  for (const m of text.matchAll(BARE_MENTION_RE)) {
    const name = bareMentionName(m[2]);
    if (!name) continue;
    const at = m.index + m[1].length;
    const hit = opts.internalLinks !== false ? resolveBareMention(text, at + 1, m[2], mentionResolver, opts.mentionScope) : null;
    allMatches.push(hit && !hit.none
      ? { index: at, length: hit.length + 1, type: 'bare-mention', name: hit.name, feedId: hit.feedId, shared: !hit.feedId }
      : { index: at, length: name.length + 1, type: 'bare-mention', name });
  }
  for (const m of text.matchAll(INTERNAL_PATH_RE)) {
    const target = INTERNAL_PATH_SET.has(m[3].toLowerCase()) ? internalPathOf(m[2]) : null;
    if (target) allMatches.push({ index: m.index + m[1].length, length: target.token.length, type: 'internal-path', kind: target.kind, id: target.id, href: target.href, text: target.token });
  }
  for (const m of text.matchAll(MSG_REF_RE)) push(m, { type: 'msg-ref', id: m[0] });
  for (const m of text.matchAll(MD_LINK_RE)) push(m, { type: 'md-link', label: m[1], href: m[2] });
  if (styled) {
    for (const m of text.matchAll(BOLD_RE)) push(m, { type: 'bold', body: m[1] });
    for (const m of text.matchAll(UNDERLINE_RE)) push(m, { type: 'underline', body: m[1] });
    for (const m of text.matchAll(STRIKE_RE)) push(m, { type: 'strike', body: m[1] });
    for (const m of text.matchAll(ITALIC_RE)) push(m, { type: 'italic', body: m[1] });
    for (const m of text.matchAll(INLINE_CODE_RE)) push(m, { type: 'inline-code', body: m[1] });
  }
  for (const m of text.matchAll(URL_RE)) {
    const trimmed = m[0].replace(URL_TAIL_RE, '');
    if (trimmed) allMatches.push({ index: m.index, length: trimmed.length, type: 'url', text: trimmed });
  }
  for (const m of text.matchAll(EMAIL_RE)) push(m, { type: 'email', text: m[0] });
  for (const m of text.matchAll(HASHTAG_RE)) push(m, { type: 'hashtag', tag: m[0].slice(1) });
  allMatches.sort((x, y) => x.index - y.index);
  const filtered = [];
  let lastEnd = 0;
  for (const m of allMatches) {
    if (m.index < lastEnd) continue;
    filtered.push(m);
    lastEnd = m.index + m.length;
  }
  const blobHref = (id) => String(id).startsWith('/blob/sealed/') ? String(id) : `${opts.blobPrefix || '/blob/'}${encodeURIComponent(id)}`;
  const thumbHref = (id) => !opts.blobPrefix && !String(id).startsWith('/blob/sealed/') ? `/image/1024/${encodeURIComponent(id)}?fit=inside` : blobHref(id);
  const linksOn = opts.links !== false;
  const internalOn = opts.internalLinks !== false;
  const plain = (value) => opts.plainUrlClass ? span({ class: opts.plainUrlClass }, value) : value;
  const inner = (body) => renderStyledText(body, { ...opts, depth: depth + 1 });
  const publicTarget = (id) => (linksOn && id && typeof opts.publicLink === 'function' ? opts.publicLink(id) : null) || null;
  const outside = (id, fallback) => {
    const target = publicTarget(id);
    if (target && target.href) return a({ href: target.href, class: 'styled-link' }, target.title || opts.internalMask || fallback);
    return opts.internalMask !== undefined ? opts.internalMask : fallback;
  };
  const result = [];
  let cursor = 0;
  const isItem = (x) => !!x && (x.type === 'bullet' || x.type === 'number');
  for (let i = 0; i < filtered.length; i++) {
    const m = filtered[i];
    if (cursor < m.index) result.push(text.slice(cursor, m.index));
    if (m.type === 'escaped') {
      result.push(m.body);
    } else if (m.type === 'msg-ref') {
      result.push(internalOn ? a({ href: `/thread/${encodeURIComponent(m.id)}`, class: 'styled-link' }, placeTitle(m.id) || m.id.slice(0, 10) + '...') : outside(m.id, m.id));
    } else if (m.type === 'wikilink') {
      result.push(typeof opts.wikiLink === 'function'
        ? opts.wikiLink(m.target, slugify(m.target), m.label)
        : internalOn
          ? a({ href: `/wiki/${encodeURIComponent(slugify(m.target))}`, class: 'wiki-link' }, m.label)
          : m.label);
    } else if (m.type === 'code-block') {
      result.push(span({ class: 'rt-code-block' }, m.body));
    } else if (m.type === 'rule') {
      result.push(span({ class: 'rt-rule' }));
    } else if (m.type === 'header') {
      result.push(span({ class: `rt-header rt-header-${m.level}` }, ...inner(m.body)));
    } else if (m.type === 'agent-says') {
      result.push(span({ class: 'ai-says' },
        span({ class: 'ai-says-who', title: AGENT.id }, img({ src: AGENT.avatar, alt: '', class: 'ai-says-avatar' }), internalOn ? a({ href: '/ai', class: 'ai-says-name' }, AGENT.name) : span({ class: 'ai-says-name' }, AGENT.name)),
        span({ class: 'ai-says-text' }, ...inner(m.body))
      ));
    } else if (m.type === 'quote') {
      result.push(span({ class: 'rt-quote' }, ...inner(m.body)));
    } else if (m.type === 'bullet') {
      result.push(span({ class: `rt-item rt-item-${m.level}` }, ...inner(m.body)));
    } else if (m.type === 'number') {
      result.push(span({ class: `rt-item rt-item-number rt-item-${m.level}` }, `${m.marker} `, ...inner(m.body)));
    } else if (m.type === 'bold') {
      result.push(strong(...inner(m.body)));
    } else if (m.type === 'underline') {
      result.push(u(...inner(m.body)));
    } else if (m.type === 'strike') {
      result.push(strike(...inner(m.body)));
    } else if (m.type === 'italic') {
      result.push(em(...inner(m.body)));
    } else if (m.type === 'inline-code') {
      result.push(code({ class: 'rt-code' }, m.body));
    } else if (m.type.startsWith('blob-') && typeof opts.blobAvailable === 'function' && !opts.blobAvailable(m.blob)) {
      result.push('');
    } else if (m.type === 'blob-image') {
      const imageSrc = blobHref(m.blob);
      if (opts.zoomImages) {
        zoomSeq = (zoomSeq + 1) % 1000000;
        const zoomId = `rtzoom-${zoomSeq}-${String(m.blob).replace(/[^a-zA-Z0-9]/g, '').slice(-10)}`;
        result.push(a({ href: `#${zoomId}`, id: `${zoomId}-src`, class: 'zoom-link' }, img({ src: thumbHref(m.blob), alt: m.name || '', class: 'post-image' })));
        result.push(span({ id: zoomId, class: 'lightbox' },
          a({ href: `${imageSrc}${imageSrc.includes('?') ? '&' : '?'}download=1`, class: 'lightbox-download', title: getI18n().fileShareDownload || 'Download' }, '\u2913'),
          a({ href: `#${zoomId}-src`, class: 'lightbox-close' }, '\u00d7'),
          img({ src: imageSrc, alt: m.name || '', class: 'lightbox-image' })
        ));
      } else {
        result.push(img({ src: thumbHref(m.blob), alt: m.name || '', class: 'post-image' }));
      }
    } else if (m.type === 'blob-video') {
      result.push(video({ controls: true, class: 'post-video', src: blobHref(m.blob) }));
    } else if (m.type === 'blob-audio') {
      result.push(audio({ controls: true, class: 'post-audio', src: blobHref(m.blob) }));
    } else if (m.type === 'blob-pdf') {
      const i18n = getI18n();
      const pdfLabel = m.name || i18n.pdfFallbackLabel || 'PDF';
      const clearnet = String(opts.blobPrefix || '').startsWith('/c/');
      let lang = '';
      try { lang = clearnet ? ((require('../models/typed_log').requestScope.getStore() || {}).cnLang || '') : ''; } catch (_) {}
      const fid = require('./pdf_view').frameIdOf(blobHref(m.blob));
      const query = new URLSearchParams({ src: blobHref(m.blob), title: String(m.name || ''), ...(lang ? { lang } : {}), fid });
      const holder = (src, cls) => span({ class: 'pdf-holder' },
        object({ id: fid, data: src, type: 'text/html', class: cls, title: pdfLabel, 'aria-label': pdfLabel }, ''),
        a({ href: '#', class: 'pdf-unmax', title: i18n.pdfClose || 'Close' }, '✕'));
      result.push(clearnet
        ? holder(`/c/pdf/embed?${query}`, 'cn-pdf-frame')
        : opts.blobPrefix
          ? a({ href: blobHref(m.blob), class: 'post-pdf', target: '_blank', rel: 'noopener noreferrer' }, pdfLabel)
          : holder(`/pdf/embed?${query}`, 'pdf-frame'));
    } else if (m.type === 'blob-file') {
      result.push(a({ href: blobHref(m.blob), class: 'post-pdf', target: '_blank', rel: 'noopener noreferrer' }, m.name || m.blob.slice(1, 9)));
    } else if (m.type === 'md-mention') {
      result.push(internalOn ? mentionLink('@' + m.feedId, m.name) : '@' + m.name);
    } else if (m.type === 'raw-mention') {
      result.push(internalOn ? mentionLink('@' + m.feedId) : mentionLabel('@' + m.feedId));
    } else if (m.type === 'bare-mention') {
      result.push(internalOn && m.feedId
        ? mentionLink(m.feedId, m.name)
        : internalOn && m.shared
          ? a({ href: `/inhabitants?search=${encodeURIComponent(m.name)}`, class: 'user-link mention-link' }, '@' + m.name)
          : internalOn && String(m.name).toLowerCase() === AGENT.name.toLowerCase()
            ? a({ href: `/search?query=${encodeURIComponent('@' + AGENT.name)}`, class: 'user-link mention-link' }, '@' + AGENT.name)
            : '@' + m.name);
    } else if (m.type === 'md-link') {
      const absolute = /^https?:\/\//.test(m.href);
      const local = absolute ? (SELF_HOST_RE.test(m.href) ? selfPath(m.href) : null) : m.href;
      if (local === null) {
        result.push(linksOn ? a({ href: m.href, class: 'styled-link', target: '_blank', rel: 'noopener noreferrer' }, ...inner(m.label)) : plain(m.label));
      } else if (internalOn) {
        result.push(a({ href: local, class: 'styled-link' }, ...inner(m.label)));
      } else {
        const place = internalPathOf(local);
        const target = publicTarget(place && place.id);
        result.push(target && target.href ? a({ href: target.href, class: 'styled-link' }, ...inner(m.label)) : m.label);
      }
    } else if (m.type === 'internal-path') {
      result.push(linksOn && internalOn ? internalLink(m.href, m.kind, m.id) : outside(m.id, plain(m.text)));
    } else if (m.type === 'url') {
      const schemeMatch = m.text.match(/^(https?):\/\//i);
      const href = schemeMatch ? `${schemeMatch[1].toLowerCase()}://${m.text.slice(schemeMatch[0].length)}` : `${/^www\./i.test(m.text) ? 'https' : 'http'}://${m.text}`;
      const internalTarget = internalTargetOf(href);
      if (!linksOn) result.push(plain(m.text));
      else if (internalTarget) {
        result.push(internalOn ? internalLink(internalTarget.href, internalTarget.kind, internalTarget.id) : outside(internalTarget.id, plain(internalTarget.href)));
      }
      else if (SELF_HOST_RE.test(href)) result.push(internalOn ? a({ href: selfPath(href) }, m.text) : outside(null, plain(m.text)));
      else result.push(a({ href, target: '_blank', rel: 'noopener noreferrer' }, m.text));
    } else if (m.type === 'email') {
      result.push(linksOn ? a({ href: `mailto:${m.text}` }, m.text) : plain(m.text));
    } else if (m.type === 'hashtag') {
      const tagHref = typeof opts.hashtagHref === 'function' ? opts.hashtagHref(m.tag) : (internalOn ? `/search?query=%23${encodeURIComponent(m.tag)}` : null);
      result.push(tagHref ? a({ href: tagHref, class: 'tag-link tag-inline', ...(opts.hashtagTarget ? { target: opts.hashtagTarget, rel: 'noopener noreferrer' } : {}) }, `#${m.tag}`) : `#${m.tag}`);
    }
    cursor = m.index + m.length;
    if (isItem(m) && m.gap && cursor < text.length && !(isItem(filtered[i + 1]) && filtered[i + 1].index === cursor)) result.push('\n');
  }
  if (cursor < text.length) result.push(text.slice(cursor));
  return result;
}

const safeExternalHref = (url) => {
  const value = String(url || '').trim();
  const lower = value.toLowerCase();
  if (lower.startsWith('http://') || lower.startsWith('https://') || lower.startsWith('mailto:')) return value;
  return '';
};

const escapeHtml = (value) => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

function renderStyledHtml(text, opts = {}) {
  if (text === null || text === undefined || text === '') return '';
  return renderStyledText(String(text), opts)
    .map(node => (node && typeof node === 'object' && node.outerHTML) ? node.outerHTML : escapeHtml(node))
    .join('');
}

function plainText(text) {
  if (text === null || text === undefined) return '';
  return String(text)
    .replace(MD_MENTION_RE, (m, name) => `@${name}`)
    .replace(RAW_MENTION_RE, (m, id) => mentionLabel(`@${id}`))
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^[ \t]*>[ \t]?/gm, '')
    .replace(/^[ \t]*---[ \t]*$/gm, '')
    .replace(/^[ \t]*#{1,6}[ \t]*/gm, '')
    .replace(/[ \t]*#{1,6}[ \t]*$/gm, '')
    .replace(/^[ \t]*- /gm, '')
    .replace(/^[ \t]*\d{1,3}[.)] /gm, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/__(.*?)__/g, '$1')
    .replace(/~~(.*?)~~/g, '$1')
    .replace(/\*(.*?)\*/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/!?\[[^\]\n]{0,160}\]\(\s*&[^)\s\n]{1,120}\.sha256\s*\)/g, '')
    .replace(/\[(?:video|audio|pdf):[^\]\n]{0,160}\]\([^)\n]{0,200}\)/g, '')
    .replace(/\[\[([^\]|\n]{1,120})(?:\|([^\]\n]{1,120}))?\]\]/g, (m, target, label) => label || target)
    .replace(/!?\[([^\]\n]{1,160})\]\(([^)\s\n]{0,200})\)/g, (m, label, href) => href ? `${label} (${href})` : label)
    .replace(/\\([\\*_~`#>\-\[\]!])/g, '$1')
    .trim();
}

const WHOLE_TOKEN_RE = /!?\[[^\]\n]{0,160}\]\([^)\s]{1,700}\)|\[\[[^\]\n]{1,240}\]\]|@[A-Za-z0-9+/]{43}=\.ed25519|[%&][A-Za-z0-9+/]{43}=\.sha256|\bhttps?:\/\/[^\s<>"'`]+|\/[A-Za-z][A-Za-z0-9-]*\/[^\s<>"'`]+/g;
const TOKEN_SLACK = 240;
function excerptText(value, max = 320) {
  const text = String(value == null ? '' : value).trim();
  if (text.length <= max) return text;
  let cut = max;
  for (const m of text.matchAll(WHOLE_TOKEN_RE)) {
    if (m.index >= max) break;
    const end = m.index + m[0].length;
    if (end > max) { cut = end - max <= TOKEN_SLACK ? end : m.index; break; }
  }
  return `${text.slice(0, cut).trimEnd()}…`;
}

function renderTextPreview(text, maxLength = 220) {
  const preview = plainText(text).replace(/\n+/g, ' ').trim();
  return preview.length > maxLength ? preview.slice(0, maxLength) + '...' : preview;
}

const FORMAT_MARKS = [
  { mark: '**bold**', style: 'bold' },
  { mark: '*italic*', style: 'italic' },
  { mark: '__underline__', style: 'underline' },
  { mark: '~~strike~~', style: 'strike' },
  { mark: '`code`', style: 'code' },
  { mark: '### title ###', style: 'header' },
  { mark: '- list', style: 'item' },
  { mark: '> quote', style: 'quote' },
  { mark: '[[wiki]]', style: 'wiki' }
];

function renderFormatBar() {
  const i18n = getI18n();
  const marks = [];
  FORMAT_MARKS.forEach((m, i) => {
    if (i) marks.push(span({ class: 'rt-sep' }, '|'));
    marks.push(span({ class: `rt-mark rt-mark-${m.style}` }, m.mark));
  });
  return div({ class: 'rt-toolbar' },
    span({ class: 'rt-toolbar-label' }, `${i18n.formatBarLabel || 'Format'}:`),
    ...marks
  );
}

function richTextarea(attrs, ...children) {
  return [renderFormatBar(), textarea(attrs, ...children)];
}

module.exports = { agentSaid, resolveBareMention, maskMentions, excerptText, BARE_MENTION_RE, HASHTAG_RE, renderStyledText, renderStyledHtml, renderTextPreview, plainText, escapeHtml, safeExternalHref, renderFormatBar, richTextarea, setMentionResolver, internalPathOf, INTERNAL_PATHS, INTERNAL_PLACES, placeName, placeLink, withoutCode };
