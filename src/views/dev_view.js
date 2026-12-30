const { form, button, div, h2, p, section, input, a, span, strong, ul, li, table, thead, tbody, tr, td, th, pre, code, select, option, details, summary, textarea, br } = require("../server/node_modules/hyperaxe")
const { template, i18n, renderSearchButton, renderCardByline, renderCountChip, renderStateChip, paged } = require("./main_views")
const { renderStyledText, placeLink } = require("../backend/renderStyledText")

const FILTERS = [
  { key: "community", href: "/dev/community", i18n: "devFilterCommunity", fallback: "COMMUNITY" },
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

const fileHref = (path, from) => `/dev/file?path=${encodeURIComponent(path)}${from ? `&from=${from}` : ""}`
const dirHref = (path) => (path ? `/dev/files?path=${encodeURIComponent(path)}` : "/dev/files")

const renderTabs = (active) => div({ class: "filters" },
  div({ class: "ui-toolbar ui-toolbar--filters dev-toolbar" },
    FILTERS.map(f => a({
      class: active === f.key ? "filter-btn active" : "filter-btn",
      href: f.href
    }, i18n[f.i18n] || f.fallback))
  )
)

const renderHeader = (active) => [
  div({ class: "tags-header module-header-line" },
    h2(i18n.devTitle || "Developer"),
    p(i18n.devDescription || "Explore and modify the source code running on this node.")
  ),
  renderTabs(active)
]

const groupLabel = (key) => {
  const f = FILTERS.find(x => x.key === key)
  return f ? (i18n[f.i18n] || f.fallback) : String(key || "")
}

const renderPathRow = (parents, currentIsFile, group) => (group
  ? div({ class: "dev-breadcrumb" },
      a({ href: dirHref("") }, i18n.devRoot || "root"),
      span({ class: "dev-breadcrumb-sep" }, " / "),
      span({ class: "dev-breadcrumb-current" }, groupLabel(group)))
  : renderBreadcrumb(parents, currentIsFile))

const renderStats = (stats) => {
  const bit = (labelKey, fallback, value) =>
    span(`${i18n[labelKey] || fallback}: `, strong(String(value)))
  return div({ class: "module-stats-line" },
    bit("devVersion", "Version", stats.version || "-"),
    bit("devNodeVersion", "Node", stats.node || "-"),
    bit("devStatsFiles", "Files", fmtCount(stats.files)),
    bit("devStatsLines", "Lines", fmtCount(stats.lines)),
    bit("devStatsModules", "Modules", fmtCount(stats.modules)),
    bit("devStatsLanguages", "Languages", fmtCount(stats.languages)),
    bit("devStatsTests", "Tests", fmtCount(stats.testMods))
  )
}

const renderBreadcrumb = (parents, currentIsFile) => div({ class: "dev-breadcrumb" },
  a({ href: dirHref("") }, i18n.devRoot || "root"),
  (parents || []).map((seg, idx) => [
    span({ class: "dev-breadcrumb-sep" }, " / "),
    (currentIsFile && idx === parents.length - 1)
      ? span({ class: "dev-breadcrumb-current" }, safeText(seg.name))
      : a({ href: dirHref(seg.path) }, safeText(seg.name))
  ])
)

const renderSearchForm = (query, ext, stats = null) => div({ class: "dev-search activity-filter-chips activity-toolbar-row" },
  stats ? renderStats(stats) : null,
  form({ method: "GET", action: "/dev/search", class: "filter-box" },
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

const renderDesktop = (tree) => {
  const dirs = (tree && tree.dirs) || []
  const files = (tree && tree.files) || []
  const parents = (tree && tree.parents) || []
  const items = []
  if (tree.path) {
    const up = parents.length > 1 ? parents[parents.length - 2].path : ""
    items.push(a({ class: "dev-icon dev-icon-up", href: dirHref(up) },
      span({ class: "dev-icon-glyph" }, ICONS.parent),
      span({ class: "dev-icon-name" }, ".."),
      span({ class: "dev-icon-meta" }, i18n.devParentFolder || "Parent folder")
    ))
  }
  for (const d of dirs) {
    items.push(a({ class: "dev-icon", href: dirHref(d.path) },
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
      ? a({ class: "dev-icon", href: fileHref(f.path) }, glyph, name, meta)
      : div({ class: "dev-icon dev-icon-off" }, glyph, name, meta))
  }
  if (!items.length) return p({ class: "dev-hint" }, i18n.devEmptyFolder || "This folder is empty.")
  return div({ class: "dev-desktop" }, ...items)
}

const renderPager = (file) => div({ class: "dev-pager" },
  file.hasPrev
    ? a({ class: "filter-btn", href: fileHref(file.path, Math.max(1, file.from - file.pageLines)) }, i18n.devPrevPage || "Previous lines")
    : null,
  file.hasNext
    ? a({ class: "filter-btn", href: fileHref(file.path, file.to + 1) }, i18n.devNextPage || "Next lines")
    : null
)

exports.devTreeView = async (tree, stats, active) => {
  return template(
    i18n.devTitle || "Developer",
    section(
      ...renderHeader(active || (tree.group ? tree.group : "tree")),
      renderSearchForm("", "", stats),
      renderPathRow(tree.parents, false, tree.group),
      renderDesktop(tree)
    )
  )
}

exports.devFileView = async (file) => {
  const reportTitle = `${file.path}:${file.from}`
  const reportDescription = `${i18n.devReportContext || "Found while reading the Oasis source code"}: /${file.path} (${i18n.devLine || "line"} ${file.from})`
  const taskTitle = `${i18n.devTaskPrefix || "Review"} ${file.path}`
  return template(
    i18n.devTitle || "Developer",
    section(
      ...renderHeader("tree"),
      renderPathRow(file.parents, true, null),
      div({ class: "dev-file-head" },
        span({ class: "dev-icon-glyph dev-file-glyph" }, iconFor({ ext: `.${String(file.name).split('.').pop()}`, viewable: true })),
        h2({ class: "dev-file-name" }, safeText(file.name))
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
          button({ type: "submit", class: "filter-btn" }, i18n.devRaw || "RAW")
        )
      ),
      div({ class: "dev-code" },
        table({ class: "dev-code-table" },
          tbody(
            file.lines.map(l => tr({ id: `L${l.n}`, class: "dev-code-row" },
              td({ class: "dev-code-num" }, a({ href: `${fileHref(file.path, file.from)}#L${l.n}` }, String(l.n))),
              td({ class: "dev-code-line" }, pre(code(safeText(l.text))))
            ))
          )
        )
      ),
      renderPager(file)
    )
  )
}

exports.devSearchView = async (result, ext) => {
  const results = (result && result.results) || []
  return template(
    i18n.devTitle || "Developer",
    section(
      ...renderHeader("search"),
      renderSearchForm(result.query, ext),
      result.query
        ? p({ class: "dev-hint" }, `${fmtCount(results.length)}${result.truncated ? "+" : ""} ${i18n.devMatches || "matches"} · ${fmtCount(result.scanned)} ${i18n.devFilesScanned || "files scanned"}`)
        : null,
      results.length
        ? ul({ class: "dev-list dev-results" },
            results.map(r => li({ class: "dev-entry" },
              div({ class: "dev-result-head" },
                span({ class: "dev-icon-glyph dev-result-glyph" }, ICONS[`.${r.path.split('.').pop()}`] || "📄"),
                a({ href: `${fileHref(r.path, Math.max(1, r.line - 20))}#L${r.line}` }, `${safeText(r.path)}:${r.line}`)
              ),
              div({ class: "dev-result-text" }, pre(code(safeText(r.text))))
            ))
          )
        : (result.query ? p({ class: "dev-hint" }, i18n.devNoResults || "No matches, yet.") : null)
    )
  )
}

exports.devMapView = async (modules) => {
  return template(
    i18n.devTitle || "Developer",
    section(
      ...renderHeader("map"),
      div({ class: "dev-listing" },
        table({ class: "dev-table stack-table" },
          thead(tr(
            th(i18n.devColModule || "Module"),
            th(i18n.devColState || "State"),
            th(i18n.devColModel || "Model"),
            th(i18n.devColView || "View"),
            th(i18n.devColRoutes || "Routes"),
            th(i18n.devColTests || "Tests")
          )),
          tbody(
            (modules || []).map(m => tr(
              td({ "data-label": i18n.devColModule || "Module" }, safeText(m.name)),
              td({ "data-label": i18n.devColState || "State" }, m.enabled ? (i18n.devOn || "on") : (i18n.devOff || "off")),
              td({ "data-label": i18n.devColModel || "Model" }, m.model ? a({ href: fileHref(m.model) }, safeText(m.model)) : span({ class: "dev-hint" }, "-")),
              td({ "data-label": i18n.devColView || "View" }, m.view ? a({ href: fileHref(m.view) }, safeText(m.view)) : span({ class: "dev-hint" }, "-")),
              td({ "data-label": i18n.devColRoutes || "Routes" }, String(m.routes || 0)),
              td({ "data-label": i18n.devColTests || "Tests" }, m.tests ? a({ href: dirHref(m.tests) }, safeText(m.tests)) : span({ class: "dev-hint" }, "-"))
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
  renderCountChip("📄", i18n.devStatsFiles, patch.files),
  renderCountChip("+", null, patch.added, "vote-up"),
  renderCountChip("−", null, patch.removed, "vote-down")
]

const renderPatchCard = (patch, viewer) => div({ class: patch.author === viewer ? "tribe-card own-content" : "tribe-card" },
  div({ class: "card-header activity-card-header card-top" },
    renderCardByline({ author: patch.author, date: patch.createdAt, chips: patchChips(patch) })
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

const renderPatchForm = (draft, target) => div({ class: "div-center dev-patch-form" },
  form({ action: "/dev/community/create", method: "POST", enctype: "multipart/form-data" },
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
    button({ type: "submit" }, i18n.devPatchUpload)
  )
)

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
        td({ class: "dev-code-line" }, pre(code(safeText(l))))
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

const patchFileHref = (file) => {
  const line = file.hunks.length ? file.hunks[0].newStart : 1
  return `${fileHref(file.path, Math.max(1, line - 20))}#L${line}`
}

exports.devCommunityView = async (patches, filter, params = {}) => {
  const all = Array.isArray(patches) ? patches : []
  const mine = all.filter(x => x.author === params.viewer)
  const current = filter === "create" || filter === "mine" ? filter : "all"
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
          button({ type: "submit", name: "filter", value: "create", class: "create-button" }, i18n.devPatchUpload)
        )
      )
    ),
    section(
      current === "create"
        ? renderPatchForm(params.draft, params.target)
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

exports.renderPatchUploadButton = (kind, id) => form({ method: "GET", action: "/dev/community" },
  input({ type: "hidden", name: "filter", value: "create" }),
  input({ type: "hidden", name: "kind", value: kind }),
  input({ type: "hidden", name: "ref", value: id }),
  button({ type: "submit", class: "filter-btn" }, i18n.devPatchUpload)
)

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
  return template(
    patch.title,
    section(
      ...renderHeader("community"),
      div({ class: "card-header activity-card-header card-top" },
        renderCardByline({ author: patch.author, date: patch.createdAt, chips: patchChips(patch) })
      ),
      div({ class: "dev-file-head" }, h2({ class: "dev-patch-title" }, safeText(patch.title))),
      renderPatchTarget(patch.target),
      patch.description ? p({ class: "tribe-side-description" }, ...renderStyledText(patch.description)) : null,
      div({ class: "dev-actions" },
        patch.diff
          ? a({ href: `/dev/community/patch/${encodeURIComponent(patch.id)}`, class: "tribe-action-btn" }, String(i18n.fileDownload).toUpperCase())
          : null,
        a({ href: `/reports?${patchPrefill(patch)}`, class: "tribe-action-btn" }, String(i18n.reportsCreateButton).toUpperCase()),
        a({ href: `/tasks?${patchPrefill(patch)}`, class: "tribe-action-btn" }, String(i18n.devCreateTask).toUpperCase()),
        patch.author === viewer
          ? form({ method: "POST", action: `/dev/community/delete/${encodeURIComponent(patch.id)}` },
              button({ type: "submit", class: "tribe-action-btn danger-btn" }, String(i18n.delete).toUpperCase()))
          : null
      ),
      patch.diff
        ? [
            table({ class: "dev-table dev-patch-files" },
              tbody(files.map(f => tr(
                td(f.local ? a({ href: patchFileHref(f) }, safeText(f.path)) : safeText(f.path)),
                td({ class: "dev-patch-count dev-patch-count-add" }, `+${fmtCount(f.added)}`),
                td({ class: "dev-patch-count dev-patch-count-del" }, `−${fmtCount(f.removed)}`)
              )))
            ),
            files.map(renderPatchFile)
          ]
        : p({ class: "dev-hint" }, i18n.contentNotAvailableYet)
    )
  )
}
