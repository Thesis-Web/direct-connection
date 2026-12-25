// The half on the PC (pc/direct-connection.mjs): it serves this machine only,
// and sends the site the tick and nothing else.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { codeOf, versionOf } from "../pc/version.mjs";
import { call, folder, freePort, run } from "./help.mjs";

// The status of a call that names another host: fetch does not let a host be named.
const asHost = (port, host, path) =>
  new Promise((done, failed) => {
    request({ host: "127.0.0.1", port, path, headers: { host } }, (res) => done(res.statusCode))
      .on("error", failed)
      .end();
  });

// A site that takes what a PC sends, and a PC with one log of two entries.
async function pc(t, more = {}) {
  const sitePort = await freePort();
  const got = [];
  const site = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    got.push({ path: req.url, key: req.headers.authorization, body: JSON.parse(text || "{}") });
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url === "/direct/pair" ? { key: "the-key-of-this-pc", account: "acme" } : { account: "acme" }));
  }).listen(sitePort, "127.0.0.1");
  t.after(() => site.close());
  const home = folder();
  const port = await freePort();
  // Mended 12-25 12:34 CST (tests/oldconfig.test.mjs): the config is the site and the port; it named a build and a log file before.
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: `http://127.0.0.1:${sitePort}`, port, ...more }));
  const env = { DIRECT_HOME: home, HOME: home, XDG_RUNTIME_DIR: home };
  await run(t, "pc/direct-connection.mjs", [], env, port);
  const at = `http://localhost:${port}`;
  const own = { origin: at };
  const ticks = async () => {
    for (let i = 0; i < 60 && !got.some((one) => one.path === "/direct/ping"); i += 1) await new Promise((done) => setTimeout(done, 100));
    return got.filter((one) => one.path === "/direct/ping");
  };
  return { at, own, home, got, ticks, port };
}

test("it listens on this machine only, under its own name", async (t) => {
  const { at, port } = await pc(t);
  assert.equal((await call(`${at}/`)).status, 200);
  assert.equal(await asHost(port, `localhost:${port}`, "/"), 200);
  assert.equal(await asHost(port, "exnulla.com", "/"), 403);
  assert.equal(await asHost(port, `evil.test:${port}`, "/api/stream"), 403);
});

test("no page of the web can type to a worker or read a screen", async (t) => {
  const { at } = await pc(t);
  for (const origin of ["https://exnulla.com", "http://evil.test", undefined]) {
    const headers = origin ? { origin } : {};
    assert.equal((await call(`${at}/api/type`, { method: "POST", body: { worker: "builder", text: "hi" }, headers })).status, 403, String(origin));
    assert.equal((await call(`${at}/api/earlier`, { method: "POST", body: { worker: "builder" }, headers })).status, 403, String(origin));
  }
  assert.equal((await call(`${at}/api/stream`, { headers: { "sec-fetch-site": "cross-site" } })).status, 403);
  const page = await call(`${at}/`);
  assert.equal(page.headers.get("x-frame-options"), "DENY");
  assert.equal(page.headers.get("access-control-allow-origin"), null);
});

test("a prompt to a worker that does not live is refused with the reason", async (t) => {
  const { at, own } = await pc(t);
  const got = await call(`${at}/api/type`, { method: "POST", body: { worker: "nobody", text: "hi" }, headers: own });
  assert.equal(got.status, 409);
  assert.match(got.json.error, /nobody/);
});

test("before it is connected it sends the site nothing", async (t) => {
  const { got } = await pc(t);
  await new Promise((done) => setTimeout(done, 1500));
  assert.deepEqual(got, []);
});

test("connecting keeps the key on this PC, for the user alone", async (t) => {
  const { at, own, home, got } = await pc(t);
  assert.equal((await call(`${at}/api/who`, { method: "POST", body: { code: "c1" }, headers: own })).json.account, "acme");
  assert.equal((await call(`${at}/api/pair`, { method: "POST", body: { code: "c1" }, headers: own })).json.account, "acme");
  assert.equal(got.at(-1).path, "/direct/pair");
  assert.equal(JSON.parse(readFileSync(join(home, "key.json"), "utf8")).key, "the-key-of-this-pc");
  assert.equal(statSync(join(home, "key.json")).mode & 0o077, 0);
});

test("the tick holds lights and counts, and no text of a log, a screen or a prompt", async (t) => {
  const { at, own, ticks } = await pc(t);
  await call(`${at}/api/pair`, { method: "POST", body: { code: "c1" }, headers: own });
  const [first] = await ticks();
  assert.equal(first.key, "Bearer the-key-of-this-pc");
  // Mended 12-23 for the Helm (owner: tokens per worker, today and in all, of any LLM's CLI): still counts only, now also
  // of each worker ("spent") and the date they are counted from ("since"); each worker names its CLI and how long it has
  // been quiet.
  // Mended 12-23 for the Helm's token watch (OWNER WORDS 20:34: "all the features of my token watch there"): the tick
  // also holds "watch", the figures of every session on this PC (numbers and names only, tests/watch.test.mjs).
  // Mended 12-25 12:34 CST (owner 12-24 23:00: "the whole ... Keel app is for the active build"; tests/oldconfig.test.mjs):
  // the tick names no build, no date typed in a file, no log file, no repository and no Arch sign-in of the PC: build,
  // git, reread, signals, since, stack, tokens (by role) and working are gone. No page read them any more.
  assert.deepEqual(Object.keys(first.body).sort(), ["logs", "port", "spent", "version", "watch", "workers"]);
  assert.deepEqual(Object.keys(first.body.watch).sort(), ["limits", "now", "rows", "shells", "total"]);
  assert.equal(first.body.version, versionOf(codeOf(join(import.meta.dirname, "..", "pc"))));
  for (const worker of first.body.workers) {
    // Mended 12-24 about 21:30 (owner, "THE BIG MISS": "those workers are cred's into that stack,, they are tied to it"): each
    // worker also names the Arch login it signs in with ("login": the name only), tests/anystack.test.mjs.
    assert.deepEqual(Object.keys(worker).sort(), ["cli", "id", "kind", "login", "quiet", "role", "state", "step", "window", "worker"]);
  }
});

// Taken out 12-25 12:34 CST, two tests of the one build an older config named (tests/oldconfig.test.mjs holds that none
// of it is read): "the Git tab gets the GitHub address from an ssh host alias ..." (the tick's `git`, read from
// config.repo: since 12-24 the Git tab asks Arch for the open stack's repository, and tests/buildlogs.test.mjs holds the
// forms of an address in `named`), and "a log is read here, and what is new is counted until it is opened" (a log file
// named in config.logs: the logs are the loaded stack's own, in the docs of this PC, tests/buildlogs.test.mjs).

test("--unit prints a systemd user unit that starts this PC half with the PC, and writes nothing", async () => {
  const { spawnSync } = await import("node:child_process");
  const { existsSync, readdirSync } = await import("node:fs");
  const home = folder();
  const out = spawnSync(process.execPath, [join(import.meta.dirname, "..", "pc", "direct-connection.mjs"), "--unit"], { encoding: "utf8", env: { ...process.env, DIRECT_HOME: join(home, "dc") } });
  assert.equal(out.status, 0, out.stderr);
  const script = join(import.meta.dirname, "..", "pc", "direct-connection.mjs");
  assert.ok(out.stdout.split("\n").includes(`ExecStart="${process.execPath}" "${script}"`), out.stdout);
  for (const line of ["[Unit]", "[Service]", "Restart=on-failure", "[Install]", "WantedBy=default.target"]) assert.ok(out.stdout.split("\n").includes(line), line);
  assert.match(out.stdout, /^Environment="PATH=[^"]+"$/m);
  assert.ok(!existsSync(join(home, "dc")));
  assert.deepEqual(readdirSync(home), []);
});

// Taken out 12-25 12:34 CST: "the verdicts are read from Arch on this PC and shown as a log here" (the PC signed in to
// ONE stack with a reader login typed in its config). The verdicts of the loaded stack are a card on the page and a
// log in the docs of this PC, handed by the page with the visitor's own sign-in (tests/queues.test.mjs,
// tests/stackdocs.test.mjs); the PC signs in to no Arch on its own (tests/oldconfig.test.mjs).
