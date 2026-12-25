// The seats (pc/seat.mjs): what ~/keel-build/seat-start.sh, seat-clear.sh,
// seat-screen.sh and seat-answer.sh do, in Node, so that the PC needs no bash.
// They run against a tmux server of their own and a stand-in for Claude Code
// (fake-claude.mjs): the seats of the machine are never touched.
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import test, { after } from "node:test";
import { call, folder, freePort, root, run } from "./help.mjs";

const home = folder();
Object.assign(process.env, { HOME: home, TMUX: "", TMUX_TMPDIR: home, DIRECT_HOME: home });
const { answer, boxOf, clear, start, stateOf } = await import("../pc/seat.mjs");

const fake = join(root, "tests", "fake-claude.mjs");
const tmux = (...args) => execFileSync("tmux", args, { encoding: "utf8" });
after(() => {
  try {
    tmux("kill-server");
  } catch {}
});
const screenOf = (name) => tmux("capture-pane", "-p", "-t", `=${name}:`);
const said = (name) => (existsSync(join(home, `said-${name}.txt`)) ? readFileSync(join(home, `said-${name}.txt`), "utf8").trim().split("\n") : []);
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function until(check, what) {
  for (let i = 0; i < 60; i += 1) {
    if (await check()) return;
    await wait(100);
  }
  assert.fail(what);
}
const type = (name, text) => {
  tmux("send-keys", "-t", `=${name}:`, "-l", text);
  tmux("send-keys", "-t", `=${name}:`, "Enter");
};
async function seat(name, ...more) {
  tmux("new-session", "-d", "-s", name, "-x", "100", "-y", "30", process.execPath, fake, "--name", name, ...more);
  await until(() => screenOf(name).includes("? for shortcuts"), `${name} drew no screen`);
}
const handler = join(home, "HANDLER-TRY.md");
writeFileSync(handler, "# a handler\n");
const handed = `Read the file ${handler} whole and do what it says.`;

test("the box of a prompt: empty, a suggestion in dim, words not sent, or no box", () => {
  const rule = "\x1b[37m" + "─".repeat(40) + "\x1b[39m";
  assert.equal(boxOf(["what was said", rule, "\x1b[39m❯\u00a0", rule, "  ⏵⏵ bypass permissions on"]), "");
  assert.equal(boxOf([rule, "\x1b[39m❯\u00a0\x1b[2mHold and wait for orch 1.\x1b[0m\x1b[39m\x1b[49m", rule]), "");
  assert.match(boxOf([rule, "\x1b[39m❯\u00a0half a\x1b[7m \x1b[27m", "  thought", rule]), /^half a\s+thought$/);
  assert.equal(boxOf(["Do you want to go on?", "❯ 1. Yes", "  2. No", "Enter to select · Esc to cancel"]), null);
});

test("the box of a prompt when a window made narrow has cut each rule in two", () => {
  const wide = "\x1b[37m" + "─".repeat(46), rest = "─".repeat(14) + "\x1b[39m";
  assert.equal(boxOf(["said", wide, rest, "❯\u00a0\x1b[2mtry: write a test\x1b[0m", wide, rest, "  ? for shortcuts"]), "");
  assert.equal(boxOf([wide, rest, "❯\u00a0not sent", wide, rest]), "not sent");
});

test("clear empties the seat and hands it the handler, past a suggestion in dim", async () => {
  await seat("s-good");
  const got = await clear("s-good", handler);
  assert.match(got.said, /cleared/);
  assert.deepEqual(said("s-good"), ["/clear", handed]);
  assert.ok(!screenOf("s-good").includes("Welcome"), "what it showed before is gone");
});

test("clear refuses: no handler file, no such seat, a terminal that is not Claude", async () => {
  await seat("s-ref");
  await assert.rejects(clear("s-ref", join(home, "none.md")), /no handler file/i);
  await assert.rejects(clear("nobody", handler), /no tmux session named nobody/i);
  tmux("new-session", "-d", "-s", "s-shell", "sleep", "120");
  await assert.rejects(clear("s-shell", handler), /does not look like a Claude terminal/i);
  assert.deepEqual(said("s-ref"), []);
});

test("clear refuses a seat in the middle of a turn, by its screen or by its record alone", async () => {
  for (const [name, more] of [["s-busy", []], ["s-quiet", ["--quiet"]]]) {
    await seat(name, ...more);
    type(name, "work");
    await until(async () => (await stateOf(name)) === "busy", `${name} did not get busy`);
    await assert.rejects(clear(name, handler), (error) => error.code === 3 && /middle of a turn/.test(error.message));
    assert.deepEqual(said(name), ["work"]);
  }
});

test("clear refuses a seat whose box holds words not sent, and leaves them there", async () => {
  await seat("s-half");
  tmux("send-keys", "-t", "=s-half:", "-l", "half a thought");
  await until(() => screenOf("s-half").includes("half a thought"), "the words did not show");
  await assert.rejects(clear("s-half", handler), /not sent/i);
  assert.ok(screenOf("s-half").includes("❯\u00a0half a thought"));
  assert.deepEqual(said("s-half"), []);
});

test("clear refuses a seat with a question open; answer answers it", async () => {
  await seat("s-ask");
  type("s-ask", "ask");
  await until(async () => (await stateOf("s-ask")) === "ASKING", "no question showed");
  await assert.rejects(clear("s-ask", handler), /question/i);
  assert.deepEqual(said("s-ask"), ["ask"]);
  await answer("s-ask", "--choose", "2");
  assert.deepEqual(said("s-ask"), ["ask", '(answered "2")']);
  await assert.rejects(answer("s-ask", "--enter"), /shows no question/);
});

test("start opens a seat in tmux with the command of the config; a second start leaves it be", async () => {
  const how = { command: [process.execPath, fake, "--name", "{seat}"], model: "m-1", effort: "high" };
  assert.equal((await start("s-new", how)).started, true);
  await until(() => existsSync(join(home, "args-s-new.json")), "the seat did not start");
  assert.deepEqual(JSON.parse(readFileSync(join(home, "args-s-new.json"), "utf8")), ["--name", "s-new", "--model", "m-1", "--effort", "high"]);
  assert.equal((await start("s-new", how)).started, false);
});

test("the same from the command line, with the exit codes of the old scripts", async () => {
  const cli = (...args) => spawnSync(process.execPath, [join(root, "pc", "seat.mjs"), ...args], { encoding: "utf8" });
  const none = cli("clear", "nobody", handler);
  assert.equal(none.status, 2);
  assert.match(none.stdout, /^REFUSED: /);
  await seat("s-cli");
  const done = cli("clear", "s-cli", handler);
  assert.equal(done.status, 0, done.stdout + done.stderr);
  assert.match(done.stdout, /^DONE: s-cli cleared/);
  assert.deepEqual(said("s-cli"), ["/clear", handed]);
  assert.match(cli("screen", "--all").stdout, /^idle +s-cli$/m);
  assert.equal(cli("nonsense").status, 2);
});

test("from the window on the PC: its own page only, a worker this PC knows only", async (t) => {
  const port = await freePort();
  const dir = folder();
  // Mended 12-25 12:34 CST (tests/oldconfig.test.mjs): the PC knows the worker and how it ran from its own file
  // (workers.json: its command, its folder), not from a seat and a start command typed in the config.
  writeFileSync(join(dir, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9", port }));
  writeFileSync(join(dir, "workers.json"), JSON.stringify({ "s-http": { login: "", stack: "", sessions: [], run: [process.execPath, fake, "--name", "s-http"] } }));
  await run(t, "pc/direct-connection.mjs", [], { DIRECT_HOME: dir, XDG_RUNTIME_DIR: dir }, port);
  const at = `http://localhost:${port}`;
  const post = (path, body, origin = at) => call(`${at}/api/${path}`, { method: "POST", body, headers: origin ? { origin } : {} });
  for (const origin of ["https://exnulla.com", null]) {
    assert.equal((await post("clear", { worker: "s-http", handler }, origin)).status, 403);
    assert.equal((await post("start", { worker: "s-http" }, origin)).status, 403);
  }
  // Mended 12-25 12:40 CST: the stranger was "s-good", a session the tests above run: it was refused as no seat of the
  // config; it is a worker like any other now. A name that never ran here is the one with no known way to start.
  const stranger = await post("start", { worker: "s-never-ran" });
  assert.equal(stranger.status, 409);
  assert.match(stranger.json.error, /has not run on this PC/); // mended 12-25: it was "not a seat of this build"
  assert.equal((await post("start", { worker: "s-http" })).status, 200);
  await until(() => screenOf("s-http").includes("? for shortcuts"), "the seat did not start");
  assert.match((await post("clear", { worker: "s-http", handler: "~/x\ny.md" })).json.error, /one line/);
  const got = await post("clear", { worker: "s-http", handler: "~/HANDLER-TRY.md" });
  assert.equal(got.status, 200, got.text);
  assert.deepEqual(said("s-http"), ["/clear", handed]);
});
