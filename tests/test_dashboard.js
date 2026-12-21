"use strict";
const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const { test, before, after } = require("node:test");
const path = require("node:path");
const { chromium } = require("playwright");

let browser;
before(async () => {
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
});
after(async () => browser?.close());

function branch(name, overrides = {}) {
  return {
    branch: name, sha: "abc123", author: "alice", committer: "bob", protected: false,
    last_commit: "2025-11-30T22:30:20Z", age_days: 120, ahead: 3, behind: 10, ...overrides,
  };
}

function repo(name, branches) {
  const checked = new Date().toISOString();
  return {
    name, private: false, archived: false, visibility: "public", checked, workflows: [],
    branchScan: { default: "main", checked, branches },
  };
}

async function dashboard(t, hash = "stale-branches") {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  t.after(async () => {
    await page.close();
    assert.deepEqual(errors, []);
  });
  const snapshot = {
    updated: new Date().toISOString(), team: "org/team",
    repos: [
      repo("org/widgets", [
        branch("feature/a#b"), branch("at-threshold", { age_days: 90 }),
        branch("merged", { ahead: 0 }), branch("protected", { protected: true }),
        branch("topic", { age_days: 90.01, committer: "eve", ahead: 10 }),
        branch("compare-failed", { ahead: null, behind: null }),
      ]),
      repo("org/tools", [branch("<img src=x>", { age_days: null, last_commit: null })]),
      repo("org/empty", []),
      { ...repo("org/secret", [branch("hidden")]), private: true },
    ],
  };
  await page.route("**/*", (route) => {
    const file = new URL(route.request().url()).pathname.slice(1) || "index.html";
    if (file === "data/snapshot.js" || file === "data/status.js") {
      return route.fulfill({
        contentType: "application/javascript",
        body: file === "data/snapshot.js" ? "window.WORKFLOW_SNAPSHOT=" + JSON.stringify(snapshot) : "",
      });
    }
    if (["index.html", "assets/dashboard.css", "assets/dashboard.js", "assets/mark.svg"].includes(file))
      return route.fulfill({ path: path.resolve(__dirname, "..", file) });
    return route.abort();
  });
  await page.goto("https://nightwatch.test/#" + hash);
  return { page, snapshot, rows: page.locator("#branches tbody tr:visible") };
}

async function applyBranchFilter(page, column, edit) {
  await page.locator(`#branches [data-column="${column}"]:visible`).first().click();
  const form = page.locator("#filter-form");
  await edit(form);
  await form.getByRole("button", { name: "Apply filter" }).click();
}

function searchBranches(page, query) {
  return applyBranchFilter(page, "branch", (form) => form.locator("#branch-query").fill(query));
}

test("the repository inventory links to both reports and resets stale filters on drill-down", async (t) => {
  const { page, rows } = await dashboard(t, "repositories");
  assert.deepEqual(await page.locator("nav a").allTextContents(), ["Workflows", "Stale branches", "Repositories"]);
  assert.equal(await page.locator("#inventory tbody tr").count(), 3);
  const widgets = page.locator('[data-branches="org/widgets"]');
  assert.equal((await widgets.textContent()).trim(), "3");
  await widgets.click();
  await page.waitForSelector("#branches tbody");
  assert.match(await page.innerText("#branch-chips"), /org\/widgets/);
  assert.equal(await rows.count(), 3);
  await searchBranches(page, "topic");
  assert.equal(await rows.count(), 1);
  await page.click("#branch-collapse");
  await page.goBack();
  await widgets.click();
  await page.waitForSelector("#branches tbody tr:visible");
  assert.equal(await rows.count(), 3);
  await page.click("#repositories-nav");
  await page.click('[data-repo="org/widgets"]');
  await page.waitForSelector("#clear-repo");
  assert.equal(await page.locator("nav [aria-current]").textContent(), "Workflows");
});

test("branch filters, sorting and expansion work on public branch data", async (t) => {
  const { page, rows } = await dashboard(t);
  assert.equal(await rows.count(), 4);
  assert.equal(await page.locator("#branches img").count(), 0);
  const feature = page.getByText("feature/a#b");
  assert.equal(await feature.getAttribute("href"), "https://github.com/org/widgets/tree/feature%2Fa%23b");
  await page.locator("#branches summary").first().click({ position: { x: 10, y: 20 } });
  await page.locator('#branches [data-sort="ahead"]').last().click();
  assert.equal(await rows.count(), 3);
  assert.equal(await rows.first().locator(".table-name").textContent(), "topic");
  await page.click("#branch-expand");
  await applyBranchFilter(page, "author", (form) => form.getByLabel("eve", { exact: true }).check());
  assert.equal(await rows.count(), 1);
  await applyBranchFilter(page, "age_days", (form) => form.locator("#branch-days").fill("91"));
  assert.equal(await rows.count(), 0);
  await page.locator('#branches [data-column="age_days"]:visible').first().click();
  await page.click("#clear-column");
  assert.equal(await rows.count(), 1);
  await page.click("#branch-reset");
  assert.equal(await rows.count(), 4);
  for (const [column, id] of [["age_days", "recent"], ["ahead", "zero"], ["branch", "protected"]]) {
    await applyBranchFilter(page, column, (form) => form.locator("#branch-" + id).check());
  }
  assert.equal(await rows.count(), 7);
  await searchBranches(page, "FEATURE");
  assert.equal(await rows.count(), 1);
  await page.evaluate(() => reload());
  assert.equal(await rows.count(), 1);
});

test("the second group opens its own filter and repository choices apply to all groups", async (t) => {
  const { page, rows } = await dashboard(t);
  await page.setViewportSize({ width: 1280, height: 1400 });
  const buttons = page.locator('#branches [data-column="branch"]:visible');
  await buttons.nth(1).click();
  assert.equal(await buttons.nth(1).getAttribute("aria-expanded"), "true");
  assert.equal(await buttons.first().getAttribute("aria-expanded"), "false");
  const button = await buttons.nth(1).boundingBox();
  const menu = await page.locator("#column-filter").boundingBox();
  const gap = menu.y - (button.y + button.height);
  assert.ok(gap >= 0 && gap < 16);
  const form = page.locator("#filter-form");
  assert.equal(await form.getByLabel("org/secret").count(), 0);
  assert.equal(await form.getByLabel("org/empty").count(), 1);
  await form.getByLabel("org/tools").check();
  await page.evaluate(() => reload());
  assert.equal(await form.isVisible(), true);
  assert.equal(await buttons.nth(1).getAttribute("aria-expanded"), "true");
  assert.equal(await form.getByLabel("org/tools").isChecked(), true);
  assert.equal(await rows.count(), 4);
  await form.getByRole("button", { name: "Apply filter" }).click();
  assert.equal(await rows.count(), 1);
  assert.equal(await rows.locator(".table-name").textContent(), "<img src=x>");
  await page.getByRole("button", { name: "Remove Repository · org/tools" }).click();
  assert.equal(await rows.count(), 4);
});

test("repository search keeps hidden selections separate from the branch query", async (t) => {
  const { page, rows } = await dashboard(t);
  const form = page.locator("#filter-form");
  const search = form.getByRole("searchbox", { name: "Search repositories", exact: true });
  await applyBranchFilter(page, "branch", async () => {
    await search.fill("OoL");
    assert.equal(await form.getByLabel("org/widgets").isVisible(), false);
    await form.getByLabel("org/tools").check();
    await search.fill("missing");
    assert.equal(await form.getByText("No matching choices.").isVisible(), true);
    assert.equal(await form.getByLabel("org/tools").isVisible(), false);
    assert.equal(await form.locator("#branch-query").inputValue(), "");
  });
  assert.deepEqual(await rows.locator(".table-name").allTextContents(), ["<img src=x>"]);
  await page.locator('#branches [data-column="branch"]:visible').first().click();
  assert.equal(await search.inputValue(), "");
  assert.equal(await form.getByLabel("org/tools").isChecked(), true);
  assert.equal(await form.getByLabel("org/widgets").isVisible(), true);
});

test("a person selected by search matches both author and committer", async (t) => {
  const { page, snapshot, rows } = await dashboard(t);
  snapshot.repos[1].branchScan.branches[0].author = "eve";
  await page.evaluate(() => reload());
  await applyBranchFilter(page, "author", async (form) => {
    const search = form.getByRole("searchbox", { name: "Search authors and committers", exact: true });
    await search.fill("VE");
    assert.equal(await form.getByLabel("alice", { exact: true }).isVisible(), false);
    await form.getByLabel("eve", { exact: true }).check();
    await search.fill("ali");
    assert.equal(await form.getByLabel("alice", { exact: true }).isVisible(), true);
    assert.equal(await form.getByLabel("eve", { exact: true }).isVisible(), false);
  });
  assert.deepEqual((await rows.locator(".table-name").allTextContents()).sort(), ["<img src=x>", "topic"]);
});

test("repository and workflow filter drafts survive snapshot refresh", async (t) => {
  const { page } = await dashboard(t, "repositories");
  await page.click('#inventory [data-column="repository"]');
  await page.getByLabel("org/tools", { exact: true }).check();
  await page.evaluate(() => reload());
  await page.click("#filter-form button[type=submit]");
  assert.equal(await page.locator("#inventory tbody tr").count(), 1);
  await page.click("#overview-nav");
  await page.click('#results [data-column="started"]');
  await page.fill('#filter-fields [name="from"]', "2025-11-01");
  await page.evaluate(() => reload());
  assert.equal(await page.isVisible("#filter-form"), true);
  await page.click("#filter-form button[type=submit]");
  assert.match(await page.innerText("#results .filter-chip"), /2025-11-01/);
});

test("branch commit dates and unknown behind counts combine across groups", async (t) => {
  const { page, rows } = await dashboard(t);
  await applyBranchFilter(page, "last_commit", async (form) => {
    await form.getByLabel("From").fill("2025-11-30");
    await form.getByLabel("Through").fill("2025-11-30");
  });
  assert.equal(await rows.count(), 3);
  await applyBranchFilter(page, "behind", (form) => form.getByLabel("Unknown").check());
  assert.equal(await rows.count(), 1);
  assert.equal(await rows.locator(".table-name").textContent(), "compare-failed");
});

test("ungrouped branches sort across repositories and preserve the grouped view", async (t) => {
  const { page, snapshot, rows } = await dashboard(t);
  snapshot.repos[1].branchScan.branches.push(branch("feature/a#b", { age_days: 100 }));
  await page.evaluate(() => reload());
  const grouped = page.locator("#branch-grouped");
  assert.equal(await grouped.isChecked(), true);
  await page.locator("#branches summary").filter({ hasText: "org/tools" }).click({ position: { x: 10, y: 20 } });
  await grouped.uncheck();
  assert.equal(await page.isVisible("#branch-expand"), false);
  assert.equal(await page.locator("#branches table:visible").count(), 1);
  assert.equal(await rows.count(), 5);
  assert.match(await rows.nth(2).innerText(), /org\/tools/);
  assert.equal(await rows.nth(2).locator(".table-name").textContent(), "feature/a#b");
  assert.equal(await rows.nth(3).locator(".table-name").textContent(), "topic");
  assert.equal(await rows.last().locator(".table-name").textContent(), "<img src=x>");
  const age = page.getByRole("button", { name: "Sort by Age (days)" });
  await age.click();
  assert.equal(await rows.first().locator(".table-name").textContent(), "topic");
  assert.equal(await rows.last().locator(".table-name").textContent(), "<img src=x>");
  await age.press("Enter");
  assert.equal(await rows.first().locator(".table-name").textContent(), "feature/a#b");
  await page.locator('#branches [data-sort="ahead"]:visible').click();
  assert.equal(await rows.first().locator(".table-name").textContent(), "topic");
  await searchBranches(page, "feature");
  assert.equal(await rows.count(), 2);
  await page.evaluate(() => reload());
  assert.equal(await grouped.isChecked(), false);
  assert.equal(await rows.count(), 2);
  await grouped.check();
  assert.equal(await rows.count(), 1);
  assert.match(await rows.locator(".table-name").getAttribute("href"), /org\/widgets/);
  await searchBranches(page, "");
  assert.equal(await rows.first().locator(".table-name").textContent(), "topic");
});

function simulateDeletion(command, missing = "") {
  // Only run the shell builtins and this local gh stub.
  const stub = `gh() {
    [ "$*" = "api --silent --hostname github.com --method DELETE $7" ] || return 2
    if [ "$7" = "$MISSING" ]; then
      echo 'gh: Reference does not exist' >&2
      return 1
    fi
  }`;
  return spawnSync("/bin/sh", ["-c", stub + "\n" + command], {
    env: { PATH: "/nonexistent", MISSING: missing }, encoding: "utf8",
  });
}

test("branch actions copy the delete command or offer manual copy when access fails", async (t) => {
  const { page, snapshot, rows } = await dashboard(t);
  snapshot.repos[1].branchScan.branches.push(branch("fix/it's-ready"), branch("main", { ahead: 0 }));
  await page.evaluate(() => reload());
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => { window.copied = text; };
  });
  const copy = (name) => rows.filter({ hasText: name }).getByRole("button", { name: /^Copy delete command/ });
  await copy("feature/a#b").click();
  const copied = await page.evaluate(() => window.copied);
  assert.ok(copied.includes("'/repos/org/widgets/git/refs/heads/feature/a%23b'"));
  const success = simulateDeletion(copied);
  assert.equal(success.status, 0);
  assert.equal(success.stdout, "Deleted org/widgets:feature/a#b\n");
  assert.equal(success.stderr, "");
  assert.match(await page.innerText("#branch-copy-status"), /Delete command copied/);
  await page.uncheck("#branch-grouped");
  await applyBranchFilter(page, "ahead", (form) => form.locator("#branch-zero").check());
  assert.equal(await rows.filter({ hasText: "main" }).count(), 1);
  assert.equal(await copy("main").count(), 0);
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error("Access denied"); };
    window.prompt = (_, text) => { window.manualCopy = text; };
  });
  await copy("fix/it's-ready").click();
  const manual = await page.evaluate(() => window.manualCopy);
  const ref = "/repos/org/tools/git/refs/heads/fix/it%27s-ready";
  assert.ok(manual.includes(`'${ref}'`));
  const failure = simulateDeletion(manual, ref);
  assert.equal(failure.status, 1);
  assert.equal(failure.stdout, "");
  assert.equal(failure.stderr, "gh: Reference does not exist\nFailed org/tools:fix/it's-ready\n");
});

test("partial and pre-integration snapshots have distinct coverage messages", async (t) => {
  const { page, snapshot } = await dashboard(t);
  snapshot.repos[0].branchScan.incomplete = true;
  await page.evaluate(() => reload());
  assert.match(await page.innerText("#branch-warning"), /org\/widgets/);
  for (const r of snapshot.repos) delete r.branchScan;
  await page.evaluate(() => reload());
  assert.match(await page.innerText("#branch-empty"), /first refresh/);
  assert.equal(await page.isVisible("#branch-summary"), false);
});

test("bulk copy keeps same-named branches distinct across sorting and grouping", async (t) => {
  const { page, snapshot } = await dashboard(t);
  snapshot.repos[1] = repo("org/tools", [branch("feature/a#b"), branch("main")]);
  await page.evaluate(() => reload());
  await page.evaluate(() => {
    navigator.clipboard.writeText = async (text) => { window.copied = text; };
  });
  const table = (name) => page.getByRole("table", { name: "org/" + name + " branches" });
  const widgets = table("widgets");
  const tools = table("tools");
  const allWidgets = widgets.locator("thead input[type=checkbox]");
  const allTools = tools.locator("thead input[type=checkbox]");
  assert.equal(await page.isVisible("#branch-bulk-copy"), false);
  assert.equal(await tools.locator("tbody input[type=checkbox]").count(), 1);
  await widgets.getByRole("row").filter({ hasText: "feature/a#b" }).getByRole("checkbox").check();
  assert.equal(await allWidgets.evaluate((box) => box.indeterminate), true);
  assert.equal(await allTools.isChecked(), false);
  await allTools.check();
  assert.match(await page.innerText("#branch-selected-count"), /\b2\b/);
  await page.uncheck("#branch-grouped");
  await page.locator('#branches [data-sort="ahead"]').click();
  assert.equal(await page.locator("#branches tbody input:checked").count(), 2);
  await page.check("#branch-grouped");
  assert.equal(await allTools.isChecked(), true);
  await page.click("#branch-bulk-copy");
  const copied = await page.evaluate(() => window.copied);
  const first = "/repos/org/widgets/git/refs/heads/feature/a%23b";
  const second = "/repos/org/tools/git/refs/heads/feature/a%23b";
  assert.ok(copied.includes(`'${second}'`));
  const result = simulateDeletion(copied, first);
  assert.equal(result.status, 0);
  assert.equal(result.stderr, "gh: Reference does not exist\nFailed org/widgets:feature/a#b\n");
  assert.equal(result.stdout, "Deleted org/tools:feature/a#b\n");
});

test("table selection preserves other groups and drops branches whose tip changed", async (t) => {
  const { page, snapshot, rows } = await dashboard(t);
  const widgets = page.getByRole("table", { name: "org/widgets branches" });
  const allWidgets = widgets.locator("thead input[type=checkbox]");
  const checked = page.locator("#branches tbody input:checked");
  await rows.filter({ hasText: "<img src=x>" }).getByRole("checkbox").check();
  await allWidgets.check();
  assert.equal(await checked.count(), 4);
  await allWidgets.uncheck();
  assert.equal(await checked.count(), 1);
  await allWidgets.check();
  snapshot.repos[0].branchScan.branches[0].sha = "def456";
  await page.evaluate(() => reload());
  assert.equal(await rows.filter({ hasText: "feature/a#b" }).getByRole("checkbox").isChecked(), false);
  assert.equal(await checked.count(), 3);
  assert.match(await page.innerText("#branch-selected-count"), /\b3\b/);
  await page.click("#branch-clear-selection");
  assert.equal(await checked.count(), 0);
  assert.equal(await allWidgets.evaluate((box) => box.indeterminate), false);
  assert.equal(await page.isVisible("#branch-clear-selection"), false);
  assert.equal(await page.isVisible("#branch-bulk-copy"), false);
});

test("combined selection drops filtered rows and offers manual bulk copy", async (t) => {
  const { page, rows } = await dashboard(t);
  await page.uncheck("#branch-grouped");
  await page.locator("#branches thead input").check();
  assert.equal(await rows.locator("input:checked").count(), 4);
  await searchBranches(page, "widgets");
  assert.equal(await page.innerText("#branch-selected-count"), "3 selected");
  await page.click("#branch-reset");
  assert.equal(await rows.locator("input:checked").count(), 3);
  await page.evaluate(() => {
    navigator.clipboard.writeText = async () => { throw new Error("Access denied"); };
    window.prompt = (_, text) => { window.manualCopy = text; };
  });
  await page.click("#branch-bulk-copy");
  const result = simulateDeletion(await page.evaluate(() => window.manualCopy));
  assert.equal(result.status, 0);
  assert.equal(result.stderr, "");
  assert.deepEqual(result.stdout.trim().split("\n"), [
    "Deleted org/widgets:feature/a#b", "Deleted org/widgets:compare-failed", "Deleted org/widgets:topic",
  ]);
  await searchBranches(page, "missing");
  assert.equal(await page.isVisible("#branch-bulk-copy"), false);
  await searchBranches(page, "");
  assert.equal(await rows.count(), 4);
});
