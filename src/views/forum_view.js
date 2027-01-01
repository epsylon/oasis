const {
  div, a, span, form, button, section, p, ul, li,
  input, label, br, select, option, h2, textarea, details, summary
} = require("../server/node_modules/hyperaxe");
const RAW_HTML = Symbol.for('oasis.rawHtml');
const moment = require("../server/node_modules/moment");
const { renderPublishAtField, template, i18n, userLink, renderSpreadButton, renderLifespanChip, renderContentActions, renderCardTop, renderCardByline, renderDetailShare, renderEngagement, renderInviteQrCard, renderStateChip, renderSubscriptionBox, renderModuleStats, moduleIsEmpty, paged, forumReplyAnchor, hasRelation, hereAt, renderCountChip, asChip, renderLayoutSwitch, renderLayoutItems, layoutExcerpt, renderSearchButton, renderListTitle, listItemClass, renderJoinQr, herePath, userLinkLabel } = require('./main_views');
const { renderEncryptedChip: renderForumEncryptedChip, renderTribeOriginChip, renderScopeChip } = require('./clearnet_view');
const { config } = require('../server/SSB_server.js');
const { renderStyledText, renderStyledHtml, renderTextPreview, internalPathOf, placeName, agentSaid } = require('../backend/renderStyledText');
const { titleOf } = require('../models/typed_log');
const { sanitizeHtml } = require('../backend/sanitizeHtml');
const { TEXT_CAP } = require('../backend/long_text');

const userId = config.keys.id;

exports.renderForumInvitePage = (code) => {
  const pageContent = div({ class: 'invite-page' },
    h2(i18n.tribeInviteCodeText, code),
    form({ method: 'GET', action: '/forum' },
      button({ type: 'submit', class: 'filter-btn' }, i18n.walletBack)
    )
  );
  return template(i18n.invitesForumsTitle || 'Forums', section(pageContent));
};

const BASE_FILTERS = ['all','recent','mine','supported','replicated','favorites','top'];
const CAT_BLOCK1 = ['GENERAL','OASIS','L.A.R.P.'];
const CAT_BLOCK2 = ['POLITICS','TECH','SCIENCE','MUSIC','ART','GAMING','BOOKS','FILMS'];
const CAT_BLOCK3 = ['PHILOSOPHY','SOCIETY','PRIVACY','CYBERWARFARE','SURVIVALISM'];
const ALL_CATS = [...CAT_BLOCK1, ...CAT_BLOCK2, ...CAT_BLOCK3];

const catKey = (c) => 'forumCat' + String(c || '').replace(/\./g,'').replace(/[\s-]/g,'').toUpperCase();
const catLabel = (c) => i18n[catKey(c)] || c;
const tribeCatLabel = (c) => i18n['tribeForumCat' + String(c || '').charAt(0) + String(c || '').slice(1).toLowerCase()] || c;

function getFilteredForums(filter, forums) {
  const now = Date.now();
  if (filter === 'mine')    return forums.filter(f => f.author === userId);
  if (filter === 'supported') return forums.filter(f => f.isSupported);
  if (filter === 'replicated') return forums.filter(f => f.isReplicated);
  if (filter === 'favorites') return forums.filter(f => f.isFavorite);
  if (filter === 'recent')  return forums.filter(f => new Date(f.createdAt).getTime() >= now - 86400000);
  if (filter === 'top')     return forums.filter(f => !f.tribeOrigin).sort((a,b) => b.score - a.score);
  if (ALL_CATS.includes(filter))
    return forums.filter(f => f.category === filter);
  return forums;
}

const generateFilterButtons = (filters, currentFilter, action, i18nMap = {}) =>
  div({ class: 'filter-group' },
    filters.map(mode =>
      form({ method: 'GET', action },
        input({ type: 'hidden', name: 'filter', value: mode }),
        button({ type: 'submit', class: currentFilter === mode ? 'filter-btn active' : 'filter-btn' },
          String(i18nMap[mode] || mode).toUpperCase()
        )
      )
    )
  );

const renderCreateForumButton = () =>
  div({ class: 'forum-create-col' },
    form({ method: 'GET', action: '/forum' },
      button({ type: 'submit', name: 'filter', value: 'create', class: 'create-button' },
        i18n.forumCreateButton
      )
    )
  );

const renderVoteColumn = (target, score, forumId, positive = 0, negative = 0) =>
  div({ class: 'forum-vote-column' },
    div({ class: 'forum-score-box' },
      form({ method: 'POST', action: `/forum/${encodeURIComponent(forumId)}/vote`, class: 'forum-score-form' },
        input({ type: 'hidden', name: 'returnTo', value: hereAt(target) || '' }),
        button({ name: 'value', value: 1, class: 'score-btn', title: '▲' }, '▲'),
        div({ class: 'score-total' }, String(score || 0)),
        button({ name: 'value', value: -1, class: 'score-btn', title: '▼' }, '▼'),
        input({ type: 'hidden', name: 'target', value: target }),
        input({ type: 'hidden', name: 'forumId', value: forumId })
      )
    ),
    span({ class: 'forum-vote-counts' },
      span({ class: 'votes-count' }, `▲ ${positive || 0}`),
      span({ class: 'votes-count votes-count-negative' }, `▼ ${negative || 0}`)
    )
  );

const renderVoteRow = (voteColumn, ...main) =>
  div({ class: 'forum-row' },
    voteColumn,
    div({ class: 'forum-main' }, ...main)
  );

const renderForumForm = (draft = null) =>
  div({ class: 'forum-form' },
    form({ action: '/forum/create', method: 'POST', enctype: 'multipart/form-data' },
      label(i18n.forumCategoryLabel), br(),
      select({ name: 'category', required: true },
        ALL_CATS.map(cat => option({ value: cat, ...(draft && draft.category === cat ? { selected: true } : {}) }, catLabel(cat)))
      ), br(), br(),
      label(i18n.eventPrivacyLabel), br(),
      select({ name: 'isPublic', id: 'isPublic' },
        option({ value: 'public', ...(draft && draft.isPrivate ? {} : { selected: true }) }, i18n.eventPublic),
        option({ value: 'private', ...(draft && draft.isPrivate ? { selected: true } : {}) }, i18n.eventPrivate)
      ), br(), br(),
      label(i18n.forumTitleLabel), br(),
      input({
        type: 'text',
        name: 'title', maxlength: '100',
        required: true,
        placeholder: i18n.forumTitlePlaceholder,
        value: draft ? String(draft.title || '') : ''
      }), br(), br(),
      label(i18n.forumMessageLabel), br(),
      textarea({ maxlength: String(TEXT_CAP),
        name: 'text',
        rows: 8,
        placeholder: i18n.forumMessagePlaceholder
      }, draft ? String(draft.text || '') : ''), br(), br(),
      label(i18n.uploadMedia), br(),
      input({ type: 'file', name: 'blob' }), br(), br(),
      ...renderPublishAtField(draft && draft.publishAt),
      button({ type: 'submit' }, i18n.forumCreateButton)
    )
  );

const Z = 1.96;
function wilsonScore(pos, neg) {
  const n = (pos||0)+(neg||0);
  if (n === 0) return 0;
  const phat = pos / n, z2 = Z * Z;
  return (phat + z2/(2*n) - Z*Math.sqrt((phat*(1-phat)+z2/(4*n))/n)) / (1+z2/n);
}

const timeOf = (m) => new Date(m && m.timestamp).getTime() || 0;
const byTime = (a, b) => (timeOf(a) - timeOf(b)) || (String(a.key) < String(b.key) ? -1 : 1);
const hasText = (m) => !!(m && m.text && String(m.text).trim());
const supportOf = (m) => wilsonScore(m.positiveVotes, m.negativeVotes);

const bestReplyKey = (nodes) => {
  let best = null;
  const walk = (list) => {
    for (const m of Array.isArray(list) ? list : []) {
      if (hasText(m) && supportOf(m) > 0 && (!best || supportOf(m) > supportOf(best) || (supportOf(m) === supportOf(best) && timeOf(m) > timeOf(best)))) best = m;
      walk(m && m.children);
    }
  };
  walk(nodes);
  return best ? best.key : null;
};

const flattenReplies = (node, shown, out = []) => {
  for (const child of (node && Array.isArray(node.children) ? node.children : [])) {
    if (hasText(child)) out.push({ msg: child, replyTo: shown });
    flattenReplies(child, hasText(child) ? child : shown, out);
  }
  return out;
};

const whoLabel = (feedId) => {
  const label = userLinkLabel(feedId);
  return label === String(feedId || '') ? `${label.slice(0, 9)}…` : label;
};
const OWN_URL_RE = /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(\/[^\s<>"'`]*)/gi;
const placeLabel = (url, path) => {
  const place = internalPathOf(path);
  return place ? `${placeName(place.kind)} ${titleOf(place.id) || ''}`.trim() : url;
};
const quoteOf = (text) => renderTextPreview(String(text || '').replace(OWN_URL_RE, placeLabel), 90);

const renderReplyTo = (parent) => parent
  ? a({ href: `#${forumReplyAnchor(parent.key)}`, class: 'forum-reply-to', title: i18n.inReplyTo },
      span({ class: 'forum-reply-to-who' }, `↪ ${whoLabel(parent.author)}`),
      span({ class: 'forum-reply-to-text' }, quoteOf(parent.text))
    )
  : null;

const renderReplyVotes = (m, forumId) => {
  const here = herePath();
  return form({ method: 'POST', action: `/forum/${encodeURIComponent(forumId)}/vote`, class: 'forum-votes' },
    input({ type: 'hidden', name: 'returnTo', value: here ? `${here}#${forumReplyAnchor(m.key)}` : '' }),
    input({ type: 'hidden', name: 'target', value: m.key }),
    input({ type: 'hidden', name: 'forumId', value: forumId }),
    button({ name: 'value', value: 1, class: 'forum-vote forum-vote-up' }, `▲ ${m.positiveVotes || 0}`),
    button({ name: 'value', value: -1, class: 'forum-vote forum-vote-down' }, `▼ ${m.negativeVotes || 0}`)
  );
};

const replyParts = (text) => {
  const whole = String(text || '');
  const at = agentSaid(whole);
  const own = (at < 0 ? whole : whole.slice(0, at)).split('\n').map(l => l.trim()).filter(l => l);
  return at < 0 ? own : [...own, whole.slice(at)];
};
exports.replyParts = replyParts;

const renderForumMessage = (m, forumId, replyTo = null) =>
  div({ class: m.key === bestKey ? 'forum-comment highlighted-reply' : 'forum-comment', id: forumReplyAnchor(m.key) },
    div({ class: 'forum-reply-head' },
      renderCardByline({ author: m.author, date: m.timestamp }),
      m.key === bestKey ? span({ class: 'forum-top-mark' }, `★ ${i18n.forumFilterTop}`) : null,
      renderReplyVotes(m, forumId)
    ),
    renderReplyTo(replyTo),
    div({ class: 'forum-reply-text' },
      ...replyParts(m.text)
        .map(l => p(...renderStyledText(l, { zoomImages: true, mentionScope: threadPeople })))
    ),
    details({ class: 'new-reply forum-inline-reply', ...(draftFor(m.key) ? { open: true } : {}) },
      summary({ class: 'forum-inline-reply-toggle' }, i18n.tribeForumReply),
      form({
        method: 'POST',
        action: `/forum/${encodeURIComponent(forumId)}/message`,
        class: 'comment-form',
        enctype: 'multipart/form-data'
      },
        input({ type: 'hidden', name: 'parentId', value: m.key }),
        textarea({ maxlength: String(TEXT_CAP),
          name: 'message',
          rows: 4,
          placeholder: i18n.forumMessagePlaceholder,
          class: 'comment-textarea'
        }, draftFor(m.key)),
        div({ class: 'forum-send-row' },
          input({ type: 'file', name: 'blob' }),
          button({ type: 'submit', class: 'forum-send-btn' }, i18n.tribeForumReply)
        )
      )
    )
  );

const renderTopics = (nodes, forumId) =>
  (Array.isArray(nodes) ? nodes : [])
    .map(head => ({ head, replies: flattenReplies(head, head).sort((x, y) => byTime(x.msg, y.msg)) }))
    .filter(t => hasText(t.head) || t.replies.length)
    .sort((x, y) => byTime(x.head, y.head))
    .map(({ head, replies }) => div({ class: 'forum-topic' },
      hasText(head) ? renderForumMessage(head, forumId) : null,
      replies.length
        ? details({ class: 'forum-replies-fold', open: true },
            summary({ class: 'forum-replies-toggle' }, `${i18n.tribeForumReplies} (${replies.length})`),
            div({ class: 'forum-replies' }, ...replies.map(r => renderForumMessage(r.msg, forumId, r.replyTo === head ? null : r.replyTo)))
          )
        : null
    ));

const forumHref = (f) => `/forum/${encodeURIComponent(f.key)}`;

const forumCountChips = (f, votes = true) => [
  renderCountChip('👥', i18n.forumParticipants, f.participants?.length || 1),
  renderCountChip('💬', i18n.forumMessages, Math.max(0, (f.messagesCount || 1) - 1)),
  votes ? renderCountChip('▲', null, f.positiveVotes || 0, 'vote-up') : null,
  votes ? renderCountChip('▼', null, f.negativeVotes || 0, 'vote-down') : null
];
const forumCategoryLink = (category, label) => asChip('kind', a({ class: 'forum-category', href: `/forum?filter=${encodeURIComponent(category)}` }, `[${label}]`));

const renderForumList = (forums, currentFilter, spreadMap = new Map()) => {
  const visibleForums = (Array.isArray(forums) ? forums : []).filter(f =>
    (f && f.title && String(f.title).trim()) || (f && f.text && String(f.text).trim())
  )
  if (!visibleForums.length) return div({ class: 'tribe-grid' }, p(i18n.noForums));
  const pageForums = paged(visibleForums);
  return renderLayoutItems(() => ul({ class: 'mailing-archive' },
    ...pageForums.map(f => {
      if (f.tribeOrigin) {
        return li({ class: listItemClass('mailing-archive-item forum-item' + (String(f.author) === String(userId) ? ' own-content' : '')) },
          renderCardTop(f.key, f.tribeOrigin.href, {
            spread: (spreadMap && spreadMap.get(f.key)) || null,
            reportTitle: f.title,
            author: f.author,
            date: f.createdAt,
            chips: [
              renderScopeChip(f, i18n),
              ALL_CATS.includes(f.category)
                ? forumCategoryLink(f.category, catLabel(f.category))
                : (f.category ? asChip('kind', span({ class: 'forum-category' }, `[${tribeCatLabel(f.category)}]`)) : null),
              renderLifespanChip(f.lifetime, i18n),
              renderTribeOriginChip(f.tribeOrigin),
              ...forumCountChips(f, false)
            ]
          }),
          div({ class: 'mailing-archive-meta' },
            renderListTitle(f.tribeOrigin.href, f.title || '—')
          ),
          null
        );
      }
      return li({ class: listItemClass('mailing-archive-item forum-item' + (String(f.author) === String(userId) ? ' own-content' : '')) },
        renderCardTop(f.key, forumHref(f), {
          date: f.createdAt,
          chips: [
            renderScopeChip(f, i18n),
            forumCategoryLink(f.category, catLabel(f.category)),
            f.isPrivate ? renderForumEncryptedChip(i18n) : null,
            renderLifespanChip(f.lifetime, i18n),
            f.subscriptionIn === true
              ? renderStateChip('transport', '✉', i18n.subscriptionOn, 'mine')
              : (f.subscriptionIn === false ? renderStateChip('closed', '✉', i18n.subscriptionOff, 'mine') : null),
            ...forumCountChips(f)
          ],
          spread: spreadMap.get(f.key) || null, author: f.author, favKind: 'forum', isFavorite: f.isFavorite, reportTitle: f.title, deleteAction: f.author === userId ? `/forum/delete/${encodeURIComponent(f.key)}` : null
        }),
        div({ class: 'mailing-archive-meta' },
          renderListTitle(forumHref(f), f.title || '—')
        ),
        null
      );
    })
  ));
}

exports.forumView = async (forums, currentFilter, params = {}) => {
  const CAT_I18N_MAP_UP = ALL_CATS.reduce((m,c)=>{ m[c]=(catLabel(c)||c).toUpperCase(); return m; },{});
  const emptyModForum = moduleIsEmpty(getFilteredForums(currentFilter || 'all', forums), currentFilter || 'all', 'all', params.q);
  const censusForums = Array.isArray(params.censusList) ? params.censusList : (Array.isArray(forums) ? forums : []);
  const presentCats = new Set(censusForums.map(f => f && f.category).filter(Boolean));
  const baseChipVisible = (mode) => {
    if (mode === currentFilter || mode === 'all') return true;
    if (mode === 'mine') return censusForums.some(f => String(f.author) === String(userId));
    if (mode === 'mentions' || mode === 'supported' || mode === 'replicated' || mode === 'favorites') return hasRelation(mode, censusForums);
    if (mode === 'recent') return censusForums.length > 0;
    return censusForums.length > 0;
  };
  return template(i18n.forumTitle,
    section(
      div({ class: 'tags-header module-header-line' },
        h2(i18n.forumTitle),
        p(i18n.forumDescription)
      ),
      div({ class: 'mode-buttons-row' },
        ...(emptyModForum ? [] : [
        generateFilterButtons(BASE_FILTERS.filter(baseChipVisible), currentFilter, '/forum', {
          all: i18n.forumFilterAll,
          mine: i18n.forumFilterMine,
          supported: i18n.filterSupported,
          replicated: i18n.filterReplicated,
          favorites: String(i18n.favoritesTitle).toUpperCase(),
          recent: i18n.forumFilterRecent,
          top: i18n.forumFilterTop
        }),
        generateFilterButtons(CAT_BLOCK1.filter(c => presentCats.has(c) || c === currentFilter), currentFilter, '/forum', CAT_I18N_MAP_UP),
        generateFilterButtons(CAT_BLOCK2.filter(c => presentCats.has(c) || c === currentFilter), currentFilter, '/forum', CAT_I18N_MAP_UP),
        generateFilterButtons(CAT_BLOCK3.filter(c => presentCats.has(c) || c === currentFilter), currentFilter, '/forum', CAT_I18N_MAP_UP)
        ]),
        renderCreateForumButton()
      ),
      currentFilter === 'create'
        ? null
        : emptyModForum ? null : div({ class: 'filters activity-filter-chips activity-toolbar-row' },
          currentFilter === 'create' || emptyModForum ? null : renderLayoutSwitch('mode-buttons-row'),
          renderModuleStats(getFilteredForums(currentFilter || 'all', forums).length),
            form({ method: 'GET', action: '/forum', class: 'filter-box' },
              input({ type: 'hidden', name: 'filter', value: currentFilter || 'all' }),
              input({ type: 'text', name: 'q', value: params.q || '', placeholder: i18n.forumSearchPlaceholder, class: 'filter-box__input' }),
              div({ class: 'filter-box__controls' },
                renderSearchButton(i18n.searchButton)
              )
            )
          ),
      currentFilter === 'create'
        ? renderForumForm(params.draft || null)
        : renderForumList(
          getFilteredForums(currentFilter || 'all', forums),
          currentFilter,
          params.spreadMap
        )
    )
  );
};

let replyDraft = null;
let threadPeople = null;
let bestKey = null;
const draftFor = (parentId) => replyDraft && String(replyDraft.parentId || '') === String(parentId || '') ? String(replyDraft.message || '') : '';

exports.singleForumView = async (forum, messagesData, currentFilter, replyId = null, params = {}) => {
  replyDraft = params.draft || null;
  threadPeople = new Set([forum.author, ...(forum.participants || [])].filter(Boolean));
  bestKey = bestReplyKey(messagesData.messages);
  const CAT_I18N_MAP_UP = ALL_CATS.reduce((m,c)=>{ m[c]=(catLabel(c)||c).toUpperCase(); return m; },{});
  const isForumOwner = String(forum.author) === String(userId);
  const sharesForum = isForumOwner || (forum.participants || []).includes(userId);
  const forumSubIn = isForumOwner || (forum.subscription && forum.subscription.subscribed === true);
  const subscriptionOpts = (forum.subscription && sharesForum) ? { target: forum.rootId || forum.key, scope: 'forum', subscribed: forum.subscription.subscribed === true, count: forum.subscription.count, isOwner: isForumOwner, returnTo: `/forum/${encodeURIComponent(forum.key)}` } : null;
  return template(forum.title,
    section(
      div({ class: 'tags-header module-header-line' },
        h2(i18n.forumTitle),
        p(i18n.forumDescription)
      ),
       div({ class: 'mode-buttons-row' },
        generateFilterButtons(BASE_FILTERS, currentFilter, '/forum', {
          all: i18n.forumFilterAll,
          mine: i18n.forumFilterMine,
          supported: i18n.filterSupported,
          replicated: i18n.filterReplicated,
          favorites: String(i18n.favoritesTitle).toUpperCase(),
          recent: i18n.forumFilterRecent,
          top: i18n.forumFilterTop
        }),
        generateFilterButtons(CAT_BLOCK1, currentFilter, '/forum', CAT_I18N_MAP_UP),
        generateFilterButtons(CAT_BLOCK2, currentFilter, '/forum', CAT_I18N_MAP_UP),
        generateFilterButtons(CAT_BLOCK3, currentFilter, '/forum', CAT_I18N_MAP_UP),
        renderCreateForumButton()
      )
    ),
    div({ class: 'forum-thread-container' },
      div({ class: 'trending-card forum-thread-card' },
        renderCardTop(forum.key, forumHref(forum), { arrow: false,
          date: forum.createdAt,
          chips: [
            renderScopeChip(forum, i18n),
            forum.isPrivate ? renderForumEncryptedChip(i18n) : null,
            renderLifespanChip(forum.lifetime, i18n),
            (forum.subscription && sharesForum)
              ? renderStateChip(forumSubIn ? 'transport' : 'closed', '✉', forumSubIn ? i18n.subscriptionOn : i18n.subscriptionOff, 'mine')
              : null,
            renderCountChip('👥', i18n.forumParticipants, forum.participants?.length || 1),
            renderCountChip('💬', i18n.forumMessages, messagesData.total),
            renderCountChip('▲', null, messagesData.positiveVotes || 0, 'vote-up'),
            renderCountChip('▼', null, messagesData.negativeVotes || 0, 'vote-down')
          ].filter(Boolean),
          author: forum.author, favKind: 'forum', isFavorite: forum.isFavorite, spread: params.spreads || null, reportTitle: forum.title,
          subscription: subscriptionOpts,
          deleteAction: isForumOwner ? `/forum/delete/${encodeURIComponent(forum.key)}` : undefined
        }),
        renderDetailShare(forum.key, forumHref(forum), forum.title, subscriptionOpts, null, null, forum.author),
        div({ class: 'shop-title-row' },
          a({ class: 'forum-category', href: `/forum?filter=${encodeURIComponent(forum.category)}` }, `[${catLabel(forum.category)}]`),
          h2({ class: 'tribe-card-title' }, forum.title)
        ),
        !forum.isPrivate && !forum.tribeId ? renderJoinQr('forum', forum.key) : null,
        forum.isPrivate
          ? div({ class: 'tribe-side-actions forum-invite-row' },
              (forum.author === userId)
                ? form({ method: 'POST', action: `/forum/generate-invite/${encodeURIComponent(forum.key)}`, class: 'forum-invite-form' },
                    button({ type: 'submit', class: 'tribe-action-btn' }, i18n.tribeGenerateInvite))
                : null,
              (forum.author === userId && !forum.openInviteCode)
                ? form({ method: 'POST', action: `/forum/open-invite/create/${encodeURIComponent(forum.key)}`, class: 'forum-invite-form' },
                    button({ type: 'submit', class: 'tribe-action-btn' }, i18n.tribeOpenInvitation))
                : null,
              (forum.author === userId && forum.openInviteCode)
                ? div({ class: 'tribe-open-invite' },
                    span({ class: 'card-label' }, i18n.tribeInviteCodeText),
                    span({ class: 'tribe-open-invite-code' }, forum.openInviteCode),
                    renderInviteQrCard({ qrDataUrl: `/qr-invite-code/forum/${encodeURIComponent(forum.openInviteCode)}` }))
                : null,
              (forum.author === userId && forum.openInviteCode)
                ? form({ method: 'POST', action: `/forum/open-invite/remove/${encodeURIComponent(forum.key)}`, class: 'forum-invite-form' },
                    button({ type: 'submit', class: 'tribe-action-btn danger-btn' }, i18n.tribeRemoveInvitation))
                : null,
              (forum.author !== userId)
                ? a({ class: 'tribe-action-btn', href: '/invites?filter=others' }, i18n.tribeEnterInvite)
                : null
            )
          : null,
        renderVoteRow(
          renderVoteColumn(forum.key, messagesData.totalScore, forum.key, messagesData.positiveVotes, messagesData.negativeVotes),
          div({ class: 'forum-body', [RAW_HTML]: sanitizeHtml(renderStyledHtml(forum.text || '', { mentionScope: threadPeople })) })
        ),
      ),
      div({ class: 'new-message-wrapper' },
        form({
          method: 'POST',
          action: `/forum/${encodeURIComponent(forum.key)}/message`,
          class: 'new-message-form',
          enctype: 'multipart/form-data'
        },
          textarea({ maxlength: String(TEXT_CAP),
            name: 'message',
            rows: 8,
            placeholder: i18n.forumMessagePlaceholder,
            class: 'new-message-textarea'
          }, draftFor(null)), br(),
          label(i18n.uploadMedia), br(),
          div({ class: 'forum-send-row' },
            input({ type: 'file', name: 'blob' }),
            button({ type: 'submit', class: 'forum-send-btn' }, i18n.forumSendButton)
          )
        )
      ),
      ...renderTopics(messagesData.messages, forum.key)
    )
  );
};

