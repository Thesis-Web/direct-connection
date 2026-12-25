// The workers of other CLIs than Claude Code (owner 12-23 17:54: "The apps from day one were supposed to be for any users
// llm to connect to"). A seat of the config names its CLI ("cli": "codex"); its worker is the process of that CLI in the
// seat's tmux window. Its light comes from its own log when the CLI writes one (Codex: a turn begun, a turn done), else
// from its screen (it moved in the last few seconds: working). Its tokens are read from its own log: the newest log of
// that CLI begun in the folder the process runs in, after the process started. A CLI that writes none: not logged.
// These run against a tmux server of their own and stand-ins (tests/cli/): the seats of the machine are never touched.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test, { after } from "node:test";
import { call, folder, freePort, root, run } from "./help.mjs";

const home = folder();
const env = { HOME: home, TMUX: "", TMUX_TMPDIR: home, DIRECT_HOME: home, XDG_RUNTIME_DIR: home };
const tmux = (...args) => execFileSync("tmux", args, { encoding: "utf8", env: { ...process.env, ...env } });
after(() => {
  try {
    tmux("kill-server");
  } catch {}
});
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

test("a worker of Codex and one of Ollama: each its CLI, its light, its tokens or none, and no text of a screen in the tick", async (t) => {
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
  const port = await freePort();
  mkdirSync(join(home, ".claude", "sessions"), { recursive: true });
  writeFileSync(join(home, "key.json"), JSON.stringify({ key: "the-key-of-this-pc", account: "acme" }));
  writeFileSync(join(home, "config.json"), JSON.stringify({ site: `http://127.0.0.1:${sitePort}`, port }));
  // Mended 12-25 12:34 CST (tests/oldconfig.test.mjs): no seat of a config names the CLI of a worker any more: the PC
  // knows the process of a CLI in a tmux window by itself, and a worker has no role on the PC (its level is its login's).
  for (const [seat, file] of [["cx", "codex.mjs"], ["ol", "ollama.mjs"]]) tmux("new-session", "-d", "-s", seat, "-c", home, "-x", "100", "-y", "30", process.execPath, join(root, "tests", "cli", file));
  await run(t, "pc/direct-connection.mjs", [], env, port);
  const last = async (check, what) => {
    for (let i = 0; i < 150; i += 1) {
      const tick = ticks.at(-1);
      if (tick && check(tick)) return tick;
      await wait(100);
    }
    assert.fail(`${what}: ${JSON.stringify(ticks.at(-1))}`);
  };
  const worker = (tick, name) => tick.workers.find((w) => w.worker === name);

  // Codex: working by its log (a turn begun), its tokens from its log: new input 1000 - 400 read again, and 50 out.
  let tick = await last((one) => worker(one, "cx") && worker(one, "ol"), "both workers show");
  // Mended 12-24 about 21:30: each worker of the tick also names its Arch login (tests/anystack.test.mjs); none is read for another CLI yet.
  assert.deepEqual({ ...worker(tick, "cx"), quiet: 0, window: 0 }, { worker: "cx", role: "", kind: "tmux", cli: "codex", id: "", step: 0, window: 0, quiet: 0, state: "on", login: "", stack: "" }); // 12-25: the tick names the stack of a sign-in too (none here)
  tick = await last((one) => one.spent.cx, "the tokens of Codex are counted");
  assert.deepEqual(tick.spent.cx, ["", "codex", 650, 650, "", ""]); // 12-25: its login and stack stand after the counts (none here)
  // Ollama writes no log of its tokens: not logged, never 0. Its light is its screen: still, so idle.
  assert.deepEqual(tick.spent.ol, ["", "ollama", null, null, "", ""]); // 12-25: as above
  tick = await last((one) => worker(one, "ol")?.state === "idle", "Ollama is idle while its screen is still");
  assert.equal(worker(tick, "ol").cli, "ollama");
  // A line typed to Ollama: its screen moves, so it is working; then still again.
  tmux("send-keys", "-t", "=ol:", "-l", "hello");
  tmux("send-keys", "-t", "=ol:", "Enter");
  await last((one) => worker(one, "ol")?.state === "on", "Ollama works while its screen moves");
  await last((one) => worker(one, "ol")?.state === "idle", "and is idle again");
  // Codex's turn done, by its log.
  tmux("send-keys", "-t", "=cx:", "-l", "done");
  tmux("send-keys", "-t", "=cx:", "Enter");
  await last((one) => worker(one, "cx")?.state === "idle", "Codex is idle when its turn is done");
  assert.ok(!ticks.some((one) => JSON.stringify(one).includes("SECRET-SCREEN")), "no text of a screen goes to the site");
  // The seat's CLI ended: no worker.
  tmux("kill-session", "-t", "=cx");
  await last((one) => !worker(one, "cx"), "a seat whose CLI ended is no worker");
});

// Start, and Clear and hand over, for a seat of another CLI: its own command, and its own words to start afresh (Codex:
// /new), then the same one line that points at the handler. Refused while it is in a turn, as its log says.
test("a seat of Codex is started by its own command, and cleared with /new and handed the handler line when idle", async (t) => {
  const port = await freePort();
  const dir = folder();
  writeFileSync(join(home, "HANDLER-TRY.md"), "# a handler\n");
  // Mended 12-25 12:34 CST (tests/oldconfig.test.mjs): the PC knows the worker from its own file, as after it ran here
  // once (its CLI kept), not from a seat typed in the config; the start command of a CLI is still a switch of the PC.
  writeFileSync(join(dir, "workers.json"), JSON.stringify({ cy: { login: "", stack: "", cli: "codex", sessions: [] } }));
  writeFileSync(join(dir, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9", port, clis: { codex: { start: [process.execPath, join(root, "tests", "cli", "codex.mjs")] } } }));
  await run(t, "pc/direct-connection.mjs", [], { ...env, DIRECT_HOME: dir }, port);
  const at = `http://localhost:${port}`;
  const post = (path, body) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin: at } });
  const screen = () => tmux("capture-pane", "-p", "-t", "=cy:");
  const until = async (check, what) => {
    for (let i = 0; i < 100; i += 1) {
      if (await check()) return;
      await wait(100);
    }
    assert.fail(what);
  };
  assert.equal((await post("start", { worker: "cy" })).json.started, true);
  await until(() => screen().includes("SECRET-SCREEN-OF-CODEX"), "Codex started in its window");
  await wait(1500);
  const busy = await post("clear", { worker: "cy", handler: "~/HANDLER-TRY.md" });
  assert.equal(busy.status, 409);
  assert.match(busy.json.error, /in the middle of a turn/);
  tmux("send-keys", "-t", "=cy:", "-l", "done");
  tmux("send-keys", "-t", "=cy:", "Enter");
  await wait(1500);
  const got = await post("clear", { worker: "cy", handler: "~/HANDLER-TRY.md" });
  assert.equal(got.status, 200, got.text);
  await until(() => screen().includes("› /new") && screen().includes(`› Read the file ${join(home, "HANDLER-TRY.md")} whole and do what it says.`), "it typed /new and the handler line");
});

// The window on the PC of a seat of another CLI: its screen, a prompt, a key and what came earlier, as for Claude Code.
test("the window of a seat of Codex shows its screen and takes a prompt and a key", async (t) => {
  const port = await freePort();
  const dir = folder();
  writeFileSync(join(dir, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9", port }));
  tmux("new-session", "-d", "-s", "cw", "-c", home, "-x", "100", "-y", "30", process.execPath, join(root, "tests", "cli", "codex.mjs"));
  await run(t, "pc/direct-connection.mjs", [], { ...env, DIRECT_HOME: dir }, port);
  const at = `http://localhost:${port}`;
  const post = (path, body) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin: at } });
  await wait(2000);
  const stop = new AbortController();
  const stream = await fetch(`${at}/api/stream?worker=cw`, { signal: stop.signal });
  const reader = stream.body.getReader();
  let seen = "";
  // Each read is bounded: a window that sends nothing fails here, it never hangs the run.
  for (const end = Date.now() + 5000; !seen.includes("event: screen") || !seen.includes("SECRET-SCREEN-OF-CODEX"); ) {
    const left = end - Date.now();
    const got = left > 0 ? await Promise.race([reader.read(), wait(left).then(() => null)]) : null;
    if (!got || got.done) {
      stop.abort();
      assert.fail(`no screen in its window: ${seen.slice(-300)}`);
    }
    seen += new TextDecoder().decode(got.value);
  }
  stop.abort();
  const typed = await post("type", { worker: "cw", text: "hello there" });
  assert.equal(typed.status, 200, typed.text);
  for (let i = 0; i < 50 && !tmux("capture-pane", "-p", "-t", "=cw:").includes("› hello there"); i += 1) await wait(100);
  assert.match(tmux("capture-pane", "-p", "-t", "=cw:"), /› hello there/);
  assert.equal((await post("type", { worker: "cw", key: "Enter" })).status, 200);
  const earlier = await post("earlier", { worker: "cw" });
  assert.equal(earlier.status, 200, earlier.text);
  assert.ok(earlier.json.lines.some((line) => line.includes("SECRET-SCREEN-OF-CODEX")));
});

// The Helm (owner 12-23, "THE ONE CLICK ACCESS TO THE WORKS WITH THE PROMPTS") hands a worker a handler it read from Arch:
// its text reaches the worker's window on this PC from the page, never through the site. BOT WORDS: the PC keeps it in a
// file of its own (handlers/, for the user alone), named plainly, and hands that file with the same one line. The window
// learns from the stream the site of this PC, the one origin it takes a handler from.
test("a handler handed as text is kept in a file of this PC, named plainly, and handed with the same one line", async (t) => {
  const port = await freePort();
  const dir = folder();
  writeFileSync(join(dir, "config.json"), JSON.stringify({ site: "http://127.0.0.1:9/", port }));
  tmux("new-session", "-d", "-s", "ch", "-c", home, "-x", "120", "-y", "30", process.execPath, join(root, "tests", "cli", "codex.mjs"));
  await run(t, "pc/direct-connection.mjs", [], { ...env, DIRECT_HOME: dir }, port);
  const at = `http://localhost:${port}`;
  const post = (path, body) => call(`${at}/api/${path}`, { method: "POST", body, headers: { origin: at } });
  const stop = new AbortController();
  const reader = (await fetch(`${at}/api/stream?worker=ch`, { signal: stop.signal })).body.getReader();
  const first = await Promise.race([reader.read(), wait(5000).then(() => null)]);
  stop.abort();
  assert.ok(first && !first.done, "the stream answered");
  // Mended 12-25 12:34 CST: the thing that tells a window the site of this PC is named "pc"; it was "build" and held a build's name.
  assert.match(new TextDecoder().decode(first.value), /"pc",\{[^}]*"site":"http:\/\/127\.0\.0\.1:9"/);
  tmux("send-keys", "-t", "=ch:", "-l", "done");
  tmux("send-keys", "-t", "=ch:", "Enter");
  await wait(2000);
  const text = "# The builder\nDo the work of Hello World, r7.\n";
  const got = await post("clear", { worker: "ch", handler: "", name: "Hello World · builder", text });
  assert.equal(got.status, 200, got.text);
  const file = join(dir, "handlers", "Hello-World-builder.md");
  assert.equal(readFileSync(file, "utf8"), text);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const handed = `› Read the file ${file} whole and do what it says.`;
  for (let i = 0; i < 80 && !tmux("capture-pane", "-p", "-J", "-t", "=ch:").includes(handed); i += 1) await wait(100);
  assert.ok(tmux("capture-pane", "-p", "-J", "-t", "=ch:").includes(handed), "it typed the line of the kept file");
  // A name that would climb out of handlers/ is made plain; no name, or a text that is not text, is refused.
  await wait(1500);
  const climb = await post("clear", { worker: "ch", handler: "", name: "../../x", text });
  assert.equal(climb.status, 200, climb.text);
  assert.equal(readFileSync(join(dir, "handlers", "x.md"), "utf8"), text);
  assert.match((await post("clear", { worker: "ch", handler: "", name: "../", text })).json.error, /no name/i);
  assert.match((await post("clear", { worker: "ch", handler: "", name: "a", text: "a\u0000b" })).json.error, /plain text/i);
});
