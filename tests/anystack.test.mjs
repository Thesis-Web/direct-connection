// The half on the PC serves any stack. OWNER WORDS 12-24 20:00 and 20:20 (JOB-MENUS "THE BIG MISS"): "I feel like you
// built an agent app to build keel????? instead of building an agentic app to build any arch stack that it's served???
// those buttons have to see what ever workers are assgined to that stack ... each stack will have different workers
// signed in on different creds"; "those workers are cred's into that stack,, they are tied to it ... the site doesn't
// tell pc anything, the pc calls the site". So a worker is any agent session in a tmux window of this PC, with no list
// of seats typed in a config; the tick names, for each, the Arch login it signs in with (the name only, read from the
// session's own log: the `--user` of its calls of Arch's reader), and the page files it under the stack of that login.
// BOT WORDS: the login of its newest sign-in stands; with no sign-in of its own, the login it was handed (in a prompt
// or a handler it read); with neither, none ("" : not signed in to a stack, never guessed).
// These run against a tmux server of their own and the stand-in of Claude Code: the seats of the machine are never touched.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test, { after } from "node:test";
import { call, folder, freePort, root, run } from "./help.mjs";

const home = folder();
const env = { HOME: home, TMUX: "", TMUX_TMPDIR: home, XDG_RUNTIME_DIR: home };
const tmux = (...args) => execFileSync("tmux", args, { encoding: "utf8", env: { ...process.env, ...env } });
after(() => {
  try {
    tmux("kill-server");
  } catch {}
});
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const fake = join(root, "tests", "fake-claude.mjs");
const type = (seat, text) => {
  tmux("send-keys", "-t", `=${seat}:`, "-l", text);
  tmux("send-keys", "-t", `=${seat}:`, "Enter");
};
async function pcWith(t, config, seats) {
  const sitePort = await freePort();
  const ticks = [];
  const site = createServer(async (req, res) => {
    let text = "";
    for await (const chunk of req) text += chunk;
    if (req.url === "/direct/ping") ticks.push(JSON.parse(text));
    res.writeHead(200, { "content-type": "application/json" });
    res.end("{}");
  }).listen(sitePort, "127.0.0.1");
  t.after(() => site.close());
  const dir = folder(), port = await freePort();
  mkdirSync(join(home, ".claude", "sessions"), { recursive: true });
  writeFileSync(join(dir, "key.json"), JSON.stringify({ key: "the-key-of-this-pc", account: "acme" }));
  writeFileSync(join(dir, "config.json"), JSON.stringify({ site: `http://127.0.0.1:${sitePort}`, port, type: true, ...config }));
  for (const seat of seats) {
    tmux("new-session", "-d", "-s", seat, "-c", home, "-x", "100", "-y", "30", process.execPath, fake, "--name", seat);
    for (let i = 0; i < 50 && !tmux("capture-pane", "-p", "-t", `=${seat}:`).trim(); i += 1) await wait(100);
  }
  await run(t, "pc/direct-connection.mjs", [], { ...env, DIRECT_HOME: dir }, port);
  const last = async (check, what) => {
    for (let i = 0; i < 150; i += 1) {
      const tick = ticks.at(-1);
      if (tick && check(tick)) return tick;
      await wait(100);
    }
    assert.fail(`${what}: ${JSON.stringify(ticks.at(-1)?.workers)}`);
  };
  return { ticks, last, at: `http://localhost:${port}`, dir };
}
const worker = (tick, name) => tick.workers.find((w) => w.worker === name);

test("a config with no seat, no build, no repository and no stack: every agent session in a tmux window is a worker, each with the login it signs in with", async (t) => {
  const { ticks, last, at } = await pcWith(t, {}, ["any one", "any two", "any three"]);
  let tick = await last((one) => ["any one", "any two", "any three"].every((name) => worker(one, name)), "every session shows, with no seat in the config");
  assert.equal(worker(tick, "any one").login, "", "no sign-in yet: no login, not a guess");
  assert.equal(worker(tick, "any one").role, "", "its level comes from its login on the stack, not from this PC");
  type("any one", "sign Mill-builder");
  type("any two", "sign Other-judge");
  tick = await last((one) => worker(one, "any one")?.login === "Mill-builder" && worker(one, "any two")?.login === "Other-judge", "each names the login of its own sign-in");
  assert.equal(worker(tick, "any three").login, "");
  // The login it was handed, in a prompt or a handler it read, when it made no sign-in of its own.
  type("any three", 'run this: node arch-read.mjs https://arch.test --stack "Mill Two" --user Handed-audit --pass-file <password file> info');
  tick = await last((one) => worker(one, "any three")?.login === "Handed-audit", "the login it was handed");
  // Its own sign-in stands over what it was handed, and its newest sign-in over an older one.
  type("any three", "sign Mill-tester");
  await last((one) => worker(one, "any three")?.login === "Mill-tester", "its own sign-in stands over the handed one");
  type("any three", "sign Mill-audit");
  tick = await last((one) => worker(one, "any three")?.login === "Mill-audit", "its newest sign-in stands");
  // A `--user` that is not a sign-in to Arch names no login (seen on the hub 12-24: `systemctl --user restart` read as one).
  type("any one", "then: systemctl --user restart thing; cat x --pass-file y");
  await wait(1500);
  assert.equal(worker(ticks.at(-1), "any one").login, "Mill-builder");
  // Only names leave the PC: no path, no command. MENDED 12-25 about 11:20 CST: this line also refused the NAME of the
  // stack ("Mill Two"), a bot's choice of 12-24; the name of the stack a worker signs in to must go, or a login that
  // is on two stacks shows its worker on both (seen live: Claude-audit is a login of two stacks of the owner).
  for (const one of ticks) assert.doesNotMatch(JSON.stringify(one), /SECRET-PATH|pass-file|arch-read/);
  // A prompt reaches any of them, and its screen is read: no seat of a config is asked for.
  const own = { origin: at };
  assert.equal((await call(`${at}/api/type`, { method: "POST", body: { worker: "any two", text: "typed from the window" }, headers: own })).status, 200);
  for (let i = 0; i < 50 && !readFileSync(join(home, "said-any two.txt"), "utf8").includes("typed from the window"); i += 1) await wait(100);
  assert.match(readFileSync(join(home, "said-any two.txt"), "utf8"), /typed from the window/);
  const earlier = await call(`${at}/api/earlier`, { method: "POST", body: { worker: "any one" }, headers: own });
  assert.equal(earlier.status, 200);
});

// Mended 12-25 12:34 CST: this test held that a seat of the config of before "keeps the role it gives" and that the tick
// names the config's build (a bot's choice of 12-24, while the pages still read them). Nothing reads them now, and item 7
// of the hand-off takes them out: the config of before still starts the half, and its seats are sessions like any other.
test("the config of before still works: its seats are sessions like any other, and a session it does not name shows beside them", async (t) => {
  const { last } = await pcWith(t, { build: "Try", since: "2026-01-01T00:00:00Z", seats: [{ seat: "old builder", role: "builder" }] }, ["old builder", "new comer"]);
  type("new comer", "sign Other-tester");
  const tick = await last((one) => worker(one, "old builder") && worker(one, "new comer")?.login === "Other-tester", "both show");
  assert.equal(worker(tick, "old builder").role, "");
  assert.equal(worker(tick, "old builder").login, "");
  assert.equal(worker(tick, "new comer").role, "");
  assert.equal(tick.build, undefined);
});

// OWNER WORDS 12-25 11:07 (JOB-MENUS last entry): "fixing the worker run lights on helm which are not working with the
// active build ... if I switch builds the site should switch the data to the new active build stack". FOUND 12-25: three
// workers of the running build showed no login (two were handed the way in with `--user <login>` and had not signed in
// since they were cleared; one was started again), and a login of two stacks put its worker on both. BOT WORDS: so the
// tick names, beside the login, the STACK the sign-in names (`--stack`, the name only); a worker handed the way in to
// a stack is of that stack before its first sign-in; and the PC keeps worker -> last login and stack (names only, in
// its own folder) and uses them while the worker's current log shows none.
test("each worker names the stack its sign-in names; one handed the way in to a stack names that stack before it signs in", async (t) => {
  const { last } = await pcWith(t, {}, ["st one", "st two"]);
  type("st one", "sign Mill-builder");
  let tick = await last((one) => worker(one, "st one")?.login === "Mill-builder", "signed in");
  assert.equal(worker(tick, "st one").stack, "Mill Two");
  assert.equal(worker(tick, "st two").stack, "", "no sign-in, nothing handed: no stack, not a guess");
  type("st two", 'read your handler: node arch-read.mjs https://arch.test --stack "Other Stack" --user <login> --pass-file creds/<role>.pass info');
  tick = await last((one) => worker(one, "st two")?.stack === "Other Stack", "the stack it was handed the way in to");
  assert.equal(worker(tick, "st two").login, "", "a placeholder is no login");
  // A placeholder is no stack either (seen on the hub trial 12-25: a handler's `--stack "<stack>"` was taken as one).
  type("st two", 'the general way: node arch-read.mjs https://arch.test --stack "<stack>" --user <login> --pass-file <file> info, or --stack $STACK --user <login> --pass-file <file>');
  await wait(1500);
  assert.equal(worker((await last((one) => worker(one, "st two"), "it shows")), "st two").stack, "Other Stack");
});

test("a worker started again under the same name keeps its last login and stack until it signs in anew; the PC keeps names only", async (t) => {
  const { last, dir } = await pcWith(t, {}, ["keeps"]);
  type("keeps", "sign Mill-judge");
  await last((one) => worker(one, "keeps")?.login === "Mill-judge", "signed in");
  tmux("kill-session", "-t", "=keeps");
  tmux("new-session", "-d", "-s", "keeps", "-c", home, "-x", "100", "-y", "30", process.execPath, fake, "--name", "keeps");
  let tick = await last((one) => worker(one, "keeps")?.window === 0, "it runs again, a new session with an empty log");
  assert.equal(worker(tick, "keeps").login, "Mill-judge");
  assert.equal(worker(tick, "keeps").stack, "Mill Two");
  const keptText = readFileSync(join(dir, "workers.json"), "utf8");
  assert.match(keptText, /Mill-judge/);
  // Mended 12-25 12:40 CST: this line also refused any "/" in the file ("no path, no command"), a bot's choice of 11:20.
  // The PC now keeps there how a worker ran (its command, its folder), so Start needs no seat list (tests/oldconfig.test.mjs);
  // the file never leaves the PC. Of a sign-in it still keeps the names only: no password file, no call.
  assert.doesNotMatch(keptText, /SECRET-PATH|pass-file|arch-read/, "of a sign-in, names only");
  type("keeps", "sign Mill-audit");
  tick = await last((one) => worker(one, "keeps")?.login === "Mill-audit", "a newer sign-in replaces it");
});

// OWNER WORDS 12-24 23:00: "the whole ... Keel app is for the active build". Hand-off item 1: the PC counted tokens only
// for the seats of its config. BOT WORDS: every worker is counted, by its name, with its login and stack beside the
// count, so a page sums the workers of its own stack, also the ones that no longer run.
test("the tokens of every worker are counted by its name, with no seat in a config; its login and stack stand beside the count", async (t) => {
  const { last } = await pcWith(t, {}, ["counted one"]);
  type("counted one", "sign Mill-builder");
  const tick = await last((one) => (one.spent?.["counted one"]?.[2] ?? 0) > 0, "its tokens are counted");
  const [role, cli, inAll, , login, stack] = tick.spent["counted one"];
  assert.deepEqual([role, cli, login, stack], ["", "claude", "Mill-builder", "Mill Two"]);
  assert.ok(inAll >= 15);
});
