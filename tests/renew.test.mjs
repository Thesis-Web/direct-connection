// Renewing the half on the PC. OWNER WORDS, 12-23: "there needs to be a way for a person on the site to refresh it...
// tie it to the browser refresh button so when we refresh the browser both the droplet and connected are refreshed."
// BOT WORDS, the way: a load of the page asks once; the PC learns it in the answer to its next tick, takes the package
// of the site (checked against the version the site names) or, run from git, its own files, and starts again by itself
// in the process the user started, so it renews in a bare tmux pane as well as under systemd.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { codeOf, unpack, versionOf } from "../pc/version.mjs";
import { call, folder, freePort, root, run } from "./help.mjs";

const pc = join(root, "pc");
const current = versionOf(codeOf(pc));
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(what, ms = 15_000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) if (what()) return true;
  return Boolean(what());
}

// A copy of the half on the PC as the package unpacks it, but old: one file is not the site's, and one is gone since.
function oldCopy(at = join(folder(), "direct-connection")) {
  mkdirSync(at, { recursive: true });
  for (const [name, text] of codeOf(pc)) writeFileSync(join(at, name), text);
  writeFileSync(join(at, "window.html"), `${readFileSync(join(pc, "window.html"), "utf8")}<!-- old -->\n`);
  writeFileSync(join(at, "gone.mjs"), "// a file the package no longer has\n");
  return at;
}
// A site that answers each tick with the version it names (none until it is set), and hands out its package.
async function site(t, pack = readFileSync(join(root, "direct-connection.tgz"))) {
  const port = await freePort();
  const own = { renew: undefined, got: [] };
  const server = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    own.got.push({ path: req.url, body: text ? JSON.parse(text) : null });
    if (req.url === "/direct/direct-connection.tgz") {
      res.writeHead(200, { "content-type": "application/gzip" });
      return res.end(pack);
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url === "/direct/ping" && own.renew ? { renew: own.renew } : {}));
  }).listen(port, "127.0.0.1");
  t.after(() => server.close());
  own.url = `http://127.0.0.1:${port}`;
  own.pings = () => own.got.filter((one) => one.path === "/direct/ping");
  own.fetched = () => own.got.filter((one) => one.path === "/direct/direct-connection.tgz").length;
  return own;
}
// The half started from a folder, already connected, with one log it watches.
async function half(t, file, url) {
  const home = folder();
  const port = await freePort();
  const log = join(home, "friction.md");
  writeFileSync(log, "### one\n");
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: url, port, build: "Try", type: true, logs: { friction: { label: "Friction", path: log, entry: "^### (.*)" } } }));
  writeFileSync(join(home, "key.json"), JSON.stringify({ key: "the-key-of-this-pc", account: "acme" }));
  const child = await run(t, file, [], { DIRECT_HOME: home, HOME: home, XDG_RUNTIME_DIR: home }, port);
  return { child, port, log };
}

test("the version is a hash of the code of the half, the same in the folder and in the package", () => {
  assert.match(current, /^[0-9a-f]{16}$/);
  // Mended 12-23: the half has a new file, clis.mjs (owner: any user's LLM, not Claude Code only); it is code of the half.
  // Mended again 12-23: watch.mjs, the token watch of the PC (owner 20:34: "all the features of my token watch there").
  // Mended again 12-23 21:20: ledger.mjs, the ledger the PC keeps for the one-click docs (owner 20:18, his answer to Q1).
  // Mended again 12-23 21:11: docs.mjs and docs.html, the PC's docs window (slice e2 of the one-click docs).
  // Mended again 12-23 21:20: pack.mjs, the Audit pack the PC makes and seals (slice e3).
  assert.deepEqual([...codeOf(pc).keys()].sort(), ["clis.mjs", "direct-connection.mjs", "docs.html", "docs.mjs", "ledger.mjs", "pack.mjs", "run.mjs", "seat.mjs", "version.mjs", "watch.mjs", "window.html"]);
  assert.equal(versionOf(unpack(readFileSync(join(root, "direct-connection.tgz")))), current);
  assert.notEqual(versionOf(codeOf(oldCopy())), current);
});

test("asked to renew, a half from the package takes the package of the site, checks it, and starts again with it", async (t) => {
  const at = oldCopy();
  const old = versionOf(codeOf(at));
  const s = await site(t);
  s.renew = current;
  const { child, port } = await half(t, join(at, "direct-connection.mjs"), s.url);
  assert.ok(await until(() => s.pings().some(({ body }) => body.version === old)), "first it ticks as it is");
  assert.ok(await until(() => s.pings().some(({ body }) => body.version === current)), "then as the version of the site");
  assert.equal(versionOf(codeOf(at)), current);
  assert.ok(!existsSync(join(at, "gone.mjs")), "a file the package no longer has is gone");
  assert.equal(s.fetched(), 1);
  assert.equal(child.exitCode, null, "the process the user started still runs");
  assert.equal((await call(`http://localhost:${port}/`)).status, 200);
});

test("a package that is not the version the site names is not taken", async (t) => {
  const at = oldCopy();
  const old = versionOf(codeOf(at));
  const s = await site(t);
  s.renew = "0123456789abcdef";
  const { child } = await half(t, join(at, "direct-connection.mjs"), s.url);
  assert.ok(await until(() => s.fetched() > 0));
  await sleep(1500);
  assert.equal(versionOf(codeOf(at)), old);
  assert.ok(existsSync(join(at, "gone.mjs")));
  assert.equal(child.exitCode, null);
  assert.ok(s.pings().every(({ body }) => body.version === old));
});

test("run from git, a half is never written over: it starts again on its own files", async (t) => {
  const repo = folder();
  const at = oldCopy(join(repo, "pc"));
  const g = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" });
  g("init", "-q", "-b", "main");
  g("add", ".");
  g("commit", "-q", "-m", "old");
  const old = versionOf(codeOf(at));
  const s = await site(t);
  const { child, log } = await half(t, join(at, "direct-connection.mjs"), s.url);
  assert.ok(await until(() => s.pings().some(({ body }) => body.version === old)));
  // As a pull would: the files are new, the half that runs is not.
  writeFileSync(join(at, "window.html"), readFileSync(join(pc, "window.html")));
  g("rm", "-q", "pc/gone.mjs");
  s.renew = "0123456789abcdef";
  writeFileSync(log, "### one\n### two\n");
  assert.ok(await until(() => s.pings().some(({ body }) => body.version === current)), "it runs its own new files");
  assert.equal(s.fetched(), 0, "the package of the site is not taken");
  assert.deepEqual(g("status", "--porcelain").split("\n").filter(Boolean).sort(), ["D  pc/gone.mjs", " M pc/window.html"].sort());
  assert.equal(child.exitCode, null);
});

test("stopping the process the user started stops the half, by a signal or when it is killed", async (t) => {
  for (const signal of ["SIGTERM", "SIGKILL"]) {
    const s = await site(t);
    const { child, port } = await half(t, join(pc, "direct-connection.mjs"), s.url);
    child.kill(signal);
    await once(child, "exit");
    let gone = false;
    for (let i = 0; i < 30 && !gone; i += 1) {
      gone = await fetch(`http://127.0.0.1:${port}/`).then(() => false, () => true);
      if (!gone) await sleep(100);
    }
    assert.ok(gone, `${signal}: the half still answers on its port`);
  }
});
