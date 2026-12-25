// OWNER WORDS 12-25 11:07 CST (~/keel-panel/JOB-MENUS.md, last entry): "basically both keel and helm were hard coded just
// for keel, and they were supposed to be setup so they worked correctly for any active stack that is being build".
// OWNER WORDS 12-24 (the same file, "THE BIG MISS"): "you have to fix the direct connect download and the server on my
// machine which I already have downloaded and a build in process".
// BOT WORDS (~/keel-panel/DESIGN-ANY-STACK.md D6, D9; hand-off item 7): the PC half reads NOTHING that names one build.
// Its config is the site and the port, and with no config file at all it runs on the ones of config.example.json. An
// older config (build, since, repo, arch, seats, logs, start) is left as it is and still starts the half: those keys are
// not read. What they gave comes from what every PC has: a worker is any agent session in a tmux window, of Claude Code
// or of another CLI; the PC keeps, in its own folder, how each one ran (its folder, its command), so Start opens it
// again with no list of seats typed by hand; the tick names no build, no repository, no log file and no Arch sign-in
// of the PC. The switches of the PC itself stay (type, restart, limits, clis): they name no build.
// These run against a tmux server of their own and the stand-ins: the seats of the machine are never touched.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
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
const fake = join(root, "tests", "fake-claude.mjs"), codex = join(root, "tests", "cli", "codex.mjs");
const type = (seat, text) => {
  tmux("send-keys", "-t", `=${seat}:`, "-l", text);
  tmux("send-keys", "-t", `=${seat}:`, "Enter");
};
const KEYS = ["logs", "port", "spent", "version", "watch", "workers"];
// A site that keeps the ticks, and a PC half with its own folder; `config` is all its config holds beside site and port.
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
  writeFileSync(join(dir, "config.json"), JSON.stringify({ site: `http://127.0.0.1:${sitePort}`, port, ...config }));
  for (const [seat, cwd, ...command] of seats) {
    tmux("new-session", "-d", "-s", seat, "-c", cwd, "-x", "100", "-y", "30", ...command);
    for (let i = 0; i < 50 && !tmux("capture-pane", "-p", "-t", `=${seat}:`).trim(); i += 1) await wait(100);
  }
  await run(t, "pc/direct-connection.mjs", [], { ...env, DIRECT_HOME: dir }, port);
  const last = async (check, what) => {
    for (let i = 0; i < 150; i += 1) {
      const tick = ticks.at(-1);
      if (tick && check(tick)) return tick;
      await wait(100);
    }
    assert.fail(`${what}: ${JSON.stringify(ticks.at(-1))}`);
  };
  const at = `http://localhost:${port}`;
  // What a window of this PC is handed: the first message of its stream.
  const things = async () => {
    const answer = await fetch(`${at}/api/stream`);
    const reader = answer.body.getReader();
    let text = "";
    while (!text.includes("\n\n")) text += new TextDecoder().decode((await reader.read()).value);
    await reader.cancel();
    return new Map(JSON.parse(text.split("\n").find((line) => line.startsWith("data: ")).slice(6)));
  };
  const post = (path, body) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin: at } });
  return { ticks, last, at, dir, things, post };
}
const worker = (tick, name) => tick.workers.find((w) => w.worker === name);

test("a config of the site and the port is all the PC half needs: its tick names no build, and a prompt reaches a worker", async (t) => {
  const { last, things, post } = await pcWith(t, {}, [["nc one", home, process.execPath, fake, "--name", "nc one"]]);
  const tick = await last((one) => worker(one, "nc one"), "the session shows as a worker");
  assert.deepEqual(Object.keys(tick).sort(), KEYS, "no build, since, tokens by role, signals, stack, git or working on in the tick");
  // The prompts are on unless the config of the PC says "type": false (the example of before said true).
  assert.equal((await post("type", { worker: "nc one", text: "typed with no switch in the config" })).status, 200);
  for (let i = 0; i < 50 && !readFileSync(join(home, "said-nc one.txt"), "utf8").includes("no switch"); i += 1) await wait(100);
  assert.match(readFileSync(join(home, "said-nc one.txt"), "utf8"), /typed with no switch in the config/);
  const own = await things();
  assert.ok(own.get("pc")?.site, "a window of the PC is told the site of this PC");
  for (const key of own.keys()) assert.doesNotMatch(key, /^(build|seats|git|stack|signal:.*)$/, key);
});

test("\"type\": false in the config of the PC still turns the prompts off", async (t) => {
  const { last, post } = await pcWith(t, { type: false }, [["nc off", home, process.execPath, fake, "--name", "nc off"]]);
  await last((one) => worker(one, "nc off"), "the session shows as a worker");
  const got = await post("type", { worker: "nc off", text: "hi" });
  assert.equal(got.status, 409);
  assert.match(got.json.error, /turned off/);
});

test("an older config is left as it is and still starts the half: nothing of its build, repository, Arch sign-in, seats or log files is read", async (t) => {
  let asked = 0;
  const archPort = await freePort();
  const arch = createServer(async (req, res) => {
    for await (const _ of req);
    asked += 1;
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ token: "arch-token", stacks: [{ id: "s1", title: "Old Stack" }], rev: 3, rows: [{ id: "E1.1", verdict: { v: "pass", stamp: "2026-12-23 10:00:00" } }] }));
  }).listen(archPort, "127.0.0.1");
  t.after(() => arch.close());
  const repo = folder(), files = folder();
  const g = (...args) => execFileSync("git", ["-C", repo, "-c", "user.name=t", "-c", "user.email=t@t", ...args], { stdio: "ignore" });
  g("init", "-q", "-b", "main");
  g("commit", "-q", "--allow-empty", "-m", "first");
  g("remote", "add", "origin", "git@github.com:Acme/Old-Build.git");
  writeFileSync(join(files, "pass"), "reader-password-123\n");
  writeFileSync(join(files, "friction.md"), "### first\nbody\n### second\nbody\n");
  const old = {
    build: "Old Build", since: "2026-12-01T00:00:00Z", type: true, repo, start: ["no-such-program", "{seat}"],
    arch: { url: `http://127.0.0.1:${archPort}`, stack: "Old Stack", user: "reader", passFile: join(files, "pass") },
    seats: [{ seat: "old seat", role: "builder" }, { seat: "never ran", role: "judge" }],
    logs: { friction: { label: "Friction", path: join(files, "friction.md"), entry: "^### (.*)" }, questions: { label: "Questions" } },
  };
  const { ticks, last, things, post, dir } = await pcWith(t, old, [["old seat", home, process.execPath, fake, "--name", "old seat"]]);
  const tick = await last((one) => worker(one, "old seat"), "its session shows, as any session does");
  assert.equal(worker(tick, "old seat").role, "", "its level comes from its login on the stack, not from a seat list");
  assert.deepEqual(Object.keys(tick).sort(), KEYS);
  await wait(1500);
  assert.equal(asked, 0, "the PC signs in to no Arch on its own");
  for (const one of ticks) assert.doesNotMatch(JSON.stringify(one), /Old Build|Old-Build|Old Stack|never ran/);
  const own = await things();
  for (const key of own.keys()) assert.doesNotMatch(key, /^(build|seats|git|stack|signal:.*)$/, key);
  assert.doesNotMatch(JSON.stringify([...own]), /never ran|Old Build|Old Stack/, "a seat typed in a list and never run is no worker");
  // Start names no list either: a name that never ran here has no known way to start.
  const never = await post("start", { worker: "never ran" });
  assert.equal(never.status, 409);
  assert.match(never.json.error, /has not run on this PC/);
  // The file itself is not touched.
  assert.equal(JSON.parse(readFileSync(join(dir, "config.json"), "utf8")).build, "Old Build");
});

test("a worker of another CLI needs no seat in a config: its session shows with its CLI, its tokens and the login of its sign-in", async (t) => {
  const { ticks, last } = await pcWith(t, {}, [["nx", home, process.execPath, codex], ["nq", home, process.execPath, fake, "--name", "nq"]]);
  let tick = await last((one) => worker(one, "nx") && worker(one, "nq") && one.spent.nx, "both show, and the tokens of Codex are counted");
  assert.equal(worker(tick, "nx").cli, "codex");
  assert.equal(worker(tick, "nq").cli, "claude");
  assert.deepEqual(tick.spent.nx, ["", "codex", 650, 650, "", ""]);
  type("nx", "sign Mill-codex");
  tick = await last((one) => worker(one, "nx")?.login === "Mill-codex", "the login of its sign-in, read from its own log");
  assert.equal(worker(tick, "nx").stack, "Mill Two");
  assert.deepEqual(tick.spent.nx.slice(4), ["Mill-codex", "Mill Two"]);
  for (const one of ticks) assert.doesNotMatch(JSON.stringify(one), /SECRET|pass-file|arch-read/);
});

test("Start opens a worker again as it last ran here, in its folder, with no seat list and no command in a config; only names leave the PC", async (t) => {
  const work = join(home, "work-folder-of-ns");
  mkdirSync(work, { recursive: true });
  const { ticks, last, things, post, dir } = await pcWith(t, {}, [["ns", work, process.execPath, fake, "--name", "ns", "--model", "m-one", "--resume", "earlier-session-of-ns"]]);
  await last((one) => worker(one, "ns"), "the worker shows");
  assert.deepEqual(JSON.parse(readFileSync(join(home, "args-ns.json"), "utf8")), ["--name", "ns", "--model", "m-one", "--resume", "earlier-session-of-ns"]);
  assert.equal((await post("stop", { worker: "ns" })).status, 200);
  await last((one) => !worker(one, "ns"), "it is stopped");
  // A window of the PC lists it as known and not running, by its name.
  const gone = (await things()).get("known") ?? [];
  assert.deepEqual(gone.map((one) => one.worker), ["ns"]);
  assert.equal((await post("start", { worker: "ns" })).status, 200);
  await last((one) => worker(one, "ns"), "Start opens it again");
  // The same command, in the same folder; a session to go on with is not named again (BOT WORDS: Start begins a new one).
  assert.deepEqual(JSON.parse(readFileSync(join(home, "args-ns.json"), "utf8")), ["--name", "ns", "--model", "m-one"]);
  assert.equal(tmux("display-message", "-p", "-t", "=ns:", "#{pane_current_path}").trim(), work);
  // How it ran is kept on the PC, in its own folder; nothing of it goes to the site.
  assert.match(readFileSync(join(dir, "workers.json"), "utf8"), /work-folder-of-ns/);
  for (const one of ticks) assert.doesNotMatch(JSON.stringify(one), /work-folder-of-ns|fake-claude|m-one/);
  const stranger = await post("stop", { worker: "nobody" });
  assert.equal(stranger.status, 409);
  assert.match(stranger.json.error, /No living worker named nobody/);
});

test("with no config file the half runs on the site and the port of config.example.json, which names nothing else", async (t) => {
  const example = JSON.parse(readFileSync(join(root, "pc", "config.example.json"), "utf8"));
  assert.deepEqual(Object.keys(example).sort(), ["port", "site"]);
  const child = spawn(process.execPath, [join(root, "pc", "direct-connection.mjs")], { env: { ...process.env, ...env, DIRECT_HOME: folder() }, stdio: "pipe" });
  t.after(() => child.kill());
  let said = "";
  child.stdout.on("data", (chunk) => (said += chunk));
  child.stderr.on("data", (chunk) => (said += chunk));
  // Its port may be taken on the machine of the test (a half that runs there): that too says it got as far as its port.
  for (let i = 0; i < 80 && !/Not connected yet|EADDRINUSE/.test(said); i += 1) await wait(100);
  assert.doesNotMatch(said, /Write your config first/);
  assert.match(said, new RegExp(`Not connected yet: sign in on ${example.site.replaceAll(".", "\\.")}/keel/|EADDRINUSE.*${example.port}`, "s"), said);
});

test("no file of the PC half reads a build, a date, a repository, an Arch sign-in, a seat list, log files or a start command from its config", () => {
  for (const name of ["direct-connection.mjs", "seat.mjs", "docs.mjs", "clis.mjs", "window.html", "docs.html"]) {
    const text = readFileSync(join(root, "pc", name), "utf8");
    assert.doesNotMatch(text, /config\.(build|since|repo|arch|seats|logs|start|docs)\b/, name);
    assert.doesNotMatch(text, /signal:|passFile|\bseats\b.*\brole\b.*config/, name);
  }
  assert.doesNotMatch(readFileSync(join(root, "pc", "window.html"), "utf8"), /get\('(build|seats)'\)|'\/log\/'/);
});
