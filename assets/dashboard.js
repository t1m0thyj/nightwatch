"use strict";
const $ = (id) => document.getElementById(id);
const icons = {
  github:
    '<path d="M9 20c-5 1-5-2-7-2m14 5v-4c0-1-.2-1.8-.9-2.4 3.2-.4 6.4-1.6 6.4-7A5.4 5.4 0 0 0 20 5.8a5 5 0 0 0-.2-3.8s-1.2-.4-4 1.5a13 13 0 0 0-7.4 0C5.6 1.6 4.4 2 4.4 2a5 5 0 0 0-.2 3.8 5.4 5.4 0 0 0-1.5 3.8c0 5.4 3.2 6.6 6.4 7-.6.5-.9 1.3-.9 2.4v4"/>',
  ascending: '<path d="M12 20V4m-6 6 6-6 6 6"/>',
  descending: '<path d="M12 4v16m-6-6 6 6 6-6"/>',
  sortable: '<path d="m8 9 4-4 4 4m-8 6 4 4 4-4"/>',
  filter: '<path d="M3 5h18l-7 8v6l-4 2v-8Z"/>',
  external:
    '<path d="M14 4h6v6m0-6L10 14m0-9H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-5"/>',
  moon: '<path d="M20.5 14A9 9 0 0 1 10 3a9 9 0 1 0 10.5 11Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4m0-14.2-1.4 1.4M6.3 17.7l-1.4 1.4"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 4 4"/>',
  alert:
    '<path d="m10.3 4-8 14a1.7 1.7 0 0 0 1.5 2.5h16.4a1.7 1.7 0 0 0 1.5-2.5l-8-14a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4m0 3h.01"/>',
  workflow:
    '<rect x="3" y="3" width="6" height="6" rx="1.2"/><rect x="15" y="15" width="6" height="6" rx="1.2"/><path d="M6 9v5a4 4 0 0 0 4 4h5"/>',
  repo: '<path d="M5 4a2 2 0 0 1 2-2h12v19H7a2 2 0 0 1-2-2V4Zm0 14a2 2 0 0 1 2-2h12M9 6h6"/>',
  pulse: '<path d="M2 13h5l3-8 4 15 3-10 2 3h3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  trash: '<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15m-9 4v7m4-7v7"/>',
};
function icon(name) {
  return (
    '<svg class="icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">' +
    icons[name] +
    "</svg>"
  );
}
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => (el.innerHTML = icon(el.dataset.icon)));
function esc(val) {
  return String(val ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
}
function href(url) {
  try {
    const value = new URL(url);
    if (value.protocol === "https:" && value.hostname === "github.com")
      return esc(value.href);
  } catch {}
  return "#";
}
function external(url, title, cls = "") {
  return (
    '<a class="' +
    cls +
    '" href="' +
    href(url) +
    '" target="_blank" rel="noopener">' +
    title +
    "</a>"
  );
}
const failed = new Set([
  "failure",
  "timed_out",
  "startup_failure",
  "action_required",
  "stale",
]);
const labels = {
  failure: "Failed",
  success: "Passed",
  startup_failure: "Startup failure",
  timed_out: "Timed out",
  action_required: "Action required",
  stale: "Stale",
  disabled_inactivity: "Disabled for inactivity",
  none: "No tracked runs",
  in_progress: "In progress",
  schedule: "Scheduled",
  workflow_dispatch: "Manual",
  workflow_run: "Workflow run",
  pull_request_target: "PR activity",
};
const label = (v) =>
  labels[v] || (v.charAt(0).toUpperCase() + v.slice(1)).replaceAll("_", " ");
const format = (n) => n.toLocaleString();
const dayMs = 86400000;
const date = (at, options = {}) =>
  new Date(at).toLocaleString(undefined, options);
const absTime = (at) =>
  date(at, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
function ago(at) {
  const mins = Math.floor((Date.now() - Date.parse(at)) / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return mins + "m ago";
  if (mins < 1440) return Math.floor(mins / 60) + "h ago";
  if (mins < 1440 * 7) return Math.floor(mins / 1440) + "d ago";
  return date(at, { month: "short", day: "numeric", year: "numeric" });
}
function when(at) {
  return at
    ? '<time class="time" datetime="' +
        esc(at) +
        '" title="' +
        esc(absTime(at)) +
        '">' +
        esc(ago(at)) +
        "</time>"
    : "—";
}
const inactiveSchedule = (workflow) => workflow.state === "disabled_inactivity";
const needsAttention = (workflow) =>
  inactiveSchedule(workflow) || failed.has((workflow.decisive || workflow.latest)?.result);
const workflowStatus = (workflow) =>
  inactiveSchedule(workflow) ? workflow.state : (workflow.outcome?.result || "none");
function workflowLink(flow) {
  return inactiveSchedule(flow)
    ? "https://github.com/" + flow.repo.name + "/actions/workflows/" + encodeURIComponent(flow.path.split("/").pop())
    : flow.url;
}
const runKind = (run) =>
  run.result === "success" ? "passed" : failed.has(run.result) ? "failed" : "other";
// Failures since the last success. Runs are newest first; `open` means no success in the window.
function failingStreak(flow) {
  const last = flow.decisive;
  if (inactiveSchedule(flow) || !failed.has(last?.result)) return null;
  const runs = flow.runs.some((r) => r.id === last.id) ? flow.runs : [...flow.runs, last];
  let count = 0,
    since = null;
  for (const run of runs) {
    if (run.result === "success") return { count, since, open: false };
    if (failed.has(run.result)) {
      count++;
      since = run.at;
    }
  }
  return { count, since, open: true };
}
function streakText(flow) {
  const streak = failingStreak(flow);
  if (!streak) return "";
  return streak.open
    ? format(streak.count) + "+ failed runs · over 30 days"
    : format(streak.count) + " failed run" + (streak.count === 1 ? "" : "s") + " since " +
      date(streak.since, { month: "short", day: "numeric" });
}
function streakNote(flow) {
  const text = streakText(flow);
  return text ? '<span class="streak">' + esc(text) + "</span>" : "";
}
// The last few tracked runs, oldest to newest.
function runStrip(flow, limit = 10) {
  const recent = flow.runs.slice(0, limit).reverse();
  if (!recent.length) return "";
  const count = (kind) => recent.filter((r) => runKind(r) === kind).length;
  const summary =
    "Last " + recent.length + " run" + (recent.length === 1 ? "" : "s") + ": " +
    count("passed") + " passed, " + count("failed") + " failed, " + count("other") + " other";
  return (
    '<span class="run-strip" role="img" aria-label="' + esc(summary) + '">' +
    recent
      .map((r) => '<i class="' + runKind(r) + '" title="' + esc(label(r.result) + " · " + absTime(r.at)) + '"></i>')
      .join("") +
    "</span>"
  );
}
// `note` shows as a hover tooltip and is read after the label by screen readers.
function pill(result, note = "") {
  return (
    '<span class="pill ' +
    (result === "disabled_inactivity" ? "amber" : failed.has(result) ? "red" : result === "success" ? "green" : "neutral") +
    '"' +
    (note ? ' title="' + esc(note) + '"' : "") +
    ">" +
    esc(label(result)) +
    (note ? '<span class="sr-only">, ' + esc(note) + "</span>" : "") +
    "</span>"
  );
}
let snapshot,
  repos = [],
  flows = [],
  runs = [],
  failures = [],
  attention = [];
let tab = "attention",
  page = 1,
  repoFilter = "";
const themeToggle = $("theme-toggle");
const themeKey = "nightwatch.theme";
function savedTheme() {
  try {
    return localStorage.getItem(themeKey);
  } catch {
    return null;
  }
}
function showTheme(theme) {
  const next = theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = theme;
  themeToggle.innerHTML = icon(next === "dark" ? "moon" : "sun");
  themeToggle.title = "Switch to " + next + " theme";
  themeToggle.setAttribute("aria-label", themeToggle.title);
}
showTheme(document.documentElement.dataset.theme);
themeToggle.addEventListener("click", () => {
  const theme =
    document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  try {
    localStorage.setItem(themeKey, theme);
  } catch {
    // The selection still applies for this session.
  }
  showTheme(theme);
});
// Follow the system setting until the user selects a theme.
matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
  if (!savedTheme()) showTheme(e.matches ? "dark" : "light");
});
// Link the refresh badge to the workflow that publishes the site, when deployed by one.
const refreshWorkflow =
  document.querySelector('meta[name="nightwatch-workflow"]')?.content || "";
if (href(refreshWorkflow) !== "#") {
  const link = $("refresh-link");
  link.href = refreshWorkflow;
  link.target = "_blank";
  link.rel = "noopener";
  link.title = "Open the refresh workflow on GitHub";
}
const pageSize = $("page-size");
const pageSizeKey = "nightwatch.rowsPerPage";
try {
  const saved = localStorage.getItem(pageSizeKey);
  if (Array.from(pageSize.options).some(option => option.value === saved)) {
    pageSize.value = saved;
  }
} catch {
  // In browsers with storage disabled, use the current tab's selection.
}
pageSize.addEventListener("change", () => {
  page = 1;
  try {
    localStorage.setItem(pageSizeKey, pageSize.value);
  } catch {
    // The selection still applies for this session.
  }
  renderList();
});
const tabs = [
  ["attention", "Needs attention"],
  ["all", "All workflows"],
  ["history", "Failed runs"],
];
const pages = {
  overview: ["Workflow overview", "Nightly and background GitHub Actions across team repositories"],
  "stale-branches": ["Stale branches", "Review inactive branches across monitored repositories"],
  repositories: ["Repositories", "Select a repository to see its workflows or a stale branch count to review its branches."],
};
const pageName = () => Object.keys(pages).find((id) => location.hash === "#" + id) || "overview";
function prepare() {
  snapshot = window.WORKFLOW_SNAPSHOT;
  repos = (snapshot?.repos || []).filter((repo) => repo.private === false && !repo.archived);
  flows = repos.flatMap((repo) =>
    repo.workflows.map((w) => ({
      ...w,
      repo,
      outcome: w.decisive || w.latest,
    })),
  );
  runs = flows
    .flatMap((flow) =>
      flow.runs
        .filter((r) => r.at.slice(0, 10) >= snapshot.from)
        .map((run) => ({ flow, run })),
    )
    .sort((a, b) => b.run.at.localeCompare(a.run.at));
  failures = runs.filter((x) => failed.has(x.run.result));
  attention = flows.filter(needsAttention);
}
function renderSummary() {
  const disabled = attention.filter(inactiveSchedule).length;
  const decided = runs.filter(
    (x) => failed.has(x.run.result) || x.run.result === "success",
  );
  const rate = decided.length
    ? Math.round((1000 * (decided.length - failures.length)) / decided.length) /
        10 +
      "%"
    : "—";
  const cards = [
    [
      "alert",
      "red",
      "Needs attention",
      format(attention.length),
      format(attention.length - disabled) + " failing · " + format(disabled) + " disabled for inactivity",
    ],
    [
      "workflow",
      "green",
      "Tracked workflows",
      format(flows.length),
      "Nightly and background",
    ],
    [
      "repo",
      "blue",
      "Repositories",
      format(repos.length),
      snapshot?.inventorySource === "configured" ? "In the configured inventory" : "In the monitored team",
    ],
    [
      "pulse",
      "violet",
      "Pass rate",
      rate,
      "Passed of completed runs, 30 days",
    ],
  ];
  $("metrics").innerHTML = cards
    .map(
      ([i, c, l, v, n]) =>
        '<div class="metric"><div class="metric-head"><span class="metric-icon ' +
        c +
        '">' +
        icon(i) +
        "</span>" +
        l +
        '</div><div class="metric-value' +
        (i === "alert" && attention.length ? " alert" : "") +
        '">' +
        (snapshot ? v : "—") +
        '</div><div class="metric-note">' +
        n +
        "</div></div>",
    )
    .join("");
  renderChart();
}
function renderChart() {
  const count = Number($("period").value);
  const end = Date.parse(
    (snapshot?.updated || new Date().toISOString()).slice(0, 10) + "T00:00:00Z",
  );
  const days = Array.from({ length: count }, (_, i) => ({
    at: new Date(end - (count - i - 1) * dayMs).toISOString().slice(0, 10),
    passed: 0,
    failed: 0,
    other: 0,
  }));
  const byDate = new Map(days.map((d) => [d.at, d]));
  runs.forEach(({ run }) => {
    const d = byDate.get(run.at.slice(0, 10));
    if (d)
      d[
        run.result === "success"
          ? "passed"
          : failed.has(run.result)
            ? "failed"
            : "other"
      ]++;
  });
  const peak = Math.max(1, ...days.map((d) => d.passed + d.failed + d.other));
  const step = Math.max(1, 10 ** Math.floor(Math.log10(peak)) / 2);
  const top = Math.max(2, Math.ceil(peak / (2 * step)) * step * 2);
  const grid = [0, 0.5, 1]
    .map(
      (n) =>
        '<div class="gridline" style="bottom:' +
        n * 100 +
        '%"><span>' +
        format(n * top) +
        "</span></div>",
    )
    .join("");
  const dateLabel = (d) =>
    date(d + "T12:00:00Z", { month: "short", day: "numeric", timeZone: "UTC" });
  const bars = days
    .map((d) => {
      const total = d.passed + d.failed + d.other;
      const tip =
        dateLabel(d.at) +
        " UTC · " +
        d.passed +
        " passed, " +
        d.failed +
        " failed, " +
        d.other +
        " other";
      return (
        '<div class="bar-day" tabindex="0" role="img" aria-label="' +
        esc(tip) +
        '"><div class="bar-stack" style="height:' +
        (100 * total) / top +
        '%">' +
        ["passed", "other", "failed"]
          .map(
            (k) =>
              '<i class="' +
              k +
              '" style="height:' +
              (total ? (d[k] * 100) / total : 0) +
              '%"></i>',
          )
          .join("") +
        '</div><span class="chart-tip">' +
        esc(tip) +
        "</span></div>"
      );
    })
    .join("");
  const ticks = [
    0,
    Math.round((count - 1) / 3),
    Math.round(((count - 1) * 2) / 3),
    count - 1,
  ];
  $("chart").innerHTML =
    '<div class="plot">' +
    grid +
    bars +
    '</div><div class="chart-dates">' +
    ticks
      .map((i) => "<span>" + esc(dateLabel(days[i].at)) + "</span>")
      .join("") +
    "</div>";
}
function rowEvent(row) {
  if (row.status === "disabled_inactivity") return "schedule";
  return row.run?.event || row.flow.events[0] || "none";
}
function presentRow(row) {
  const {flow: f, run: r} = row;
  const event = rowEvent(row);
  const stale = f.repo.stale
    ? '<span class="row-note subtle warning">Refresh incomplete</span>'
    : "";
  return (
    '<tr><td><button class="table-name" data-detail="' +
    f.id +
    '">' +
    esc(f.name) +
    "</button>" +
    stale +
    "</td><td>" +
    external(
      "https://github.com/" + f.repo.name,
      esc(f.repo.name.split("/")[1]),
      "repourl",
    ) +
    '</td><td><div class="outcome">' +
    // History rows are single runs; the workflow's trend belongs to the status tabs.
    pill(row.status || r?.result || "none", row.status ? streakText(f) : "") +
    (row.status ? runStrip(f) : "") +
    "</div>" +
    '</td><td><span class="trigger">' +
    icon(event === "schedule" ? "clock" : "bolt") +
    esc(label(event)) +
    "</span></td><td>" +
    when(r?.at) +
    "</td><td>" +
    external(
      r?.url || workflowLink(f),
      '<span aria-label="Open ' +
        (r ? "run" : "workflow") +
        ' on GitHub">' +
        icon("external") +
        "</span>",
      "table-link",
    ) +
    "</td></tr>"
  );
}
const workflowColumns = {
  workflow: { title: "Workflow", read: (row) => row.flow.name },
  repository: {
    title: "Repository",
    search: "Search repositories",
    read: (row) => row.flow.repo.name.split("/")[1],
  },
  outcome: {
    title: "Outcome",
    read: (row) => label(row.status || row.run?.result || "none"),
  },
  trigger: {
    title: "Run trigger",
    read: (row) => label(rowEvent(row)),
  },
  started: { title: "Run started", kind: "date", read: (row) => row.run?.at },
};
const defaultBranchDays = 90;
function defaultBranchFilters(repo) {
  return {
    branch: branchFilter(new Set(repo ? [repo] : []), "", true),
    age_days: { days: defaultBranchDays },
    ahead: { nonzero: true },
  };
}

function branchFilter(values, query, unprotected) {
  return values.size || query || unprotected ? { values, query, unprotected } : null;
}

function matchesBranchName(b, filter) {
  if (filter.unprotected && b.protected) return false;
  if (filter.values.size && !filter.values.has(b.group.name)) return false;
  if (!filter.query) return true;
  return [b.group.name, b.branch, b.author, b.committer].some((s) =>
    s.toLowerCase().includes(filter.query.toLowerCase()));
}

const inventoryBranchFilters = defaultBranchFilters();
const inventoryColumns = {
  repository: { title: "Repository", search: "Search repositories", read: (repo) => repo.name },
  tracked: {
    title: "Tracked workflows",
    kind: "number",
    read: (repo) => (repo.checked ? repo.workflows.length : null),
  },
  failing: {
    title: "Needs attention",
    kind: "number",
    read: (repo) =>
      repo.checked
        ? repo.workflows.filter(needsAttention).length
        : null,
  },
  branches: {
    title: "Stale branches",
    kind: "number",
    read: (repo) => repo.branchScan?.branches.filter((b) => matchesColumns(tableViews.branches, b, inventoryBranchFilters)).length ?? null,
  },
  checked: {
    title: "Last workflow scan",
    kind: "date",
    read: (repo) => repo.checked,
  },
};
const tableViews = {
  branches: {
    columns: {
      branch: {
        title: "Branch / Repository", read: (b) => b.branch,
        search: "Search repositories",
        choices: () => repos.map((r) => r.name),
        matches: matchesBranchName,
      },
      author: {
        title: "Author / Committer", read: (b) => b.author + "\n" + b.committer,
        search: "Search authors and committers",
        choices: (rows) => rows.flatMap((b) => [b.author, b.committer]),
        matches: (b, f) => f.values.has(b.author) || f.values.has(b.committer),
      },
      last_commit: { title: "Last commit (UTC)", kind: "date", read: (b) => b.last_commit },
      age_days: {
        title: "Age (days)", kind: "number", read: (b) => b.age_days,
        matches: (b, f) => f.recent || b.age_days == null || b.age_days > f.days,
        describe: (f) => (f.recent ? "Stale after " : "Older than ") + f.days + (f.days === 1 ? " day" : " days"),
      },
      ahead: {
        title: "Ahead", kind: "number", read: (b) => b.ahead,
        matches: (b) => b.ahead !== 0,
        describe: () => "Exclude 0 ahead",
      },
      behind: { title: "Behind", kind: "number", read: (b) => b.behind },
    },
    filters: defaultBranchFilters(),
    sort: "age_days",
    direction: "descending",
    render: renderBranches,
  },
  results: {
    columns: workflowColumns,
    filters: {},
    sort: "started",
    direction: "descending",
    render: renderList,
  },
  inventory: {
    columns: inventoryColumns,
    filters: {},
    sort: null,
    direction: "ascending",
    render: inventory,
  },
};
const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

function matchesColumns(view, row, filters = view.filters) {
  return Object.entries(filters).every(([key, filter]) => {
    const column = view.columns[key];
    if (column.matches) return column.matches(row, filter);
    const value = column.read(row);
    if (filter.values) return filter.values.has(value);
    const timestamp = Date.parse(value);
    return timestamp >= filter.min && timestamp <= filter.max;
  });
}

function sortRows(view, rows) {
  if (!view.sort) return rows;
  const column = view.columns[view.sort];
  const sign = view.direction === "ascending" ? 1 : -1;
  return rows.sort((a, b) => {
    const left = column.read(a),
      right = column.read(b);
    if (left == null || right == null)
      return Number(left == null) - Number(right == null);
    if (column.kind === "date")
      return sign * (Date.parse(left) - Date.parse(right));
    if (column.kind === "number") return sign * (left - right);
    return sign * collator.compare(left, right);
  });
}

function updateTable(region, html) {
  const scrollLeft = region.querySelector(".table-wrap")?.scrollLeft || 0;
  region.innerHTML = html;
  region.querySelector(".table-wrap").scrollLeft = scrollLeft;
}

function tableHeader(view, { actionHeader = "", tableLabel = "", selectAll = "" } = {}) {
  const cells = Object.entries(view.columns).map(([key, column], index) => {
    const sort = view.sort === key ? view.direction : "";
    const active = Boolean(view.filters?.[key]);
    const filter = view.filters
      ? `<button class="column-funnel" data-column="${key}" data-active="${active}" aria-haspopup="dialog" aria-controls="column-filter" aria-expanded="false" aria-label="Filter ${column.title}${active ? ", filter applied" : ""}" title="Filter ${column.title}">${icon("filter")}</button>`
      : "";
    return `<th scope="col"${sort ? ` aria-sort="${sort}"` : ""}>
      <div class="column-controls">
        ${index === 0 ? selectAll : ""}
        <button class="column-sort" data-sort="${key}" aria-label="Sort by ${column.title}">${column.title}${icon(sort || "sortable")}</button>
        ${filter}
      </div></th>`;
  });
  if (actionHeader) cells.push(`<th scope="col">${actionHeader}</th>`);
  return (
    '<div class="table-wrap"><table' + (tableLabel ? ` aria-label="${esc(tableLabel)}"` : "") + '><thead><tr>' +
    cells.join("") +
    "</tr></thead><tbody>"
  );
}

function filterChip(key, description, part = "") {
  return `<button class="filter-chip" data-remove="${key}" data-part="${part}"
    aria-label="Remove ${esc(description)}">${esc(description)} ${icon("x")}</button>`;
}

function filterChips(view) {
  const chips = Object.entries(view.filters).map(([key, filter]) => {
    const title = view.columns[key].title;
    const range = [
      filter.from && "from " + filter.from,
      filter.to && "to " + filter.to,
    ]
      .filter(Boolean)
      .join(" ");
    const selected = filter.values
      ? Array.from(filter.values, choiceLabel)
      : [];
    const summary =
      selected.length > 2 ? selected.length + " values" : selected.join(", ");
    if (key === "branch") {
      return [
        filter.unprotected && filterChip(key, "Unprotected", "unprotected"),
        summary && filterChip(key, "Repository · " + summary, "values"),
        filter.query && filterChip(key, 'Search “' + filter.query + '”', "query"),
      ].filter(Boolean).join("");
    }
    return filterChip(key, view.columns[key].describe?.(filter) || title + " · " + (summary || range));
  });
  return chips.length
    ? '<div class="filter-chips">' + chips.join("") + "</div>"
    : "";
}

const filterMenu = $("column-filter");
let editingColumn = null;
function placeFilter() {
  if (!editingColumn || !filterMenu.matches(":popover-open")) return;
  const { container, key, repository } = editingColumn;
  // A snapshot refresh replaces the headers. Keep the draft on its original table.
  if (!editingColumn.button.isConnected) {
    const region = repository
      ? branchGroups.find((g) => g.name === repository)?.panel
      : $(container);
    editingColumn.button = region?.querySelector(`[data-column="${key}"]`);
  }
  const { button } = editingColumn;
  if (!button?.getClientRects().length) {
    filterMenu.hidePopover();
    return;
  }
  const rect = button.getBoundingClientRect();
  const gap = 6,
    margin = 8;
  const left = Math.max(
    margin,
    Math.min(
      rect.right - filterMenu.offsetWidth,
      innerWidth - filterMenu.offsetWidth - margin,
    ),
  );
  const below = rect.bottom + gap;
  const top =
    below + filterMenu.offsetHeight <= innerHeight - margin
      ? below
      : rect.top - filterMenu.offsetHeight - gap;
  filterMenu.style.left = left + "px";
  filterMenu.style.top =
    Math.max(
      margin,
      Math.min(top, innerHeight - filterMenu.offsetHeight - margin),
    ) + "px";
  button.setAttribute("aria-expanded", "true");
}

function choiceLabel(value) {
  if (value == null) return "Unknown";
  return typeof value === "number" ? format(value) : value;
}

function openFilter(container, key, button) {
  if (filterMenu.matches(":popover-open")) filterMenu.hidePopover();
  const view = tableViews[container];
  const column = view.columns[key],
    filter = view.filters[key] || {};
  editingColumn = { container, key, button, repository: button.closest("details")?.dataset.repository };
  $("column-filter-title").textContent = "Filter " + column.title.toLowerCase();
  if (container === "branches" && key === "age_days") {
    $("filter-fields").innerHTML = `
      <label>Stale after (days)<input id="branch-days" name="days" type="number" min="1" step="1"
        required value="${filter.days ?? defaultBranchDays}"></label>
      <label class="branch-option"><input type="checkbox" name="recent" id="branch-recent"
        ${!filter.days || filter.recent ? "checked" : ""}>Include non-stale</label>
      <small>Age runs from the last commit to the scan.</small>`;
  } else if (container === "branches" && key === "ahead") {
    $("filter-fields").innerHTML = `
      <label class="branch-option"><input type="checkbox" name="zero" id="branch-zero"
        ${filter.nonzero ? "" : "checked"}>Include 0 commits ahead</label>
      <small>Ahead and behind compare with the default branch.</small>`;
  } else if (column.kind === "date") {
    $("filter-fields").innerHTML =
      `<label>From<input name="from" type="date" value="${esc(filter.from)}"></label>
      <label>Through<input name="to" type="date" value="${esc(filter.to)}"></label>`;
  } else {
    const selected = filter.values || new Set();
    const source = column.choices ? column.choices(view.sourceRows) : view.sourceRows.map(column.read);
    const choices = Array.from(new Set([...source, ...selected]));
    choices.sort((a, b) => {
      if (a == null || b == null) return Number(a == null) - Number(b == null);
      return collator.compare(a, b);
    });
    editingColumn.choices = choices;
    const options = choices.map(
      (value, index) =>
        `<label><input type="checkbox" name="choice" value="${index}" ${selected.has(value) ? "checked" : ""}><span>${esc(choiceLabel(value))}</span></label>`,
    );
    const search = column.search && options.length ? `
      <input id="choice-search" type="search" aria-label="${column.search}" placeholder="${column.search}"
        aria-controls="filter-options" autocomplete="off">` : "";
    const branchFields = container === "branches" && key === "branch" ? `
      <label>Filter rows by text<input type="search" id="branch-query" name="query"
        placeholder="Branch, repo or user" value="${esc(filter.query)}" autocomplete="off"></label>
      <label class="branch-option"><input type="checkbox" id="branch-protected" name="protected"
        ${filter.unprotected ? "" : "checked"}>Include protected branches</label>` : "";
    const list = options.length
      ? `<div id="filter-options" class="filter-options" role="group" aria-labelledby="column-filter-title">
          ${options.join("")}
          <small role="status" hidden>No matching choices.</small>
        </div>`
      : '<span class="subtle">No values in this view.</span>';
    $("filter-fields").innerHTML = search + list + branchFields;
  }
  filterMenu.showPopover({ source: button });
  placeFilter();
  ($("filter-fields").querySelector("input") || $("clear-column")).focus({
    preventScroll: true,
  });
}

function setColumnFilter(container, key, filter) {
  const view = tableViews[container];
  const panel = editingColumn?.button.closest(".branch-group");
  if (filter) view.filters[key] = filter;
  else delete view.filters[key];
  if (filterMenu.matches(":popover-open")) filterMenu.hidePopover();
  if (container === "results") page = 1;
  view.render();
  const region = panel?.isConnected && !panel.hidden ? panel : $(container);
  const header = Array.from(region.querySelectorAll(`[data-column="${key}"]`))
    .find((button) => button.getClientRects().length);
  (header || $("branch-reset")).focus({ preventScroll: true });
}

$("filter-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const { container, key } = editingColumn;
  const fields = new FormData(event.currentTarget);
  const values = new Set(
    fields
      .getAll("choice")
      .map((index) => editingColumn.choices[Number(index)]),
  );
  let filter = values.size ? { values } : null;
  if (container === "branches") {
    if (key === "branch") {
      const query = fields.get("query").trim();
      const unprotected = !fields.has("protected");
      filter = branchFilter(values, query, unprotected);
    } else if (key === "age_days") {
      const days = Number(fields.get("days")), recent = fields.has("recent");
      filter = recent && days === defaultBranchDays ? null : { days, recent };
    } else if (key === "ahead") {
      filter = fields.has("zero") ? null : { nonzero: true };
    }
  }
  const from = fields.get("from"),
    to = fields.get("to");
  if (from || to) {
    const zone = container === "branches" ? "Z" : "";
    const min = from ? Date.parse(from + "T00:00:00" + zone) : -Infinity;
    const max = to ? Date.parse(to + "T23:59:59.999" + zone) : Infinity;
    if (max < min) {
      const end = event.currentTarget.elements.to;
      end.setCustomValidity(
        "The upper bound must be on or after the lower bound.",
      );
      end.reportValidity();
      return;
    }
    filter = { from, to, min, max };
  }
  setColumnFilter(container, key, filter);
});
$("filter-form").addEventListener("input", (event) => {
  $("filter-form").elements.to?.setCustomValidity("");
  if (event.target.id !== "choice-search") return;
  const query = event.target.value.trim().toLowerCase();
  const list = $("filter-options");
  // Keep checked inputs in the form when a different search hides them.
  for (const option of list.querySelectorAll("label"))
    option.hidden = !option.textContent.toLowerCase().includes(query);
  list.querySelector("small").hidden = Boolean(list.querySelector("label:not([hidden])"));
  list.scrollTop = 0;
  placeFilter();
});
$("clear-column").onclick = () =>
  setColumnFilter(editingColumn.container, editingColumn.key, null);
filterMenu.addEventListener("beforetoggle", (event) => {
  if (event.newState !== "closed" || !editingColumn) return;
  editingColumn.button?.setAttribute("aria-expanded", "false");
  editingColumn = null;
});
window.addEventListener("resize", placeFilter);
document.addEventListener("scroll", placeFilter, true);

function renderList() {
  const query = $("query").value.trim().toLowerCase();
  const match = (f) =>
    (!repoFilter || f.repo.name === repoFilter) &&
    (!query || (f.name + " " + f.repo.name).toLowerCase().includes(query));
  const filtered = flows.filter(match);
  const view = tableViews.results;
  const current = filtered.map((flow) => ({
    flow, run: inactiveSchedule(flow) ? null : flow.outcome, status: workflowStatus(flow),
  }));
  const history = failures.filter((x) => match(x.flow));
  const base = {
    all: current,
    attention: current.filter((x) => needsAttention(x.flow)),
    history,
  };
  view.sourceRows = base[tab];
  const sets = Object.fromEntries(
    Object.entries(base).map(([key, rows]) => [
      key,
      rows.filter((row) => matchesColumns(view, row)),
    ]),
  );
  $("tabs").innerHTML = tabs
    .map(
      ([key, name]) =>
        '<button aria-pressed="' +
        (key === tab) +
        '" data-tab="' +
        key +
        '">' +
        name +
        '<span class="count">' +
        format(sets[key].length) +
        "</span></button>",
    )
    .join("");
  const copy =
    tab === "history"
      ? "Failed runs in the last 30 days, including workflows that recovered."
      : tab === "attention"
        ? "Failed workflows and schedules disabled for inactivity"
        : "Current status of each monitored workflow.";
  $("watch-caption").innerHTML =
    copy +
    (repoFilter
      ? ' <button class="repository-filter" id="clear-repo">' +
        esc(repoFilter) +
        " ×</button>"
      : "");
  const perPage = Number(pageSize.value);
  const rows = sortRows(view, sets[tab]),
    max = Math.max(1, Math.ceil(rows.length / perPage));
  page = Math.min(max, page);
  const start = (page - 1) * perPage;
  const header = filterChips(view) + tableHeader(view, {
    actionHeader: '<span class="sr-only">GitHub link</span>',
  });
  $("watchlist-pagination").hidden = rows.length === 0;
  if (!rows.length) {
    const filters = Boolean(
      query || repoFilter || Object.keys(view.filters).length,
    );
    updateTable(
      $("results"),
      header +
        '</tbody></table></div><div class="empty">' +
        (filters
          ? "No matches for these filters."
          : !snapshot
            ? "Waiting for a GitHub snapshot."
            : tab === "attention"
              ? "No monitored workflows currently need attention."
              : tab === "history"
                ? "No failed runs in the last 30 days."
                : "No workflows in this view.") +
        (filters
          ? '<button class="clear" id="reset">Clear filters</button>'
          : "") +
        "</div>",
    );
    return;
  }
  updateTable(
    $("results"),
    header +
      rows
        .slice(start, start + perPage)
        .map(presentRow)
        .join("") +
      "</tbody></table></div>",
  );
  $("page-range").textContent = `${format(start + 1)}–${format(Math.min(start + perPage, rows.length))} of ${format(rows.length)}`;
  $("prev").disabled = page === 1;
  $("next").disabled = page === max;
}
function branchCountLink(repo) {
  const count = inventoryColumns.branches.read(repo);
  if (count == null) return "—";
  const note = repo.branchScan.incomplete ? ' <span class="warning">Incomplete</span>' : "";
  if (!count) return note || "0";
  return `<button class="table-name branch-count-link" data-branches="${esc(repo.name)}"
    aria-label="Review ${format(count)} branches in ${esc(repo.name)}"
    title="Open with the default ${defaultBranchDays}-day filters">${format(count)} ${icon("chevronRight")}</button>${note}`;
}

function inventory() {
  const query = $("repo-query").value.trim().toLowerCase();
  const view = tableViews.inventory;
  view.sourceRows = repos.filter((repo) =>
    repo.name.toLowerCase().includes(query),
  );
  const list = sortRows(
    view,
    view.sourceRows
      .filter((row) => matchesColumns(view, row))
      .sort(
        (a, b) =>
          Number(Boolean(b.stale)) - Number(Boolean(a.stale)) ||
          a.name.localeCompare(b.name),
      ),
  );
  $("inventory-count").textContent =
    list.length + " of " + repos.length + " monitored repositories";
  updateTable(
    $("inventory"),
    filterChips(view) +
      tableHeader(view) +
      list
        .map((r) => {
          return (
            '<tr><td><button class="table-name" data-repo="' +
            esc(r.name) +
            '">' +
            esc(r.name) +
            "</button></td><td>" +
            (r.checked ? format(r.workflows.length) : "—") +
            "</td><td>" +
            (r.checked ? format(inventoryColumns.failing.read(r)) : "—") +
            "</td><td>" +
            branchCountLink(r) +
            "</td><td>" +
            when(r.checked) +
            (r.stale ? ' <span class="warning">Incomplete</span>' : "") +
            "</td></tr>"
          );
        })
        .join("") +
      "</tbody></table></div>" +
      (list.length
        ? ""
        : '<div class="empty">No repositories match this view.</div>'),
  );
}
let branchGroups = [];
const branchList = document.createElement("div");
branchList.className = "panel branch-group";

// A selected command is valid only while the same branch tip matches the filters.
const selectedBranches = new Map();

function prepareBranches() {
  const closed = new Set(branchGroups.filter((g) => !g.panel.open).map((g) => g.name));
  const incomplete = [];
  branchGroups = [];
  $("branches").replaceChildren();
  for (const { name, branchScan: scan } of [...repos].sort((a, b) => collator.compare(a.name, b.name))) {
    if (!scan || scan.incomplete) incomplete.push(name);
    if (!scan?.branches.length) continue;
    const panel = document.createElement("details");
    panel.className = "panel branch-group";
    panel.dataset.repository = name;
    panel.open = !closed.has(name);
    const url = "https://github.com/" + name;
    panel.innerHTML = `<summary>
      <strong>${esc(name)}</strong>
      <span class="subtle">Default branch <code>${esc(scan.default)}</code></span>
      ${external(url + "/branches/stale", "View on GitHub " + icon("external"), "repourl")}
      ${scan.incomplete ? `<span class="warning">Incomplete · Scan started ${esc(absTime(scan.checked))}</span>` : ""}
      <span class="count"></span>
    </summary><div></div>`;
    const group = { name, scan, panel, url };
    group.rows = scan.branches.map((b) => ({
      ...b, group,
      command: b.branch === scan.default ? "" : branchDeleteCommand(name, b.branch),
    }));
    branchGroups.push(group);
  }
  tableViews.branches.sourceRows = branchGroups.flatMap((g) => g.rows);
  const pending = !snapshot || (repos.length > 0 && !repos.some((r) => r.branchScan));
  $("branch-warning").hidden = pending || !incomplete.length;
  $("branch-warning").textContent = "Branch data may be missing or out of date for " + incomplete.join(", ") + ".";
  $("branch-summary").hidden = pending;
  if (pending) {
    selectedBranches.clear();
    updateBranchSelection();
    $("branch-empty").hidden = false;
    $("branch-empty").textContent = "Branch data will appear after the first refresh with branch scanning.";
    return;
  }
  setBranchLayout();
}

function setBranchLayout() {
  const grouped = $("branch-grouped").checked;
  $("branch-expansion").hidden = !grouped;
  $("branches").replaceChildren(branchList);
  if (grouped) $("branches").append(...branchGroups.map((g) => g.panel));
  renderBranches();
}

function branchDeleteCommand(repo, branch) {
  // Keep ref separators and encode single quotes inside the shell argument.
  const path = `/repos/${repo}/git/refs/heads/${branch}`.split("/")
    .map((part) => encodeURIComponent(part).replaceAll("'", "%27")).join("/");
  // Quote the original name separately so the terminal shows it without URL encoding.
  const target = `${repo}:${branch}`.replaceAll("'", "'\\''");
  return `if gh api --silent --hostname github.com --method DELETE '${path}'; ` +
    `then printf 'Deleted %s\\n' '${target}'; ` +
    `else printf 'Failed %s\\n' '${target}' >&2; false; fi`;
}

function branchDeleteButton({ group, branch, command }) {
  const label = esc(`Copy delete command for ${branch} in ${group.name}`);
  return `<button type="button" class="table-link" data-copy-command="${esc(command)}"
    title="${label}" aria-label="${label}">${icon("trash")}</button>`;
}

let copyStatusTimer;
async function copyBranchCommand(command, count = 1) {
  const status = $("branch-copy-status");
  clearTimeout(copyStatusTimer);
  status.textContent = "";
  try {
    await navigator.clipboard.writeText(command);
  } catch {
    window.prompt("Clipboard unavailable. Copy the branch delete command manually.", command);
    return;
  }
  status.innerHTML = icon("check") + (count === 1 ? " Delete command copied" : ` ${format(count)} delete commands copied`);
  copyStatusTimer = setTimeout(() => { status.textContent = ""; }, 2500);
}

function branchRow(b, grouped, days) {
  const { name, scan, url } = b.group;
  const select = b.command ? `<input type="checkbox" aria-label="Select ${esc(b.branch)} in ${esc(name)}"
    data-sha="${esc(b.sha)}" value="${esc(b.command)}" ${selectedBranches.has(b.command) ? "checked" : ""}>` : "";
  const people = b.author === b.committer ? b.author : b.author + " / " + b.committer;
  const flags = [b.branch === scan.default && "Default", b.protected && "Protected"]
    .filter(Boolean).map((flag) => `<span class="neutral">${flag}</span>`).join("");
  const unknown = '<span class="warning">Unknown</span>';
  const commit = b.last_commit
    ? external(url + "/commit/" + encodeURIComponent(b.sha),
        new Date(b.last_commit).toISOString().slice(0, 19).replace("T", " "), "repourl")
    : unknown;
  return `<tr>
    <td><div class="branch-name">
      <span>${select}</span>
      <div><div class="outcome">${external(url + "/tree/" + encodeURIComponent(b.branch), esc(b.branch), "table-name")}${flags}</div>
        ${grouped ? "" : external(url, esc(name), "repourl")}</div>
    </div></td>
    <td title="Author: ${esc(b.author)} · Committer: ${esc(b.committer)}">${esc(people)}</td>
    <td title="${esc(b.sha)}">${commit}</td>
    <td>${b.age_days == null ? unknown : `<span title="${b.age_days.toFixed(3)} days at scan time">${format(Math.floor(b.age_days))}</span>
      ${b.age_days > days ? '<span class="pill amber">Stale</span>' : '<span class="pill green">Active</span>'}`}</td>
    <td>${b.ahead == null ? unknown : format(b.ahead)}</td>
    <td>${b.behind == null ? unknown : format(b.behind)}</td>
    <td>${b.command ? branchDeleteButton(b) : ""}</td>
  </tr>`;
}

function renderBranchTable(rows, group) {
  const view = tableViews.branches;
  const days = view.filters.age_days?.days ?? defaultBranchDays;
  const tableLabel = group ? group.name + " branches" : "Branches across repositories";
  const selectAll = `<input type="checkbox" aria-label="Select all eligible branches${group ? " in " + esc(group.name) : ""}">`;
  updateTable(
    group ? group.panel.lastElementChild : branchList,
    tableHeader(view, { tableLabel, selectAll, actionHeader: 'Copy<span class="sr-only"> delete command</span>' }) +
      sortRows(view, rows).map((b) => branchRow(b, Boolean(group), days)).join("") + "</tbody></table></div>",
  );
}

function updateBranchSelection() {
  for (const table of $("branches").querySelectorAll("table")) {
    const all = table.querySelector("thead input");
    const count = table.querySelectorAll("tbody input").length;
    const checked = table.querySelectorAll("tbody input:checked").length;
    all.disabled = !count;
    all.checked = count > 0 && checked === count;
    all.indeterminate = checked > 0 && checked < count;
  }
  $("branch-selection").hidden = !selectedBranches.size;
  $("branch-selected-count").textContent = format(selectedBranches.size) + " selected";
}

$("branches").addEventListener("change", (event) => {
  const box = event.target;
  if (!box.matches('input[type="checkbox"]')) return;
  const boxes = box.closest("thead") ? box.closest("table").querySelectorAll("tbody input") : [box];
  for (const input of boxes) {
    input.checked = box.checked;
    if (box.checked) selectedBranches.set(input.value, input.dataset.sha);
    else selectedBranches.delete(input.value);
  }
  updateBranchSelection();
});
$("branch-clear-selection").onclick = () => {
  selectedBranches.clear();
  for (const box of $("branches").querySelectorAll("tbody input:checked")) box.checked = false;
  updateBranchSelection();
};
$("branch-bulk-copy").onclick = () => {
  if (selectedBranches.size)
    copyBranchCommand([...selectedBranches.keys()].join("; "), selectedBranches.size);
};

function renderBranches() {
  if ($("branch-summary").hidden) return;
  const view = tableViews.branches;
  const grouped = $("branch-grouped").checked;
  const groups = [];
  for (const group of branchGroups) {
    const rows = group.rows.filter((b) => matchesColumns(view, b));
    group.panel.hidden = !rows.length;
    if (rows.length) groups.push({ group, rows });
    else group.panel.lastElementChild.replaceChildren();
  }
  const matches = groups.flatMap(({ rows }) => rows);
  if (selectedBranches.size) {
    const current = new Map(matches.map((b) => [b.command, b.sha]));
    for (const [command, sha] of selectedBranches) {
      if (current.get(command) !== sha) selectedBranches.delete(command);
    }
  }
  // Keep a header available when no repository matches.
  branchList.hidden = grouped && matches.length > 0;
  if (branchList.hidden) {
    branchList.replaceChildren();
    for (const { group, rows } of groups) {
      group.panel.querySelector(".count").textContent = `${format(rows.length)} of ${format(group.rows.length)} branches`;
      renderBranchTable(rows, group);
    }
  } else {
    renderBranchTable(matches, null);
  }
  updateBranchSelection();
  const total = view.sourceRows.length;
  $("branch-chips").innerHTML = filterChips(view);
  $("branch-count").textContent = `${format(matches.length)} of ${format(total)} branches · ${format(groups.length)} of ${format(repos.length)} repositories`;
  $("branch-expand").disabled = $("branch-collapse").disabled = !matches.length;
  $("branch-empty").hidden = Boolean(matches.length);
  $("branch-empty").textContent = total ? "No branches match these filters." : "No branches available in this snapshot.";
}

$("branch-grouped").addEventListener("change", setBranchLayout);
function resetBranchFilters(repo) {
  tableViews.branches.filters = defaultBranchFilters(repo);
}
$("branch-reset").onclick = () => {
  resetBranchFilters();
  renderBranches();
};
for (const [action, open] of [["expand", true], ["collapse", false]]) {
  $("branch-" + action).onclick = () => {
    for (const { panel } of branchGroups) panel.open = open;
  };
}

function renderPage() {
  const view = pageName();
  if (
    filterMenu.matches(":popover-open") &&
    editingColumn?.container !== { overview: "results", repositories: "inventory", "stale-branches": "branches" }[view]
  )
    filterMenu.hidePopover();
  for (const id of Object.keys(pages)) {
    $(id).hidden = id !== view;
    if (id === view) $(id + "-nav").setAttribute("aria-current", "page");
    else $(id + "-nav").removeAttribute("aria-current");
  }
  [$("heading").textContent, $("subtitle").textContent] = pages[view];
  const team = snapshot?.team;
  $("team-link").hidden = !team;
  if (team) {
    const [org, slug] = team.split("/").map(encodeURIComponent);
    $("team-link").href = `https://github.com/orgs/${org}/teams/${slug}`;
    $("team-link-name").textContent = team;
    $("team-link").title = "Open the " + team + " team on GitHub";
  }
  // Show the attention count in the tab title so pinned tabs surface problems.
  document.title =
    (attention.length ? "(" + format(attention.length) + ") " : "") +
    "Nightwatch · " + (view === "overview" ? "Workflow dashboard" : pages[view][0]);
  $("schedule").textContent = snapshot?.schedule || "";
  $("updated").textContent = snapshot
    ? "Updated " + absTime(snapshot.updated)
    : "No snapshot yet";
  const status = window.WORKFLOW_STATUS,
    messages = [];
  if (status?.failed)
    messages.push(
      "The latest GitHub refresh failed. Showing the last available snapshot.",
    );
  if (status?.partial)
    messages.push(
      "Refresh incomplete for " +
        status.partial +
        " repositories. See last-checked times in Repositories.",
    );
  if (status?.branchPartial && view !== "stale-branches")
    messages.push("Some branch scans were incomplete. See Stale branches for details.");
  if (!snapshot)
    messages.push(
      "Waiting for the first refresh. Run python3 scripts/refresh.py to load GitHub data.",
    );
  else if (Date.now() - Date.parse(snapshot.updated) > 36 * 3600000)
    messages.push(
      "The snapshot is over 36 hours old. Check the nightly refresh log.",
    );
  $("notice").hidden = !messages.length;
  $("notice").textContent = messages.join(" ");
  if (view === "overview") {
    renderSummary();
    renderList();
  } else if (view === "repositories") inventory();
  else prepareBranches();
  placeFilter();
}
function details(id) {
  const f = flows.find((x) => String(x.id) === id);
  if (!f) return;
  const recent = f.runs.filter((r) => r.at.slice(0, 10) >= snapshot.from);
  $("detail-body").innerHTML =
    '<div class="dialog-header"><div><div class="spot-meta">' +
    esc(f.repo.name) +
    '</div><h2 id="dialog-title">' +
    esc(f.name) +
    '</h2></div><button class="close" aria-label="Close details">' +
    icon("x") +
    '</button></div><div class="detail-meta">' +
    pill(workflowStatus(f)) +
    streakNote(f) +
    '<span class="subtle">' +
    esc(f.events.map(label).join(" · ")) +
    '</span></div><p class="subtle">' +
    esc(f.path) + "</p>" +
    (inactiveSchedule(f) && f.latest
      ? '<p class="subtle">Last run · ' + external(f.latest.url, esc(label(f.latest.result))) + " · " + when(f.latest.at) + "</p>"
      : "") +
    '<h3 style="margin-top:18px">Run history</h3><div class="detail-history"><ul class="history">' +
    recent
      .map(
        (r) =>
          "<li>" +
          pill(r.result) +
          "<span>" +
          esc(label(r.event)) +
          "</span>" +
          when(r.at) +
          external(r.url, "#" + r.number + " " + icon("external")) +
          "</li>",
      )
      .join("") +
    "</ul></div>" +
    (!recent.length
      ? '<p class="subtle">No tracked runs in the last 30 days.</p>'
      : "") +
    external(
      workflowLink(f),
      "View workflow on GitHub " + icon("external"),
      "link-action",
    );
  $("details").setAttribute("aria-labelledby", "dialog-title");
  $("details").showModal();
}
$("period").onchange = renderChart;
function attachSearch(input, view, updateResults) {
  const list = $(input.getAttribute("aria-controls"));
  let active = -1;

  function close() {
    active = -1;
    list.hidden = true;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  }

  function show() {
    close();
    const query = input.value.trim().toLowerCase();
    if (!query) return;
    const entries = new Map();
    function add(name, kind) {
      const text = name.toLowerCase();
      const index = text.indexOf(query);
      if (index < 0) return;
      const rank = text === query ? 0 : index === 0 ? 1 : /[\s/_.-]/.test(text[index - 1]) ? 2 : 3;
      entries.set(kind + ":" + name, { name, kind, rank });
    }
    for (const row of view.sourceRows || []) {
      if (!matchesColumns(view, row)) continue;
      if (row.flow) add(row.flow.name, "Workflow");
      add(row.flow ? row.flow.repo.name : row.name, "Repository");
    }
    const choices = [...entries.values()]
      .sort((a, b) => a.rank - b.rank || collator.compare(a.name, b.name))
      .slice(0, 8);
    if (!choices.length) return;
    list.innerHTML = choices.map(({ name, kind }, i) =>
      `<li role="option" aria-selected="false" id="${list.id}-${i}" data-value="${esc(name)}"><span>${esc(name)}</span><small>${kind}</small></li>`
    ).join("");
    list.hidden = false;
    list.scrollTop = 0;
    input.setAttribute("aria-expanded", "true");
  }

  function select(option) {
    input.value = option.dataset.value;
    updateResults();
    close();
  }

  input.addEventListener("input", () => { updateResults(); show(); });
  input.addEventListener("focus", show);
  input.addEventListener("blur", close);
  input.addEventListener("keydown", e => {
    if (e.isComposing) return;
    if (e.key === "Escape" && !list.hidden) {
      e.preventDefault();
      close();
    } else if (e.key === "Enter" && !list.hidden && active >= 0) {
      e.preventDefault();
      select(list.children[active]);
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (list.hidden) show();
      if (list.hidden) return;
      e.preventDefault();
      const options = list.children;
      if (active >= 0) options[active].setAttribute("aria-selected", "false");
      active = e.key === "ArrowDown" ? (active + 1) % options.length
        : (active <= 0 ? options.length - 1 : active - 1);
      const option = options[active];
      option.setAttribute("aria-selected", "true");
      input.setAttribute("aria-activedescendant", option.id);
      option.scrollIntoView({block: "nearest"});
    }
  });
  list.addEventListener("mousedown", e => e.preventDefault());
  list.addEventListener("click", e => {
    const option = e.target.closest('[role="option"]');
    if (option) select(option);
  });
}
attachSearch($("query"), tableViews.results, () => {
  page = 1;
  renderList();
});
attachSearch($("repo-query"), tableViews.inventory, inventory);
document.addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  const container = b.closest("#branch-chips") ? "branches" : b.closest("#results, #inventory, #branches")?.id;
  const view = tableViews[container];
  if (b.dataset.sort) {
    const key = b.dataset.sort;
    const descendingFirst = ["number", "date"].includes(view.columns[key].kind);
    view.direction =
      view.sort === key
        ? view.direction === "ascending"
          ? "descending"
          : "ascending"
        : descendingFirst
          ? "descending"
          : "ascending";
    view.sort = key;
    if (container === "results") page = 1;
    const region = b.closest(".branch-group") || $(container);
    view.render();
    region
      .querySelector(`[data-sort="${key}"]`)
      .focus({ preventScroll: true });
    return;
  }
  if (b.dataset.column) return openFilter(container, b.dataset.column, b);
  if (b.dataset.remove === "branch") {
    const { values, query, unprotected } = view.filters.branch;
    const part = b.dataset.part;
    return setColumnFilter(container, "branch", branchFilter(
      part === "values" ? new Set() : values,
      part === "query" ? "" : query,
      part !== "unprotected" && unprotected,
    ));
  }
  if (b.dataset.remove)
    return setColumnFilter(container, b.dataset.remove, null);
  if (b.dataset.detail) return details(b.dataset.detail);
  if (b.dataset.copyCommand) return copyBranchCommand(b.dataset.copyCommand);
  if (b.classList.contains("close")) return $("details").close();
  if (b.dataset.branches) {
    resetBranchFilters(b.dataset.branches);
    const group = branchGroups.find((g) => g.name === b.dataset.branches);
    if (group) group.panel.open = true;
    location.hash = "stale-branches";
    window.scrollTo(0, 0);
    return;
  }
  if (b.dataset.repo) {
    tableViews.results.filters = {};
    repoFilter = b.dataset.repo;
    tab = "all";
    page = 1;
    $("query").value = "";
    location.hash = "overview";
    requestAnimationFrame(() => $("watchlist").scrollIntoView());
    return;
  }
  if (b.dataset.tab) {
    tab = b.dataset.tab;
    page = 1;
  } else if (b.id === "clear-repo") {
    repoFilter = "";
    page = 1;
  } else if (b.id === "reset") {
    tableViews.results.filters = {};
    repoFilter = "";
    $("query").value = "";
    page = 1;
  } else if (b.id === "prev") page--;
  else if (b.id === "next") page++;
  else return;
  renderList();
});
window.addEventListener("hashchange", renderPage);
$("details").addEventListener("click", (e) => {
  if (e.target === $("details")) $("details").close();
});
prepare();
renderPage();
// Reload the local snapshot in open tabs after a nightly collection.
function reloadAsset(name) {
  return new Promise((resolve) => {
    const s = document.createElement("script");
    s.src = "data/" + name + ".js?t=" + Date.now();
    s.onload = s.onerror = () => {
      s.remove();
      resolve();
    };
    document.head.append(s);
  });
}
async function reload() {
  await Promise.all([reloadAsset("snapshot"), reloadAsset("status")]);
  prepare();
  renderPage();
}
setInterval(
  () => {
    if (!document.hidden) reload();
  },
  5 * 60 * 1000,
);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) reload();
});
