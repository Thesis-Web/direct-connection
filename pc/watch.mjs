// The token watch of this PC, as the owner's own (~/token-watch/collect.py on his hub; OWNER WORDS 12-23 20:34: "all the
// features of my token watch there"). It reads the logs Claude Code and Codex write here, every session of the last 5
// hours: its calls, what was read again from the cache (re-read), newly cached, fresh input and written out, by the last
// 5 minutes, hour, 5 hours and this turn; its state and why; its context. With /proc: which sessions live, and the shells
// a session left running. With the Claude login of this PC, sent to Anthropic only: the limits of the account.
// What leaves this file is numbers and names: a name the user gave (a seat, --name, /rename), never a title Claude made up
// from a prompt, never the text of a prompt, an answer or a tool's input. Calls no model.
import { readFileSync, readdirSync, readlinkSync, statSync, openSync, readSync, closeSync, fstatSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";

const H5 = 5 * 3600;
const Z = () => [0, 0, 0, 0, 0];
const secs = (stamp) => Date.parse(stamp) / 1000;

export function createWatch({ home, named = () => "" }) {
  const projects = join(home, ".claude", "projects");
  const codexDir = join(home, ".codex", "sessions");
  const files = new Map(); // a path -> what is known of its session
  const events = new Map(); // a call -> [time, path, re-read, newly cached, fresh, out]

  function feed(f, d) {
    if (d.type === "custom-title" && d.customTitle) f.title = String(d.customTitle);
    if ((d.type !== "user" && d.type !== "assistant") || !d.timestamp) return;
    const ts = secs(d.timestamp);
    if (!Number.isFinite(ts)) return;
    const m = d.message && typeof d.message === "object" ? d.message : {};
    const c = m.content;
    f.last = Math.max(f.last, ts);
    if (d.type === "user") {
      const results = Array.isArray(c) ? c.filter((x) => x?.type === "tool_result").map((x) => x.tool_use_id) : [];
      if (results.length) {
        for (const id of results) f.tools.delete(id);
        return;
      }
      const t = typeof c === "string" ? c : Array.isArray(c) ? c.filter((x) => x?.type === "text").map((x) => x.text ?? "").join(" ") : "";
      if (t.startsWith("[Request interrupted")) {
        Object.assign(f, { open: false, end: "you interrupted it" });
        f.tools.clear();
        return;
      }
      if (t.slice(0, 40).includes("<local-command") || t.slice(0, 60).includes("<command-name>/clear") || (d.isMeta && !f.open && (!t.slice(0, 60).includes("session") || t.slice(0, 80).includes("named this session")))) return;
      if (!f.open) Object.assign(f, { open: true, turn: ts, end: "" });
      return;
    }
    if (d.isApiErrorMessage || m.model === "<synthetic>") {
      Object.assign(f, { open: false, end: "stopped: error or usage limit" });
      f.tools.clear();
      return;
    }
    f.model = m.model || f.model;
    for (const x of Array.isArray(c) ? c : []) {
      if (x?.type === "tool_use") {
        f.tools.set(x.id, [String(x.name ?? "?"), ts]);
        if (!f.open) Object.assign(f, { open: true, turn: ts, end: "" }); // it went on by itself, woken by its own shell
      }
    }
    if (["end_turn", "stop_sequence", "max_tokens", "refusal"].includes(m.stop_reason) && f.tools.size === 0) Object.assign(f, { open: false, end: "finished" });
    const u = m.usage;
    if (u && m.id) {
      const v = ["cache_read_input_tokens", "cache_creation_input_tokens", "input_tokens", "output_tokens"].map((k) => Number(u[k]) || 0);
      f.ctx = v[0] + v[1] + v[2];
      const e = events.get(m.id);
      if (e) e.splice(2, 4, ...v);
      else events.set(m.id, [ts, f.path, ...v]);
    }
  }
  function feedCodex(f, d) {
    const p = d.payload;
    if (!d.timestamp || !p || typeof p !== "object") return;
    const ts = secs(d.timestamp), k = String(p.type);
    f.last = Math.max(f.last, ts);
    if (d.type === "session_meta") f.cwd = String(p.cwd ?? "");
    else if (d.type === "turn_context") f.model = p.model || f.model;
    else if (d.type === "response_item" && k.endsWith("_call_output")) f.tools.delete(p.call_id);
    else if (d.type === "response_item" && k.endsWith("_call") && p.call_id) f.tools.set(p.call_id, [String(p.name ?? k), ts]);
    else if (k === "task_started") {
      Object.assign(f, { open: true, turn: ts, end: "" });
      f.tools.clear();
    } else if (k === "task_complete") {
      Object.assign(f, { open: false, end: "finished" });
      f.tools.clear();
    } else if (k === "turn_aborted") {
      Object.assign(f, { open: false, end: "stopped: " + String(p.reason ?? "aborted").slice(0, 40) });
      f.tools.clear();
    } else if (k === "token_count" && p.info?.last_token_usage) {
      // The same count can be written twice: the running total is its name.
      const u = p.info.last_token_usage, whole = p.info.total_token_usage?.total_tokens;
      const r = Number(u.cached_input_tokens) || 0, w = Number(u.cache_write_input_tokens) || 0;
      f.ctx = Number(u.input_tokens) || 0;
      const key = `${f.path}#${whole}`;
      if (!events.has(key)) events.set(key, [ts, f.path, r, w, Math.max(0, f.ctx - r - w), Number(u.output_tokens) || 0]);
    }
  }
  function walk(dir, out) {
    let all;
    try {
      all = readdirSync(dir, { recursive: true });
    } catch {
      return;
    }
    for (const one of all) if (String(one).endsWith(".jsonl")) out.push(join(dir, String(one)));
  }
  return {
    // The logs changed in the last 5 hours.
    scan(nowMs) {
      const now = nowMs / 1000, found = [];
      walk(projects, found);
      walk(codexDir, found);
      for (const path of found) {
        if (files.has(path)) continue;
        try {
          if (statSync(path).mtimeMs / 1000 <= now - H5) continue;
        } catch {
          continue;
        }
        files.set(path, { path, at: 0, rest: "", tools: new Map(), open: false, turn: 0, last: 0, model: "", title: "", end: "", cwd: "", ctx: 0, codex: path.startsWith(codexDir + sep) });
      }
    },
    // What was added to each log since the last time: whole lines only.
    read() {
      for (const f of files.values()) {
        let fd;
        try {
          fd = openSync(f.path, "r");
        } catch {
          continue;
        }
        try {
          const { size } = fstatSync(fd);
          if (size < f.at) Object.assign(f, { at: 0, rest: "" });
          const parts = [];
          const chunk = Buffer.alloc(1 << 20);
          while (f.at < size) {
            const n = readSync(fd, chunk, 0, chunk.length, f.at);
            if (n === 0) break;
            f.at += n;
            parts.push(Buffer.from(chunk.subarray(0, n)));
          }
          if (!parts.length) continue;
          const text = f.rest + Buffer.concat(parts).toString("utf8");
          const cut = text.lastIndexOf("\n");
          f.rest = text.slice(cut + 1);
          for (const line of text.slice(0, cut + 1).split("\n")) {
            if (!line) continue;
            try {
              (f.codex ? feedCodex : feed)(f, JSON.parse(line));
            } catch {}
          }
        } finally {
          closeSync(fd);
        }
      }
    },
    // The figures, now. procs: { live: session id -> pid, cwds: folder of a headless Claude -> how many, shells: [{ pid,
    // parent, age }], codex: the folders of the Codex processes }.
    snap(nowMs, { live, cwds, shells, codex }) {
      const now = nowMs / 1000;
      for (const [k, e] of events) if (e[0] < now - H5) events.delete(k);
      const T = new Map();
      for (const [ts, path, r, w, i, o] of events.values()) {
        const f = files.get(path);
        if (!f) continue;
        if (!T.has(path)) T.set(path, { m5: Z(), h1: Z(), h5: Z(), tt: Z() });
        const t = T.get(path);
        for (const [k, ok] of [["m5", ts > now - 300], ["h1", ts > now - 3600], ["h5", true], ["tt", f.turn && ts >= f.turn]])
          if (ok) [1, r, w, i, o].forEach((v, n) => (t[k][n] += v));
      }
      // n headless Claude processes in a folder: its n newest logs that no live session owns are alive.
      const busy = new Set();
      const sidOf = (f) => (f.codex ? basename(f.path).slice(-42, -6) : basename(f.path, ".jsonl"));
      for (const [folderName, n] of cwds) {
        const mine = [...files.values()].filter((f) => !f.codex && relative(projects, f.path).split(sep)[0] === folderName && !live.has(sidOf(f)));
        for (const f of mine.sort((a, b) => a.last - b.last).slice(-n)) busy.add(f.path);
      }
      const rows = [], pidOf = new Map();
      for (const f of files.values()) {
        if (!T.has(f.path) && !f.open) continue;
        const sid = sidOf(f), parts = relative(projects, f.path).split(sep), sub = !f.codex && parts.includes("subagents");
        const parent = sub ? parts[1] : "";
        const name = f.codex ? (named(sid) || "Codex in " + (basename(f.cwd) || "/")) : sub ? "Sub-agent of " + parent.slice(0, 8) : named(sid) || f.title || "Session " + sid.slice(0, 8);
        const alive = live.has(sid) || (sub && live.has(parent)) || busy.has(f.path) || (f.codex && codex.has(f.cwd));
        const quiet = Math.max(0, Math.round(now - f.last));
        const tool = f.tools.size ? [...f.tools.values()].sort((a, b) => a[1] - b[1])[0] : null;
        let state, why;
        if (!f.open) [state, why] = [alive ? "idle" : "done", f.end];
        else if (!alive) [state, why] = ["done", "ended in the middle of its turn"];
        else if (tool && ["AskUserQuestion", "ExitPlanMode"].includes(tool[0])) [state, why] = ["you", "waiting for your answer"];
        else if (quiet > 600) [state, why] = ["stalled", tool ? `${tool[0]} has not come back` : "no word from the model"];
        else if (quiet > 180) [state, why] = ["slow", tool ? `${tool[0]} still running` : "waiting on the model"];
        else [state, why] = ["working", tool ? `running ${tool[0]}` : "thinking"];
        if (live.has(sid)) pidOf.set(live.get(sid), [name, state]);
        const t = T.get(f.path) ?? { m5: Z(), h1: Z(), h5: Z(), tt: Z() };
        rows.push({ id: sid.slice(0, 8), kind: sub ? "sub-agent" : "session", name: name.slice(0, 70), cli: f.codex ? "codex" : "claude", model: String(f.model).replace(/^claude-/, "").slice(0, 40),
          state, why: String(why ?? "").slice(0, 60), quiet, turn: f.open && alive ? Math.round(now - f.turn) : 0, ctx: f.ctx, ...t });
      }
      const left = shells.filter((s) => s.age > 5).map((s) => {
        const [owner, st] = pidOf.get(s.parent) ?? ["a Claude session", ""];
        return { pid: s.pid, age: s.age, owner, left: s.age > 120 || st === "idle" || st === "you" };
      });
      // Codex is not on the Claude limits: listed, not in the sums.
      const total = Object.fromEntries(["m5", "h1", "h5"].map((k) => [k, [0, 1, 2, 3, 4].map((n) => rows.filter((r) => r.cli !== "codex").reduce((a, r) => a + r[k][n], 0))]));
      // The open first, then the newest finished; at most 60.
      rows.sort((a, b) => (a.state === "done") - (b.state === "done") || a.quiet - b.quiet);
      return { now: Math.round(now), rows: rows.slice(0, 60), shells: left, total };
    },
  };
}

// The processes of this machine, from /proc: the live Claude sessions (their status files in ~/.claude/sessions, the
// same process by its start), the folders of Claude processes with no session file (headless), the shells a Claude
// process runs, and the folders of the Codex processes.
export function readProcs(home) {
  const live = new Map(), cwds = new Map(), shells = [], codex = new Set(), P = new Map();
  let up = 0;
  try {
    up = Number(readFileSync("/proc/uptime", "utf8").split(" ")[0]);
    for (const n of readdirSync("/proc")) {
      if (!/^\d+$/.test(n)) continue;
      try {
        const s = readFileSync(`/proc/${n}/stat`, "utf8"), a = s.slice(s.lastIndexOf(")") + 2).split(" ");
        P.set(Number(n), [s.slice(s.indexOf("(") + 1, s.lastIndexOf(")")), Number(a[1]), a[19]]);
      } catch {}
    }
  } catch {
    return { live, cwds, shells, codex };
  }
  const dir = join(home, ".claude", "sessions");
  try {
    for (const one of readdirSync(dir)) {
      if (!one.endsWith(".json")) continue;
      try {
        const j = JSON.parse(readFileSync(join(dir, one), "utf8"));
        if (P.has(j.pid) && String(j.procStart) === P.get(j.pid)[2]) live.set(String(j.sessionId), j.pid);
      } catch {}
    }
  } catch {}
  const pids = new Set(live.values());
  for (const [n, [comm, parent, start]] of P) {
    try {
      if (comm === "claude") {
        if (!pids.has(n)) {
          const d = readlinkSync(`/proc/${n}/cwd`).replace(/[^A-Za-z0-9]/g, "-");
          cwds.set(d, (cwds.get(d) ?? 0) + 1);
        }
      } else if (comm === "codex") codex.add(readlinkSync(`/proc/${n}/cwd`));
      else if (P.get(parent)?.[0] === "claude" && readFileSync(`/proc/${n}/cmdline`).includes("shell-snapshots"))
        shells.push({ pid: n, parent, age: Math.round(up - Number(start) / 100) });
    } catch {}
  }
  return { live, cwds, shells, codex };
}

// The limits of the account, as Anthropic gives them to its own login (the way his token watch reads them): used, the
// rise in about the last 5 minutes, when each resets. state: { rows, at, note, hist }; now in seconds.
export function readLimits(state, d, now) {
  const rows = [];
  const add = (label, pct, reset) => {
    if (typeof pct !== "number") return;
    const at = Date.parse(reset);
    rows.push({ label, pct, reset: Number.isFinite(at) ? at / 1000 : 0 });
  };
  for (const [k, label] of [["five_hour", "5-hour window"], ["seven_day", "Week, all models"]])
    if (d?.[k] && typeof d[k] === "object") add(label, d[k].utilization_precise ?? d[k].utilization, d[k].resets_at);
  for (const e of Array.isArray(d?.limits) ? d.limits : []) {
    const m = e?.scope?.model ?? {}, n = m.display_name ?? m.id;
    if (n) add(`${String(e.kind).includes("week") ? "Week" : String(e.kind)}, ${n} only`, e.percent_precise ?? e.percent, e.resets_at);
    else if ((String(e?.kind) + String(e?.group)).includes("session") && !rows.some((x) => x.label === "5-hour window")) add("5-hour window", e.percent_precise ?? e.percent, e.resets_at);
  }
  if (!rows.length) {
    state.note = "Anthropic sent no limits";
    return;
  }
  state.hist.push([now, Object.fromEntries(rows.map((x) => [x.label, x.pct]))]);
  state.hist = state.hist.filter((h) => h[0] > now - 900);
  const base = state.hist.filter((h) => h[0] <= now - 270).at(-1);
  for (const x of rows) {
    const b = base?.[1][x.label];
    x.rise = b === undefined ? null : x.pct >= b ? Math.round((x.pct - b) * 10) / 10 : x.pct;
  }
  Object.assign(state, { rows, at: now, note: "" });
}

// Asks Anthropic for the limits with the Claude login of this PC, at most every 5 minutes (BOT WORDS: his token watch
// asks every 3; this PC may run beside it). The login is read each time, sent to Anthropic only, never kept or sent on.
export async function askLimits(state, home, now) {
  if (now < (state.next ?? 0)) return;
  state.next = now + 300;
  let o;
  try {
    o = JSON.parse(readFileSync(join(home, ".claude", ".credentials.json"), "utf8")).claudeAiOauth;
  } catch {
    state.note = "no Claude login found on this PC";
    return;
  }
  if (!o?.accessToken || (o.expiresAt ?? 0) <= now * 1000) {
    state.note = "the Claude login of this PC has expired; it renews itself the next time Claude is used";
    return;
  }
  try {
    const answer = await fetch("https://api.anthropic.com/api/oauth/usage", { headers: { authorization: `Bearer ${o.accessToken}`, "anthropic-beta": "oauth-2025-04-20", accept: "application/json" }, signal: AbortSignal.timeout(10_000) });
    if (!answer.ok) {
      const ra = Number(answer.headers.get("retry-after"));
      const wait = Math.max(600, Number.isFinite(ra) ? ra : 600);
      state.next = now + wait;
      state.note = `Anthropic answered ${answer.status}; asking again in ${Math.round(wait / 60)} min`;
      return;
    }
    readLimits(state, await answer.json(), now);
  } catch {
    state.note = "could not reach Anthropic";
  }
}
