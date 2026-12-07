#!/usr/bin/env node
/**
 * Weekly Joma sync, unattended: crawl -> lookup -> verify -> apply -> bake ->
 * guards -> Supabase -> push to main -> short report.
 *
 *   node scripts/joma-weekly-run.mjs [--dry-run] [--max-minutes 100]
 *        [--crawl file.json] [--baseline file.json] [--state-dir dir]
 *        [--base origin/main] [--env-file .env.local] [--fresh]
 *        [--no-search] [--skip-db] [--keep-worktree]
 *        [--new-products-script file.mjs] [--media-script file.mjs]
 *        [--assortment-rule file.mjs]       (testing: use these instead of main's)
 *
 * Exit codes (also printed as the last line: WEEKLY_RESULT {...}):
 *   0  done (or nothing to change)
 *   10 safety stop: nothing was written; read the report and tell the owner
 *   75 not finished (time limit or crash mid-crawl): run the same command
 *      again, it resumes where it stopped
 *   1  unexpected error (report says where)
 *
 * All edits happen in a private git worktree (<state-dir>/worktree, detached
 * HEAD), never in the checkout the command is run from. A dry run uses
 * <state-dir>/worktree-dry and removes it at the end (--keep-worktree keeps it).
 * A run that did not finish with "ok" can be resumed for JOMA_RESUME_HOURS
 * (default 36): the same command reuses its crawl; --fresh starts over. See
 * tmp/agents/weekly/README.md for state files and safety stops.
 */
import fs from "node:fs";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

/* ---------------- options ---------------- */
const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const opt = (name, fallback = null) => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : fallback;
};
const dryRun = flag("--dry-run");
const skipDb = flag("--skip-db");
const noSearch = flag("--no-search");
const maxMinutes = Number(opt("--max-minutes", 0));
const LIMITS = {
  failedCollections: Number(process.env.JOMA_MAX_FAILED_RATIO || 0.05),
  productDrop: Number(process.env.JOMA_MAX_PRODUCT_DROP || 0.1),
  newlyDropped: Number(process.env.JOMA_MAX_NEWLY_DROPPED || 300),
  newProducts: Number(process.env.JOMA_MAX_NEW_PRODUCTS || 1000),
};
const RESUME_MS = Number(process.env.JOMA_RESUME_HOURS || 36) * 3600e3;
const started = Date.now();
const deadline = maxMinutes > 0 ? started + maxMinutes * 60e3 : 0;

const scriptRepo = path.resolve(import.meta.dirname, "..");
const git = (args, cwd = scriptRepo, check = true) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  if (check && r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${(r.stderr || r.stdout).trim()}`);
  return { code: r.status, out: (r.stdout || "").trim(), err: (r.stderr || "").trim() };
};
/** git output lines, not trimmed: `git status --porcelain` starts lines with a space. */
const gitLines = (args, cwd) => {
  const r = spawnSync("git", args, { cwd, encoding: "utf8", windowsHide: true });
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${(r.stderr || r.stdout).trim()}`);
  return (r.stdout || "").split(/\r?\n/).filter(Boolean);
};
const commonDir = path.resolve(scriptRepo, git(["rev-parse", "--git-common-dir"]).out);
const mainRoot = path.dirname(commonDir); // the main checkout, also when run from a worktree
const stateDir = path.resolve(opt("--state-dir", process.env.JOMA_STATE_DIR || path.join(path.dirname(mainRoot), "rappi-joma-weekly")));
const envFile = path.resolve(opt("--env-file", process.env.JOMA_ENV_FILE || path.join(mainRoot, ".env.local")));
const baseRef = opt("--base", "origin/main");
const wt = path.join(stateDir, dryRun ? "worktree-dry" : "worktree");
const lastGoodPath = path.join(stateDir, "last-good-crawl.json");
const baselinePath = path.resolve(opt("--baseline", lastGoodPath));
fs.mkdirSync(path.join(stateDir, "runs"), { recursive: true });

/* ---------------- run dir (resume) ---------------- */
const pointerPath = path.join(stateDir, dryRun ? "current-dry-run.json" : "current-run.json");
const readJson = (f) => {
  try {
    return JSON.parse(fs.readFileSync(f, "utf8"));
  } catch {
    return null;
  }
};
const writeJson = (f, v) => {
  fs.writeFileSync(`${f}.tmp`, JSON.stringify(v, null, 1));
  fs.renameSync(`${f}.tmp`, f);
};
let pointer = readJson(pointerPath);
if (pointer && (flag("--fresh") || Date.now() - Date.parse(pointer.startedAt) > RESUME_MS || !fs.existsSync(pointer.dir))) {
  pointer = null;
}
if (!pointer) {
  const stamp = new Date().toLocaleString("sv-SE", { timeZone: "Africa/Windhoek" }).replace(" ", "T").replace(/:/g, "").slice(0, 15);
  const dir = path.join(stateDir, "runs", `${stamp}${dryRun ? "-dry" : ""}`);
  fs.mkdirSync(dir, { recursive: true });
  pointer = { dir, startedAt: new Date().toISOString() };
  writeJson(pointerPath, pointer);
}
const runDir = pointer.dir;
const runPath = path.join(runDir, "run.json");
const run = readJson(runPath) || { startedAt: pointer.startedAt, dryRun, steps: {}, attempts: 0 };
run.attempts += 1;
const saveRun = () => writeJson(runPath, run);
const logPath = path.join(runDir, "log.txt");
const log = (msg) => {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.error(line);
  fs.appendFileSync(logPath, `${line}\n`);
};
log(`weekly run ${dryRun ? "(DRY RUN) " : ""}attempt ${run.attempts} in ${runDir}`);

/* ---------------- child processes ---------------- */
const envArgs = fs.existsSync(envFile) ? [`--env-file=${envFile}`] : [];
const childEnv = { ...process.env, ...(deadline ? { JOMA_DEADLINE: String(deadline) } : {}) };

/** Run a command; stderr streams to the log, stdout is captured (and logged). */
function sh(cmd, args, { cwd = wt, label = path.basename(String(args[0] || cmd)) } = {}) {
  return new Promise((resolve) => {
    log(`$ ${[cmd === process.execPath ? "node" : cmd, ...args].join(" ")}`);
    const child = spawn(cmd, args, { cwd, env: childEnv, windowsHide: true, shell: /^(npm|npx)$/.test(cmd) && process.platform === "win32" });
    let stdout = "";
    const tee = (chunk) => fs.appendFileSync(logPath, chunk);
    child.stdout.on("data", (c) => {
      stdout += c;
      tee(c);
    });
    child.stderr.on("data", (c) => {
      tee(c);
      process.stderr.write(c);
    });
    child.on("close", (code) => {
      log(`${label} exited ${code}`);
      resolve({ code, stdout });
    });
  });
}
const node = (script, args = [], o = {}) => sh(process.execPath, [...envArgs, script, ...args], { label: path.basename(script), ...o });
const lastJson = (text) => {
  const line = String(text).trim().split(/\r?\n/).reverse().find((l) => l.trim().startsWith("{"));
  try {
    return line ? JSON.parse(line) : null;
  } catch {
    return null;
  }
};

/* ---------------- outcome + report ---------------- */
class Stop extends Error {}
class Incomplete extends Error {}
const facts = { problems: [], notes: [] };

function finish(status, reason) {
  const code = { ok: 0, stopped: 10, incomplete: 75, failed: 1 }[status];
  run.status = status;
  run.reason = reason || null;
  run.finishedAt = new Date().toISOString();
  saveRun();
  const report = renderReport(status, reason);
  fs.writeFileSync(path.join(runDir, "report.md"), report);
  fs.writeFileSync(path.join(stateDir, dryRun ? "latest-dry-report.md" : "latest-report.md"), report);
  // Only a finished run starts over next time; a stop/failure/time-out resumes
  // (same crawl) when the command is run again within JOMA_RESUME_HOURS.
  if (status === "ok") fs.rmSync(pointerPath, { force: true });
  if (dryRun && !flag("--keep-worktree")) removeWorktree();
  log(`${status}${reason ? `: ${reason}` : ""}`);
  console.log(`WEEKLY_RESULT ${JSON.stringify({ status, reason: reason || null, dryRun, report: path.join(runDir, "report.md") })}`);
  process.exit(code);
}

const list = (codes, titles, max = 40) => {
  if (!codes?.length) return "none";
  const shown = codes.slice(0, max).map((c) => (titles?.get(c) ? `${c} (${titles.get(c)})` : c));
  return shown.join(", ") + (codes.length > max ? `, ... +${codes.length - max} more` : "");
};

function renderReport(status, reason) {
  const f = facts;
  const head = {
    ok: dryRun ? "Dry run finished: nothing was written or pushed." : "Weekly Joma sync done.",
    stopped: "SAFETY STOP: nothing was written, Supabase and main are untouched.",
    incomplete: "Not finished yet: run the same command again to continue.",
    failed: "FAILED with an unexpected error.",
  }[status];
  const out = [`# Joma weekly sync ${dryRun ? "(dry run) " : ""}${path.basename(runDir)}`, "", `**${head}**`];
  if (reason) out.push("", `Reason: ${reason}`);
  const v = f.verify;
  const s = f.sync;
  out.push("", "## Portal");
  if (f.crawl) {
    out.push(
      `- Products on the portal: ${f.crawl.products} (folders: ${f.crawl.folderProducts}${f.baseline ? `, last week ${f.baseline.folderProducts}` : ""})`,
      `- Failed collections: ${f.crawl.failed} of ${f.crawl.collections}`,
    );
  }
  if (f.lookup) out.push(`- Code lookup: ${f.lookup.notOnPortal} shop codes not on the portal, ${f.lookup.errors} lookup errors`);
  if (v) {
    out.push(
      `- Verified by code search: ${v.searched} codes; ${v.foundBySearch.length} found that the crawl missed; ${v.unknownCodes.length} never answered (left untouched)`,
      `- New on the portal since last week: ${v.newOnPortal} (${v.unverifiedNew} not confirmed by search, not added)`,
      `- Size runs changed since last week (shop products): ${v.sizeRunChanged ?? 0} (${v.sizeRunConfirmed ?? 0} re-read by search)`,
    );
  }
  if (s) {
    out.push(
      "",
      "## Shop changes",
      `- Stock updated: ${s.summary.updated} products (${s.summary.unchanged} unchanged)`,
      `- Back in stock: ${s.summary.restocked}; sold out: ${s.summary.soldOut}`,
      `- Newly missing at Joma (marked sold out): ${v?.confirmedDropped.length ?? 0}: ${list(v?.confirmedDropped, f.titles)}`,
      `- Back on Joma (unhidden): ${v?.backOnPortal.length ?? 0}: ${list(v?.backOnPortal, f.titles)}`,
      `- Left untouched because the search never answered: ${s.summary.unknownLeftAlone}`,
      `- Photos filled from the portal: ${s.summary.imagesFixed}; still no photo: ${s.summary.stillNoImage}`,
      `- Previously hidden products made visible as sold out: ${s.summary.madeVisibleSoldOut}`,
    );
  }
  if (f.prices) {
    const { changed, increases, decreases, suspect, protectedPadel } = f.prices.summary;
    out.push(`- Existing Joma prices changed: ${changed} (${increases} up, ${decreases} down); ${suspect} flagged for review; ${protectedPadel} protected padel/pickleball rows.`);
    out.push(`- Price details: ${f.priceReport}`);
  }
  if (f.newProducts) {
    out.push(`- New products added at formula prices: ${f.newProducts.added} (${f.newProducts.inStock} in stock): ${list(f.newProducts.codes, f.newProducts.titles, 30)}`);
    if (f.newProducts.report) out.push(`- New products details: ${f.newProducts.report}`);
  }
  if (f.media) out.push(`- Media for new products: ${f.media.descriptions} descriptions, ${f.media.galleries} photo galleries (of ${f.media.codes})`);
  if (f.assortment) {
    out.push(`- Assortment rule vs existing rows: ${f.assortment.mismatches} of ${f.assortment.checked} disagree (report only, not changed): ${list(f.assortment.codes, null, 20)}`);
  }
  if (f.guards) out.push("", "## Guards", ...f.guards.map((g) => `- ${g.name}: ${g.ok ? "ok" : "FAILED"}`));
  if (f.db) out.push("", "## Supabase", ...f.db.map((d) => `- ${d.name}: ${d.summary}`));
  if (f.git) out.push("", "## Git", `- ${f.git}`);
  if (f.notes.length) out.push("", "## Notes", ...f.notes.map((n) => `- ${n}`));
  out.push("", `Files: ${runDir}`, `Took ${Math.round((Date.now() - started) / 60000)} min this attempt.`, "");
  return out.join("\n");
}

/* ---------------- steps ---------------- */
const crawlPath = path.join(runDir, "crawl.json");
const verifiedPath = path.join(runDir, "verified.json");

function prepareWorktree() {
  if (baseRef.startsWith("origin/")) git(["fetch", "origin", baseRef.slice("origin/".length)]);
  const sha = git(["rev-parse", baseRef]).out;
  if (!fs.existsSync(path.join(wt, ".git"))) {
    git(["worktree", "add", "--detach", wt, sha]);
  } else {
    // Our own private worktree: drop whatever the last attempt left there.
    git(["rebase", "--abort"], wt, false);
    git(["checkout", "--force", "--detach", sha], wt);
    git(["clean", "-fd"], wt); // ignored files (node_modules link) stay
  }
  const nm = path.join(wt, "node_modules");
  if (!fs.existsSync(nm)) fs.symlinkSync(path.join(mainRoot, "node_modules"), nm, "junction");
  log(`worktree ${wt} at ${sha.slice(0, 8)} (${baseRef})`);
  const need = ["joma-portal-lookup.mjs", "joma-weekly-verify.mjs", "joma-weekly-sync.mjs", "joma-portal-client.mjs", "joma-weekly-prices.mjs", "sync-joma-prices-db.mjs"];
  const missing = need.filter((f) => !fs.existsSync(path.join(wt, "scripts", f)));
  if (missing.length) throw new Stop(`${baseRef} does not have ${missing.join(", ")} yet: merge the weekly-sync branch into main first (or pass --base <branch> to test).`);
  return sha;
}

/** Remove the private worktree (the node_modules junction first, so the main
 * checkout's node_modules is never followed). Keeps a list of what changed. */
function removeWorktree() {
  if (!fs.existsSync(path.join(wt, ".git"))) return;
  try {
    const changes = gitLines(["status", "--porcelain", "-uall"], wt);
    const stat = gitLines(["diff", "--stat"], wt);
    fs.writeFileSync(path.join(runDir, "changes.txt"), [...changes, "", ...stat, ""].join("\n"));
    const nm = path.join(wt, "node_modules");
    if (fs.existsSync(nm) && fs.lstatSync(nm).isSymbolicLink()) fs.unlinkSync(nm);
    git(["worktree", "remove", "--force", wt]);
    log(`removed worktree ${wt} (changed files listed in changes.txt)`);
  } catch (err) {
    log(`could not remove worktree ${wt}: ${err.message}`);
  }
}

async function stepCrawl() {
  const given = opt("--crawl");
  if (given && !fs.existsSync(crawlPath)) {
    fs.copyFileSync(path.resolve(given), crawlPath);
    log(`using crawl file ${given}, skipping the portal crawl`);
  }
  if (run.steps.crawl || given) {
    run.steps.crawl ||= { at: new Date().toISOString(), given: given || null };
    saveRun();
    return;
  }
  for (let attempt = 1; ; attempt++) {
    const r = await node(path.join(scriptRepo, "scripts", "joma-portal-crawl.mjs"), [crawlPath], { cwd: scriptRepo });
    if (r.code === 0) break;
    if (r.code === 4) throw new Stop("Joma login failed (network or password); the crawl could not start.");
    if (r.code === 5) throw new Stop("Joma asked for a two-factor code. Log in to the portal once by hand, then rerun.");
    if (r.code === 75) throw new Incomplete("Time limit reached during the crawl; progress saved.");
    if (r.code === 2) {
      const c = readJson(crawlPath);
      throw new Stop(
        c ? `Crawl looks incomplete: ${c.failedCollections.length} of ${c.collections} collections failed, ${c.products.length} products.` : "Crawl looks incomplete (menu empty).",
      );
    }
    if (attempt >= 3) throw new Error(`crawl crashed 3 times (last exit ${r.code})`);
    log(`crawl crashed (exit ${r.code}), resuming in 60 s`);
    await new Promise((res) => setTimeout(res, 60000));
  }
  run.steps.crawl = { at: new Date().toISOString() };
  saveRun();
}

async function stepLookup() {
  if (readJson(crawlPath)?.lookedUpAt) return;
  for (let attempt = 1; ; attempt++) {
    const r = await node(path.join(wt, "scripts", "joma-portal-lookup.mjs"), [crawlPath]);
    if (r.code === 0 || r.code === 3) break; // 3 = some codes never answered; verify retries them
    if (r.code === 4) throw new Stop("Joma login failed during the code lookup.");
    if (r.code === 5) throw new Stop("Joma asked for a two-factor code. Log in to the portal once by hand, then rerun.");
    if (r.code === 75) throw new Incomplete("Time limit reached during the code lookup; progress saved.");
    if (attempt >= 3) throw new Error(`lookup crashed 3 times (last exit ${r.code})`);
    log(`lookup crashed (exit ${r.code}), resuming in 60 s`);
    await new Promise((res) => setTimeout(res, 60000));
  }
}

function checkCrawl() {
  const c = readJson(crawlPath);
  const base = readJson(baselinePath);
  facts.crawl = {
    products: c.products.length,
    folderProducts: c.products.filter((p) => !p.searchOnly).length,
    failed: c.failedCollections?.length || 0,
    collections: c.collections,
  };
  facts.lookup = { notOnPortal: c.notOnPortal?.length || 0, errors: c.lookupErrors?.length || 0 };
  if (!base) throw new Stop(`No last-week crawl at ${baselinePath}. Seed it once (see README) or pass --baseline.`);
  facts.baseline = { crawledAt: base.crawledAt, folderProducts: base.products.filter((p) => !p.searchOnly).length };
  if (facts.crawl.failed > (Number(c.collections) || 0) * LIMITS.failedCollections) {
    throw new Stop(`${facts.crawl.failed} of ${c.collections} Joma collections failed to load (limit ${LIMITS.failedCollections * 100}%).`);
  }
  const drop = 1 - facts.crawl.folderProducts / Math.max(1, facts.baseline.folderProducts);
  if (drop > LIMITS.productDrop) {
    throw new Stop(
      `Portal products fell ${(drop * 100).toFixed(1)}% vs last week (${facts.crawl.folderProducts} vs ${facts.baseline.folderProducts}); limit ${LIMITS.productDrop * 100}%.`,
    );
  }
}

async function runGuards() {
  const guards = [
    ["check:catalog", ["run", "-s", "check:catalog"]],
    ["check:pack-prices", ["run", "-s", "check:pack-prices"]],
    ["check:pack-labels", ["run", "-s", "check:pack-labels"]],
    ["check:hidden-packs (data only)", ["run", "-s", "check:hidden-packs", "--", "--data-only"]],
  ];
  facts.guards = [];
  for (const [name, args] of guards) {
    const r = await sh("npm", args, { label: name });
    facts.guards.push({ name, ok: r.code === 0 });
  }
  const bad = facts.guards.filter((g) => !g.ok).map((g) => g.name);
  if (bad.length) throw new Stop(`Guards failed: ${bad.join(", ")} (details in log.txt).`);
}

/**
 * Test overrides for the other agents' scripts: copied into the worktree for
 * the whole apply (the builder imports the rule module), then removed or
 * restored before the changed-files check, so they never count as changes.
 */
const OVERRIDES = [
  ["scripts/lib/joma-assortment-rule.mjs", "--assortment-rule"],
  ["scripts/joma-build-new-products.mjs", "--new-products-script"],
  ["scripts/joma-fetch-media.mjs", "--media-script"],
];
function installOverrides() {
  const undo = [];
  for (const [rel, flagName] of OVERRIDES) {
    const src = opt(flagName);
    if (!src) continue;
    const file = path.join(wt, rel);
    const tracked = gitLines(["ls-files", rel], wt).length > 0;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.copyFileSync(path.resolve(src), file);
    facts.notes.push(`${rel} taken from ${src} (test override).`);
    undo.push(() => (tracked ? git(["checkout", "--", rel], wt) : fs.rmSync(file, { force: true })));
  }
  return () => undo.forEach((f) => f());
}
const have = (rel) => fs.existsSync(path.join(wt, rel));

/**
 * Shared assortment rule (owner: agent assortments, CONTRACT.md 2):
 * scripts/lib/joma-assortment-rule.mjs: jomaAssortmentRule({ catalog, crawl,
 * recorded, policy }) -> { sellAs, packSize, badge, titleSuffix, ... } | null,
 * with ruleInputs({ apparelAssortments, priceFix }) for recorded/policy
 * (see tmp/agents/assortments/RULE.md).
 * The weekly run leaves existing pack sizes and labels alone and reports where
 * the rule disagrees with the catalog. New rows get the rule via the builder.
 */
async function stepAssortmentCheck(verified) {
  const file = path.join(wt, "scripts", "lib", "joma-assortment-rule.mjs");
  {
    if (!have("scripts/lib/joma-assortment-rule.mjs")) {
      facts.notes.push("Assortment rule check skipped: scripts/lib/joma-assortment-rule.mjs is not on main yet.");
      return;
    }
    const mod = await import(`${pathToFileURL(file).href}?t=${Date.now()}`);
    if (typeof mod.jomaAssortmentRule !== "function" || typeof mod.ruleInputs !== "function") {
      throw new Stop("scripts/lib/joma-assortment-rule.mjs does not export jomaAssortmentRule and ruleInputs.");
    }
    const { recorded, policy } = mod.ruleInputs({
      apparelAssortments: readJson(path.join(wt, "data", "apparel-assortments.json")),
      priceFix: readJson(path.join(wt, "data", "b2c-price-fix-data.json")),
    });
    const rule = (crawl, catalog) =>
      mod.jomaAssortmentRule({ catalog, crawl, recorded: recorded?.get?.(catalog.code) ?? null, policy: policy?.get?.(catalog.code) ?? null });
    const portal = new Map(verified.products.map((p) => [p.code, p]));
    const baseOf = (c) => c.match(/^(.*)\.P\d+$/)?.[1] ?? (c.endsWith("V") ? c.slice(0, -1) : c);
    const catalog = readJson(path.join(wt, "data", "products.json"));
    const mismatches = [];
    for (const row of catalog) {
      const crawlRow = portal.get(row.code) || portal.get(baseOf(row.code)) || null;
      let want;
      try {
        want = rule(crawlRow, row);
      } catch (err) {
        mismatches.push({ code: row.code, error: String(err?.message || err) });
        continue;
      }
      const have = { sellAs: row.sellAs || null, packSize: Number(row.packSize) > 1 ? Number(row.packSize) : null };
      const got = { sellAs: want?.sellAs || null, packSize: Number(want?.packSize) > 1 ? Number(want.packSize) : null };
      // sellAs null with a result = the site detects the pack at runtime; nothing is stored.
      if (want && !want.sellAs) continue;
      if (have.sellAs !== got.sellAs || (got.packSize && have.packSize !== got.packSize)) mismatches.push({ code: row.code, catalog: have, rule: got });
    }
    fs.writeFileSync(path.join(runDir, "assortment-check.json"), JSON.stringify(mismatches, null, 1));
    facts.assortment = { checked: catalog.length, mismatches: mismatches.length, codes: mismatches.map((m) => m.code) };
  }
}

/**
 * Media for new products (owner: agent media, CONTRACT.md 4):
 *   scripts/joma-fetch-media.mjs --codes <codes.json> --out <dir>
 * codes.json is an array of codes; expected output <dir>/descriptions.json
 * {code: text} and <dir>/images.json {code: {imageUrl, images[]}}. Only the
 * new rows are touched: empty descriptions are filled, official photos
 * replace the crawl photo. A media failure is a note, not a stop (the rows
 * keep the crawl photo). Not on main yet -> skipped (stub).
 * At most JOMA_MEDIA_MAX_CODES (default 400) codes per run, in-stock first.
 */
async function stepNewMedia(newRows) {
  if (!newRows.length) return;
  const max = Number(process.env.JOMA_MEDIA_MAX_CODES || 400);
  const ordered = [...newRows].sort((a, b) => (Number(b.stockQty) > 0) - (Number(a.stockQty) > 0)).map((p) => p.code);
  const newCodes = ordered.slice(0, max);
  if (ordered.length > newCodes.length) facts.notes.push(`Media fetched for the first ${newCodes.length} of ${ordered.length} new products (in stock first, JOMA_MEDIA_MAX_CODES); the rest keep the portal photo.`);
  const file = path.join(wt, "scripts", "joma-fetch-media.mjs");
  {
    if (!have("scripts/joma-fetch-media.mjs")) {
      facts.notes.push("Media for new products skipped: scripts/joma-fetch-media.mjs is not on main yet (new rows keep the portal photo, no description).");
      return;
    }
    const dir = path.join(runDir, "media");
    fs.mkdirSync(dir, { recursive: true });
    const codesFile = path.join(dir, "codes.json");
    fs.writeFileSync(codesFile, JSON.stringify(newCodes));
    const r = await node(file, ["--codes", codesFile, "--out", dir, "--crawl", verifiedPath]);
    if (r.code === 75) throw new Incomplete("Time limit reached while fetching media for new products.");
    if (r.code !== 0) {
      facts.notes.push(`Media fetch failed (exit ${r.code}); new rows keep the portal photo. See log.txt.`);
      return;
    }
    const descriptions = readJson(path.join(dir, "descriptions.json")) || {};
    const images = readJson(path.join(dir, "images.json")) || {};
    const want = new Set(newCodes);
    const catalogPath = path.join(wt, "data", "products.json");
    const catalog = readJson(catalogPath);
    let desc = 0;
    let pics = 0;
    for (const row of catalog) {
      if (!want.has(row.code)) continue;
      const d = descriptions[row.code];
      if (typeof d === "string" && d.trim() && !String(row.description || "").trim()) {
        row.description = d.trim();
        desc += 1;
      }
      const im = images[row.code];
      const list2 = (im?.images || []).filter((u) => typeof u === "string" && /^https:\/\//.test(u));
      if (list2.length) {
        row.imageUrl = im.imageUrl && list2.includes(im.imageUrl) ? im.imageUrl : list2[0];
        row.images = list2;
        pics += 1;
      }
    }
    fs.writeFileSync(catalogPath, JSON.stringify(catalog));
    facts.media = { codes: newCodes.length, descriptions: desc, galleries: pics };
  }
}

/**
 * New products via scripts/joma-build-new-products.mjs (agent new-products).
 * Interface: `<crawl.json> --out <dir> --apply` in the worktree. It writes
 * <dir>/rows.json (new data/products.json rows), folders.json, policy.json,
 * held.json, report.md, and with --apply merges rows + folders + pack policy
 * into data/. Prices come from the formula (lib/retail-nad.mjs). If a builder
 * writes rows.json but does not merge, the rows and folders are merged here.
 * If the builder is not on main yet, this step is skipped (stub).
 * Checks: every rows.json row is in the catalog exactly once, no existing row
 * changed, rows have a price and sizes, and at most JOMA_MAX_NEW_PRODUCTS.
 */
async function stepNewProducts(verified) {
  const builder = path.join(wt, "scripts", "joma-build-new-products.mjs");
  if (!have("scripts/joma-build-new-products.mjs")) {
    facts.notes.push("New products skipped: scripts/joma-build-new-products.mjs is not on main yet.");
    return;
  }
  // Codes the search could not confirm are left out; the builder sees only verified rows.
  const skip = new Set(verified.unverifiedNew || []);
  const forNew = path.join(runDir, "crawl-for-new.json");
  fs.writeFileSync(forNew, JSON.stringify({ ...verified, products: verified.products.filter((p) => !skip.has(p.code)) }));
  const outDir = path.join(runDir, "new-products");
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const catalogPath = path.join(wt, "data", "products.json");
  const before = readJson(catalogPath);
  const r = await node(builder, [forNew, "--out", outDir, "--apply"]);
  if (r.code !== 0) throw new Stop(`New-products builder failed (exit ${r.code}); see log.txt.`);
  const rows = readJson(path.join(outDir, "rows.json"));
  if (!Array.isArray(rows)) throw new Stop("New-products builder wrote no rows.json array.");

  const beforeIds = new Set(before.map((p) => p.id));
  const beforeCodes = new Set(before.map((p) => p.code));
  const fresh = rows.filter((p) => p?.code && p?.id && !beforeCodes.has(p.code) && !beforeIds.has(p.id));
  if (fresh.length !== rows.length) throw new Stop(`New-products builder returned ${rows.length - fresh.length} rows that are not new (code or id already in the catalog).`);
  const bad = fresh.filter((p) => !(Number(p.price) >= 0) || !Array.isArray(p.sizes));
  if (bad.length) throw new Stop(`New-products builder rows look wrong (no price/sizes): ${list(bad.map((p) => p.code), null, 10)}`);
  if (fresh.length > LIMITS.newProducts) {
    throw new Stop(`${fresh.length} new products is more than the limit of ${LIMITS.newProducts} (JOMA_MAX_NEW_PRODUCTS); check ${outDir} and add them once by hand.`);
  }

  let after = readJson(catalogPath);
  if (fresh.length && after.length === before.length) {
    // Builder without --apply: merge rows and folder patch here.
    after = [...before, ...fresh];
    fs.writeFileSync(catalogPath, JSON.stringify(after));
    const patch = readJson(path.join(outDir, "folders.json")) || {};
    const pf = patch.productFolders;
    const co = patch.folderCollectionOrder || patch.collectionOrder;
    if (pf) {
      const file = path.join(wt, "data", "product-folders.json");
      const cur = readJson(file);
      for (const [id, slugs] of Object.entries(pf)) if (!cur[id]) cur[id] = slugs;
      fs.writeFileSync(file, `${JSON.stringify(cur)}\n`);
    }
    if (co) {
      const file = path.join(wt, "data", "folder-collection-order.json");
      const cur = readJson(file);
      for (const [slug, codes] of Object.entries(co)) {
        const have = new Set(cur[slug] || []);
        cur[slug] = [...(cur[slug] || []), ...codes.filter((c) => !have.has(c))];
      }
      fs.writeFileSync(file, JSON.stringify(cur, null, 1));
    }
    facts.notes.push("New-products builder did not merge (--apply); rows and folders merged by the runner, pack policy not merged.");
  }

  // The catalog must be exactly: every old row unchanged + every new row once.
  const afterById = new Map(after.map((p) => [p.id, p]));
  const changedOld = before.filter((p) => JSON.stringify(afterById.get(p.id)) !== JSON.stringify(p)).map((p) => p.code);
  if (changedOld.length) throw new Stop(`New-products step changed ${changedOld.length} existing rows: ${list(changedOld, null, 20)}`);
  const added = after.filter((p) => !beforeIds.has(p.id));
  const want = new Set(fresh.map((p) => p.id));
  if (added.length !== fresh.length || added.some((p) => !want.has(p.id)) || afterById.size !== after.length) {
    throw new Stop(`New-products merge mismatch: rows.json has ${fresh.length}, catalog gained ${added.length} (or duplicate ids).`);
  }
  const held = readJson(path.join(outDir, "held.json"));
  const heldCount = Array.isArray(held) ? held.length : held ? Object.keys(held).length : 0;
  if (heldCount) facts.notes.push(`New-products builder flagged ${heldCount} codes for a look (e.g. box with no USD price, added as not sellable): ${path.join(outDir, "held.json")}.`);
  facts.newProducts = {
    added: fresh.length,
    inStock: fresh.filter((p) => p.available !== false && Number(p.stockQty) > 0).length,
    codes: fresh.map((p) => p.code),
    rows: fresh,
    titles: new Map(fresh.map((p) => [p.code, p.displayName || p.name || p.title])),
    report: path.join(outDir, "report.md"),
  };
}

/** Everything from a fresh worktree to a local commit. Safe to redo. */
async function applyPhase() {
  const sha = prepareWorktree();
  const catalogPath = path.join(wt, "data", "products.json");
  const before = readJson(catalogPath);
  facts.titles = new Map(before.map((p) => [p.code, p.displayName || p.name || p.title]));
  const priceBefore = new Map(before.map((p) => [p.code, `${p.price}|${p.unitPrice}`]));

  const vr = await node(path.join(wt, "scripts", "joma-weekly-verify.mjs"), [crawlPath, baselinePath, verifiedPath, ...(noSearch ? ["--no-search"] : [])]);
  if (vr.code === 75) throw new Incomplete("Time limit reached during the verify search; progress saved.");
  if (vr.code === 4) throw new Stop("Joma login failed during the verify search.");
  if (vr.code === 5) throw new Stop("Joma asked for a two-factor code during verify.");
  if (vr.code !== 0) throw new Error(`verify failed (exit ${vr.code})`);
  const verified = readJson(verifiedPath);
  facts.verify = verified.verify;
  if (facts.verify.confirmedDropped.length > LIMITS.newlyDropped) {
    throw new Stop(`${facts.verify.confirmedDropped.length} shop products would become sold out because they left Joma (limit ${LIMITS.newlyDropped}).`);
  }

  const syncReport = path.join(runDir, "sync-report.json");
  const sr = await node(path.join(wt, "scripts", "joma-weekly-sync.mjs"), [verifiedPath, "--keep-unlisted-visible", "--write", "--report", syncReport]);
  facts.sync = readJson(syncReport);
  const stockProblems = facts.sync?.summary?.problems ?? [];
  if (sr.code !== 0 || stockProblems.length) {
    throw new Stop(`Stock sync safety stop: ${stockProblems.join("; ") || `exit ${sr.code}`}`);
  }

  facts.priceReport = path.join(runDir, "price-report.json");
  const prices = await node(path.join(wt, "scripts", "joma-weekly-prices.mjs"), [verifiedPath, baselinePath, facts.priceReport, "--write"]);
  if (prices.code !== 0) throw new Stop(`Joma pricing failed (exit ${prices.code}).`);
  facts.prices = readJson(facts.priceReport);

  const restoreOverrides = installOverrides();
  try {
    await stepAssortmentCheck(verified);
    await stepNewProducts(verified);
    await stepNewMedia(facts.newProducts?.rows || []);
  } finally {
    restoreOverrides();
  }

  const bake = await sh("npm", ["run", "-s", "bake:catalog"], { label: "bake:catalog" });
  if (bake.code !== 0) throw new Stop("npm run bake:catalog failed.");

  // The bake may only change the existing prices approved by the Joma price plan.
  const after = readJson(catalogPath);
  const expectedPrices = new Map(facts.prices.changes.map(({ code, newPrice }) => [code, `${newPrice}|${newPrice}`]));
  const unexpectedPrices = after.filter((p) => priceBefore.has(p.code) &&
    (expectedPrices.get(p.code) ?? priceBefore.get(p.code)) !== `${p.price}|${p.unitPrice}`).map((p) => p.code);
  if (unexpectedPrices.length) throw new Stop(`Baked prices differ from the price plan: ${list(unexpectedPrices, null, 20)}`);
  const lost = before.length - after.filter((p) => priceBefore.has(p.code)).length;
  if (lost) throw new Stop(`${lost} existing catalog rows disappeared during the apply.`);

  await runGuards();

  const changed = gitLines(["status", "--porcelain", "-uall"], wt);
  const unexpected = changed.filter((l) => !/^.. (data|public)\//.test(l));
  if (unexpected.length) throw new Stop(`Unexpected files changed: ${unexpected.join(", ")}`);
  facts.diffStat = git(["diff", "--stat"], wt).out.split(/\r?\n/).pop() || "no changes";
  return { sha, changed: changed.length };
}

async function dbSteps() {
  facts.db = [];
  if (skipDb) {
    facts.notes.push("Supabase steps skipped (--skip-db).");
    return;
  }
  const extra = dryRun ? ["--dry-run"] : [];
  for (const [name, script, report] of [
    ["sync-stock-db", "sync-stock-db.mjs"],
    ["add-new-products-db", "add-new-products-db.mjs"],
    ["sync-joma-prices-db", "sync-joma-prices-db.mjs", facts.priceReport],
  ]) {
    const r = await node(path.join(wt, "scripts", script), [...(report ? [report] : []), ...extra]);
    const j = lastJson(r.stdout);
    facts.db.push({ name, summary: `${r.code === 0 ? "ok" : `FAILED (exit ${r.code})`}${j ? ` ${JSON.stringify(j)}` : ""}` });
    if (r.code !== 0) throw new Error(`${name} failed (exit ${r.code}); git was not pushed. Rerun to retry.`);
  }
}

async function main() {
  await stepCrawl();
  prepareWorktree(); // lookup reads the current catalog
  await stepLookup();
  checkCrawl();

  if (dryRun) {
    const { changed } = await applyPhase();
    facts.git = `dry run: ${changed} files would change (${facts.diffStat}); not committed or pushed. File list: ${path.join(runDir, "changes.txt")}${flag("--keep-worktree") ? `; worktree kept at ${wt}` : ""}`;
    await dbSteps();
    finish("ok");
  }

  // Real run: apply on the newest main, commit, write Supabase, push. Baked
  // files are never rebased: if main moved meanwhile, the apply is redone on
  // the new main (fast: crawl and searches are cached), which is what
  // `git pull --rebase` would do, with the bake and guards rerun.
  for (let attempt = 1; ; attempt++) {
    if (attempt > 4) throw new Error("main kept moving during the apply; could not push after 4 tries. Rerun.");
    const { sha, changed } = await applyPhase();
    if (!changed) {
      facts.git = "nothing changed, no commit";
      await dbSteps();
      break;
    }
    git(["add", "-A", "data", "public"], wt);
    const day = path.basename(runDir).slice(0, 10);
    git(["commit", "-m", `Weekly Joma sync (${day})`, "-m", "Stock, availability and verified prices from the Joma B2B portal."], wt);
    git(["fetch", "origin", "main"], wt);
    if (git(["rev-parse", "origin/main"], wt).out !== sha) {
      log("main moved during the apply; redoing it on the newest main");
      continue;
    }
    await dbSteps();
    const push = git(["push", "origin", "HEAD:main"], wt, false);
    if (push.code === 0) {
      facts.git = `pushed ${git(["rev-parse", "--short", "HEAD"], wt).out} to main (${facts.diffStat})`;
      break;
    }
    log(`push rejected (${push.err}); redoing the apply on the newest main`);
  }
  fs.copyFileSync(verifiedPath, lastGoodPath);
  facts.notes.push(`Saved this crawl as next week's baseline: ${lastGoodPath}`);
  finish("ok");
}

try {
  saveRun();
  await main();
} catch (err) {
  if (err instanceof Stop) finish("stopped", err.message);
  else if (err instanceof Incomplete) finish("incomplete", err.message);
  else {
    log(err?.stack || String(err));
    finish("failed", String(err?.message || err));
  }
}
