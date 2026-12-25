// The ledger of the PC, for the one-click docs. OWNER WORDS 12-23 20:18: "Key every log on run ID and spec line ID"; "I
// don't want the transcripts". BOT WORDS: every 5 minutes, for each session that moved, or that asks the user or has
// stalled, one row of numbers and names: when, who, its CLI, the spec line its worker was on, the stack it was signed in to, its calls, re-read, newly
// cached, fresh input and output in those 5 minutes, its state and why. A file a day in the PC's own folder (0600); it
// never goes to the site. Its run is found when a doc is made, by the time of the row (the run's time holds it).
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const KEPT = new Set(["you", "stalled"]); // kept even without a call: a question for the user, a session gone still

export function ledgerRows(snap, workers = []) {
  const at = new Date(snap.now * 1000).toISOString();
  const lineOf = new Map(workers.map((w) => [w.worker, w.id ?? null]));
  const stackOf = new Map(workers.map((w) => [w.worker, w.stack ?? ""])); // the stack it was signed in to (the name only)
  return (snap.rows ?? []).filter((r) => (r.m5?.[0] ?? 0) > 0 || KEPT.has(r.state)).map((r) => {
    const [calls, reread, cached, fresh, out] = r.m5 ?? [0, 0, 0, 0, 0];
    return { at, worker: r.name, cli: r.cli, line: lineOf.get(r.name) ?? null, stack: stackOf.get(r.name) ?? "", calls, reread, cached, fresh, out, state: r.state, why: r.why ?? "" };
  });
}

export function keepLedger(home, rows) {
  if (!rows.length) return;
  const dir = join(home, "ledger");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const days = new Map();
  for (const r of rows) days.set(r.at.slice(0, 10), (days.get(r.at.slice(0, 10)) ?? "") + JSON.stringify(r) + "\n");
  for (const [day, text] of days) appendFileSync(join(dir, day + ".jsonl"), text, { mode: 0o600 });
}

// The rows from `from` (in) to `to` (out), in the order they were kept.
export function readLedger(home, from, to) {
  const dir = join(home, "ledger");
  if (!existsSync(dir)) return [];
  const a = new Date(from).toISOString(), b = new Date(to).toISOString(), rows = [];
  for (const name of readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort()) {
    if (name.slice(0, 10) < a.slice(0, 10) || name.slice(0, 10) > b.slice(0, 10)) continue;
    for (const line of readFileSync(join(dir, name), "utf8").split("\n")) {
      if (!line) continue;
      try {
        const r = JSON.parse(line);
        if (r.at >= a && r.at < b) rows.push(r);
      } catch {}
    }
  }
  return rows;
}
