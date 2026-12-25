// The docs are the LOADED stack's (item 2 of "THE ACTIVE BUILD"). OWNER WORDS 12-25 11:07 (verbatim in
// ~/keel-panel/JOB-MENUS.md): "fixing the worker run lights on helm which are not working with the active build like they
// should on helm, the same with docs, basically both keel and helm were hard coded just for keel ... right now pulse or
// (market intelligence Engine is active so all the docs, workers, handlers displayed and served should be for that build
// stack, if I changed to Keel, or malbolge the helm and keel data served would be the data for those buildsstacks".
// BOT WORDS (written 12-25 about 11:36 CST): the docs window is opened WITH a stack (#stack=<id>). The Helm reads that
// stack's records in Arch with the visitor's own sign-in (state, history, access, code) and hands them to the window, as
// it hands a handler; the PC keeps them a stack apart, in its own folder. The PC reads no Arch itself for the docs and
// no repository named in its config: the checkout of a stack is the folder Arch says its tree was sent from, else a
// folder one of the stack's workers runs in, and it is taken only when it is a git checkout whose origin is the
// repository Arch names for the stack. The ledger rows are the stack's own workers'. Turn check lists handed with no
// stack are of no stack and are kept nowhere. Two stacks open in turn each show their own and nothing of the other.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import * as docsLib from "../pc/docs.mjs";
import { ledgerRows } from "../pc/ledger.mjs";
import { call, folder, freePort, run } from "./help.mjs";

const sheet = (n, block, who) => `# Turn ${n} check list: ${block}\n\n- [x] builder: build it · 2027-01-15T08:10:00.000Z · ${who}\n`;
// A checkout of a build: one check list, one commit; with an origin when one is given.
function checkout(block, who, origin) {
  const dir = folder();
  const git = (...args) => execFileSync("git", ["-C", dir, ...args], { env: { ...process.env, GIT_AUTHOR_DATE: "2027-01-15T08:15:00Z", GIT_COMMITTER_DATE: "2027-01-15T08:15:00Z" } });
  git("init", "-q", "-b", "main");
  git("config", "user.name", who);
  git("config", "user.email", "b@test");
  if (origin) git("remote", "add", "origin", origin);
  mkdirSync(join(dir, "log", "turns"), { recursive: true });
  writeFileSync(join(dir, "log", "turns", "turn-1.md"), sheet(1, block, who));
  writeFileSync(join(dir, "work.txt"), `WORK-OF-${who}\n`);
  git("add", ".");
  git("commit", "-q", "-m", `${block}: built by ${who}`);
  return dir;
}

test("the checkout of a stack on the PC: where Arch says its tree was sent from, else a folder of its workers; only one whose origin is the repository Arch names", () => {
  const { checkoutOf } = docsLib;
  const mine = checkout("E1.7", "a", "git@github.com:Acme/engine.git"), other = checkout("E2.1", "b", "https://github.com/Acme/other.git"), local = checkout("E3.1", "c", "");
  // Arch names the origin as the machine sent it, or as owner/name of a connected repository: both are the same repository.
  assert.equal(checkoutOf({ repo: "git@github.com:Acme/engine.git", root: mine }, []), mine);
  assert.equal(checkoutOf({ repo: "Acme/engine", root: "" }, [other, join(mine, "log")]), mine);
  assert.equal(checkoutOf({ repo: "https://github.com/acme/Engine", root: "/no/such/folder" }, [mine]), mine);
  // Another repository is never taken for it, wherever it is named.
  assert.equal(checkoutOf({ repo: "Acme/engine", root: other }, [other, local]), null);
  // Local git only (no origin): the root Arch names, and only that.
  assert.equal(checkoutOf({ repo: local, root: local }, [mine]), local);
  assert.equal(checkoutOf({ repo: local, root: local + "-gone" }, [local]), null);
  assert.equal(checkoutOf(null, [mine]), null);
  assert.equal(checkoutOf({ repo: "", root: "" }, [mine]), null);
});

test("a row of the PC's ledger names the stack its worker was signed in to", () => {
  const snap = { now: Date.parse("2027-01-15T08:05:00Z") / 1000, rows: [{ name: "pulse builder", cli: "claude", m5: [3, 10, 0, 5, 9], state: "working", why: "" }, { name: "lone", cli: "claude", m5: [1, 0, 0, 0, 0], state: "working", why: "" }] };
  const rows = ledgerRows(snap, [{ worker: "pulse builder", id: "E1.7", stack: "Engine" }, { worker: "lone", stack: "" }]);
  assert.deepEqual(rows.map((r) => [r.worker, r.stack, r.line]), [["pulse builder", "Engine", "E1.7"], ["lone", "", null]]);
});

const verdict = (by, rev) => ({ v: "pass", by, level: "Judge", rev, stamp: "2027-01-15 08:50:00", met: 1, of: 1 });
const handOf = (id, title, line, judge, root, repo, workers) => ({
  stack: { id, title },
  arch: { rev: 20, rows: [{ id: line, verdict: verdict(judge, 14) }], revs: [{ rev: 14, author: judge, action: `Verdict ${line} · pass 1/1`, stamp: "2027-01-15 08:50:00" }], access: [{ at: "2027-01-15T08:20:00.000Z", who: judge, kind: "llm", level: "judge", what: "verdict", lines: [line] }] },
  code: { repo, root },
  workers,
  turns: null,
  said: null,
});

test("two stacks in turn on one PC: each one's docs are its own Arch records, its own checkout, its own workers' ledger, and nothing of the other", async (t) => {
  const home = folder(), port = await freePort();
  const engine = checkout("E1.7", "engine-builder", "git@github.com:Acme/engine.git"), keel = checkout("E9.2", "keel-builder", "git@github.com:Acme/keel.git");
  mkdirSync(join(home, "ledger"));
  const row = (worker, stack) => ({ at: "2027-01-15T08:12:00.000Z", worker, cli: "claude", line: null, calls: 2, reread: 1, cached: 1, fresh: 1, out: 1, state: "working", why: "", ...(stack === undefined ? {} : { stack }) });
  // "old hand" is a row kept before rows named a stack: it is of the stack whose workers the Helm names.
  writeFileSync(join(home, "ledger", "2027-01-15.jsonl"), [row("pulse builder", "Engine"), row("keel builder", "Keel"), row("old hand"), row("nobody", "")].map((r) => JSON.stringify(r)).join("\n") + "\n");
  // Nothing in the config names a build, a repository or an Arch login.
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9", port }));
  await run(t, "pc/direct-connection.mjs", [], { DIRECT_HOME: home, HOME: home, XDG_RUNTIME_DIR: home }, port);
  const at = `http://localhost:${port}`, post = (path, body, origin = at) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin } });
  const A = handOf("s-engine", "Engine", "E1.7", "engine-judge", engine, "git@github.com:Acme/engine.git", ["pulse builder", "old hand"]);
  const B = handOf("s-keel", "Keel", "E9.2", "keel-judge", keel, "Acme/keel", ["keel builder"]);
  assert.equal((await post("docshanded", A, "https://exnulla.com")).status, 403);
  assert.equal((await post("docshanded", A)).status, 200);
  assert.equal((await post("docshanded", B)).status, 200);
  for (const id of ["s-engine", "s-keel"]) assert.equal(statSync(join(home, `docs-${id}.json`)).mode & 0o777, 0o600);
  // A stack's id is never a path; a hand that is not of the shape is refused.
  assert.equal((await post("docshanded", { ...A, stack: { id: "../x", title: "X" } })).status, 409);
  assert.equal((await post("docshanded", { ...A, arch: { rows: "no" } })).status, 409);
  const of = (got, key) => got.json.logs.find((l) => l.key === key);
  const a = await post("docs", { stack: "s-engine" }), b = await post("docs", { stack: "s-keel" });
  assert.equal(a.status, 200);
  assert.deepEqual([a.json.stack.id, a.json.stack.name, a.json.stack.rev, a.json.stack.link], ["s-engine", "Engine", 20, "http://127.0.0.1:9/arch/#stack=s-engine"]);
  assert.deepEqual(of(a, "verdicts").rows.map((r) => [r.lines, r.who]), [[["E1.7"], "engine-judge"]]);
  assert.match(of(a, "verdicts").from, /Arch · Engine/);
  assert.deepEqual(of(a, "access").rows.map((r) => r.who), ["engine-judge"]);
  assert.deepEqual(of(a, "commits").rows.map((r) => r.who), ["engine-builder"]);
  assert.deepEqual(a.json.runs.map((r) => [r.id, r.block]), [["T1", "E1.7"]]);
  assert.deepEqual(of(a, "tokens").rows.map((r) => r.who).sort(), ["old hand", "pulse builder"]);
  assert.doesNotMatch(a.text, /keel-|E9\.2|Keel/);
  assert.deepEqual([b.json.stack.id, b.json.stack.name], ["s-keel", "Keel"]);
  assert.deepEqual(of(b, "verdicts").rows.map((r) => [r.lines, r.who]), [[["E9.2"], "keel-judge"]]);
  assert.deepEqual(of(b, "commits").rows.map((r) => r.who), ["keel-builder"]);
  assert.deepEqual(b.json.runs.map((r) => [r.id, r.block]), [["T1", "E9.2"]]);
  assert.deepEqual(of(b, "tokens").rows.map((r) => r.who), ["keel builder"]);
  assert.doesNotMatch(b.text, /engine-|E1\.7|Engine|pulse/);
  // The Audit pack of a run is the stack's own: its verdicts, its diffs.
  const pack = await post("pack", { stack: "s-keel", run: "T1" });
  assert.equal(pack.status, 200);
  assert.match(pack.json.parts.diffs.data[0].diff, /WORK-OF-keel-builder/);
  assert.doesNotMatch(pack.text, /engine-|WORK-OF-engine/);
  // A stack never handed on this PC: its docs say where they come from, and show no other stack's.
  const c = await post("docs", { stack: "s-never" });
  assert.equal(c.status, 200);
  assert.equal(c.json.stack, null);
  assert.equal(c.json.runs.length, 0);
  assert.match(of(c, "verdicts").none, /Helm/);
  assert.match(of(c, "commits").none, /checkout/);
  assert.doesNotMatch(c.text, /engine-|keel-|E1\.7|E9\.2/);
  // The checkout handed for a stack is not the repository Arch names: it is not read.
  assert.equal((await post("docshanded", handOf("s-wrong", "Wrong", "E5.5", "w-judge", keel, "Acme/engine", []))).status, 200);
  const w = await post("docs", { stack: "s-wrong" });
  assert.equal(of(w, "commits").rows.length, 0);
  assert.equal(w.json.runs.length, 0);
});

test("turn check lists handed with no stack (an older Helm) are of no stack: kept nowhere, shown on none", async (t) => {
  const home = folder(), port = await freePort();
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9", port }));
  await run(t, "pc/direct-connection.mjs", [], { DIRECT_HOME: home, HOME: home, XDG_RUNTIME_DIR: home }, port);
  const at = `http://localhost:${port}`, post = (path, body) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin: at } });
  const turns = [{ turn: 1, block: "E7.7", tasks: [{ role: "builder", task: "build", ticked: "2027-01-15T08:10:00.000Z", by: "someone" }] }];
  assert.equal((await post("docshanded", { turns, said: null })).status, 200);
  assert.deepEqual(readdirSync(home).filter((n) => n.startsWith("docs")), []);
  assert.equal((await post("docs", {})).json.runs.length, 0);
  // Handed WITH a stack they are that stack's runs, and no other's.
  assert.equal((await post("docshanded", { ...handOf("s-one", "One", "E7.7", "j", "", "", []), turns })).status, 200);
  assert.deepEqual((await post("docs", { stack: "s-one" })).json.runs.map((r) => r.id), ["T1"]);
  assert.equal((await post("docs", { stack: "s-two" })).json.runs.length, 0);
  assert.ok(existsSync(join(home, "docs-s-one.json")));
});

test("the docs window is opened with a stack: it asks the PC for that stack's docs, keeps the stack in its address and takes only that stack's hand", () => {
  const html = readFileSync(join(import.meta.dirname, "..", "pc", "docs.html"), "utf8");
  assert.match(html, /get\('stack'\)/);
  assert.match(html, /post\('docs', \{ stack: [^}]+\}\)/);
  assert.match(html, /post\('pack', \{ stack: [^,]+, run \}\)/);
  assert.match(html, /p\.set\('stack'/); // a click on a run or a line keeps the stack
  assert.match(html, /h\.stack\?\.id/); // the hand names its stack
  assert.match(html, /id="stackName"/); // whose docs these are is said at the top
});

test("the PC half builds the docs from no build, repository or Arch login named in its config", () => {
  const pc = readFileSync(join(import.meta.dirname, "../pc/direct-connection.mjs"), "utf8");
  const docs = pc.slice(pc.indexOf("// <docs>"), pc.indexOf("// </docs>"));
  assert.ok(docs.length > 200, "the docs of the PC half are between // <docs> and // </docs>");
  assert.doesNotMatch(docs, /config\.(repo|arch|build|seats|logs|docs)\b/);
  assert.doesNotMatch(pc, /async function archDocs/);
  assert.doesNotMatch(readFileSync(join(import.meta.dirname, "../pc/docs.mjs"), "utf8"), /config\.arch|reader login/);
});

// BOT WORDS (written 12-25 about 11:49 CST; friction log B92): a stack whose repository is CONNECTED in Arch (no folder
// sent) and that has no worker running now still has its checkout found, with no question to the user and nothing typed
// in a config: among the folders the agent sessions of this PC have run in (Claude Code keeps a folder of logs for each;
// its newest log names the folder), by the same rule: only a git checkout whose origin is the repository Arch names.
test("a stack with a connected repository and no worker running: its checkout is found among the folders the sessions of this PC ran in, by its origin only", async (t) => {
  const home = folder(), port = await freePort();
  const keel = checkout("E9.2", "keel-builder", "git@github.com:Acme/keel.git"), other = checkout("E4.4", "other-builder", "git@github.com:Acme/other.git");
  const ran = (name, cwd, at) => {
    mkdirSync(join(home, ".claude", "projects", name), { recursive: true });
    writeFileSync(join(home, ".claude", "projects", name, `${at}.jsonl`), JSON.stringify({ type: "user", cwd, timestamp: at }) + "\n");
  };
  ran("-other", other, "2027-01-15T09:00:00.000Z");
  ran("-keel-log", join(keel, "log"), "2027-01-14T09:00:00.000Z");
  ran("-gone", "/no/such/folder", "2027-01-16T09:00:00.000Z");
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9", port }));
  await run(t, "pc/direct-connection.mjs", [], { DIRECT_HOME: home, HOME: home, XDG_RUNTIME_DIR: home }, port);
  const at = `http://localhost:${port}`, post = (path, body) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin: at } });
  assert.equal((await post("docshanded", handOf("s-keel", "Keel", "E9.2", "keel-judge", "", "Acme/keel", []))).status, 200);
  assert.equal((await post("docshanded", handOf("s-none", "None", "E1.1", "j", "", "Acme/nowhere", []))).status, 200);
  const got = await post("docs", { stack: "s-keel" });
  assert.deepEqual(got.json.logs.find((l) => l.key === "commits").rows.map((r) => r.who), ["keel-builder"]);
  assert.deepEqual(got.json.runs.map((r) => r.block), ["E9.2"]);
  assert.doesNotMatch(got.text, /other-builder|E4\.4/);
  const none = await post("docs", { stack: "s-none" });
  assert.equal(none.json.checkout, "");
  assert.equal(none.json.logs.find((l) => l.key === "commits").rows.length, 0);
});

// BOT WORDS (friction log B92; found on the hub: no session had run IN the checkout of the stack named Keel, they
// ran in a folder beside none of it and went there by command): the folders BESIDE the checkouts the sessions ran in
// are looked in too (people keep their repositories together). Still only the repository Arch names is taken.
test("the checkout of a stack is also looked for beside the checkouts the sessions of this PC ran in", async () => {
  const { besideOf, checkoutOf } = docsLib;
  const parent = folder(), make = (name, origin) => {
    const dir = join(parent, name);
    mkdirSync(dir);
    execFileSync("git", ["-C", dir, "init", "-q", "-b", "main"]);
    if (origin) execFileSync("git", ["-C", dir, "remote", "add", "origin", origin]);
    return dir;
  };
  const ranIn = make("site", "git@github.com:Acme/site.git"), keel = make("keel", "https://github.com/Acme/keel.git");
  mkdirSync(join(parent, "notes"));
  assert.deepEqual(besideOf([join(ranIn, "web"), ranIn, "/no/such/folder"]).sort(), [keel, ranIn].sort());
  assert.equal(checkoutOf({ repo: "Acme/keel", root: "" }, besideOf([ranIn])), keel);
  assert.equal(checkoutOf({ repo: "Acme/else", root: "" }, besideOf([ranIn])), null);
  assert.match(readFileSync(join(import.meta.dirname, "../pc/direct-connection.mjs"), "utf8"), /besideOf\(/);
});
