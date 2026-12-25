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
  writeFileSync(join(home, "friction.md"), "### first SECRET-TEXT-OF-A-LOG\nbody\n### second\nbody\n");
  writeFileSync(
    join(home, "config.json"),
    JSON.stringify({ site: `http://127.0.0.1:${sitePort}`, port, build: "Try", type: true, logs: { friction: { label: "Friction", path: join(home, "friction.md"), entry: "^### (.*)" } }, ...more }),
  );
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
  assert.deepEqual(Object.keys(first.body).sort(), ["build", "git", "logs", "port", "reread", "signals", "since", "spent", "stack", "tokens", "version", "watch", "workers", "working"]);
  assert.deepEqual(Object.keys(first.body.watch).sort(), ["limits", "now", "rows", "shells", "total"]);
  assert.equal(first.body.build, "Try");
  assert.equal(first.body.version, versionOf(codeOf(join(import.meta.dirname, "..", "pc"))));
  assert.deepEqual(first.body.signals.friction, [2, 0]);
  assert.ok(!JSON.stringify(first.body).includes("SECRET-TEXT"));
  for (const worker of first.body.workers) {
    // Mended 12-24 about 21:30 (owner, "THE BIG MISS": "those workers are cred's into that stack,, they are tied to it"): each
    // worker also names the Arch login it signs in with ("login": the name only), tests/anystack.test.mjs.
    assert.deepEqual(Object.keys(worker).sort(), ["cli", "id", "kind", "login", "quiet", "role", "state", "step", "window", "worker"]);
  }
});

// Owner, 12-23: "on the keel site with pc connected the git tab doesn't work". His build's origin is an ssh host
// alias (git@github.com-<alias>:Owner/Repo.git); the tick carried no GitHub address for it, so the tab said none.
test("the Git tab gets the GitHub address from an ssh host alias, an ssh, an https address; none for another host", async (t) => {
  const forms = [
    ["git@github.com-thesisweb:Acme/Build.git", "https://github.com/Acme/Build"],
    ["git@github.com:Acme/Build.git", "https://github.com/Acme/Build"],
    ["ssh://git@github.com/Acme/Build.git", "https://github.com/Acme/Build"],
    ["https://github.com/Acme/Build", "https://github.com/Acme/Build"],
    ["git@gitlab.com:Acme/Build.git", ""],
  ];
  for (const [remote, web] of forms) {
    const repo = folder();
    const g = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { stdio: "ignore" });
    g("init", "-q", "-b", "main");
    g("commit", "-q", "--allow-empty", "-m", "first");
    g("remote", "add", "origin", remote);
    const { at, own, ticks } = await pc(t, { repo });
    await call(`${at}/api/pair`, { method: "POST", body: { code: "c1" }, headers: own });
    const [first] = await ticks();
    assert.equal(first.body.git?.web, web, remote);
    assert.equal(first.body.git?.branch, "main", remote);
  }
});

test("a log is read here, and what is new is counted until it is opened", async (t) => {
  const { at, own, home, ticks } = await pc(t);
  await call(`${at}/api/pair`, { method: "POST", body: { code: "c1" }, headers: own });
  await ticks();
  writeFileSync(join(home, "friction.md"), "### first\n### second\n### third\n");
  let last;
  for (let i = 0; i < 80; i += 1) {
    last = (await ticks()).at(-1).body.signals.friction;
    if (last[0] === 3) break;
    await new Promise((done) => setTimeout(done, 100));
  }
  assert.deepEqual(last, [3, 1]);
  await call(`${at}/api/seen`, { method: "POST", body: { signal: "friction" }, headers: own });
  for (let i = 0; i < 40 && last[1] !== 0; i += 1) {
    await new Promise((done) => setTimeout(done, 100));
    last = (await ticks()).at(-1).body.signals.friction;
  }
  assert.deepEqual(last, [3, 0]);
});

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

// Owner, 12-23 (his list): "verdict button- could it not be a log of the verdicts like everything else? I couldn't get
// to the actual verdicts with the current flow we have." The PC reads them from Arch with its own sign-in and shows them
// as a log here, each with the way to its line in Arch; the site still gets the count only.
test("the verdicts are read from Arch on this PC and shown as a log here; the tick holds their count only", async (t) => {
  const archPort = await freePort();
  const arch = createServer(async (req, res) => {
    for await (const _ of req);
    const rows = [
      { id: "E1.1", text: "first", verdict: { v: "pass", met: 3, of: 3, by: "judge-1", rev: 6, stamp: "2026-12-23 10:00:00" } },
      { id: "E1.2", text: "second", verdict: { v: "fail", by: "judge-1", rev: 7, stamp: "2026-12-23 11:00:00", stale: true, marked: { why: "SECRET-WHY" } } },
      { id: "E1.3", text: "third" },
      { id: "B1", text: "not a spec line" },
    ];
    const answers = { "/api/login": { token: "arch-token", stacks: [{ id: "s1", title: "Mill" }] }, "/api/revision": { rev: 7 }, "/api/state": { rev: 7, rows } };
    res.writeHead(answers[req.url] ? 200 : 404, { "content-type": "application/json" });
    res.end(JSON.stringify(answers[req.url] ?? {}));
  }).listen(archPort, "127.0.0.1");
  t.after(() => arch.close());
  const passFile = join(folder(), "pass");
  writeFileSync(passFile, "reader-password-123\n");
  const archUrl = `http://127.0.0.1:${archPort}`;
  const { at, own, ticks } = await pc(t, { arch: { url: archUrl, stack: "Mill", user: "reader", passFile } });
  await call(`${at}/api/pair`, { method: "POST", body: { code: "c1" }, headers: own });
  let last;
  for (let i = 0; i < 80; i += 1) {
    last = (await ticks()).at(-1).body;
    if (last.signals.verdicts) break;
    await new Promise((done) => setTimeout(done, 100));
  }
  assert.deepEqual(last.signals.verdicts, [2, 0]);
  assert.ok(!JSON.stringify(last).includes("SECRET-WHY") && !JSON.stringify(last).includes("judge-1"));
  // What the window of the log reads: the first message of the stream of this PC.
  const answer = await fetch(`${at}/api/stream`);
  const reader = answer.body.getReader();
  let text = "";
  while (!text.includes("\n\n")) text += new TextDecoder().decode((await reader.read()).value);
  await reader.cancel();
  const things = new Map(JSON.parse(text.split("\n").find((line) => line.startsWith("data: ")).slice(6)));
  const log = things.get("signal:verdicts");
  assert.equal(log.label, "Verdicts");
  assert.equal(log.n, 2);
  assert.deepEqual(log.entries.map((e) => e.at), ["2026-12-23T10:00:00Z", "2026-12-23T11:00:00Z"]);
  assert.match(log.entries[0].text, /E1\.1.*pass 3\/3/);
  assert.match(log.entries[1].text, /E1\.2.*fail.*stale/);
  assert.match(log.entries[1].more, /judge-1.*r7/);
  // Arch opens a stack by its id; it has no way yet to open at one line, so the line is named in the entry.
  assert.equal(log.entries[1].link, `${archUrl}/arch/#stack=s1`);
});
