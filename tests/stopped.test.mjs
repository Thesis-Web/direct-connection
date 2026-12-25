// A worker stopped by a limit or a lost line. OWNER WORDS, his list 12-23 ("exnulla site todo's.txt"): "lost internet or
// api to the agents or limit blocks - auto restart/ manual restart". The PC half reads it from the worker's own log (Claude
// Code: its error entry; Codex: its error or a limit reached), and the tick says "stopped" and why in a word: "limit",
// "lost the line" or "error". The text of the error stays on the PC.
// These run against a tmux server of their own and stand-ins (fake-claude.mjs, tests/cli/): the seats of the machine are
// never touched.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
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

// A site that keeps the ticks, and a PC half with its own folder and config; the seats are opened before it starts.
// Mended 12-25 12:34 CST (tests/oldconfig.test.mjs): no test here names its seats in the config any more (a worker is
// any agent session in a tmux window); `known` is what the PC's own file holds of workers that ran here before.
async function pcWith(t, config, seats, known) {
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
  writeFileSync(join(dir, "config.json"), JSON.stringify({ site: `http://127.0.0.1:${sitePort}`, port, ...config }));
  if (known) writeFileSync(join(dir, "workers.json"), JSON.stringify(known));
  for (const [seat, ...command] of seats) {
    tmux("new-session", "-d", "-s", seat, "-c", home, "-x", "100", "-y", "30", ...command);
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
  const at = `http://localhost:${port}`;
  return { ticks, last, at, dir };
}
const worker = (tick, name) => tick.workers.find((w) => w.worker === name);

// Claude Code makes the folder of a project's logs at the first prompt in it: a seat begun in a folder that had no log
// when the PC half started, or in a new one, is read as one in a folder that had logs.
test("the log of a seat is read also when its folder had none at the start of the PC half, or was made after", async (t) => {
  const { last } = await pcWith(t, {}, [["early", process.execPath, fake, "--name", "early"]]);
  type("early", "hello");
  await last((one) => one.spent.early?.[2] === 15, "the tokens of a seat whose folder had no log at the start");
  tmux("new-session", "-d", "-s", "late", "-c", home, "-x", "100", "-y", "30", process.execPath, fake, "--name", "late", "--project", "-later");
  await wait(1000);
  type("late", "hello");
  await last((one) => one.spent.late?.[2] === 15, "the tokens of a seat whose folder was made after");
});

test("a seat of Claude Code stopped by a limit, a lost line or an error: the tick says stopped and why in a word, never the text", async (t) => {
  const { ticks, last } = await pcWith(t, {}, [["lim", process.execPath, fake, "--name", "lim"]]);
  await last((one) => worker(one, "lim"), "the seat shows");
  type("lim", "hello");
  let tick = await last((one) => worker(one, "lim")?.state === "idle" && one.spent.lim?.[2] === 15, "it answered");
  assert.equal("why" in worker(tick, "lim"), false, "a worker that did not stop has no why");
  type("lim", "limit");
  tick = await last((one) => worker(one, "lim")?.state === "stopped", "stopped by a limit");
  assert.equal(worker(tick, "lim").why, "limit");
  assert.equal(worker(tick, "lim").again, null, "it starts again by itself only when the PC is set to");
  type("lim", "hello");
  tick = await last((one) => worker(one, "lim")?.state === "idle", "a prompt after it ends the stop");
  assert.equal("why" in worker(tick, "lim"), false);
  type("lim", "offline");
  tick = await last((one) => worker(one, "lim")?.state === "stopped", "stopped by a lost line");
  assert.equal(worker(tick, "lim").why, "lost the line");
  type("lim", "refused");
  tick = await last((one) => worker(one, "lim")?.why === "error", "stopped by another error");
  type("lim", "sub-limit");
  await last((one) => worker(one, "lim")?.state === "idle", "a subagent's limit is not the worker's stop");
  assert.ok(!ticks.some((one) => JSON.stringify(one).includes("SECRET-ERROR-TEXT")), "no text of an error goes to the site");
});

test("a seat of Codex stopped by a limit reached: stopped, why limit; a new turn ends the stop", async (t) => {
  const { ticks, last } = await pcWith(t, {}, [["cz", process.execPath, join(root, "tests", "cli", "codex.mjs")]]);
  await last((one) => worker(one, "cz")?.state === "on", "Codex works");
  type("cz", "limit");
  const tick = await last((one) => worker(one, "cz")?.state === "stopped", "stopped by a limit reached");
  assert.equal(worker(tick, "cz").why, "limit");
  type("cz", "go");
  await last((one) => worker(one, "cz")?.state === "on", "a new turn ends the stop");
  assert.ok(!ticks.some((one) => JSON.stringify(one).includes("SECRET-SCREEN")), "no text of a screen goes to the site");
});

// Restart, by hand: the window of the worker on the PC types "continue" into a stopped worker (BOT WORDS: the word that
// sends Claude Code and Codex on after a limit or a lost line). One that is not stopped is refused; no page of the web
// can press it.
const said = (seat) => (existsSync(join(home, `said-${seat}.txt`)) ? readFileSync(join(home, `said-${seat}.txt`), "utf8").trim().split("\n") : []);
test("Restart by hand types continue into a stopped worker; one that is not stopped is refused", async (t) => {
  const { last, at } = await pcWith(t, {}, [["rh", process.execPath, fake, "--name", "rh"]]);
  const post = (path, body, origin = at) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin } });
  type("rh", "hello");
  await last((one) => worker(one, "rh")?.state === "idle" && one.spent.rh?.[2] === 15, "it answered");
  const early = await post("restart", { worker: "rh" });
  assert.equal(early.status, 409);
  assert.match(early.json.error, /not stopped/);
  type("rh", "limit");
  await last((one) => worker(one, "rh")?.state === "stopped", "stopped by a limit");
  assert.equal((await post("restart", { worker: "rh" }, "https://exnulla.com")).status, 403);
  const got = await post("restart", { worker: "rh" });
  assert.equal(got.status, 200, got.text);
  assert.deepEqual(said("rh"), ["hello", "limit", "continue"]);
  await last((one) => worker(one, "rh")?.state === "idle", "it goes on after continue");
});

// Restart, on its own: "restart": "auto" in the config of the PC. A limit: when it resets, and a minute more; a lost
// line: a minute after it, then 2, 4 ... up to 32 minutes while it fails, from 1 again after an answer (BOT WORDS). Another
// error: never by itself, as starting again does not mend it. The tick says when ("again", ms).
test("auto restart: continue when the limit resets, and after a lost line; never by itself after another error", async (t) => {
  const { last } = await pcWith(t, { restart: "auto" }, [["ra", process.execPath, fake, "--name", "ra"]]);
  await last((one) => worker(one, "ra"), "the seat shows");
  type("ra", "limit");
  let tick = await last((one) => worker(one, "ra")?.state === "stopped", "stopped by a limit");
  const hour = Date.now() + 3_600_000;
  assert.ok(Math.abs(worker(tick, "ra").again - (hour + 60_000)) < 5_000, `again a minute after the limit resets: ${worker(tick, "ra").again}`);
  type("ra", "offline");
  tick = await last((one) => worker(one, "ra")?.why === "lost the line", "stopped by a lost line");
  assert.ok(Math.abs(worker(tick, "ra").again - (Date.now() + 60_000)) < 5_000, `again a minute after a lost line: ${worker(tick, "ra").again}`);
  type("ra", "refused");
  tick = await last((one) => worker(one, "ra")?.why === "error", "stopped by another error");
  assert.equal(worker(tick, "ra").again, null);
  type("ra", "limit-past");
  await last(() => said("ra").at(-1) === "continue", "continue typed when the limit has reset");
  await last((one) => worker(one, "ra")?.state === "idle", "it goes on");
  assert.deepEqual(said("ra"), ["limit", "offline", "refused", "limit-past", "continue"]);
});

// Stop: a worker's CLI is ended from its window on the PC (BOT WORDS: Esc ends its turn, then its process is ended; the
// user presses it there). Start opens it again.
test("Stop ends a worker's CLI, Claude Code or another; Start opens it again; a name that is no worker here is refused", async (t) => {
  const { last, at } = await pcWith(t, {}, [["st", process.execPath, fake, "--name", "st"], ["sx", process.execPath, join(root, "tests", "cli", "codex.mjs")]]);
  const post = (path, body, origin = at) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin } });
  const lives = (seat) => {
    try {
      tmux("has-session", "-t", `=${seat}`);
      return true;
    } catch {
      return false;
    }
  };
  await last((one) => worker(one, "st") && worker(one, "sx"), "both workers show");
  assert.equal((await post("stop", { worker: "st" }, "https://exnulla.com")).status, 403);
  const stranger = await post("stop", { worker: "other" });
  assert.equal(stranger.status, 409);
  // Mended 12-25 12:34 CST: the words were "not a seat of this build" (a seat list of one build); Start now opens it as it last ran.
  assert.match(stranger.json.error, /No living worker named other/);
  const got = await post("stop", { worker: "st" });
  assert.equal(got.status, 200, got.text);
  await last((one) => !worker(one, "st"), "Claude Code is stopped");
  assert.equal(lives("st"), false, "its window ended with it");
  assert.equal((await post("stop", { worker: "sx" })).status, 200);
  await last((one) => !worker(one, "sx"), "Codex is stopped");
  const again = await post("stop", { worker: "st" });
  assert.equal(again.status, 409);
  assert.match(again.json.error, /not running/);
  assert.equal((await post("start", { worker: "st" })).status, 200);
  await last((one) => worker(one, "st"), "Start opens it again");
});

// 12-23 19:48: every seat of the hub was started again with --resume after the PC half had started, and the PC half read
// the log of each one again for ever (100% of the CPU, no answer on its port). A seat gone on with on a log that was
// already read is read once more from the start, once; the PC half keeps answering.
test("a seat that goes on with a log already read (--resume) is read once more, and the PC half keeps answering", async (t) => {
  const project = join(home, ".claude", "projects", "-fake");
  mkdirSync(project, { recursive: true });
  const old = "earlier-session-of-back";
  writeFileSync(join(project, `${old}.jsonl`), [
    { type: "custom-title", customTitle: "back", sessionId: old },
    { type: "assistant", sessionId: old, timestamp: new Date().toISOString(), message: { id: "m1", model: "fake", usage: { input_tokens: 10, output_tokens: 5 }, content: [] } },
  ].map((entry) => JSON.stringify(entry)).join("\n") + "\n");
  // Mended 12-25 12:34 CST: the earlier log is the worker's because the PC kept its session when it ran (workers.json),
  // not because its title is a seat of a config.
  const { last, at } = await pcWith(t, {}, [], { back: { login: "", stack: "", sessions: [old] } });
  await last((one) => one.spent.back?.[2] === 15, "the earlier log of the seat is counted");
  tmux("new-session", "-d", "-s", "back", "-c", home, "-x", "100", "-y", "30", process.execPath, fake, "--name", "back", "--resume", old);
  const tick = await last((one) => worker(one, "back"), "the seat shows, gone on with");
  assert.deepEqual(tick.spent.back.slice(2, 4), [15, 15], "its log counted once, not again"); // 12-25: the login and stack stand after the two counts
  const page = await Promise.race([fetch(`${at}/`).then((res) => res.status), wait(3000).then(() => "no answer in 3 s")]);
  assert.equal(page, 200);
});
