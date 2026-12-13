const { div, h2, h3, p, section, button, form, a, span, br, textarea, input, label, select, option, img, progress, video: videoHyperaxe } = require("../server/node_modules/hyperaxe");
const { renderPublishAtField, clearnetItemHref, template, i18n, renderLayoutSwitch, renderLayoutItems, userLink, renderStateChip, renderCardTop, renderSubscriptionBox, renderModuleStats, renderOpinionsVoting, renderEngagement, moduleIsEmpty, contentDeleteAction, paged, renderEditedChip, renderMediaLockNote, renderDetailShare, hasRelation, RELATION_FILTERS, relationFilterLabel, hereAt, renderCountChip, renderSearchButton, renderJoinQr } = require("./main_views");
const { renderClearnetSelector, renderClearnetSwitch, renderScopeChip } = require("./clearnet_view");
const { renderCommentsSection } = require("./comments_view");
const { renderMapEmbed } = require("./maps_view");
const { renderStyledText } = require("../backend/renderStyledText");
const moment = require("../server/node_modules/moment");
const { config } = require("../server/SSB_server.js");
const sharedState = require("../configs/shared-state");

const userId = config.keys.id;
const BASE_FILTERS = ["ALL", "RECENT", "MENTIONS", "MINE", "SUPPORTED", "REPLICATED", "FAVORITES", "SIGNED", "TOP"];
const STATUSES = ["OPEN", "ACHIEVED", "CLOSED"];
const CATEGORIES = ["ENVIRONMENT", "RIGHTS", "HEALTH", "EDUCATION", "INFRASTRUCTURE", "CULTURE", "ECONOMY", "OTHER"];

const cap = (s) => s.charAt(0) + s.slice(1).toLowerCase();
const filterLabel = (f) => [...RELATION_FILTERS, "favorites"].includes(String(f).toLowerCase()) ? relationFilterLabel(String(f).toLowerCase()) : String(i18n[`campaignFilter${cap(f)}`] || f).toUpperCase();
const statusLabel = (s) => String(i18n[`campaignStatus${cap(s)}`] || s).toUpperCase();
const catLabel = (c) => String(i18n[`campaignCategory${cap(c)}`] || c).toUpperCase();
const campaignHref = (cp) => `/campaigns/${encodeURIComponent(cp.id)}`;
const fmt = (d) => moment(d).format("YYYY/MM/DD HH:mm");

const statusChip = (cp) => renderStateChip(cp.closed ? "hidden" : "mutuals", cp.closed ? "✗" : "✓", statusLabel(cp.closed ? "CLOSED" : "OPEN"));
const outcomeChip = (cp) => cp.closed ? renderStateChip(cp.achieved ? "mutuals" : "closed", cp.achieved ? "✓" : "✗", cp.achieved ? statusLabel("ACHIEVED") : String(i18n.campaignStatusUnachieved || "UNACHIEVED").toUpperCase()) : null;
const categoryChip = (cp) => renderStateChip("whole", "◇", catLabel(cp.category), "kind");
const clearnetEligible = (cp) => String(cp.status || "OPEN").toUpperCase() !== "CLOSED" && !cp.tribeId && !cp.encrypted;

const renderTags = (tags) => (Array.isArray(tags) && tags.length)
  ? div({ class: "card-tags" }, ...tags.map(t => a({ href: `/search?query=%23${encodeURIComponent(t)}`, class: "tag-link" }, `#${t}`)))
  : null;

const renderProgress = (cp) =>
  div({ class: "tribe-card-members campaign-progress" },
    progress({ class: "confirmations-progress", value: String(cp.signatureCount), max: String(cp.goal || 1) })
  );
const signaturesChip = (cp) => renderCountChip("✍", i18n.campaignSignaturesLabel, `${cp.signatureCount} / ${cp.goal} (${cp.progress}%)`);
const elevatedChip = (cp) => cp.proposalId ? renderStateChip("whole", "🏛", String(i18n.campaignElevated).toUpperCase(), "status") : null;
const deadlineChip = (cp) => cp.deadline ? renderCountChip("◷", i18n.campaignDeadlineLabel, fmt(cp.deadline)) : null;

const renderCover = (cp) => {
  if (!cp.media || !cp.media.blobId) return null;
  if (cp.media.kind === "video") return videoHyperaxe({ class: "campaign-card-cover", src: `/blob/${encodeURIComponent(cp.media.blobId)}`, controls: true, preload: "metadata" });
  return a({ href: campaignHref(cp) }, img({ loading: 'lazy', class: "campaign-card-cover", src: `/blob/${encodeURIComponent(cp.media.blobId)}`, alt: cp.title || "" }));
};

const campaignChipFor = (mode, census) => {
  if (mode === "ALL") return true;
  if (!Array.isArray(census)) return true;
  if (mode === "MINE") return census.some(c => String(c.author) === String(userId));
  if (mode === "MENTIONS" || mode === "SUPPORTED" || mode === "REPLICATED" || mode === "FAVORITES") return hasRelation(mode.toLowerCase(), census);
  if (mode === "SIGNED") return census.some(c => Array.isArray(c.signers) && c.signers.includes(userId));
  if (mode === "RECENT") return census.length > 0;
  if (mode === "TOP") return census.some(c => c.signatureCount > 0);
  if (STATUSES.includes(mode)) return census.some(c => c.status === mode);
  if (CATEGORIES.includes(mode)) return census.some(c => c.category === mode);
  return census.length > 0;
};
exports.campaignChipFor = campaignChipFor;

const renderCampaignCard = (cp, params = {}) =>
  div({ class: `tribe-card campaign-card campaign-${cp.status.toLowerCase()}` },
    renderCardTop(cp.id, campaignHref(cp), { date: cp.createdAt, chips: [statusChip(cp), outcomeChip(cp), categoryChip(cp), signaturesChip(cp), elevatedChip(cp), deadlineChip(cp), renderScopeChip(cp, i18n, clearnetEligible(cp) && cp.clearnet === true, clearnetItemHref("campaigns", cp.title, cp.id))], author: cp.author, favKind: "campaigns", isFavorite: cp.isFavorite, reportTitle: cp.title, spread: (params.spreadMap && params.spreadMap.get(cp.id)) || null, deleteAction: cp.isOwner ? contentDeleteAction("campaign", cp.id) : undefined }),
    div({ class: "tribe-card-body" },
      renderCover(cp),
      div({ class: "shop-title-row" }, h2({ class: "tribe-card-title" }, a({ href: campaignHref(cp) }, cp.title || "—"))),
      renderProgress(cp),
      null
    )
  );

const chipButtons = (modes, filter, census, labelOf) =>
  modes.filter(m => m === filter || campaignChipFor(m, census)).map(m => button({ type: "submit", name: "filter", value: m, class: filter === m ? "filter-btn active" : "filter-btn" }, labelOf(m)));

const renderFilters = (filter, q, census, emptyMod) =>
  section(
    div({ class: "filters" },
      form({ method: "GET", action: "/campaigns", class: "ui-toolbar ui-toolbar--filters" },
        ...(emptyMod ? [] : [
          ...chipButtons(BASE_FILTERS, filter, census, filterLabel),
          ...chipButtons(STATUSES, filter, census, statusLabel),
          ...chipButtons(CATEGORIES, filter, census, catLabel)
        ]),
        button({ type: "submit", name: "filter", value: "CREATE", class: "create-button" }, i18n.campaignCreate)
      )
    )
  );

const renderForm = (cp) =>
  div({ class: "report-form" },
    h2(cp ? i18n.campaignUpdateSectionTitle : i18n.campaignCreateSectionTitle),
    form({ method: "POST", action: cp ? `/campaigns/update/${encodeURIComponent(cp.id)}` : "/campaigns/create", enctype: "multipart/form-data" },
      label(i18n.campaignTitleLabel), br(),
      input({ type: "text", name: "title", maxlength: "120", required: true, placeholder: i18n.campaignTitlePlaceholder, value: cp ? cp.title : "" }), br(),
      label(i18n.campaignTextLabel), br(),
      textarea({ name: "text", rows: 10, placeholder: i18n.campaignTextPlaceholder }, cp ? cp.text : ""), br(),
      label(i18n.uploadMedia), br(),
      (cp && renderMediaLockNote(cp)) || input({ type: "file", name: "blob", accept: "image/*,video/*,audio/*,application/pdf,.torrent" }), br(), br(),
      label(i18n.campaignCategoryLabel), br(),
      select({ name: "category" }, ...CATEGORIES.map(c => option({ value: c, ...((cp ? cp.category : "OTHER") === c ? { selected: true } : {}) }, catLabel(c)))), br(), br(),
      label(i18n.campaignGoalLabel), br(),
      input({ type: "number", name: "goal", min: "1", step: "1", required: true, placeholder: String((sharedState.getInhabitantCount && sharedState.getInhabitantCount()) || 100), value: cp ? String(cp.goal) : "" }), br(), br(),
      label(i18n.campaignDeadlineLabel), br(),
      input({ type: "datetime-local", name: "deadline", min: moment().format("YYYY-MM-DDTHH:mm"), value: cp && cp.deadline ? moment(cp.deadline).format("YYYY-MM-DDTHH:mm") : "" }), br(), br(),
      label(i18n.mapLocationTitle || "Map Location"), br(),
      input({ type: "text", name: "mapUrl", placeholder: i18n.mapUrlPlaceholder || "/maps/MAP_ID", value: cp ? cp.mapUrl : "" }), br(),
      label(i18n.campaignTagsLabel), br(),
      input({ type: "text", name: "tags", maxlength: "200", placeholder: i18n.campaignTagsPlaceholder, value: cp ? cp.tags.join(", ") : "" }), br(), br(),
      ...(!cp || clearnetEligible(cp) ? [renderClearnetSelector(!!cp && cp.clearnet === true, i18n), br()] : []),
      ...(cp ? [] : renderPublishAtField()),
      button({ type: "submit", class: "create-button" }, cp ? i18n.save : i18n.campaignCreate)
    )
  );

exports.campaignsView = async (campaigns, filter = "ALL", params = {}) => {
  const list = Array.isArray(campaigns) ? campaigns : [];
  const q = String(params.q || "").trim();
  const census = Array.isArray(params.censusList) ? params.censusList : list;
  const f = String(filter || "ALL").toUpperCase();
  const isForm = f === "CREATE" || f === "EDIT";
  const emptyMod = !isForm && moduleIsEmpty(census, "ALL", "ALL", q);
  return template(
    i18n.campaignsTitle,
    section(
      div({ class: "tags-header module-header-line" }, h2(i18n.campaignsTitle), p(i18n.campaignsDescription)),
      renderFilters(isForm ? "ALL" : f, q, isForm ? [] : census, emptyMod)
    ),
    section(
      isForm
        ? renderForm(f === "EDIT" ? params.campaign : null)
        : [
            emptyMod ? null : div({ class: "filters activity-filter-chips activity-toolbar-row" },
              isForm || emptyMod ? null : renderLayoutSwitch("filters"),
              renderModuleStats(list.length, STATUSES.map(s => ({ label: statusLabel(s), count: list.filter(c => c.status === s).length }))),
              form({ method: "GET", action: "/campaigns", class: "filter-box" },
                input({ type: "hidden", name: "filter", value: f }),
                input({ type: "text", name: "q", value: q, placeholder: i18n.campaignSearchPlaceholder, class: "filter-box__input" }),
                div({ class: "filter-box__controls" }, renderSearchButton(i18n.searchButton))
              )
            ),
            list.length
              ? (() => {
                  const shownCampaigns = paged(list);
                  return renderLayoutItems(() => div({ class: "tribe-grid" }, shownCampaigns.map(c => renderCampaignCard(c, params))));
                })()
              : div({ class: "tribe-grid" }, p(i18n.campaignNoItems))
          ]
    )
  );
};

const renderSignatures = (cp) =>
  div({ class: "card-section campaign-signatures" },
    h3(`${i18n.campaignSignaturesTitle} (${cp.signatureCount})`),
    cp.signatureCount
      ? div({ class: "campaign-signature-list" }, ...cp.signatures.slice().reverse().map(s => div({ class: "campaign-signature" },
          div({ class: "campaign-signature-head" }, userLink(s.author), span({ class: "date-link" }, fmt(s.createdAt))),
          s.text ? p({ class: "campaign-signature-text" }, ...renderStyledText(String(s.text))) : null
        )))
      : p(i18n.campaignNoSignatures)
  );

const renderUpdate = (cp, u, href, editing) =>
  div({ class: "campaign-update", id: `update-${encodeURIComponent(u.id)}` },
    renderCardTop(null, null, { author: u.author, date: u.createdAt, chips: [u.edited ? renderStateChip("whole", "✎", i18n.campaignUpdateEdited, "data") : null] }),
    cp.isOwner
      ? div({ class: "emergency-update-head campaign-update-head" },
          div({ class: "tribe-side-actions emergency-update-actions" },
            editing ? null : form({ method: "GET", action: `${href}#update-${encodeURIComponent(u.id)}` }, input({ type: "hidden", name: "editUpdate", value: u.id }), button({ type: "submit", class: "update-btn" }, i18n.campaignUpdate)),
            form({ method: "POST", action: `/campaigns/updates/${encodeURIComponent(u.id)}/delete` }, button({ type: "submit", class: "delete-btn" }, i18n.campaignDelete))
          )
        )
      : null,
    editing
      ? form({ method: "POST", action: `/campaigns/updates/${encodeURIComponent(u.id)}/edit`, enctype: "multipart/form-data", class: "campaign-update-form" },
          textarea({ name: "text", rows: 3, required: true, autofocus: true }, u.text), br(),
          input({ type: "file", name: "blob", accept: "image/*,video/*,audio/*,application/pdf,.torrent" }), br(), br(),
          button({ type: "submit", class: "create-button" }, i18n.save)
        )
      : div({ class: "campaign-update-text" }, ...renderStyledText(u.text))
  );

const renderUpdates = (cp, href, editUpdate) =>
  div({ class: "card-section campaign-updates" },
    h3(i18n.campaignUpdatesTitle),
    cp.updates.length
      ? div({ class: "campaign-updates-list" }, ...cp.updates.slice().reverse().map(u => renderUpdate(cp, u, href, editUpdate === u.id)))
      : p(i18n.campaignNoUpdates),
    cp.isOwner
      ? form({ method: "POST", action: `/campaigns/updates/${encodeURIComponent(cp.id)}`, enctype: "multipart/form-data", class: "campaign-update-form" },
          textarea({ name: "text", rows: 3, required: true, placeholder: i18n.campaignUpdatePlaceholder }), br(),
          input({ type: "file", name: "blob", accept: "image/*,video/*,audio/*,application/pdf,.torrent" }), br(), br(),
          button({ type: "submit", class: "create-button" }, i18n.campaignAddUpdate)
        )
      : null
  );

exports.singleCampaignView = async (cp, params = {}) => {
  const href = campaignHref(cp);
  const canClearnet = clearnetEligible(cp);
  const isClearnet = canClearnet && !!cp.clearnet;
  const census = Array.isArray(params.censusList) ? params.censusList : [];
  const sideActions = [];
  const subscriptionOpts = params.subscription ? { target: cp.id, scope: "campaigns", subscribed: params.subscription.subscribed, count: params.subscription.count, isOwner: cp.isOwner, returnTo: href, canWrite: cp.isOwner } : null;
  const statusRow = cp.isOwner && !cp.expired
    ? div({ class: "tribe-side-actions housing-status-row" },
        span({ class: "card-label" }, `${i18n.statusLabel || "Status"}: `),
        statusChip(cp),
        form({ method: "POST", action: `/campaigns/status/${encodeURIComponent(cp.id)}`, class: "inline-form" },
          button({ class: "tribe-action-btn", type: "submit", name: "status", value: cp.status === "CLOSED" ? "OPEN" : "CLOSED" },
            String(cp.status === "CLOSED" ? i18n.campaignReopen : i18n.campaignClose).toUpperCase())
        )
      )
    : null;
  const side = div({ class: "tribe-side" },
    renderCardTop(cp.id, href, { arrow: false,
      date: cp.createdAt,
      chips: [
        statusChip(cp), outcomeChip(cp), categoryChip(cp), signaturesChip(cp), elevatedChip(cp), deadlineChip(cp),
        renderScopeChip(cp, i18n, isClearnet, clearnetItemHref("campaigns", cp.title, cp.id))
      ],
      bylineExtra: [renderEditedChip(cp.tipId, cp.rootId, cp.updatedAt)],
      author: cp.author, favKind: "campaigns", isFavorite: cp.isFavorite, reportTitle: cp.title, spread: params.spread || null, returnTo: href, subscription: subscriptionOpts, editAction: cp.isOwner ? `/campaigns?filter=edit&id=${encodeURIComponent(cp.id)}` : undefined, deleteAction: cp.isOwner ? contentDeleteAction("campaign", cp.id) : undefined
    }),
    renderDetailShare(cp.id, href, cp.title, subscriptionOpts, null, null, cp.author),
    div({ class: "shop-title-row" }, h2({ class: "tribe-card-title" }, cp.title)),
    cp.isOwner && canClearnet ? renderClearnetSwitch("campaigns", cp.rootId || cp.id, isClearnet) : null,
    !cp.tribeId ? renderJoinQr("campaigns", cp.id) : null,
    renderTags(cp.tags),
    statusRow
  );
  const main = div({ class: "tribe-main" },
    cp.text ? div({ class: "job-section" }, h2({ class: "job-section-title" }, i18n.description), div({ class: "campaign-body" }, ...renderStyledText(cp.text))) : null,
    renderProgress(cp),
    div({ class: "campaign-qr" },
      img({ src: `${href}/qr.png`, alt: i18n.campaignQrAlt, class: "campaign-qr-img" }),
      p({ class: "campaign-qr-caption" }, i18n.campaignQrCaption)
    ),
    renderMapEmbed(params.mapData, cp.mapUrl),
    cp.canSign
      ? div({ class: "card-section campaign-sign" },
          h3(i18n.campaignSignTitle),
          form({ method: "POST", action: `/campaigns/sign/${encodeURIComponent(cp.id)}`, class: "campaign-sign-form" },
            input({ type: 'hidden', name: 'returnTo', value: hereAt(cp.id) || '' }),
            textarea({ name: "text", rows: 3, maxlength: "500", placeholder: i18n.campaignSignPlaceholder }), br(), br(),
            button({ type: "submit", class: "create-button" }, i18n.campaignSign)
          )
        )
      : null,
    sideActions.length ? div({ class: "tribe-side-actions" }, ...sideActions) : null,
    div({ class: "campaign-signed" },
      cp.signed ? renderStateChip("transport", "✓", i18n.campaignSigned, "mine") : renderStateChip("closed", "✗", i18n.campaignNotSigned, "mine")
    ),
    cp.canElevate
      ? div({ class: "tribe-side-actions campaign-elevate" }, form({ method: "POST", action: `/campaigns/elevate/${encodeURIComponent(cp.id)}` }, button({ type: "submit", class: "tribe-action-btn" }, String(i18n.campaignElevate).toUpperCase())))
      : null,
    div({ class: "doc-export-actions" },
      form({ method: "GET", action: `${href}/pdf` }, button({ type: "submit", class: "filter-btn" }, i18n.campaignGenerateReport)),
      form({ method: "POST", action: `${href}/share` }, button({ type: "submit", class: "filter-btn" }, i18n.sharePm))
    ),
    renderUpdates(cp, href, String(params.editUpdate || "")),
    renderSignatures(cp),
    renderEngagement(cp.id,
      renderOpinionsVoting("/campaigns/opinions", cp.id, cp.opinions, href, cp.opinions_inhabitants),
      renderCommentsSection({ action: `/campaigns/${encodeURIComponent(cp.id)}/comments`, comments: params.comments || [], returnTo: href }))
  );
  return template(
    cp.title,
    section(div({ class: "tags-header module-header-line" }, h2(i18n.campaignsTitle), p(i18n.campaignsDescription)), renderFilters("ALL", "", census, census.length === 0)),
    section(div({ class: "tribe-details" }, side, main))
  );
};

exports.clearnetCampaignView = async (cp, params = {}) => {
  const { escapeHtml: esc, renderRichText, renderKindTag, renderTagChips, blobUrl: cnBlob, renderClearnetPage } = require("./clearnet_view");
  const title = esc(cp.title || i18n.campaignLabel);
  const desc = renderRichText(cp.text || "");
  const point = params.mapPoint || null;
  const cover = cp.media && cp.media.kind === "image" ? cnBlob(cp.media.blobId) : null;
  const goal = Number(cp.goal) || 0;
  const signed = Number(cp.signatureCount) || 0;
  const pct = Math.max(0, Math.min(100, Number(cp.progress) || 0));
  const updates = (Array.isArray(cp.updates) ? cp.updates : []).filter(u => String(u.author) === String(cp.author));
  const extraCss = `
.cn-campaign-title{color:var(--fg);margin:0 0 16px 0;font-size:32px;font-weight:700}
.cn-campaign-meta{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:20px}
.cn-campaign-meta-item{background:var(--bg-sub);border:1px solid var(--border);border-radius:6px;padding:8px 14px;font-size:14px;color:var(--fg-soft);display:inline-flex;align-items:center;gap:6px}
.cn-campaign-progress{margin:0 0 20px 0}
.cn-campaign-progress-label{color:var(--fg);font-weight:700;font-size:15px;margin-bottom:8px}
.cn-campaign-progress progress{width:100%;height:14px;accent-color:var(--fg)}
.cn-campaign-desc{color:var(--fg-soft);line-height:1.6;font-size:15px;margin:0 0 20px 0;word-break:break-word}
.cn-campaign-update{border:1px solid var(--border);border-radius:8px;padding:12px 16px;margin:12px 0;background:var(--bg-elev)}
.cn-campaign-update-date{color:var(--fg-dim);font-size:12px;margin-bottom:6px}
.cn-campaign-update-text{color:var(--fg-soft);line-height:1.5;word-break:break-word}
`;
  const body = `
  <h1 class="cn-campaign-title">${title}</h1>
  <div class="cn-campaign-meta">
    <span class="cn-campaign-meta-item">${renderKindTag("campaign")}</span>
    <span class="cn-campaign-meta-item">${esc(statusLabel(cp.achieved ? "ACHIEVED" : "OPEN"))}</span>
    <span class="cn-campaign-meta-item">${esc(catLabel(String(cp.category || "OTHER")))}</span>
    ${cp.createdAt ? `<span class="cn-campaign-meta-item">📅 ${esc(fmt(cp.createdAt))}</span>` : ""}
    ${cp.deadline ? `<span class="cn-campaign-meta-item">⏳ ${esc(i18n.campaignDeadlineLabel)}: ${esc(fmt(cp.deadline))}</span>` : ""}
    ${point ? `<a class="cn-campaign-meta-item" href="geo:${point.lat},${point.lng}">📍 ${point.title ? `${esc(point.title)} · ` : ""}${point.lat}, ${point.lng}</a>` : ""}
  </div>
  ${goal > 0 ? `<div class="cn-campaign-progress"><div class="cn-campaign-progress-label">${esc(i18n.campaignSignaturesLabel)}: ${signed} / ${goal} (${pct}%)</div><progress value="${signed}" max="${goal}"></progress></div>` : ""}
  <hr class="cn-sep"/>
  ${desc ? `<div class="cn-campaign-desc">${desc}</div>` : ""}
  ${updates.length ? `<h2 class="cn-section">${esc(i18n.campaignUpdatesTitle)}</h2>${updates.slice().reverse().map(u => `<div class="cn-campaign-update"><div class="cn-campaign-update-date">${esc(fmt(u.updatedAt || u.createdAt))}</div><div class="cn-campaign-update-text">${renderRichText(u.text || "")}</div></div>`).join("")}` : ""}
  ${renderTagChips(cp.tags)}
`;
  return renderClearnetPage({
    title: `${cp.title || i18n.campaignLabel} | Oasis`,
    ogTitle: cp.title || i18n.campaignLabel,
    ogDescription: String(cp.text || "").replace(/!?\[[^\]]*\]\(\s*&[^)\s]+\s*\)/g, "").trim(),
    ogImage: cover,
    extraCss,
    body,
    hubFeedId: cp.author || null
  });
};
exports.renderCampaignStatusChip = statusChip;
exports.renderCampaignOutcomeChip = outcomeChip;
exports.renderCampaignCategoryChip = categoryChip;
exports.renderCampaignSignaturesChip = signaturesChip;
