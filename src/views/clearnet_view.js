const { a, br, div, input, option, select, span, strong, form, button, label } = require("../server/node_modules/hyperaxe");
const { renderStyledHtml, safeExternalHref, maskMentions, renderTextPreview } = require('../backend/renderStyledText');
const sharedState = require('../configs/shared-state');
const cnPkg = (() => { try { return require('../server/package.json'); } catch (_) { return {}; } })();
const mv = () => require('./main_views');
const cnScope = () => { try { return require('../models/typed_log').requestScope.getStore() || {}; } catch (_) { return {}; } };
const cnWithLang = (href, lang) => {
  if (!lang || !/^\/c(?:[/?#]|$)/.test(href) || /[?&]lang=/.test(href)) return href;
  const [pathAndQuery, hash] = href.split('#');
  const joined = `${pathAndQuery}${pathAndQuery.includes('?') ? '&' : '?'}lang=${lang}`;
  return hash != null ? `${joined}#${hash}` : joined;
};
const propagateLang = (html, lang) => !lang ? html : String(html)
  .replace(/href="(\/c(?:[/?#][^"]*)?)"/g, (m, href) => `href="${cnWithLang(href, lang)}"`)
  .replace(/(<form[^>]*action="\/c(?:\/[^"]*)?"[^>]*>)/g, (m) => `${m}<input type="hidden" name="lang" value="${lang}"/>`);
const renderLangSelector = (current) => {
  const langs = Object.keys(require('../client/assets/translations/i18n'));
  const scope = cnScope();
  const base = String(scope.path || '/c');
  const params = new URLSearchParams(String(scope.query || ''));
  params.delete('lang');
  const others = langs.filter(l => l !== current).map(l => {
    const q = new URLSearchParams(params); q.set('lang', l);
    return `<a href="${escapeHtml(`${base}?${q.toString()}`)}" lang="${l}">${l.toUpperCase()}</a>`;
  }).join('');
  return `<div class="cn-lang" tabindex="0"><span class="cn-lang-current">${escapeHtml(String(current).toUpperCase())}</span><div class="cn-lang-list">${others}</div></div>`;
};
const cnText = (key, fallback) => { const v = mv().i18n[key]; return typeof v === 'string' && v ? v : fallback; };

const STAT_TYPE_KEYS = { post:'statsPost', event:'statsEvent', task:'statsTask', forum:'statsForum', tribe:'statsTribe', market:'statsMarket', job:'statsJob', project:'statsProject', shop:'statsShop', image:'statsImage', video:'statsVideo', audio:'statsAudio', document:'statsDocument', bookmark:'statsBookmark', transfer:'statsTransfer', map:'statsMap' };
const STAT_ORDER = ['post','event','task','forum','tribe','market','job','project','shop','image','video','audio','document','bookmark','transfer','map'];
const renderContentStats = (stats, i18nObj = {}) => {
  if (!stats || typeof stats !== 'object') return null;
  const chips = STAT_ORDER
    .filter(t => (stats[t] || 0) > 0)
    .map(t => span({ class: 'inhabitant-stat', title: `${i18nObj[STAT_TYPE_KEYS[t]] || t}: ${stats[t]}` },
      span({ class: 'inhabitant-stat-label' }, i18nObj[STAT_TYPE_KEYS[t]] || t),
      strong({ class: 'inhabitant-stat-value' }, String(stats[t]))
    ));
  if (!chips.length) return null;
  return div({ class: 'inhabitant-stats-box' },
    div({ class: 'inhabitant-stats-grid' }, ...chips)
  );
};

const escapeHtml = (s) => maskMentions(String(s || ''))
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const renderTagChips = (tags) => {
  const list = (Array.isArray(tags) ? tags : [])
    .map(t => String(t || '').trim())
    .filter(Boolean)
    .slice(0, 12);
  if (!list.length) return '';
  const chips = list.map(raw => String(raw).replace(/^#+/, '')).filter(Boolean).map(t => `<a class="cn-tag" href="/c?q=%23${encodeURIComponent(t)}">#${escapeHtml(t)}</a>`).join('');
  return `<div class="cn-tags">${chips}</div>`;
};

const KIND_KEYS = { audio: 'cnKindAudio', blog: 'cnKindBlog', bookmark: 'cnKindBookmark', document: 'cnKindDocument', event: 'cnKindEvent', feed: 'cnKindFeed', image: 'cnKindImage', job: 'cnKindJob', market: 'cnKindMarket', podcast: 'cnKindPodcast', project: 'cnKindProject', course: 'cnKindCourse', shop: 'cnKindShop', torrent: 'cnKindTorrent', file: 'cnKindFile', video: 'cnKindVideo', wiki: 'cnKindWiki', emergency: 'emergencyLabel', campaign: 'campaignLabel', housing: 'housingTitle', room: 'cnKindRoom', map: 'cnKindMap', calendar: 'calendarTitle', product: 'shopProductTitle' };
const kindLabel = (kind) => cnText(KIND_KEYS[String(kind || '').toLowerCase()], String(kind || ''));
const renderKindTag = (kind) => `<span class="cn-kind-tag">[${escapeHtml(kindLabel(kind).toUpperCase())}]</span>`;

const BLOB_ID_RE = /^&([A-Za-z0-9+/=]+)\.sha256$/;
let missingBlobHook = null;
const onMissingBlob = (fn) => { missingBlobHook = typeof fn === 'function' ? fn : null; };
const localBlobPaths = (hex, dir) => {
  const base = require('path').join(dir, 'blobs', 'sha256', hex.slice(0, 2));
  return [require('path').join(base, hex.slice(2)), require('path').join(base, hex)];
};
const hasLocalBlob = (blobId, dir = null) => {
  const m = BLOB_ID_RE.exec(String(blobId || ''));
  if (!m) return false;
  const hex = Buffer.from(m[1], 'base64').toString('hex');
  let present = false;
  try {
    const fs = require('fs');
    present = localBlobPaths(hex, dir || require('../server/ssb_config').path).some(p => { try { return fs.statSync(p).size > 0; } catch (_) { return false; } });
  } catch (_) { present = false; }
  if (!present && missingBlobHook) { try { missingBlobHook(String(blobId)); } catch (_) {} }
  return present;
};

const INTERNAL_MASK = '⛱️ Oasis';
let publicTargets = new Map();
const setPublicTargets = (targets) => { publicTargets = targets instanceof Map ? targets : new Map(); };

const renderRichText = (s, { links = true, wikiLinks = null } = {}) => renderStyledHtml(maskMentions(s), {
  blobPrefix: '/c/blob/',
  blobAvailable: hasLocalBlob,
  internalLinks: false,
  internalMask: INTERNAL_MASK,
  publicLink: (id) => publicTargets.get(id) || null,
  links,
  plainUrlClass: 'cn-url',
  hashtagHref: links ? (tag) => `/c?q=%23${encodeURIComponent(tag)}` : null,
  hashtagTarget: '_blank',
  wikiLink: wikiLinks ? (target, slug, label) => wikiLinks.has(slug)
    ? a({ href: wikiLinks.get(slug), class: 'cn-wiki-link' }, label)
    : label : null
}).replace(/\n/g, '<br/>');

const blobIdOf = (v) => {
  if (!v) return null;
  const s = String(v).trim();
  if (!s) return null;
  if (s.startsWith('&')) return s;
  const m = s.match(/\((&[^)]+\.sha256)\)/);
  if (m) return m[1];
  return null;
};

const blobUrl = (v) => {
  const id = blobIdOf(v);
  return id && hasLocalBlob(id) ? `/c/blob/${encodeURIComponent(id)}` : null;
};

const renderClearnetSelector = (on = false, i18nObj = {}) =>
  div({ class: 'clearnet-choice' },
    div({ class: 'clearnet-choice-options' },
      label({ class: 'clearnet-choice-option' }, input({ type: 'radio', name: 'clearnet', value: '0', ...(on ? {} : { checked: true }) }), renderReachChip(false, i18nObj)),
      label({ class: 'clearnet-choice-option' }, input({ type: 'radio', name: 'clearnet', value: '1', ...(on ? { checked: true } : {}) }), renderReachChip(true, i18nObj))
    )
  );

const renderClearnetSwitch = (kind, id, on = false) => id
  ? form({ method: 'POST', action: `/clearnet/item/${encodeURIComponent(id)}`, class: 'clearnet-switch' },
      input({ type: 'hidden', name: 'kind', value: kind }),
      button({ type: 'submit', name: 'on', value: '0', class: on ? 'clearnet-switch-btn' : 'clearnet-switch-btn active', ...(on ? {} : { disabled: true }) }, 'OASIS'),
      button({ type: 'submit', name: 'on', value: '1', class: on ? 'clearnet-switch-btn active' : 'clearnet-switch-btn', ...(on ? { disabled: true } : {}) }, 'CLEARNET')
    )
  : null;

const renderReachChip = (isClearnet, i18nObj = {}, href = null) => {
  const icon = isClearnet ? '🌐' : '🏝';
  const label = isClearnet
    ? (i18nObj.shopReachClearnet || 'Clearnet')
    : (i18nObj.shopReachOasis || 'Oasis');
  const chip = span({ class: `pm-exposition-chip pm-exposition-scope pm-exposition-${isClearnet ? 'whole' : 'mutuals'} pm-scope-${isClearnet ? 'clearnet' : 'oasis'}` },
    span({ class: 'pm-exposition-icon' }, icon),
    span({ class: 'pm-exposition-text' }, label)
  );
  if (href && isClearnet) {
    return mv().asChip('scope', a({ href, target: '_blank', rel: 'noopener noreferrer', class: 'pm-exposition-chip-link' }, chip));
  }
  return mv().asChip('scope', chip);
};

const isPrivateFlag = (v) => v === false || ['private', 'false', '0'].includes(String(v == null ? '' : v).toLowerCase());
const tribeLevelOf = (v) => (v === 'clearnet' || v === 'oasis' ? v : 'tribe');
const scopeOf = (item, isClearnet = !!item && item.clearnet === true) => {
  if (!item || typeof item !== 'object') return null;
  if (item.scope) return item.scope;
  if (item.tribeOrigin) return tribeLevelOf(item.tribeOrigin.level);
  if (item.tribeId) return tribeLevelOf(item.reach);
  if (item.isPrivate === true || item.isPrivate === 'true' || item.isPrivate === 'on' || isPrivateFlag(item.isPublic) || item.isAnonymous === true) return 'private';
  return isClearnet ? 'clearnet' : 'oasis';
};
const scopeStateChip = (variant, text, scope) => mv().asChip('scope', span({ class: `pm-exposition-chip pm-exposition-scope pm-exposition-${variant} pm-scope-${scope}` },
  span({ class: 'pm-exposition-icon' }, '🔒'),
  span({ class: 'pm-exposition-text' }, text)
));
const renderScopeChip = (item, i18nObj = {}, isClearnet = !!item && item.clearnet === true, href = null) => {
  const scope = scopeOf(item, isClearnet);
  if (scope === 'private') return scopeStateChip('hidden', i18nObj.privacyPrivate || 'PRIVATE', 'private');
  if (scope === 'tribe') return scopeStateChip('encrypted', i18nObj.tribeReachTribe || 'TRIBE', 'tribe');
  if (scope === 'oasis' || scope === 'clearnet') return renderReachChip(scope === 'clearnet', i18nObj, scope === 'clearnet' && !item.tribeOrigin && !item.tribeId ? href : null);
  return null;
};

const renderTribeOriginChip = (origin) => origin && origin.title
  ? mv().asChip('tribe', a({ href: origin.tribeHref || origin.href, class: 'pm-exposition-chip-link' },
      span({ class: 'pm-exposition-chip pm-exposition-tribe' },
        span({ class: 'pm-exposition-icon' }, 'ꖥ'),
        span({ class: 'pm-exposition-text' }, origin.title)
      )
    ))
  : null;

const fediverseProfileUrl = (handle) => {
  const h = String(handle || '').trim().replace(/^@/, '');
  const at = h.indexOf('@');
  if (at <= 0) return '';
  const acct = h.slice(0, at), host = h.slice(at + 1);
  if (!acct || !host || /[\s/]/.test(host)) return '';
  return `https://${host}/@${acct}`;
};

const renderFediverseReach = (prefs, i18nObj = {}) => {
  if (!prefs || prefs.fediverse !== true) return null;
  const handle = String(prefs.fediverseHandle || '').trim();
  const url = fediverseProfileUrl(handle);
  if (!url) return null;
  return div({ class: 'profile-reach fediverse-reach' },
    a({ href: url, target: '_blank', rel: 'noopener noreferrer', class: 'pm-exposition-chip-link' },
      span({ class: 'pm-exposition-chip pm-exposition-fediverse' },
        span({ class: 'pm-exposition-icon' }, '🐘'),
        span({ class: 'pm-exposition-text' }, i18nObj.fediverse || 'Multiverse')
      )
    ),
    a({ href: url, target: '_blank', rel: 'noopener noreferrer', class: 'fediverse-reach-url' }, handle)
  );
};

const LICENSES = [
  { id: 'CC0-1.0', label: 'Public Domain', name: 'Public Domain' },
  { id: 'CC-BY-4.0', label: 'CC BY 4.0', name: 'Creative Commons Attribution 4.0' },
  { id: 'CC-BY-SA-4.0', label: 'CC BY-SA 4.0', name: 'Creative Commons Attribution-ShareAlike 4.0' },
  { id: 'GFDL-1.3-or-later', label: 'GNU FDL 1.3', name: 'GNU Free Documentation License 1.3' },
  { id: 'LAL-1.3', label: 'Free Art License 1.3', name: 'Free Art License 1.3' }
];
const DEFAULT_LICENSE = LICENSES[0].id;
const LICENSED_KINDS = new Set(['wiki', 'audio', 'video', 'image', 'document', 'file', 'torrent']);
const licenseInfo = (id) => {
  const v = String(id || '').trim() || DEFAULT_LICENSE;
  return LICENSES.find(l => l.id === v) || null;
};
const normalizeLicense = (id) => (LICENSES.find(l => l.id === String(id || '').trim()) || LICENSES[0]).id;

const renderLicenseChip = (id) => {
  const l = licenseInfo(id);
  if (!l) return null;
  return mv().asChip('level', span({ class: 'pm-exposition-chip pm-exposition-license', title: l.name },
    span({ class: 'pm-exposition-icon' }, '\u2696'),
    span({ class: 'pm-exposition-text' }, l.label)
  ));
};

const renderLicenseSelect = (current, i18nObj = {}) => {
  const selectedId = normalizeLicense(current);
  return [
    span(i18nObj.licenseLabel || 'License'),
    br(),
    select({ name: 'license' }, ...LICENSES.map(l => option({ value: l.id, ...(l.id === selectedId ? { selected: true } : {}) }, l.label))),
    br()
  ];
};

const renderClearnetLicense = (id) => {
  const l = licenseInfo(id);
  return l ? `<span class="cn-license" title="${escapeHtml(l.name)}">\u2696 ${escapeHtml(l.label)}</span>` : '';
};

const renderTransportChip = (i18nObj = {}) => {
  return mv().asChip('reach', span({ class: 'pm-exposition-chip pm-exposition-transport', title: 'Secret Handshake + boxstream · SHA-256' },
    span({ class: 'pm-exposition-icon' }, '🔒'),
    span({ class: 'pm-exposition-text' }, i18nObj.transportChipLabel || 'In transit')
  ));
};

const renderEncryptedChip = (i18nObj = {}) => {
  return mv().asChip('reach', span({ class: 'pm-exposition-chip pm-exposition-encrypted' },
    span({ class: 'pm-exposition-icon' }, '🔒'),
    span({ class: 'pm-exposition-text' }, i18nObj.encryptedChipLabel || 'Encrypted')
  ));
};

const renderDoubleEncryptionChip = (i18nObj = {}) => {
  return mv().asChip('reach', span({ class: 'pm-exposition-chip pm-exposition-encrypted pm-double-enc-chip' },
    span({ class: 'pm-exposition-icon' }, '🔒'),
    span({ class: 'pm-exposition-text' }, i18nObj.pmCrypterChip || '2xE2E')
  ));
};

const { INTERNAL_PATHS: INTERNAL_OASIS_PATHS } = require('../backend/renderStyledText');

const OWN_URL_TEXT_RE = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?[^\s<>"'`]*/gi;
const INTERNAL_PATH_TEXT_RE = new RegExp(`(^|[\\s(\\[])\\/(?:${INTERNAL_OASIS_PATHS.join('|')})(?:[/?#][^\\s<>"'\`]*)?(?=$|[\\s)\\].,;:!?])`, 'gi');
const cnSummary = (s, max = 300) => renderTextPreview(maskMentions(String(s || '')), max)
  .replace(OWN_URL_TEXT_RE, INTERNAL_MASK)
  .replace(/%[A-Za-z0-9+/]{43}=\.sha256/g, INTERNAL_MASK)
  .replace(INTERNAL_PATH_TEXT_RE, (m, lead) => `${lead}${INTERNAL_MASK}`);

const stripInternalAnchors = (html) => {
  if (typeof html !== 'string' || !html) return html;
  const list = INTERNAL_OASIS_PATHS.join('|');
  const hrefedClosed = new RegExp(`<a\\b[^>]*\\bhref=["']\\/(?:${list})\\/[^"']*["'][^>]*>([\\s\\S]*?)<\\/a>`, 'gi');
  const hrefedBare   = new RegExp(`<a\\b[^>]*\\bhref=["']\\/(?:${list})["'][^>]*>([\\s\\S]*?)<\\/a>`, 'gi');
  return html.replace(hrefedClosed, '$1').replace(hrefedBare, '$1');
};

const renderClearnetSearchForm = ({ authorFeedId = '', query = '', placeholder = '' }) => {
  if (!authorFeedId) return '';
  const safeQuery = escapeHtml(query || '');
  const safePh = escapeHtml(placeholder || cnText('cnSearchPlaceholder', 'Search…'));
  return `<form class="cn-search" method="GET" action="/c/inhabitant/${encodeURIComponent(authorFeedId)}"><input type="text" name="q" value="${safeQuery}" placeholder="${safePh}" autocomplete="off"/></form>`;
};

const renderClearnetUrlBlock = ({ baseUrl = '', path, i18nObj = {} }) => {
  return div({ class: 'shop-clearnet-url' },
    a({ href: path, target: '_blank', rel: 'noopener noreferrer', class: 'clearnet-link' }, path)
  );
};

const CLEARNET_ZOOM_CSS = `
.cn-zoom{display:contents}
.cn-zoom img{cursor:zoom-in}
.cn-lightbox{display:none;position:fixed;inset:0;z-index:1000;background:rgba(0,0,0,.9);align-items:center;justify-content:center}
.cn-lightbox:target{display:flex}
.cn-lightbox-link{display:flex;align-items:center;justify-content:center;width:100%;height:100%;cursor:zoom-out}
.cn-lightbox-img{display:block;max-width:92vw;max-height:88vh;object-fit:contain}
.cn-lightbox-full{background:#000}
.cn-lightbox-full .cn-lightbox-img{width:100vw;height:100vh;max-width:100vw;max-height:100vh}
.cn-lightbox-close,.cn-lightbox-fs{position:absolute;top:14px;z-index:1;width:42px;height:42px;display:flex;align-items:center;justify-content:center;border-radius:50%;background:rgba(0,0,0,.6);color:#fff;text-decoration:none;font-size:24px;line-height:1}
.cn-lightbox-close{right:16px}
.cn-lightbox-fs{right:66px}
.cn-lightbox-fs svg{display:block;width:20px;height:20px}
`;
const CN_FULLSCREEN_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 9 4 4 9 4"/><polyline points="15 4 20 4 20 9"/><polyline points="20 15 20 20 15 20"/><polyline points="9 20 4 20 4 15"/></svg>';
const cnZoom = (id, src, alt = '', { full = false, imgClass = '' } = {}) => {
  const zid = `cnz-${String(id).replace(/[^A-Za-z0-9_-]/g, '')}`;
  const a = escapeHtml(alt);
  const u = escapeHtml(src);
  const cls = imgClass ? ` class="${escapeHtml(imgClass)}"` : '';
  const fs = full ? `<a class="cn-lightbox-fs" href="#${zid}-full" title="${escapeHtml(cnText('liveFullscreen', 'Full screen'))}">${CN_FULLSCREEN_ICON}</a>` : '';
  return `<a class="cn-zoom" id="${zid}-src" href="#${zid}"><img${cls} src="${u}" alt="${a}"/></a>`
    + `<div class="cn-lightbox" id="${zid}"><a class="cn-lightbox-close" href="#${zid}-src">×</a>${fs}<a class="cn-lightbox-link" href="#${zid}-src"><img class="cn-lightbox-img" src="${u}" alt="${a}" loading="lazy"/></a></div>`
    + (full ? `<div class="cn-lightbox cn-lightbox-full" id="${zid}-full"><a class="cn-lightbox-close" href="#${zid}">×</a><a class="cn-lightbox-link" href="#${zid}"><img class="cn-lightbox-img" src="${u}" alt="${a}" loading="lazy"/></a></div>` : '');
};
const CN_ZOOM_SKIP = /\bcn-(lightbox-img|footer-logo)\b/;
const zoomClearnetImages = (html) => {
  let depth = 0;
  let n = 0;
  return String(html || '').replace(/<a\b[^>]*>|<\/a\s*>|<img\b[^>]*>/gi, (tag) => {
    if (/^<a\b/i.test(tag)) { depth++; return tag; }
    if (/^<\/a/i.test(tag)) { depth = Math.max(0, depth - 1); return tag; }
    if (depth > 0) return tag;
    const cls = (tag.match(/\sclass="([^"]*)"/i) || [])[1] || '';
    const src = (tag.match(/\ssrc="([^"]*)"/i) || [])[1] || '';
    if (!src || CN_ZOOM_SKIP.test(cls)) return tag;
    const alt = (tag.match(/\salt="([^"]*)"/i) || [])[1] || '';
    const zid = `cnz-i${++n}`;
    return `<a class="cn-zoom" id="${zid}-src" href="#${zid}">${tag}</a><span class="cn-lightbox" id="${zid}"><a class="cn-lightbox-close" href="#${zid}-src">×</a><a class="cn-lightbox-link" href="#${zid}-src"><img class="cn-lightbox-img" src="${src}" alt="${alt}" loading="lazy"/></a></span>`;
  });
};
const CLEARNET_TEXT_CSS = `
.cn-tags{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0}
.cn-hub-priceline{margin:10px 0 0 0}
.cn-hub-details{display:flex;flex-wrap:wrap;gap:8px;margin:8px 0 0 0}
.cn-detail{display:inline-flex;align-items:center;border:1px solid var(--border);border-radius:5px;padding:3px 8px;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:var(--fg-soft);background:var(--bg-sub);white-space:nowrap}
.cn-tag{border:1px solid var(--border);border-radius:5px;padding:3px 8px;font-size:11px;color:var(--fg-soft);background:var(--bg-sub);text-decoration:none;white-space:nowrap}
.cn-tag:hover{color:var(--fg);border-color:var(--fg)}
.cn-license{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--border);border-radius:5px;padding:3px 8px;font-size:11px;letter-spacing:1px;color:var(--fg-soft);background:var(--bg-sub);text-decoration:none;white-space:nowrap}
a.tag-link{text-decoration:none}
a.cn-wiki-link{text-decoration:underline;text-underline-offset:2px}
body a.tag-link,body a.cn-wiki-link,body a.styled-link,body a[target="_blank"]{color:#ff6600}
body a.tag-link:hover,body a.cn-wiki-link:hover,body a.styled-link:hover,body a[target="_blank"]:hover{color:#ff6600;text-decoration:underline}
.cn-price{display:inline-flex;align-items:center;color:var(--fg);background:var(--bg-sub);border:1px solid var(--fg);border-radius:4px;padding:4px 10px;font-weight:bold;font-size:14px}
a.tag-link:hover{text-decoration:underline}
.rt-header{display:block;font-weight:bold;margin:10px 0 4px;line-height:1.3}
.rt-header-1{font-size:1.5em}
.rt-header-2{font-size:1.3em}
.rt-header-3{font-size:1.15em}
.rt-item{display:block;padding-left:1.4em;text-indent:-0.7em}
.rt-item::before{content:"\u2022 ";opacity:.7}
.rt-item-2{padding-left:3em}
.rt-item-3{padding-left:4.6em}
.rt-item-4{padding-left:6.2em}
.rt-item-number{text-indent:-1.2em}
.rt-item-number::before{content:none}
.rt-quote{display:block;border-left:3px solid currentColor;padding-left:10px;margin:6px 0;opacity:.85}
.rt-rule{display:block;border-top:1px solid currentColor;opacity:.4;margin:10px 0}
.rt-code{font-family:monospace;background:rgba(128,128,128,.18);padding:1px 4px;border-radius:3px;word-break:break-word}
.rt-code-block{display:block;font-family:monospace;white-space:pre-wrap;background:rgba(128,128,128,.18);padding:10px;border-radius:5px;margin:8px 0;overflow-x:auto;word-break:break-word}
.post-image{display:block;width:auto;max-width:100%;max-height:480px;height:auto;margin:12px auto;border:1px solid var(--border);border-radius:6px}
.post-video{display:block;width:100%;max-width:100%;max-height:480px;margin:12px auto;border-radius:6px;background:#000}
.post-audio{display:block;width:100%;max-width:100%;margin:12px 0}
.cn-media-frame img{max-height:480px;width:auto;margin:0 auto}
.cn-media-frame video{max-height:480px}
.post-pdf{display:inline-block;margin:8px 0;padding:8px 14px;background:var(--bg-sub);border:1px solid var(--border);border-radius:6px;color:var(--fg);text-decoration:none}
.post-pdf:hover{border-color:var(--fg)}
`;

const CLEARNET_SEARCH_CSS = `
.cn-search{margin:0}
.cn-search input[type=text]{width:240px;max-width:100%;background:var(--bg-sub);color:var(--fg);border:1px solid var(--border);border-radius:6px;padding:8px 12px;font-size:14px;font-family:inherit}
.cn-search input[type=text]:focus{outline:none;border-color:var(--fg)}
`;

const THEME_PALETTES = {
  'Dark-SNH': {
    bg: '#121212', bgElev: '#1C1C1C', bgSub: '#222',
    fg: '#FFD700', fgSoft: '#E6C200', fgDim: '#9a8a2e',
    border: '#333', accent: '#FFDD44',
    font: "system-ui,-apple-system,sans-serif"
  },
  'OasisMobile': {
    bg: '#121212', bgElev: '#1C1C1C', bgSub: '#222',
    fg: '#FFD700', fgSoft: '#E6C200', fgDim: '#9a8a2e',
    border: '#333', accent: '#FFDD44',
    font: "system-ui,-apple-system,sans-serif"
  },
  'OasisKIT': {
    bg: '#0b0b0b', bgElev: '#151515', bgSub: '#1c1c1c',
    fg: '#e8e2d4', fgSoft: '#cfc7b6', fgDim: '#a59c8a',
    border: '#2a2a2a', accent: '#ffa500',
    font: "system-ui,-apple-system,sans-serif"
  },
  'Clear-SNH': {
    bg: '#F9F9F9', bgElev: '#FFFFFF', bgSub: '#F0F0F0',
    fg: '#2C2C2C', fgSoft: '#555555', fgDim: '#888888',
    border: '#E0E0E0', accent: '#FF6F00',
    font: "'Roboto',sans-serif"
  },
  'Matrix-SNH': {
    bg: '#000000', bgElev: '#0a0a0a', bgSub: '#050505',
    fg: '#00FF00', fgSoft: '#00CC00', fgDim: '#008800',
    border: '#00FF00', accent: '#66FF66',
    font: "'Courier New',monospace"
  },
  'Purple-SNH': {
    bg: '#4B0A6D', bgElev: '#39006D', bgSub: '#6A0066',
    fg: '#E5E5E5', fgSoft: '#C8C8C8', fgDim: '#9B7CAA',
    border: '#9B1C96', accent: '#9B1C96',
    font: "'Arial',sans-serif"
  }
};

const getCurrentPalette = () => {
  try {
    const { getConfig } = require('../configs/config-manager.js');
    const theme = getConfig()?.themes?.current || 'Dark-SNH';
    return THEME_PALETTES[theme] || THEME_PALETTES['Dark-SNH'];
  } catch (_) {
    return THEME_PALETTES['Dark-SNH'];
  }
};

const buildBaseCss = (p) => `
.cn-pdf-frame{display:block;width:100%;max-width:100%;height:80vh;min-height:520px;border:0;margin:0 0 1rem 0;background:transparent}
.pending-media{display:flex;align-items:center;justify-content:center;min-height:120px;max-width:480px;padding:16px;border:1px dashed #8a8a8a;border-radius:10px;background:rgba(128,128,128,0.15);color:#a0a0a0;text-align:center;box-sizing:border-box;margin:8px 0}
:root{
  --bg:${p.bg}; --bg-elev:${p.bgElev}; --bg-sub:${p.bgSub};
  --fg:${p.fg}; --fg-soft:${p.fgSoft}; --fg-dim:${p.fgDim};
  --border:${p.border}; --border-strong:${p.border};
  --accent:${p.accent};
}
*{box-sizing:border-box}
body{background:var(--bg);color:var(--fg);font-family:${p.font};max-width:960px;margin:0 auto;padding:32px 24px;line-height:1.5}
a{color:var(--fg);text-decoration:none}
a:hover{color:var(--accent);text-decoration:underline}
a.cn-bookmark-url{color:#ff6600;font-weight:bold;overflow-wrap:anywhere}
a.cn-bookmark-url:hover{color:#ff6600;text-decoration:underline}
header.cn-header{display:flex;align-items:center;gap:16px;padding-bottom:16px;margin-bottom:24px;border-bottom:1px solid var(--border);flex-wrap:wrap}
.cn-brand-block{flex:0 0 auto}
.cn-brand{font-size:20px;font-weight:700;color:var(--fg);letter-spacing:1px}
.cn-brand-sub{color:var(--fg-dim);font-size:12px;text-transform:uppercase;letter-spacing:2px;margin-top:2px}
.cn-header-stats{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin-top:8px}
.cn-stat-pill{display:inline-flex;align-items:center;gap:4px;flex:0 0 auto;background:var(--bg-sub);color:var(--fg-dim);border:1px solid var(--border);border-radius:5px;padding:3px 8px;font-size:10px;text-transform:uppercase;letter-spacing:1px;white-space:nowrap}
.cn-stat-pill strong{color:var(--fg);font-weight:700;text-transform:none;letter-spacing:0}
.cn-header-extra{flex:1 1 auto;display:flex;justify-content:flex-end;align-items:center;min-width:0}
.cn-kind-tag{font-weight:700;color:var(--fg);letter-spacing:1px}
.cn-sep{border:0;border-top:1px solid var(--border);margin:24px 0}
h2.cn-section{color:var(--fg);font-size:18px;text-transform:uppercase;letter-spacing:2px;margin:32px 0 16px 0;padding-bottom:8px;border-bottom:1px solid var(--border)}
footer.cn-footer{margin-top:48px;padding-top:20px;border-top:1px solid var(--border);font-size:12px;color:var(--fg-dim);text-align:center;letter-spacing:0.5px}
footer.cn-footer a{color:var(--fg-soft)}
footer.cn-footer .cn-footer-logo{width:56px;height:auto;display:block;margin:0 auto 10px auto;border-radius:6px}
footer.cn-footer .cn-footer-line{margin:3px 0}
`;

const renderRssLink = (href) => `<a class="cn-rss" href="${escapeHtml(href)}" target="_blank" rel="noopener" title="RSS" aria-label="RSS"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="5.5" cy="18.5" r="2.4" fill="currentColor"/><path d="M3.5 10.5a10 10 0 0 1 10 10" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M3.5 3.5a17 17 0 0 1 17 17" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></a>`;

const renderClearnetHubSearch = ({ type = '', query = '' } = {}) =>
  `<form class="cn-search" method="GET" action="/c">${type ? `<input type="hidden" name="type" value="${escapeHtml(type)}"/>` : ''}<input type="text" name="q" value="${escapeHtml(query || '')}" placeholder="${escapeHtml(cnText('cnSearchPlaceholder', 'Search…'))}" autocomplete="off"/></form>`;

const cnAbsolute = (href) => {
  const base = cnScope().cnBase || '';
  return base && /^\//.test(String(href || '')) ? `${base}${href}` : String(href || '');
};
const cnCanonical = (override) => {
  const scope = cnScope();
  if (!scope.cnBase) return '';
  const target = override || scope.cnCanonical;
  if (target) return cnAbsolute(target);
  const params = new URLSearchParams(String(scope.query || ''));
  params.delete('lang');
  const qs = params.toString();
  return cnAbsolute(`${scope.path || '/c'}${qs ? `?${qs}` : ''}`);
};
const CN_FAVICON = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><text x="0" y="14">\u26f1\ufe0f</text></svg>')}`;
const renderClearnetPage = ({ title, ogTitle, ogDescription = '', ogImage = null, ogType = 'website', canonical = '', extraCss = '', body, headerExtra = null, hubFeedId = null, feed = '' }) => {
  const safeTitle = escapeHtml(title || 'Oasis');
  const safeOgTitle = escapeHtml(ogTitle || title || 'Oasis');
  const safeOgDesc = escapeHtml(cnSummary(ogDescription));
  const canonicalUrl = cnCanonical(canonical);
  const ogImageUrl = ogImage ? escapeHtml(cnAbsolute(ogImage)) : '';
  const palette = getCurrentPalette();
  const baseCss = buildBaseCss(palette);
  const brandInner = `<div class="cn-brand">⛱️ Oasis HUB</div><div class="cn-brand-sub">${escapeHtml(cnText('cnBrandSub', 'Libre · P2P · Federated'))}</div>`;
  const lang = escapeHtml(mv().getLanguage ? mv().getLanguage() : 'en');
  const langOverride = cnScope().cnLang || '';
  const chrome = cnScope().clearnet || null;
  const st = (chrome && chrome.stats) || {};
  const brandStats = chrome ? [[cnText('cnNode', 'Node'), st.node], [cnText('invitesPubsTitle', 'PUBs'), Number(st.pubs) || 0], [cnText('inhabitants', 'Inhabitants'), Number(st.inhabitants) || 0]] : [];
  const statsLine = brandStats
    .filter(([, v]) => typeof v === 'number' ? v > 0 : String(v || '').trim())
    .map(([label, v]) => `<span class="cn-stat-pill">${escapeHtml(label)}: <strong>${escapeHtml(typeof v === 'number' ? String(v) : String(v).trim())}</strong></span>`).join('');
  const brandBlock = statsLine
    ? `<div class="cn-brand-block"><a class="cn-brand-link" href="${cnWithLang('/c', langOverride)}">${brandInner}</a><div class="cn-header-stats">${statsLine}</div></div>`
    : `<a class="cn-brand-block cn-brand-link" href="${cnWithLang('/c', langOverride)}">${brandInner}</a>`;
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${mv().textDirection(lang)}">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>${safeTitle}</title>
  <meta property="og:site_name" content="Oasis HUB"/>
  <meta property="og:type" content="${escapeHtml(ogType)}"/>
  <meta property="og:title" content="${safeOgTitle}"/>
  <meta property="og:description" content="${safeOgDesc}"/>
  ${ogImageUrl ? `<meta property="og:image" content="${ogImageUrl}"/>` : ''}
  ${canonicalUrl ? `<meta property="og:url" content="${escapeHtml(canonicalUrl)}"/>\n  <link rel="canonical" href="${escapeHtml(canonicalUrl)}"/>` : ''}
  <meta name="twitter:card" content="${ogImageUrl ? 'summary_large_image' : 'summary'}"/>
  <meta name="description" content="${safeOgDesc}"/>
  <meta name="robots" content="index, follow"/>
  <link rel="icon" href="${CN_FAVICON}"/>
  ${feed ? `<link rel="alternate" type="application/rss+xml" title="${safeTitle}" href="${escapeHtml(feed)}"/>` : ''}
  <style>${baseCss}${CLEARNET_SEARCH_CSS}${CLEARNET_TEXT_CSS}${CLEARNET_ZOOM_CSS}${extraCss}
.cn-brand-link{display:block;text-decoration:none}

.cn-brand-link:hover .cn-brand{color:var(--accent)}
.cn-brand-link:hover{text-decoration:none}
.cn-header-extra{gap:10px}
.cn-rss{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;background:var(--bg-sub);color:var(--fg);border:1px solid var(--border);border-radius:6px;padding:7px 10px;line-height:0;text-decoration:none}
.cn-rss:hover{border-color:var(--fg);color:var(--accent);text-decoration:none}
.cn-lang{position:relative;flex:0 0 auto;font-size:13px;outline:none}
.cn-lang-current{display:block;cursor:pointer;background:var(--bg-sub);color:var(--fg);border:1px solid var(--border);border-radius:6px;padding:8px 12px;font-weight:600;letter-spacing:1px;user-select:none}
.cn-lang:focus-within .cn-lang-current,.cn-lang:hover .cn-lang-current{border-color:var(--fg)}
.cn-lang-list{display:none;position:absolute;top:calc(100% + 4px);left:0;z-index:10;flex-direction:column;min-width:100%;max-height:260px;overflow-y:auto;background:var(--bg-elev);border:1px solid var(--border);border-radius:6px}
.cn-lang:focus-within .cn-lang-list{display:flex}
.cn-lang-list a{padding:6px 12px;color:var(--fg-soft);text-decoration:none;letter-spacing:1px}
.cn-lang-list a:hover{background:var(--bg-sub);color:var(--fg);text-decoration:none}
</style>
</head>
<body>
  <header class="cn-header">
    ${brandBlock}
    <div class="cn-header-extra">${renderLangSelector(lang)}${renderRssLink(cnWithLang(feed || '/c/rss', langOverride))}${propagateLang(headerExtra == null ? renderClearnetHubSearch() : headerExtra, langOverride)}</div>
  </header>
  ${propagateLang(stripInternalAnchors(zoomClearnetImages(body)), langOverride)}
  <footer class="cn-footer">
    <a href="https://wiki.solarnethub.com" target="_blank" rel="noopener"><img class="cn-footer-logo" src="/c/assets/images/snh-oasis.jpg" alt="Oasis" loading="lazy"/></a>
    <div class="cn-footer-line">${escapeHtml(cnText('cnSyncedPeers', 'Synced-peers'))}: [ <strong>${Number(sharedState.getSyncedPeerCount ? sharedState.getSyncedPeerCount() : 0) || 0}</strong> ]</div>
    <div class="cn-footer-line"><a href="https://code.03c8.net/krakenslab/oasis" target="_blank" rel="noopener">${escapeHtml(cnPkg.name || '@krakenslab/oasis')}</a> [ ${escapeHtml(cnPkg.version || '?')} ]</div>
    <div class="cn-footer-line">${escapeHtml(cnText('cnLicense', 'License'))}: <a href="https://www.gnu.org/licenses/gpl-3.0.html" target="_blank" rel="noopener">GPLv3</a> - ${new Date().getFullYear()}</div>
  </footer>
</body>
</html>`;
};

const renderClearnetNotFound = () => {
  return renderClearnetPage({
    title: 'Oasis',
    ogTitle: 'Oasis',
    ogDescription: '',
    extraCss: `.cn-notfound{color:var(--fg-soft);font-size:16px;max-width:480px;margin:80px auto 40px auto;text-align:center;line-height:1.5}`,
    body: `<p class="cn-notfound">${escapeHtml(cnText('cnNotAccessible', 'The content is not accessible at this moment.'))}</p>`
  });
};

const CLEARNET_PAGER_CSS = `
.cn-pager{display:flex;justify-content:flex-end;align-items:center;flex-wrap:wrap;gap:8px;margin:24px 0 8px 0}
.cn-pager-info{color:var(--fg-dim);font-size:12px;margin-right:4px}
.cn-pager-sizes{display:flex;align-items:center;flex-wrap:wrap;gap:6px;margin-right:auto}
.cn-pager-btn{display:inline-block;padding:6px 14px;background:var(--bg-elev);color:var(--fg-soft);border:1px solid var(--border);border-radius:14px;font-size:13px;text-decoration:none;transition:border-color .15s ease,color .15s ease,background .15s ease}
.cn-pager-btn:hover,.cn-pager-btn.active{border-color:var(--fg);color:var(--fg);text-decoration:none}
`;
const paginateClearnet = (list, page) => mv().slicePage(list, page, mv().listPerPage(cnScope().query));
const renderClearnetPager = ({ base, params = {}, page, pages, per, total, pageParam = 'page' }) => {
  const query = String(cnScope().query || '');
  const sizes = !!per && mv().showPageSizes(total, query);
  if (!(pages > 1) && !sizes) return '';
  const chosen = new URLSearchParams(query).has('perPage');
  const href = (n, size) => {
    const q = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) if (v) q.set(k, String(v));
    if (size || chosen) q.set('perPage', size || per);
    if (n > 1) q.set(pageParam, String(n));
    const s = q.toString();
    return escapeHtml(s ? `${base}?${s}` : base);
  };
  const sizeLinks = sizes
    ? `<span class="cn-pager-sizes"><span class="cn-pager-info">${escapeHtml(cnText('searchPerPageLabel', 'Results per page'))}</span>${mv().LIST_PAGE_SIZES.map(s => `<a class="cn-pager-btn${s === per ? ' active' : ''}" href="${href(1, s)}">${escapeHtml(mv().pageSizeLabel(s))}</a>`).join('')}</span>`
    : '';
  const info = pages > 1 ? `<span class="cn-pager-info">${escapeHtml(cnText('cnPageOf', 'Page {page} of {pages}').replace('{page}', String(page)).replace('{pages}', String(pages)))}</span>` : '';
  const prev = page > 1 ? `<a class="cn-pager-btn" href="${href(page - 1)}">${escapeHtml(cnText('cnPrevPage', '← Previous'))}</a>` : '';
  const next = page < pages ? `<a class="cn-pager-btn" href="${href(page + 1)}">${escapeHtml(cnText('cnNextPage', 'Next →'))}</a>` : '';
  return `<div class="cn-pager">${sizeLinks}${info}${prev}${next}</div>`;
};

const CLEARNET_PDF_CSS = `
.pdf-holder{display:block}
.cn-pdf-frame:target{position:fixed;inset:0;z-index:100000;width:100vw;max-width:none;height:100vh;margin:0;background:var(--bg)}
.pdf-unmax{display:none}
.cn-pdf-frame:target+.pdf-unmax{display:block;position:fixed;top:10px;right:18px;z-index:100001;background:var(--bg-sub);color:var(--fg);padding:.4rem .8rem;border-radius:4px;font-size:1rem;text-decoration:none}
html.pdf-embed-root,body.pdf-embed{height:100%}
body.pdf-embed{max-width:none;width:auto;margin:0;padding:0;overflow:hidden;background:transparent}
.pdf-viewer-container{box-sizing:border-box;width:100%;max-width:100%;background:var(--bg-elev);margin-bottom:1rem;padding:1rem;border-radius:6px;border:1px solid var(--border)}
.pdf-embedded{display:flex;flex-direction:column;height:100%;margin-bottom:0}
.pdf-canvas-wrap{display:flex;align-items:center;justify-content:center;box-sizing:border-box;height:420px;overflow:hidden}
.pdf-wrap-scroll{display:block;overflow:auto}
.pdf-embedded .pdf-canvas-wrap{flex:1 1 auto;height:auto;min-height:0}
.pdf-page-image{display:block;box-sizing:border-box;width:auto;height:auto;margin:0 auto;border:1px solid var(--border);background-color:#fff}
.pdf-z50{max-width:50%;max-height:50%}.pdf-z75{max-width:75%;max-height:75%}.pdf-z100{max-width:100%;max-height:100%}.pdf-z125{width:100%}.pdf-z150{width:150%}.pdf-z200{width:200%}.pdf-z300{width:300%}
.pdf-viewer-container .pdf-controls{flex-shrink:0;margin-top:1rem;text-align:center}
.pdf-viewer-container .pdf-controls a,.pdf-viewer-container .pdf-controls span{display:inline-block;margin:0 4px 4px 0;background-color:var(--bg-sub);color:var(--fg);border:none;padding:.4rem .8rem;font-size:1rem;line-height:1.2;text-decoration:none;cursor:pointer;border-radius:4px;transition:background-color .2s ease}
.pdf-viewer-container .pdf-controls a:hover{background-color:var(--border)}
.pdf-viewer-container .pdf-controls .pdf-off{opacity:.4;cursor:default}
.pdf-message{padding:12px;color:var(--fg-soft);text-align:center}
.pdf-maximized{position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;width:100%;height:100vh;margin:0;padding:6px;border-radius:0;background:var(--bg)}
.pdf-maximized .pdf-canvas-wrap{flex:1 1 auto;height:auto;max-height:none}
.pdf-maximized .pdf-controls{flex-shrink:0;margin:6px 0}
`;
const clearnetPdfHref = (path, src, t) => {
  const lang = cnScope().cnLang || '';
  return `${path}?${new URLSearchParams({ src: String(src || ''), ...(t ? { title: String(t).slice(0, 200) } : {}), ...(lang ? { lang } : {}) })}`;
};
const renderPdfViewer = (...args) => mv().renderPdfViewer(...args);
const renderClearnetPdfFrame = (blob, t) => {
  if (!blob) return '';
  const fid = require('../backend/pdf_view').frameIdOf(blob);
  return `<span class="pdf-holder"><object id="${fid}" class="cn-pdf-frame" type="text/html" data="${escapeHtml(`${clearnetPdfHref('/c/pdf/embed', blob, t)}&fid=${fid}`)}" title="${escapeHtml(t || 'PDF')}" aria-label="${escapeHtml(t || 'PDF')}"></object><a href="#" class="pdf-unmax" title="${escapeHtml(cnText('pdfClose', 'Close'))}">✕</a></span>`;
};
const clearnetPdfViewer = (state, { title: t = '', back = '', embed = false } = {}) => {
  const lang = cnScope().cnLang || '';
  const keep = { src: state && state.src, title: t || null, back: back || null, lang: lang || null };
  return renderPdfViewer(state, { title: t, prefix: '/c', base: embed ? '/c/pdf/embed' : '/c/pdf', keep, embed, back }).outerHTML;
};
const renderClearnetPdfEmbed = (state, { title: t = '', back = '' } = {}) => {
  const lang = escapeHtml(mv().getLanguage ? mv().getLanguage() : 'en');
  return `<!DOCTYPE html>
<html lang="${lang}" dir="${mv().textDirection(lang)}" class="pdf-embed-root">
<head>
  <meta charset="utf-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <meta name="robots" content="noindex"/>
  <title>${escapeHtml(t || 'PDF')}</title>
  <style>${buildBaseCss(getCurrentPalette())}${CLEARNET_PDF_CSS}</style>
</head>
<body class="pdf-embed">${clearnetPdfViewer(state, { title: t, back, embed: true })}</body>
</html>`;
};
const renderClearnetPdfView = (state, { title: t = '', back = '' } = {}) => renderClearnetPage({
  title: t || 'PDF',
  extraCss: CLEARNET_PDF_CSS,
  body: `${back ? `<p><a class="cn-media-doc" href="${escapeHtml(back)}">← ${escapeHtml(cnText('goBack', 'Go back'))}</a></p>` : ''}<h1 class="cn-media-title">${escapeHtml(t || 'PDF')}</h1>${clearnetPdfViewer(state, { title: t, back })}`
});

const renderClearnetMediaView = ({ kind, item }) => {
  const blob = blobUrl(item.url);
  const title = escapeHtml(item.title || cnText('cnUntitled', 'Untitled'));
  const desc = renderRichText(item.description || '', { wikiLinks: item.wikiLinks instanceof Map ? item.wikiLinks : null });
  const bookmarkHref = item.bookmarkUrl ? safeExternalHref(item.bookmarkUrl) : '';
  const bookmarkHtml = !item.bookmarkUrl ? ''
    : bookmarkHref ? `<p class="cn-media-desc"><a class="cn-bookmark-url" href="${escapeHtml(bookmarkHref)}" target="_blank" rel="noopener noreferrer nofollow">${escapeHtml(item.bookmarkUrl)}</a></p>`
    : `<p class="cn-media-desc">${escapeHtml(item.bookmarkUrl)}</p>`;
  const dateStr = item.createdAt ? escapeHtml(new Date(item.createdAt).toISOString().slice(0, 10)) : '';
  const extraCss = `
.cn-media-meta{color:var(--fg-dim);font-size:13px;margin-bottom:16px;display:flex;gap:14px;flex-wrap:wrap;align-items:baseline}
.cn-id-meta{font-family:monospace;font-size:11px;word-break:break-all;color:var(--fg-dim)}
.cn-media-title{color:var(--fg);font-size:26px;font-weight:700;margin:0 0 12px 0}
.cn-media-desc{color:var(--fg-soft);white-space:pre-wrap;line-height:1.6;margin:16px 0}
.cn-media-frame{margin:16px 0}
.cn-media-frame img{max-width:100%;height:auto;border-radius:6px;border:1px solid var(--border);display:block}
.cn-media-frame audio,.cn-media-frame video{width:100%;max-width:100%;display:block;border-radius:6px;background:#000}
.cn-media-frame .cn-media-doc{display:inline-block;max-width:100%;box-sizing:border-box;overflow-wrap:anywhere;background:var(--bg-elev);border:1px solid var(--border);border-radius:6px;padding:10px 18px;color:var(--fg);text-decoration:none}
.cn-media-frame .cn-media-doc:hover{border-color:var(--fg)}
.cn-media-frame .cn-media-docs{display:flex;flex-direction:row;flex-wrap:wrap;align-items:center;gap:10px}
`;
  const fileKind = kind === 'document' || kind === 'torrent' || kind === 'file';
  let mediaHtml = '';
  if (blob) {
    if (kind === 'image') {
      mediaHtml = `<img src="${blob}" alt="${title}" loading="lazy"/>`;
    } else if (kind === 'audio') {
      mediaHtml = `<audio controls preload="none" src="${blob}"></audio>`;
    } else if (kind === 'video') {
      mediaHtml = `<video controls preload="none" src="${blob}"></video>`;
    } else if (kind === 'file' || kind === 'torrent') {
      const dlName = (v) => String(v || '').replace(/[\\/:*?"<>|\r\n]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
      const extLabel = (name) => { const m = String(name || '').match(/\.([A-Za-z0-9]{1,8})$/); return m ? m[1].toUpperCase() : 'FILE'; };
      const dlLink = (href, name, label) => `<a class="cn-media-doc" href="${href}?name=${encodeURIComponent(name)}" rel="noopener" title="${escapeHtml(name)}">\u2B07 ${escapeHtml(label)}</a>`;
      const original = kind === 'file' ? blob : blobUrl(item.source);
      const originalName = dlName(kind === 'file' ? item.fileName : item.sourceName) || dlName(item.title) || 'file';
      const torrentBlob = kind === 'file' ? blobUrl(item.torrentUrl) : blob;
      const torrentName = `${kind === 'file' ? originalName : (dlName(item.title) || 'download').replace(/\.torrent$/i, '')}.torrent`;
      const magnet = typeof item.magnet === 'string' && item.magnet.startsWith('magnet:?') ? `<a class="cn-media-doc" href="${escapeHtml(item.magnet)}" rel="noopener">\u2B07 ${escapeHtml(cnText('torrentMagnet', 'MAGNET'))}</a>` : '';
      mediaHtml = `<div class="cn-media-docs">${[original ? dlLink(original, originalName, extLabel(originalName)) : '', torrentBlob ? dlLink(torrentBlob, torrentName, 'TORRENT') : '', magnet].filter(Boolean).join('')}</div>`;
    } else if (kind === 'document') {
      mediaHtml = renderClearnetPdfFrame(blob, item.title);
    } else {
      mediaHtml = `<img src="${blob}" alt="${title}" loading="lazy"/>`;
    }
  }
  const body = `
  <div class="cn-media-meta">
    ${renderKindTag(kind)}
    ${dateStr ? `<span>📅 ${dateStr}</span>` : ''}
    ${(Array.isArray(item.details) ? item.details : []).map(d => `<span class="cn-detail">${escapeHtml(String(d))}</span>`).join('')}
    ${item.price ? `<span class="cn-price">${escapeHtml(String(item.price))} ECO</span>` : ''}
    ${LICENSED_KINDS.has(kind) ? renderClearnetLicense(item.license) : ''}
  </div>
  ${item.title ? `<h1 class="cn-media-title">${title}</h1>` : ''}
  <hr class="cn-sep"/>
  ${mediaHtml && !fileKind ? `<div class="cn-media-frame">${mediaHtml}</div>` : ''}
  ${bookmarkHtml}
  ${desc ? `<p class="cn-media-desc">${desc}</p>` : ''}
  ${mediaHtml && fileKind ? `<div class="cn-media-frame">${mediaHtml}</div>` : ''}
  ${renderTagChips(item.tags)}
`;
  return renderClearnetPage({
    title: `${item.title || (kind ? kindLabel(kind) : 'Oasis')} | Oasis`,
    ogTitle: item.title || (kind ? kindLabel(kind) : 'Oasis'),
    ogDescription: item.description || item.bookmarkUrl || '',
    ogImage: (kind === 'image') ? blob : null,
    extraCss: kind === 'document' ? extraCss + CLEARNET_PDF_CSS : extraCss,
    body,
    hubFeedId: item.author || null
  });
};

const renderClearnetPodcastView = ({ channel, feed = '' }) => {
  const title = escapeHtml(channel.title || cnText('cnUntitled', 'Untitled'));
  const desc = renderRichText(channel.description || '');
  const cover = channel.cover && channel.cover.blobId ? blobUrl(channel.cover.blobId) : null;
  const coverIsVideo = !!(channel.cover && channel.cover.kind === 'video');
  const dateStr = channel.createdAt ? escapeHtml(new Date(channel.createdAt).toISOString().slice(0, 10)) : '';
  const extraCss = `
.cn-media-meta{color:var(--fg-dim);font-size:13px;margin-bottom:16px;display:flex;gap:14px;flex-wrap:wrap;align-items:baseline}
.cn-media-title{color:var(--fg);font-size:26px;font-weight:700;margin:0 0 12px 0}
.cn-media-desc{color:var(--fg-soft);white-space:pre-wrap;line-height:1.6;margin:16px 0}
.cn-podcast-cover{max-width:240px;width:100%;border-radius:6px;border:1px solid var(--border);display:block;margin:12px 0}
.cn-episode{border:1px solid var(--border);border-radius:8px;padding:14px 16px;margin:12px 0;background:var(--bg-elev)}
.cn-episode h2{margin:0 0 8px 0;font-size:17px;color:var(--fg)}
.cn-episode .cn-episode-meta{color:var(--fg-dim);font-size:12px;margin-bottom:8px}
.cn-episode audio,.cn-episode video{width:100%;max-width:100%;display:block;border-radius:6px;background:#000}
.cn-episode p{color:var(--fg-soft);white-space:pre-wrap;line-height:1.5;margin:8px 0 0 0}
`;
  const episodes = Array.isArray(channel.episodes) ? channel.episodes.slice().reverse() : [];
  const epHtml = episodes.map(ep => {
    const src = ep.media && ep.media.blobId ? blobUrl(ep.media.blobId) : null;
    const player = !src ? '' : (ep.media.kind === 'video'
      ? `<video controls preload="none" src="${src}"></video>`
      : `<audio controls preload="none" src="${src}"></audio>`);
    const epDate = ep.createdAt ? escapeHtml(new Date(ep.createdAt).toISOString().slice(0, 10)) : '';
    return `<div class="cn-episode"><h2>#${Number(ep.number) || 0} · ${escapeHtml(ep.title || '')}</h2><div class="cn-episode-meta">${epDate}</div>${player}${ep.description ? `<p>${renderRichText(ep.description)}</p>` : ''}${renderTagChips(ep.tags)}</div>`;
  }).join('');
  const body = `
  <div class="cn-media-meta">${renderKindTag('podcast')}${dateStr ? `<span>📅 ${dateStr}</span>` : ''}<span>🎧 ${episodes.length}</span>${channel.category ? `<span class="cn-detail">${escapeHtml(String(cnText(`podcastCategory${String(channel.category).charAt(0)}${String(channel.category).slice(1).toLowerCase()}`, channel.category)).toUpperCase())}</span>` : ''}${renderClearnetLicense(channel.license)}${feed ? `<a class="cn-license" href="${escapeHtml(feed)}">RSS</a>` : ''}</div>
  <h1 class="cn-media-title">${title}</h1>
  ${cover ? (coverIsVideo ? `<video class="cn-podcast-cover" controls muted preload="none" src="${cover}"></video>` : `<img class="cn-podcast-cover" src="${cover}" alt="${title}" loading="lazy"/>`) : ''}
  ${desc ? `<p class="cn-media-desc">${desc}</p>` : ''}
  ${renderTagChips(channel.tags)}
  ${epHtml ? `<hr class="cn-sep"/>${epHtml}` : ''}
`;
  return renderClearnetPage({
    title: `${channel.title || cnText('cnUntitled', 'Untitled')} | Oasis`,
    ogTitle: channel.title || 'Oasis',
    ogDescription: channel.description || '',
    ogImage: cover && !coverIsVideo ? cover : null,
    extraCss,
    body,
    feed,
    hubFeedId: channel.author || null
  });
};

module.exports = {
  cnZoom,
  kindLabel,
  renderTagChips,
  renderClearnetPodcastView,
  escapeHtml,
  renderRichText,
  renderKindTag,
  blobIdOf,
  blobUrl,
  renderReachChip,
  renderScopeChip,
  renderTribeOriginChip,
  renderClearnetSelector,
  renderClearnetSwitch,
  renderFediverseReach,
  renderContentStats,
  renderEncryptedChip,
  renderTransportChip,
  LICENSES,
  licenseInfo,
  normalizeLicense,
  renderLicenseChip,
  renderLicenseSelect,
  renderClearnetLicense,
  renderDoubleEncryptionChip,
  renderClearnetUrlBlock,
  renderClearnetSearchForm,
  renderClearnetHubSearch,
  renderClearnetPage,
  renderClearnetNotFound,
  CLEARNET_PAGER_CSS,
  paginateClearnet,
  renderClearnetPager,
  renderClearnetMediaView,
  renderClearnetPdfEmbed,
  renderClearnetPdfView,
  renderClearnetPdfFrame,
  hasLocalBlob,
  onMissingBlob,
  setPublicTargets,
  cnSummary,
  CLEARNET_PDF_CSS
};
