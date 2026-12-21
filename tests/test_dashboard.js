"use strict";
const assert = require("node:assert/strict");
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

test("the repository inventory links to both reports and resets stale filters on drill-down", async (t) => {
  const { page, rows } = await dashboard(t, "repositories");
  assert.deepEqual(await page.locator("nav a").allTextContents(), ["Workflows", "Stale branches", "Repositories"]);
  assert.equal(await page.locator("#inventory tbody tr").count(), 3);
  const widgets = page.locator('[data-branches="org/widgets"]');
  assert.equal((await widgets.textContent()).trim(), "3");
  await widgets.click();
  await page.waitForSelector("#branches tbody");
  assert.equal(await page.inputValue("#branch-repo"), "org/widgets");
  assert.equal(await rows.count(), 3);
  await page.click("#branch-collapse");
  await page.fill("#branch-query", "missing");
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
  assert.equal(await page.locator("#branch-repo option").count(), 4);
  const feature = page.getByText("feature/a#b");
  assert.equal(await feature.getAttribute("href"), "https://github.com/org/widgets/tree/feature%2Fa%23b");
  await page.locator("#branches summary").first().click({ position: { x: 10, y: 20 } });
  await page.locator('#branches [data-sort="ahead"]').last().click();
  assert.equal(await rows.count(), 3);
  assert.equal(await rows.first().locator(".table-name").textContent(), "topic");
  await page.click("#branch-expand");
  await page.selectOption("#branch-user", "eve");
  assert.equal(await rows.count(), 1);
  await page.fill("#branch-days", "91");
  assert.equal(await rows.count(), 0);
  await page.click("#branch-reset");
  for (const id of ["recent", "zero", "protected"]) await page.check("#branch-" + id);
  assert.equal(await rows.count(), 7);
  await page.fill("#branch-query", "FEATURE");
  assert.equal(await rows.count(), 1);
  await page.evaluate(() => reload());
  assert.equal(await rows.count(), 1);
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
