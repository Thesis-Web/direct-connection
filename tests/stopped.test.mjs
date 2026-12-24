// A worker stopped by a limit or a lost line. OWNER WORDS, his list 12-23 ("exnulla site todo's.txt"): "lost internet or
// api to the agents or limit blocks - auto restart/ manual restart". The PC half reads it from the worker's own log (Claude
// Code: its error entry; Codex: its error or a limit reached), and the tick says "stopped" and why in a word: "limit",
// "lost the line" or "error". The text of the error stays on the PC.
// These run against a tmux server of their own and stand-ins (fake-claude.mjs, tests/cli/): the seats of the machine are
// never touched.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test, { after } from "node:test";
import { folder, freePort, root, run } from "./help.mjs";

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
  writeFileSync(join(dir, "config.json"), JSON.stringify({ site: `http://127.0.0.1:${sitePort}`, port, build: "Try", type: true, since: "2026-01-01T00:00:00Z", ...config }));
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
  const { last } = await pcWith(t, { seats: [{ seat: "early", role: "builder" }, { seat: "late", role: "judge" }] }, [["early", process.execPath, fake, "--name", "early"]]);
  type("early", "hello");
  await last((one) => one.spent.early?.[2] === 15, "the tokens of a seat whose folder had no log at the start");
  tmux("new-session", "-d", "-s", "late", "-c", home, "-x", "100", "-y", "30", process.execPath, fake, "--name", "late", "--project", "-later");
  await wait(1000);
  type("late", "hello");
  await last((one) => one.spent.late?.[2] === 15, "the tokens of a seat whose folder was made after");
});
