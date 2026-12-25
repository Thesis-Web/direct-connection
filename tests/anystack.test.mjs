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
  // Only the name of the login leaves the PC: no path, no stack, no command.
  for (const one of ticks) assert.doesNotMatch(JSON.stringify(one), /SECRET-PATH|pass-file|arch-read|Mill Two/);
  // A prompt reaches any of them, and its screen is read: no seat of a config is asked for.
  const own = { origin: at };
  assert.equal((await call(`${at}/api/type`, { method: "POST", body: { worker: "any two", text: "typed from the window" }, headers: own })).status, 200);
  for (let i = 0; i < 50 && !readFileSync(join(home, "said-any two.txt"), "utf8").includes("typed from the window"); i += 1) await wait(100);
  assert.match(readFileSync(join(home, "said-any two.txt"), "utf8"), /typed from the window/);
  const earlier = await call(`${at}/api/earlier`, { method: "POST", body: { worker: "any one" }, headers: own });
  assert.equal(earlier.status, 200);
});

test("the config of before still works: its seats keep the role it gives them, and a session it does not name shows beside them", async (t) => {
  const { last } = await pcWith(t, { build: "Try", since: "2026-01-01T00:00:00Z", seats: [{ seat: "old builder", role: "builder" }] }, ["old builder", "new comer"]);
  type("new comer", "sign Other-tester");
  const tick = await last((one) => worker(one, "old builder") && worker(one, "new comer")?.login === "Other-tester", "both show");
  assert.equal(worker(tick, "old builder").role, "builder");
  assert.equal(worker(tick, "old builder").login, "");
  assert.equal(worker(tick, "new comer").role, "");
  assert.equal(tick.build, "Try");
});
