const { form, button, div, h2, p, section, input, a, span, strong, ul, li, table, thead, tbody, tr, td, th, pre, code, select, option, datalist, details, summary, textarea, progress, br } = require("../server/node_modules/hyperaxe")
const { template, i18n, renderSearchButton, renderCardByline, renderCountChip, renderStateChip, paged, userLinkLabel } = require("./main_views")
const { renderCommentsSection } = require("./comments_view")
const { runningCode, BRANCH_NAME_MAX, MAIN, canChange, hasTests } = require("../models/dev_model")
const { renderStyledText, placeLink } = require("../backend/renderStyledText")
const { WORD_CHARS, foldAccents } = require("../backend/word_chars")

const FILTERS = [
  { key: "branches", href: "/dev/tree", i18n: "devFilterTree", fallback: "TREE" },
  { key: "community", href: "/dev/community", i18n: "devFilterCommunity", fallback: "COMMUNITY" },
  { key: "rules", href: "/dev/rules", i18n: "devFilterRules", fallback: "RULES" }
]

const CODE_FILTERS = [
  { key: "tree", href: "/dev/files", i18n: "devFilterFiles", fallback: "FILES" },
  { key: "map", href: "/dev/map", i18n: "devFilterModules", fallback: "MODULES" },
  { key: "translations", href: "/dev/files?group=translations", i18n: "devFilterTranslations", fallback: "TRANSLATIONS" },
  { key: "styles", href: "/dev/files?group=styles", i18n: "devFilterStyles", fallback: "STYLES" },
  { key: "tests", href: "/dev/files?group=tests", i18n: "devFilterTests", fallback: "TESTS" }
]

const ICONS = {
  folder: "📁",
  parent: "↰",
  ".js": "📜",
  ".mjs": "📜",
  ".json": "🧾",
  ".css": "🎨",
  ".md": "📖",
  ".sh": "⌨",
  ".html": "🌐",
  ".txt": "📄",
  ".yml": "🧾",
  ".yaml": "🧾"
}

const safeText = (v) => String(v == null ? "" : v)

const iconFor = (file) => (file.viewable ? (ICONS[file.ext] || "📄") : "📦")

const fmtSize = (bytes) => {
  const n = Number(bytes) || 0
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / (1024 * 1024)).toFixed(1)} MB`
}

const fmtCount = (n) => String(Number(n) || 0)

const OWNER_ID_CHARS = 8
const branchOwner = (author) => {
  const label = userLinkLabel(author)
  return label === author ? safeText(author).slice(1, 1 + OWNER_ID_CHARS) : label.replace(/^@/, "")
}
const NOT_NAME_RE = new RegExp(`[^${WORD_CHARS}]|_`, "g")
const halfWidth = (text) => text.replace(/[\uFF01-\uFF5E]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0))
const plainName = (text) => foldAccents(halfWidth(safeText(text))).replace(NOT_NAME_RE, "").toLowerCase()
const branchLabel = (branch) => {
  if (branch.name) return branch.name
  const owner = branchOwner(branch.author)
  return plainName(owner) === MAIN ? safeText(branch.author).slice(1, 1 + OWNER_ID_CHARS) : owner
}
const branchName = (branch) => `${safeText(branch.base)}-${branchLabel(branch)}`
const inside = (where) => (where && where.base ? where : null)
const contextQuery = (where) => new URLSearchParams({
  ...(inside(where) ? { base: where.base, author: where.author, ...(where.name ? { branch: where.name } : {}) } : {}),
  ...(where && where.target ? { kind: where.target.kind, ref: where.target.id } : {})
}).toString()
const branchHref = (branch, action = "") => `/dev/tree/${encodeURIComponent(branch.base)}/${encodeURIComponent(branch.author)}${action}${branch.name ? `?branch=${encodeURIComponent(branch.name)}` : ""}`
const targetInputs = (where) => (where && where.target
  ? [
      input({ type: "hidden", name: "kind", value: where.target.kind }),
      input({ type: "hidden", name: "ref", value: where.target.id })
    ]
  : null)
const branchInputs = (where) => [
  inside(where)
    ? [
        input({ type: "hidden", name: "base", value: where.base }),
        input({ type: "hidden", name: "author", value: where.author }),
        where.name ? input({ type: "hidden", name: "branch", value: where.name }) : null
      ]
    : null,
  targetInputs(where)
]
const within = (href, where) => {
  const query = where ? contextQuery(where) : ""
  return query ? `${href}${href.includes("?") ? "&" : "?"}${query}` : href
}

const fileHref = (path, from, where) => within(`/dev/file?path=${encodeURIComponent(path)}${from ? `&from=${from}` : ""}`, where)
const dirHref = (path, where) => within(path ? `/dev/files?path=${encodeURIComponent(path)}` : "/dev/files", where)

const tabRow = (filters, active, lead = null) => div({ class: "filters" },
  div({ class: "ui-toolbar ui-toolbar--filters dev-toolbar" },
    lead,
    filters.map(f => a({
      class: active === f.key ? "filter-btn active" : "filter-btn",
      href: f.href
    }, i18n[f.i18n] || f.fallback))
  )
)

const renderTabs = (active, where = null) => {
  const branch = inside(where)
  const inBranch = active === "changes" || active === "search" || CODE_FILTERS.some(f => f.key === active)
  const codeTabs = !branch || (branch.code && branch.code.mountable) ? CODE_FILTERS.filter(f => f.key !== "tests" || hasTests()).map(f => ({ ...f, href: within(f.href, where) })) : []
  const tabs = branch ? [{ key: "changes", href: branchHref(branch), i18n: "devFilterChanges", fallback: "CHANGES" }, ...codeTabs] : codeTabs
  return [
    tabRow(FILTERS, inBranch ? "branches" : active),
    inBranch ? tabRow(tabs, active === "search" ? "tree" : active, span({ class: "dev-code-of" }, branch ? branchName(branch) : runningCode())) : null,
    inBranch && where && where.target ? renderPatchTarget(where.target) : null
  ]
}

const renderHeader = (active, where = null) => [
  div({ class: "tags-header module-header-line" },
    h2(i18n.devTitle || "Developer"),
    p(i18n.devDescription || "Explore and modify the source code running on this node.")
  ),
  renderTabs(active, where)
]

const groupLabel = (key) => {
  const f = CODE_FILTERS.find(x => x.key === key)
  return f ? (i18n[f.i18n] || f.fallback) : String(key || "")
}

const renderPathRow = (parents, currentIsFile, group, where) => (group
  ? div({ class: "dev-breadcrumb" },
      a({ href: dirHref("", where) }, i18n.devRoot || "root"),
      span({ class: "dev-breadcrumb-sep" }, " / "),
      span({ class: "dev-breadcrumb-current" }, groupLabel(group)))
  : renderBreadcrumb(parents, currentIsFile, where))

const renderStats = (stats, where) => {
  const bit = (labelKey, fallback, value) =>
    span(`${i18n[labelKey] || fallback}: `, strong(String(value)))
  return div({ class: "module-stats-line" },
    bit("devVersion", "Version", stats.version || "-"),
    bit("devCodename", "Codename", (inside(where) ? branchLabel(where) : stats.codename) || "-"),
    bit("devNodeVersion", "Node", stats.node || "-"),
    bit("devStatsFiles", "Files", fmtCount(stats.files)),
    bit("devStatsModules", "Modules", fmtCount(stats.modules)),
    bit("devStatsLanguages", "Languages", fmtCount(stats.languages)),
    hasTests() ? bit("devStatsTests", "Tests", fmtCount(stats.testMods)) : null,
    bit("devStatsLines", "Lines", fmtCount(stats.lines))
  )
}

const renderBreadcrumb = (parents, currentIsFile, where) => div({ class: "dev-breadcrumb" },
  a({ href: dirHref("", where) }, i18n.devRoot || "root"),
  (parents || []).map((seg, idx) => [
    span({ class: "dev-breadcrumb-sep" }, " / "),
    (currentIsFile && idx === parents.length - 1)
      ? span({ class: "dev-breadcrumb-current" }, safeText(seg.name))
      : a({ href: dirHref(seg.path, where) }, safeText(seg.name))
  ])
)

const renderSearchForm = (query, ext, stats = null, where = null) => div({ class: "dev-search activity-filter-chips activity-toolbar-row" },
  stats ? renderStats(stats, where) : null,
  form({ method: "GET", action: "/dev/search", class: "filter-box" },
    branchInputs(where),
    input({ type: "text", name: "q", value: safeText(query), placeholder: i18n.devSearchPlaceholder || "Text to find in the code", minlength: "2", required: true, class: "filter-box__input" }),
    div({ class: "filter-box__controls" },
      select({ name: "ext", class: "filter-box__select" },
        option({ value: "", ...(ext ? {} : { selected: true }) }, i18n.devAnyExtension || "Any file"),
        [".js", ".json", ".css", ".md", ".sh"].map(x => option({ value: x, ...(ext === x ? { selected: true } : {}) }, x))
      ),
      renderSearchButton(i18n.searchButton || "Search")
    )
  )
)

const renderBranchField = (edit) => [
  input({ type: "text", name: "branch", maxlength: String(BRANCH_NAME_MAX), placeholder: branchOwner(edit.viewer), list: "dev-branches" }),
  datalist({ id: "dev-branches" }, edit.branches.filter(Boolean).map(name => option({ value: name }))),
  span({ class: "dev-hint" }, i18n.devBranchHint)
]

const renderEditFields = (target, where, edit, draft) => [
  target.path ? input({ type: "hidden", name: "path", value: target.path }) : input({ type: "hidden", name: "dir", value: target.dir }),
  inside(where)
    ? input({ type: "hidden", name: "branch", value: where.name })
    : [span(i18n.devBranchLabel), renderBranchField(edit)],
  targetInputs(where),
  target.path ? null : [span(i18n.devEditNameLabel), input({ type: "text", name: "name", maxlength: "100", required: true })],
  draft
    ? [span(i18n.devEditTextLabel), textarea({ name: "code", class: "dev-edit-code", rows: "24", spellcheck: "false" }, `\n${safeText(draft.text)}`)]
    : null,
  span(draft ? i18n.devEditOrUpload : i18n.devEditFileLabel),
  input({ type: "file", name: "file" }),
  span(i18n.devPatchTitleLabel),
  input({ type: "text", name: "title", maxlength: "100" }),
  span(i18n.devPatchDescriptionLabel),
  textarea({ name: "description", rows: "3" }),
  div({ class: "dev-edit-buttons" },
    button({ type: "submit", class: "create-button" }, i18n.devEditSave),
    target.path ? button({ type: "submit", name: "action", value: "delete", formnovalidate: true, class: "tribe-action-btn danger-btn" }, i18n.devEditDelete) : null
  )
]

const renderEditForm = (target, where, edit, draft) => form({ method: "POST", action: "/dev/edit", enctype: "multipart/form-data", class: "dev-edit-form" },
  renderEditFields(target, where, edit, draft)
)

const renderEdit = (target, where, edit) => details({ class: "dev-edit" },
  summary({ class: "filter-btn dev-edit-open" }, i18n.devNewFileInBranch),
  renderEditForm(target, where, edit, { text: "" })
)

const renderEditMany = (where, edit) => details({ class: "dev-edit" },
  summary({ class: "filter-btn dev-edit-open" }, i18n.devEditMany),
  form({ method: "POST", action: "/dev/edit/many", enctype: "multipart/form-data", class: "dev-edit-form" },
    inside(where)
      ? input({ type: "hidden", name: "branch", value: where.name })
      : [span(i18n.devBranchLabel), renderBranchField(edit)],
    targetInputs(where),
    span(i18n.devEditManyLabel),
    input({ type: "file", name: "files", multiple: true, required: true }),
    span({ class: "dev-hint" }, i18n.devEditManyHint),
    span(i18n.devPatchDescriptionLabel),
    textarea({ name: "description", rows: "3" }),
    button({ type: "submit", class: "create-button" }, i18n.devEditManyUpload)
  )
)

const renderCodeActions = (where, edit) => [
  div({ class: "dev-actions" },
    a({ href: within("/dev/download", where), class: "filter-btn" }, i18n.devCodeDownload)
  ),
  edit ? renderEditMany(where, edit) : null
]

const renderDesktop = (tree, where) => {
  const dirs = (tree && tree.dirs) || []
  const files = (tree && tree.files) || []
  const parents = (tree && tree.parents) || []
  const items = []
  if (tree.path) {
    const up = parents.length > 1 ? parents[parents.length - 2].path : ""
    items.push(a({ class: "dev-icon dev-icon-up", href: dirHref(up, where) },
      span({ class: "dev-icon-glyph" }, ICONS.parent),
      span({ class: "dev-icon-name" }, ".."),
      span({ class: "dev-icon-meta" }, i18n.devParentFolder || "Parent folder")
    ))
  }
  for (const d of dirs) {
    items.push(a({ class: d.changed ? "dev-icon dev-icon-changed" : "dev-icon", href: dirHref(d.path, where) },
      span({ class: "dev-icon-glyph" }, ICONS.folder),
      span({ class: "dev-icon-name" }, safeText(d.name)),
      span({ class: "dev-icon-meta" }, i18n.devOpenFolder || "open")
    ))
  }
  for (const f of files) {
    const glyph = span({ class: "dev-icon-glyph" }, iconFor(f))
    const name = span({ class: "dev-icon-name" }, safeText(f.name))
    const meta = span({ class: "dev-icon-meta" }, f.viewable ? fmtSize(f.size) : (i18n.devNotViewable || "not viewable"))
    items.push(f.viewable
      ? a({ class: f.changed ? "dev-icon dev-icon-changed" : "dev-icon", href: fileHref(f.path, null, where) }, glyph, name, meta)
      : div({ class: "dev-icon dev-icon-off" }, glyph, name, meta))
  }
  if (!items.length) return p({ class: "dev-hint" }, i18n.devEmptyFolder || "This folder is empty.")
  return div({ class: "dev-desktop" }, ...items)
}

const renderPager = (file, where) => div({ class: "dev-pager" },
  file.hasPrev
    ? a({ class: "filter-btn", href: fileHref(file.path, Math.max(1, file.from - file.pageLines), where) }, i18n.devPrevPage || "Previous lines")
    : null,
  file.hasNext
    ? a({ class: "filter-btn", href: fileHref(file.path, file.to + 1, where) }, i18n.devNextPage || "Next lines")
    : null
)

exports.devTreeView = async (tree, stats, active, where = null, edit = null) => {
  return template(
    i18n.devTitle || "Developer",
    section(
      ...renderHeader(active || (tree.group ? tree.group : "tree"), where),
      renderSearchForm("", "", stats, where),
      renderPathRow(tree.parents, false, tree.group, where),
      renderDesktop(tree, where),
      tree.group ? null : tree.path ? (edit ? renderEdit({ dir: tree.path }, where, edit) : null) : renderCodeActions(where, edit)
    )
  )
}

exports.devFileView = async (file, where = null, edit = null, draft = null) => {
  const reportTitle = `${file.path}:${file.from}`
  const reportDescription = `${i18n.devReportContext || "Found while reading the Oasis source code"}: /${file.path} (${i18n.devLine || "line"} ${file.from})`
  const taskTitle = `${i18n.devTaskPrefix || "Review"} ${file.path}`
  return template(
    i18n.devTitle || "Developer",
    section(
      div({ class: "tags-header module-header-line" },
        h2(i18n.devTitle),
        p(i18n.devDescription)
      ),
      renderTabs("tree", where),
      renderPathRow(file.parents, true, null, where),
      div({ class: "dev-file-head" },
        span({ class: "dev-icon-glyph dev-file-glyph" }, iconFor({ ext: `.${String(file.name).split('.').pop()}`, viewable: true })),
        h2({ class: "dev-file-name" }, safeText(file.name)),
        file.changed ? span({ class: "dev-file-changed" }, i18n.devFileChanged) : null
      ),
      div({ class: "dev-file-meta" },
        p(
          span({ class: "dev-label" }, `${i18n.devStatsLines || "Lines"}: `), fmtCount(file.totalLines),
          span({ class: "dev-sep" }, " · "),
          span({ class: "dev-label" }, `${i18n.devSize || "Size"}: `), fmtSize(file.size),
          span({ class: "dev-sep" }, " · "),
          span({ class: "dev-label" }, `${i18n.devShowing || "Showing"}: `), `${fmtCount(file.from)}-${fmtCount(file.to)}`
        )
      ),
      div({ class: "dev-actions" },
        form({ method: "GET", action: "/reports" },
          input({ type: "hidden", name: "filter", value: "create" }),
          input({ type: "hidden", name: "category", value: "BUGS" }),
          input({ type: "hidden", name: "title", maxlength: "100", value: reportTitle }),
          input({ type: "hidden", name: "description", value: reportDescription }),
          button({ type: "submit", class: "filter-btn" }, i18n.devReportBug || "Report Bug")
        ),
        form({ method: "GET", action: "/tasks" },
          input({ type: "hidden", name: "filter", value: "create" }),
          input({ type: "hidden", name: "title", maxlength: "100", value: taskTitle }),
          input({ type: "hidden", name: "description", value: reportDescription }),
          button({ type: "submit", class: "filter-btn" }, i18n.devCreateTask || "Create Task")
        ),
        form({ method: "GET", action: "/dev/raw" },
          input({ type: "hidden", name: "path", value: file.path }),
          branchInputs(where),
          button({ type: "submit", class: "filter-btn" }, i18n.devRaw || "RAW")
        ),
        edit && !draft ? a({ href: `${fileHref(file.path, null, where)}&edit=1`, class: "filter-btn" }, i18n.devEditInBranch) : null
      ),
      edit && draft ? renderEditForm({ path: file.path }, where, edit, draft.text == null ? null : draft) : null,
      edit && draft ? null : div({ class: "dev-code" },
        table({ class: "dev-code-table" },
          tbody(
            file.lines.map(l => tr({ id: `L${l.n}`, class: "dev-code-row" },
              td({ class: "dev-code-num" }, a({ href: `${fileHref(file.path, file.from, where)}#L${l.n}` }, String(l.n))),
              td({ class: "dev-code-line" }, pre(code(...showHidden(l.text))))
            ))
          )
        )
      ),
      edit && draft ? null : renderPager(file, where)
    )
  )
}

exports.devSearchView = async (result, ext, where = null) => {
  const results = (result && result.results) || []
  return template(
    i18n.devTitle || "Developer",
    section(
      ...renderHeader("search", where),
      renderSearchForm(result.query, ext, null, where),
      result.query
        ? p({ class: "dev-hint" }, `${fmtCount(results.length)}${result.truncated ? "+" : ""} ${i18n.devMatches || "matches"} · ${fmtCount(result.scanned)} ${i18n.devFilesScanned || "files scanned"}`)
        : null,
      results.length
        ? ul({ class: "dev-list dev-results" },
            results.map(r => li({ class: "dev-entry" },
              div({ class: "dev-result-head" },
                span({ class: "dev-icon-glyph dev-result-glyph" }, ICONS[`.${r.path.split('.').pop()}`] || "📄"),
                a({ href: `${fileHref(r.path, Math.max(1, r.line - 20), where)}#L${r.line}` }, `${safeText(r.path)}:${r.line}`)
              ),
              div({ class: "dev-result-text" }, pre(code(safeText(r.text))))
            ))
          )
        : (result.query ? p({ class: "dev-hint" }, i18n.devNoResults || "No matches, yet.") : null)
    )
  )
}

exports.devMapView = async (modules, where = null) => {
  return template(
    i18n.devTitle || "Developer",
    section(
      ...renderHeader("map", where),
      div({ class: "dev-listing" },
        table({ class: "dev-table stack-table" },
          thead(tr(
            th(i18n.devColModule || "Module"),
            th(i18n.devColState || "State"),
            th(i18n.devColModel || "Model"),
            th(i18n.devColView || "View"),
            th(i18n.devColRoutes || "Routes"),
            hasTests() ? th(i18n.devColTests || "Tests") : null
          )),
          tbody(
            (modules || []).map(m => tr(
              td({ "data-label": i18n.devColModule || "Module" }, safeText(m.name)),
              td({ "data-label": i18n.devColState || "State" }, m.enabled ? (i18n.devOn || "on") : (i18n.devOff || "off")),
              td({ "data-label": i18n.devColModel || "Model" }, m.model ? a({ href: fileHref(m.model, null, where) }, safeText(m.model)) : span({ class: "dev-hint" }, "-")),
              td({ "data-label": i18n.devColView || "View" }, m.view ? a({ href: fileHref(m.view, null, where) }, safeText(m.view)) : span({ class: "dev-hint" }, "-")),
              td({ "data-label": i18n.devColRoutes || "Routes" }, String(m.routes || 0)),
              hasTests() ? td({ "data-label": i18n.devColTests || "Tests" }, m.tests ? a({ href: dirHref(m.tests, where) }, safeText(m.tests)) : span({ class: "dev-hint" }, "-")) : null
            ))
          )
        )
      )
    )
  )
}

const patchHref = (id) => `/dev/community/${encodeURIComponent(id)}`

const patchChips = (patch) => [
  patch.base ? renderStateChip("whole", null, `Oasis ${safeText(patch.base)}`, "kind") : null,
  patch.version > 1 ? renderStateChip("whole", null, `v${patch.version}`) : null,
  renderCountChip("📄", i18n.devStatsFiles, patch.files),
  renderCountChip("+", null, patch.added, "vote-up"),
  renderCountChip("−", null, patch.removed, "vote-down")
]

const renderPatchCard = (patch, viewer, failed = []) => div({ class: patch.author === viewer ? "tribe-card own-content" : "tribe-card" },
  div({ class: "card-header activity-card-header card-top" },
    renderCardByline({ author: patch.author, date: patch.createdAt, chips: [...patchChips(patch), failed.includes(patch.id) ? renderStateChip("hidden", "⚠", i18n.devStepConflict) : null] })
  ),
  div({ class: "tribe-card-body" },
    div({ class: "shop-title-row" },
      h2({ class: "tribe-card-title" }, a({ href: patchHref(patch.id) }, safeText(patch.title)))
    )
  )
)

const renderPatchTarget = (target) => (target
  ? div({ class: "dev-patch-target" },
      span({ class: "card-label" }, i18n.pmToLabel),
      placeLink(target.href, target.kind, safeText(target.title), target.id)
    )
  : null)

const renderPatchForm = (draft, target, replaces, edit) => div({ class: "div-center dev-patch-form" },
  form({ action: "/dev/community/create", method: "POST", enctype: "multipart/form-data" },
    replaces ? input({ type: "hidden", name: "replaces", value: replaces }) : null,
    target ? input({ type: "hidden", name: "kind", value: target.kind }) : null,
    target ? input({ type: "hidden", name: "ref", value: target.id }) : null,
    renderPatchTarget(target),
    span(i18n.devPatchFileLabel),
    br(),
    input({ type: "file", name: "patch", accept: ".patch,.diff,.txt", required: true }),
    br(),
    br(),
    span(i18n.devPatchTitleLabel),
    br(),
    input({ type: "text", name: "title", maxlength: "100", required: true, value: safeText(draft && draft.title) }),
    br(),
    span(i18n.devPatchDescriptionLabel),
    br(),
    textarea({ name: "description", rows: "4" }, safeText(draft && draft.description)),
    br(),
    !replaces && edit ? [span(i18n.devBranchLabel), br(), renderBranchField(edit), br(), br()] : null,
    button({ type: "submit" }, i18n.devPatchUpload)
  )
)

const HIDDEN_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\u2028\u2029\uFEFF\r]/g
const showHidden = (text) => {
  const value = safeText(text)
  const parts = []
  let at = 0
  for (const m of value.matchAll(HIDDEN_RE)) {
    if (m.index > at) parts.push(value.slice(at, m.index))
    parts.push(span({ class: "dev-ctl" }, `U+${m[0].codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`))
    at = m.index + m[0].length
  }
  if (at < value.length) parts.push(value.slice(at))
  return parts.length ? parts : [""]
}

const renderPatchLines = (hunk) => {
  let before = hunk.oldStart
  let after = hunk.newStart
  return [
    tr({ class: "dev-code-row dev-patch-hunk" },
      td({ class: "dev-code-num" }, ""),
      td({ class: "dev-code-line" }, pre(code(safeText(hunk.header))))
    ),
    ...hunk.lines.filter(l => l[0] !== "\\").map(l => {
      const kind = l[0] === "+" ? "add" : l[0] === "-" ? "del" : "ctx"
      const num = kind === "del" ? before : after
      if (kind !== "add") before++
      if (kind !== "del") after++
      return tr({ class: `dev-code-row dev-patch-${kind}` },
        td({ class: "dev-code-num" }, String(num)),
        td({ class: "dev-code-line" }, pre(code(...showHidden(l))))
      )
    })
  ]
}

const renderPatchFile = (file) => details({ class: "dev-patch-file", open: true },
  summary({ class: "dev-patch-file-head" },
    span({ class: "dev-patch-file-name" }, safeText(file.path)),
    span({ class: "dev-patch-count dev-patch-count-add" }, `+${fmtCount(file.added)}`),
    span({ class: "dev-patch-count dev-patch-count-del" }, `−${fmtCount(file.removed)}`)
  ),
  file.hunks.length
    ? div({ class: "dev-code" }, table({ class: "dev-code-table" }, tbody(file.hunks.map(renderPatchLines))))
    : null
)

const patchFileHref = (file, where) => {
  const line = file.hunks.length ? file.hunks[0].newStart : 1
  return `${fileHref(file.path, Math.max(1, line - 20), where)}#L${line}`
}

exports.devCommunityView = async (patches, filter, params = {}) => {
  const all = Array.isArray(patches) ? patches : []
  const mine = all.filter(x => x.author === params.viewer)
  const current = (filter === "create" && params.edit) || filter === "mine" ? filter : "all"
  const shown = current === "mine" ? mine : all
  return template(
    i18n.devTitle || "Developer",
    section(
      div({ class: "tags-header module-header-line" },
        h2(i18n.devTitle),
        p(i18n.devDescription)
      ),
      renderTabs("community"),
      div({ class: "filters" },
        form({ method: "GET", action: "/dev/community" },
          all.length ? button({ type: "submit", name: "filter", value: "all", class: current === "all" ? "filter-btn active" : "filter-btn" }, String(i18n.all).toUpperCase()) : null,
          mine.length ? button({ type: "submit", name: "filter", value: "mine", class: current === "mine" ? "filter-btn active" : "filter-btn" }, String(i18n.mine).toUpperCase()) : null,
          params.edit ? button({ type: "submit", name: "filter", value: "create", class: "create-button" }, i18n.devPatchUpload) : null
        )
      )
    ),
    section(
      current === "create"
        ? renderPatchForm(params.draft, params.target, params.replaces, params.edit)
        : shown.length
          ? div({ class: "jobs-grid" }, paged(shown).map(x => renderPatchCard(x, params.viewer)))
          : div({ class: "no-content-box" }, p(i18n.devNoPatches))
    )
  )
}

const patchPrefill = (patch) => new URLSearchParams({
  filter: "create",
  title: safeText(patch.title).slice(0, 100),
  description: `${i18n.devPatchContext}: ${patchHref(patch.id)}`
}).toString()

exports.renderPatchUploadButton = (kind, id) => !canChange() ? null : form({ method: "GET", action: "/dev/community" },
  input({ type: "hidden", name: "filter", value: "create" }),
  input({ type: "hidden", name: "kind", value: kind }),
  input({ type: "hidden", name: "ref", value: id }),
  button({ type: "submit", class: "filter-btn" }, i18n.devPatchUpload)
)

exports.renderEditForButton = (kind, id) => !canChange() ? null : form({ method: "GET", action: "/dev/files" },
  input({ type: "hidden", name: "kind", value: kind }),
  input({ type: "hidden", name: "ref", value: id }),
  button({ type: "submit", class: "filter-btn" }, i18n.devEditInBranch)
)

exports.branchName = (branch) => branchName(branch)

exports.renderPatchesFor = (patches) => (Array.isArray(patches) && patches.length
  ? div({ class: "job-section" },
      h2({ class: "job-section-title" }, i18n.devPatches),
      ul({ class: "dev-patch-list" },
        patches.map(x => li({ class: "dev-patch-entry" },
          a({ href: patchHref(x.id), class: "dev-patch-entry-title" }, safeText(x.title)),
          renderCardByline({ author: x.author, date: x.createdAt, chips: patchChips(x) })
        ))
      )
    )
  : null)

exports.devPatchView = async (patch, viewer) => {
  const files = patch.diff ? patch.diff.files : []
  const whole = patch.kind === "file"
  const branch = { base: patch.base, author: patch.author, name: patch.branch }
  return template(
    patch.title,
    section(
      ...renderHeader("community"),
      div({ class: "card-header activity-card-header card-top" },
        renderCardByline({ author: patch.author, date: patch.createdAt, chips: patchChips(patch) })
      ),
      div({ class: "dev-file-head" }, h2({ class: "dev-patch-title" }, safeText(patch.title))),
      p({ class: "dev-hint" }, `${i18n.devBranchLabel}: `, a({ href: branchHref(branch) }, branchName(branch))),
      renderPatchTarget(patch.target),
      patch.description ? p({ class: "tribe-side-description" }, ...renderStyledText(patch.description)) : null,
      div({ class: "dev-actions" },
        patch.diff && !patch.diff.stale && (!whole || patch.diff.patch)
          ? a({ href: `/dev/community/patch/${encodeURIComponent(patch.id)}`, class: "tribe-action-btn" }, String(i18n.devPatchDownload).toUpperCase())
          : null,
        whole && patch.diff && patch.diff.text != null
          ? a({ href: `/dev/community/file/${encodeURIComponent(patch.id)}`, class: "tribe-action-btn" }, String(i18n.devFileDownload).toUpperCase())
          : null,
        a({ href: `/reports?${patchPrefill(patch)}`, class: "tribe-action-btn" }, String(i18n.reportsCreateButton).toUpperCase()),
        a({ href: `/tasks?${patchPrefill(patch)}`, class: "tribe-action-btn" }, String(i18n.devCreateTask).toUpperCase()),
        patch.author === viewer && !patch.deleted && canChange()
          ? a({ href: whole ? `${fileHref(patch.path, null, branch)}&edit=1` : `/dev/community?filter=create&replaces=${encodeURIComponent(patch.id)}`, class: "tribe-action-btn" }, String(i18n.devPatchNewVersion).toUpperCase())
          : null,
        patch.author === viewer && canChange()
          ? form({ method: "POST", action: `/dev/community/delete/${encodeURIComponent(patch.id)}` },
              button({ type: "submit", class: "tribe-action-btn danger-btn" }, String(i18n.delete).toUpperCase()))
          : null
      ),
      patch.diff && patch.diff.stale
        ? p({ class: "dev-hint" }, i18n.devFileStale)
        : patch.diff
        ? [
            table({ class: "dev-table dev-patch-files" },
              tbody(files.map(f => tr(
                td(f.local ? a({ href: patchFileHref(f, whole ? branch : null) }, safeText(f.path)) : safeText(f.path)),
                td({ class: "dev-patch-count dev-patch-count-add" }, `+${fmtCount(f.added)}`),
                td({ class: "dev-patch-count dev-patch-count-del" }, `−${fmtCount(f.removed)}`)
              )))
            ),
            renderChanges(files)
          ]
        : p({ class: "dev-hint" }, i18n.contentNotAvailableYet)
    )
  )
}


const RULES = ["devRuleTrunk", "devRuleBranch", "devRuleCode", "devRuleFile", "devRulePatch", "devRuleVerified", "devRuleVerify", "devRuleApply"]

const fillText = (text, values) => safeText(text).replace(/\{(\w+)\}/g, (_, key) => safeText(values[key]))

const branchChips = (branch, needed) => [
  renderCountChip("⑂", i18n.devBranchSteps, branch.steps.length),
  renderCountChip("+", null, branch.added, "vote-up"),
  renderCountChip("−", null, branch.removed, "vote-down"),
  branch.included
    ? renderStateChip("whole", null, i18n.devBranchIncluded)
    : branch.verified
      ? renderStateChip("mutuals", "✓", i18n.devBranchVerified)
      : renderStateChip("hidden", null, `${i18n.devBranchProposed} ${branch.counted}/${needed}`)
]

const renderAvailable = (tree) => {
  const info = (() => { try { return require("../backend/updater").readUpdateInfo() } catch (_) { return null } })()
  if (!info || !info.version || info.version === tree.current) return null
  return div({ class: "dev-trunk-node" },
    div({ class: "dev-trunk-label" },
      span({ class: "dev-trunk-name" }, `${safeText(info.version)}-${tree.main}`),
      span({ class: "dev-trunk-note" }, i18n.updateAvailableLabel),
      a({ href: "/settings#update", class: "filter-btn" }, i18n.updateBannerAction)
    )
  )
}

exports.devBranchTreeView = async (tree) => template(
  i18n.devTitle,
  section(...renderHeader("branches")),
  section(
    div({ class: "dev-trunk" },
      renderAvailable(tree),
      tree.versions.map(node => div({ class: node.version === tree.current && !tree.applied ? "dev-trunk-node dev-trunk-here" : "dev-trunk-node" },
        div({ class: "dev-trunk-label" },
          node.version === tree.current
            ? a({ href: "/dev/files", class: "dev-trunk-name" }, `${safeText(node.version)}-${tree.main}`)
            : span({ class: "dev-trunk-name" }, `${safeText(node.version)}-${tree.main}`),
          node.version === tree.current && !tree.applied ? span({ class: "dev-trunk-note" }, i18n.devTreeHere) : null,
          node.version === tree.current && tree.applied
            ? form({ method: "POST", action: "/dev/revert", class: "dev-trunk-back" },
                button({ type: "submit", class: "filter-btn" }, fillText(i18n.devRevert, { main: tree.main })))
            : null
        ),
        node.branches.length
          ? ul({ class: "dev-branch-list" }, node.branches.map(branch => li({ class: "dev-branch-item" },
              a({ href: branchHref(branch), class: "dev-branch-name" }, branchName(branch)),
              a({ class: "dev-branch-by", href: `/author/${encodeURIComponent(branch.author)}` }, `@${branchOwner(branch.author)}`),
              span({ class: "dev-branch-chips" }, branchChips(branch, tree.needed)),
              branch.applied ? span({ class: "dev-trunk-note" }, i18n.devTreeHere) : null
            )))
          : p({ class: "dev-trunk-empty" }, i18n.devTreeEmpty)
      ))
    )
  )
)

const renderBranchActions = (branch, viewer) => {
  const actions = [
    branch.applied
      ? form({ method: "POST", action: "/dev/revert" },
          button({ type: "submit", class: "tribe-action-btn" }, fillText(i18n.devRevert, { main: branch.main }).toUpperCase()))
      : canApply(branch, viewer) && canChange()
        ? form({ method: "POST", action: branchHref(branch, "/apply") },
            input({ type: "hidden", name: "state", value: branch.state }),
            button({ type: "submit", class: "tribe-action-btn" }, String(i18n.devApply).toUpperCase()))
        : null,
    branch.author === viewer && canChange()
      ? form({ method: "POST", action: branchHref(branch, "/delete") },
          button({ type: "submit", class: "tribe-action-btn danger-btn" }, String(i18n.devBranchDelete).toUpperCase()))
      : null
  ].filter(Boolean)
  return actions.length ? div({ class: "dev-actions" }, actions) : null
}

const CHANGE_MAX_LINES = 1500
const CHANGES_PAGE_LINES = 3000
const renderChanges = (files) => {
  let shown = 0
  return files.map(file => {
    const size = file.hunks.reduce((n, h) => n + h.lines.length, 0)
    const fits = !file.big && size <= CHANGE_MAX_LINES && shown + size <= CHANGES_PAGE_LINES
    if (fits) shown += size
    return [
      renderPatchFile(fits ? file : { ...file, hunks: [] }),
      file.eol ? p({ class: "dev-hint" }, i18n.devEolChanged) : null,
      fits ? null : p({ class: "dev-hint" }, i18n.devChangesTooLong)
    ]
  })
}

const canApply = (branch, viewer) => !branch.busy && !branch.included && !!branch.changes && (branch.verified || branch.author === viewer)

exports.devRestartView = (branch) => template(
  i18n.devTitle,
  section(
    div({ class: "tags-header module-header-line" },
      h2(i18n.devTitle),
      p(i18n.devDescription)
    ),
    div({ class: "indexing-progress-block" },
      p({ class: "indexing-message" }, fillText(i18n.devRestarting, { code: branch ? branchName(branch) : runningCode() })),
      progress({ max: "100", class: "indexing-progress" })
    )
  )
).replace('</head>', '<meta http-equiv="refresh" content="8;url=/dev/tree"></head>')

exports.devBranchView = async (branch, viewer, comments) => template(
  branchName(branch),
  section(
    ...renderHeader("changes", branch),
    div({ class: "card-header activity-card-header card-top" },
      renderCardByline({ author: branch.author, date: branch.updatedAt, chips: branchChips(branch, branch.needed) })
    ),
    div({ class: "dev-file-head dev-branch-head" },
      h2({ class: "dev-patch-title" }, branchName(branch)),
      branch.changes && !branch.changes.some(file => file.big)
        ? a({ href: branchHref(branch, "/patch"), class: "tribe-action-btn" }, String(i18n.devPatchDownload).toUpperCase())
        : null,
      branch.verifications.some(v => v.verifier === viewer) && canChange()
        ? form({ method: "POST", action: branchHref(branch, "/unverify") },
            button({ type: "submit", class: "tribe-action-btn danger-btn" }, String(i18n.devVerifyWithdraw).toUpperCase()))
        : null
    ),
    p({ class: "dev-hint" }, fillText(i18n.devBranchBase, { version: `${branch.base}-${branch.main}` })),
    renderBranchActions(branch, viewer),
    branch.applied
      ? p({ class: "dev-hint" }, branch.outdated ? i18n.devAppliedOutdated : i18n.devApplied)
      : branch.busy ? p({ class: "dev-hint" }, fillText(i18n.devApplyBusy, { main: branch.main })) : null
  ),
  section(
    h2(i18n.devBranchSteps),
    div({ class: "jobs-grid" }, branch.steps.map(step => renderPatchCard(step, viewer, branch.code ? branch.code.failed : [])))
  ),
  branch.changes && branch.changes.length
    ? section(
        h2(i18n.devBranchChanges),
        renderChanges(branch.changes)
      )
    : null,
  branch.changes && branch.author !== viewer && !branch.verifications.some(v => v.verifier === viewer) && canChange()
    ? section(
        h2(i18n.devBranchVerify),
        form({ method: "POST", action: branchHref(branch, "/verify"), class: "dev-verify-form" },
          input({ type: "hidden", name: "state", value: branch.state }),
          textarea({ name: "note", rows: 3, maxlength: 500, placeholder: i18n.devBranchVerifyNote }),
          button({ type: "submit", class: "create-button" }, i18n.devBranchVerify)
        )
      )
    : null,
  section(
    h2(`${i18n.devBranchVerifications} (${branch.counted})`),
    branch.verifications.length
      ? div({ class: "dev-verify-list" }, branch.verifications.map(v => div({ class: v.verifier === viewer ? "dev-verify-item own-content" : v.counts ? "dev-verify-item" : "dev-verify-item dev-verify-off" },
          div({ class: "dev-verify-head" },
            span({ class: "dev-verify-mark" }, "✓"),
            renderCardByline({ author: v.verifier, date: v.createdAt })
          ),
          v.note ? p({ class: "dev-verify-note" }, safeText(v.note)) : null,
          v.counts ? null : p({ class: "dev-hint" }, i18n.devVerifyUncounted)
        )))
      : p({ class: "dev-hint" }, i18n.devBranchNoVerifications)
  ),
  section(renderCommentsSection({ action: branchHref(branch, "/comments"), comments, returnTo: branchHref(branch) }))
)

const devRules = (facts) => {
  const values = { ...facts, community: i18n.devFilterCommunity, edit: i18n.devEditInBranch, apply: i18n.devApply, revert: fillText(i18n.devRevert, facts), proposed: i18n.devBranchProposed, verified: i18n.devBranchVerified }
  return { href: "/dev/rules", sections: [{ title: i18n.devRulesTitle, texts: RULES.map(key => fillText(i18n[key], values)) }] }
}
exports.devRules = devRules

exports.devRulesView = async (facts) => {
  const [rules] = devRules(facts).sections
  return template(
    i18n.devTitle,
    section(...renderHeader("rules")),
    section(
      div({ class: "card" },
        h2(rules.title),
        div({ class: "rules-points" }, rules.texts.map((text, i) => div({ class: "rules-point" },
          span({ class: "rules-point-num" }, String(i + 1)),
          span({ class: "rules-point-text" }, text)
        )))
      )
    )
  )
}
