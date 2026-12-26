// The build's own logs behind the signal buttons, and Reviews (items 3 and 4 of "THE ACTIVE BUILD"). OWNER WORDS
// 12-24 23:00 (verbatim in ~/keel-panel/JOB-MENUS.md, last entries): "diff , contra, drift are my logs that are normally
// part of my builds... guess this one doesn't have one? reviews.. not requests ,, mistyped."; "these buttons are for the
// user to have a quick glance without having to go back to arch and hunt line by line to see the problems"; "questions
// already has a log.. if you look at helm docs... that is where you find the data logs". 12-25 11:07: "if I switch builds
// the site should switch the data to the new active build stack".
// BOT WORDS (written 12-25 about 12:02 CST; friction log B96 to B99):
// - Diff, Contra and Drift are logs of the LOADED stack's own build, read on the PC from the checkout of the repository
//   Arch names for that stack, and shown by the PC's docs window opened at the log (#stack=<id>&log=<key>). The gap and
//   contra-diff log (the Keel stack's R3.28: "The builders can normally write a gap and contra-diff log in the build
//   stack, and it is committed to git") is two logs here, as the buttons were split since 12-23: Contra, an entry that
//   names a contra-diff or a difference; Diff, every other entry (a gap). A stack whose repository has no such log shows
//   no such button.
// - So that the buttons are right when a stack is loaded and before any docs window was opened: the page tells the site
//   the stack it loaded and the NAME of its repository (owner/name, never a folder), the site hands that to the PC in the
//   answer to the PC's own tick (the PC calls the site, never the other way), and the PC's tick names, a stack, how many
//   entries each of these logs holds and the day of the newest. Numbers, ids and days only.
// - Reviews are the lines of the loaded stack that Arch's own Review holds, read from Arch like the other queues: a line
//   with a review note, a line whose support changed, a line of the outline, blueprint or engineering spec with no pin.
// - Judgements: the Keel stack's R5.57 says "The judge writes its judgement in Arch": that is the verdict, which has its
//   button. Nothing else stands behind Judgements on any stack, so it is not shown (asked of the owner in B98).
// - No signal is read from the files an older config of the PC names for one build any more.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import * as docsLib from "../pc/docs.mjs";
import { call, folder, freePort, root, run } from "./help.mjs";

const page = readFileSync(join(root, "web/keel.html"), "utf8");
const lines = page.slice(page.indexOf("// <queues>"), page.indexOf("// </queues>"));
const { queues, signalOf } = new Function(`${lines}\nreturn { queues, signalOf };`)();
const window_ = readFileSync(join(root, "pc/docs.html"), "utf8");

const GAPS = "# Gap and contra-diff log\n\n## Block 3 · builder · 2027-01-14\n\n### E3.1 gap: the line names no port\nbody SECRET-BODY\n\n### E3.2 contra-diff: built with two files, the line says one\nbody\n\n## Block 4 · builder · 2027-01-15\n\n### E4.1 gap: no expected output\nbody\n";

test("the gap and contra-diff log of a build is two logs: Contra holds the contra-diffs, Diff every other entry, each keyed on its lines", () => {
  const { logs } = docsLib.logsOf({ contra: docsLib.contraOf(GAPS), checkout: "alpha" });
  const diff = logs.find((l) => l.key === "diff"), contra = logs.find((l) => l.key === "contra");
  assert.equal(diff.label, "Diff");
  assert.deepEqual(diff.rows.map((r) => r.lines[0]), ["E3.1", "E4.1"]);
  assert.deepEqual(contra.rows.map((r) => r.lines[0]), ["E3.2"]);
  assert.doesNotMatch(JSON.stringify(logs), /SECRET-BODY/);
  // a build with no such log says so in both, and counts nothing
  const none = docsLib.logsOf({ checkout: "beta" }).logs;
  assert.equal(none.find((l) => l.key === "diff").rows.length, 0);
  assert.match(none.find((l) => l.key === "diff").none, /No gap and contra-diff log/);
});

test("the counts the PC's tick carries of a stack's own logs: how many entries and the day of the newest, and only of a log that holds any", () => {
  const docs = docsLib.logsOf({ contra: docsLib.contraOf(GAPS), said: [{ n: 1, kind: "flag", from: "obs", to: "orch", text: "E3.1 drifted", at: "2027-01-15T10:00:00.000Z" }], checkout: "alpha" });
  assert.deepEqual(docsLib.countsOf(docs), { diff: [2, "2027-01-15"], contra: [1, "2027-01-14"], drift: [1, "2027-01-15T10:00:00.000Z"] });
  assert.deepEqual(docsLib.countsOf(docsLib.logsOf({ checkout: "" })), {});
});

// BOT WORDS 12-26 (the web builder seat outside tmux; Judgements was shown on no stack since 12-25, B98, on his 12-26
// words that no button is taken away): a judgement is each verdict the judge gave, which Arch keeps in the stack's
// versions (the docs' log "Verdicts: every verdict, from its versions"); Verdicts on the page are the standing ones. The
// PC can count them only for a stack whose history was handed to it, and says so by sending the count, 0 included.
test("the tick carries how many judgements a stack holds once its history was handed: every verdict given, 0 included", () => {
  const rev = (n, action, stamp) => ({ rev: n, action, stamp, author: "Some-judge" });
  const arch = { stack: "Any", rows: [], revs: [rev(3, "Verdict E1.1 · progress 2/3", "2027-01-15 08:00:00"), rev(4, "Line E1.1 changed", "2027-01-15 08:30:00"), rev(5, "Verdict E1.1 · pass 3/3", "2027-01-15 09:00:00")] };
  assert.deepEqual(docsLib.countsOf(docsLib.logsOf({ arch, checkout: "" })), { judgements: [2, "2027-01-15T09:00:00.000Z"] });
  assert.deepEqual(docsLib.countsOf(docsLib.logsOf({ arch: { stack: "Any", rows: [], revs: [] }, checkout: "" })), { judgements: [0, ""] });
  // the standing verdicts alone (no history handed) are not the judgements: nothing is sent
  assert.deepEqual(docsLib.countsOf(docsLib.logsOf({ arch: { stack: "Any", rows: [{ id: "E1.1", verdict: { v: "pass", stamp: "2027-01-15 09:00:00", by: "j", rev: 5 } }] }, checkout: "" })), {});
});

test("the docs window opens at one log when its address names it (#log=), and keeps the stack", () => {
  assert.match(window_, /get\('log'\)/);
  assert.match(window_, /one = /);
});

// ---- the page
const row = (id, more = {}) => ({ id, pins: id[0] === "L" ? [] : [{ id: "L1" }], review: "", ...more });

test("Reviews are the lines of the loaded stack that Arch's own Review holds: a review note, a support that changed, a missing pin", () => {
  const rows = [row("L1"), row("R1.1"), row("R1.2", { review: "Check source references L9" }), row("B2.1", { pins: [{ id: "R1.1", stale: true }] }), row("E3.1", { pins: [] }), row("L2", { review: "Load warning: renumbered" })];
  const q = queues(rows, [], {});
  assert.equal(q.requests.n, 4);
  assert.deepEqual(q.requests.entries.map((e) => e.id).sort(), ["B2.1", "E3.1", "L2", "R1.2"]);
  assert.match(q.requests.entries.find((e) => e.id === "R1.2").text, /Check source references L9/);
  assert.match(q.requests.entries.find((e) => e.id === "B2.1").text, /Support changed/);
  assert.match(q.requests.entries.find((e) => e.id === "E3.1").text, /Missing pin/);
  assert.deepEqual(signalOf("requests", q, null, {}).slice(0, 1), [4]);
  assert.equal(signalOf("requests", q, null, {})[2], "arch");
  // MENDED 12-26 about 01:25 CST (owner 12-26: no button is taken away because a build holds nothing of its kind; the
  // whole reason stands in tests/queues.test.mjs): a stack whose lines Arch holds nothing on shows Reviews 0; one not
  // read yet shows the button with no number
  assert.deepEqual(signalOf("requests", queues([row("L1"), row("R1.1")], [], {}), null, {}), [0, 0, "arch"]);
  assert.deepEqual(signalOf("requests", queues(null, [], {}), null, {}), [null, 0, "arch"]);
});

// MENDED 12-26 about 01:25 CST: the name and the last five lines held "shown when the log holds an entry", "no button",
// "nothing stands behind Judgements on any stack". Owner 12-26 (whole in tests/queues.test.mjs): the buttons stay on
// every stack. What stands: the counts are the loaded stack's own as its PC counts them, new when one came since.
test("Diff, Contra and Drift are the loaded stack's own logs as its PC counts them: always shown, 0 when it counted none, new when one came since it was opened", () => {
  const q = queues([], [], {});
  const logs = { diff: [36, "2027-01-15"], contra: [2, "2027-01-14"] };
  assert.deepEqual(signalOf("diff", q, logs, {}), [36, 1, "docs"]);
  assert.deepEqual(signalOf("diff", q, logs, { diff: "2027-01-15" }), [36, 0, "docs"]);
  assert.deepEqual(signalOf("contra", q, logs, { contra: "2027-01-13" }), [2, 1, "docs"]);
  assert.deepEqual(signalOf("drift", q, logs, {}), [0, 0, "docs"]);
  // the PC counted the stack and holds none: 0; it has not counted it (not running, or the stack not told yet): no number
  for (const key of ["diff", "contra", "drift"]) assert.deepEqual(signalOf(key, q, {}, {}), [0, 0, "docs"], key);
  for (const key of ["diff", "contra", "drift"]) assert.deepEqual(signalOf(key, q, null, {}), [null, 0, "docs"], key);
  // Judgements: the number only when the PC holds the stack's history
  assert.deepEqual(signalOf("judgements", q, logs, {}), [null, 0, "docs"]);
});

test("the page reads the counts of the loaded stack alone from the tick, opens the PC's docs at the log, and reads no signal of an older config", () => {
  assert.match(page, /tick\??\.logs\?\.\[archStack\??\.id\]/);
  assert.match(page, /'\/docs#stack=' \+ encodeURIComponent\(archStack\.id\) \+ '&log=' \+/);
  assert.doesNotMatch(page, /tick\??\.signals|'\/log\/'/);
  assert.doesNotMatch(lines, /Keel|pulse|\.md|\.jsonl|\/home\//i);
});

test("the page tells the site the stack it loaded and the name of its repository, never a folder", () => {
  assert.match(page, /send\('\/direct\/loaded', \{ id/);
  const named = new Function(`${page.slice(page.indexOf("// <named>"), page.indexOf("// </named>"))}\nreturn repoName;`)();
  assert.equal(named({ repo: "git@github.com:Acme/alpha.git", local: { root: "/home/u/alpha" } }), "Acme/alpha");
  assert.equal(named({ repo: "https://github.com/Acme/alpha", local: null }), "Acme/alpha");
  assert.equal(named({ repo: "Acme/alpha" }), "Acme/alpha");
  // a stack kept in local git only is named by a folder in Arch: nothing of it is told
  assert.equal(named({ repo: "/home/u/alpha", local: { root: "/home/u/alpha" } }), "");
  assert.equal(named({ repo: "/home/u/alpha" }), "");
  assert.equal(named({ repo: "C:\\work\\alpha" }), "");
  assert.equal(named(null), "");
});

// ---- the site
async function site(t) {
  const keelPort = await freePort();
  const keel = createServer((req, res) => {
    const token = (req.headers.authorization ?? "").slice(7);
    res.writeHead(token.startsWith("owner-") ? 200 : 401, { "content-type": "application/json" });
    res.end(JSON.stringify({ signIns: [{ account: token === "owner-token-of-bolt-0123456789" ? "bolt" : "acme", name: "ann" }] }));
  }).listen(keelPort, "127.0.0.1");
  t.after(() => keel.close());
  const port = await freePort();
  await run(t, "server.mjs", [], { DIRECT_PORT: String(port), DIRECT_KEEL: `http://127.0.0.1:${keelPort}`, DIRECT_DATA: folder() }, port);
  const at = `http://127.0.0.1:${port}/direct`;
  const signIn = async (token) => ((await call(`${at}/in`, { method: "POST", body: { token } })).headers.get("set-cookie") ?? "").split(";")[0];
  const connect = async (cookie) => {
    const { code } = (await call(`${at}/code`, { method: "POST", body: {}, headers: { cookie } })).json;
    return (await call(`${at}/pair`, { method: "POST", body: { code, pc: "desk" } })).json.key;
  };
  const ping = (key) => call(`${at}/ping`, { method: "POST", body: { workers: [] }, headers: { authorization: `Bearer ${key}` } });
  return { at, signIn, connect, ping };
}

test("the site hands the PC, in the answer to the PC's own tick, the stacks the pages of its account loaded: id, title and the repository's name", async (t) => {
  const { at, signIn, connect, ping } = await site(t);
  const cookie = await signIn("owner-token-of-acme-0123456789"), key = await connect(cookie);
  const other = await signIn("owner-token-of-bolt-0123456789"), otherKey = await connect(other);
  const loaded = (body, c = cookie) => call(`${at}/loaded`, { method: "POST", body, headers: c ? { cookie: c } : {} });
  assert.equal((await loaded({ id: "s-a", title: "Alpha", repo: "Acme/alpha" }, "")).status, 401);
  assert.equal((await ping(key)).json.stacks, undefined);
  assert.equal((await loaded({ id: "s-a", title: "Alpha", repo: "Acme/alpha" })).status, 200);
  assert.equal((await loaded({ id: "s-b", title: "Beta", repo: "" })).status, 200);
  assert.equal((await loaded({ id: "s-a", title: "Alpha 2", repo: "Acme/alpha" })).status, 200); // loaded again: once, the newest
  assert.deepEqual((await ping(key)).json.stacks, [{ id: "s-b", title: "Beta", repo: "" }, { id: "s-a", title: "Alpha 2", repo: "Acme/alpha" }]);
  // another account's PC is told nothing of it
  assert.equal((await ping(otherKey)).json.stacks, undefined);
  // a folder, a control character or a made-up id is refused, and nothing of it is kept
  for (const bad of [{ id: "s-c", title: "C", repo: "/home/u/c" }, { id: "s-c", title: "C", repo: "C:\\work\\c" }, { id: "s c", title: "C", repo: "" }, { id: "s-c", title: "C\u0000", repo: "" }, { id: "s-c", title: "", repo: "" }, { id: "s-c", title: "C", repo: "a/b/c" }, { id: "s-c", title: "C", repo: 7 }])
    assert.equal((await loaded(bad)).status, 400, JSON.stringify(bad));
  assert.equal((await ping(key)).json.stacks.length, 2);
  // the newest twelve are kept
  for (let i = 0; i < 14; i += 1) await loaded({ id: `s-${i}`, title: `S${i}`, repo: "" });
  const kept = (await ping(key)).json.stacks;
  assert.equal(kept.length, 12);
  assert.equal(kept.at(-1).id, "s-13");
});

// ---- the PC
function checkout(origin, gaps) {
  const dir = folder();
  const git = (...args) => execFileSync("git", ["-C", dir, ...args]);
  git("init", "-q", "-b", "main");
  git("config", "user.name", "b");
  git("config", "user.email", "b@test");
  git("remote", "add", "origin", origin);
  mkdirSync(join(dir, "log"), { recursive: true });
  writeFileSync(join(dir, "log", gaps ? "gap-and-contra-diff.md" : "other.md"), gaps ?? "nothing\n");
  git("add", ".");
  git("commit", "-q", "-m", "one");
  return dir;
}

test("a PC told the stacks its account loaded counts each one's own logs in its tick, from the checkout of the repository named, and shows that stack's docs with no window opened before", async (t) => {
  const alpha = checkout("git@github.com:Acme/alpha.git", GAPS), beta = checkout("git@github.com:Acme/beta.git", null);
  const home = folder(), port = await freePort(), sitePort = await freePort(), pings = [];
  for (const [name, cwd] of [["-alpha", alpha], ["-beta", beta]]) {
    mkdirSync(join(home, ".claude", "projects", name), { recursive: true });
    writeFileSync(join(home, ".claude", "projects", name, "2027-01-15T09:00:00.000Z.jsonl"), JSON.stringify({ type: "user", cwd, timestamp: "2027-01-15T09:00:00.000Z" }) + "\n");
  }
  const told = [{ id: "s-a", title: "Alpha", repo: "Acme/alpha" }, { id: "s-b", title: "Beta", repo: "Acme/beta" }, { id: "s-c", title: "Gamma", repo: "Acme/nowhere" }, { id: "s-d", title: "Delta", repo: "" }, { id: "../x", title: "Bad", repo: "Acme/alpha" }];
  const fake = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    if (req.url === "/direct/ping") pings.push(JSON.parse(text));
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify(req.url === "/direct/pair" ? { key: "the-key-of-this-pc", account: "acme" } : req.url === "/direct/ping" ? { stacks: told } : { account: "acme" }));
  }).listen(sitePort, "127.0.0.1");
  t.after(() => fake.close());
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: `http://127.0.0.1:${sitePort}`, port }));
  await run(t, "pc/direct-connection.mjs", [], { DIRECT_HOME: home, HOME: home, XDG_RUNTIME_DIR: home }, port);
  const at = `http://localhost:${port}`, post = (path, body) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin: at } });
  assert.equal((await post("pair", { code: "c" })).status, 200);
  let last = null;
  for (let i = 0; i < 100 && !(last = pings.at(-1))?.logs?.["s-a"]; i += 1) await new Promise((done) => setTimeout(done, 100));
  assert.deepEqual(last?.logs, { "s-a": { diff: [2, "2027-01-15"], contra: [1, "2027-01-14"] }, "s-b": {}, "s-c": {}, "s-d": {} });
  assert.doesNotMatch(JSON.stringify(last), /SECRET-BODY|gap: the line|direct-test-/); // numbers, ids and days: no entry's words, no folder
  const docs = (await post("docs", { stack: "s-a" })).json;
  assert.equal(docs.stack.name, "Alpha");
  assert.deepEqual(docs.logs.find((l) => l.key === "contra").rows.map((r) => r.lines[0]), ["E3.2"]);
  assert.equal((await post("docs", { stack: "s-b" })).json.logs.find((l) => l.key === "diff").rows.length, 0);
  // a stack the site never named, and one whose id is no id, have no docs here
  assert.equal((await post("docs", { stack: "s-z" })).json.stack, null);
});
