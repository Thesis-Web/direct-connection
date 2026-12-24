// The Audit pack of a run (slice e3). OWNER WORDS 12-23 20:18: "One button on any run exports the spec revision,
// verdicts, provenance chain, diffs, access log, and cost as a single sealed file ... I don't want the transcripts".
// BOT WORDS: built and sealed on the PC; one JSON file: each part with the SHA-256 of its data, and the list of those
// hashes signed Ed25519 by a seal key the PC makes once (<home>/seal-key.json, 0600). The public key is in the file, with
// how to check it. No transcript, no prompt, no screen, no line's text.
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, sign, verify } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const FORMAT = "exnulla-audit-pack/1";
const sha = (data) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
const CHECK = "Check: for each part, the SHA-256 (hex) of JSON.stringify(part.data) equals part.sha256. Then JSON.stringify({ format, made, run, parts: { <name>: <sha256>, ... in the order of the file } }) is verified with Ed25519 against seal.signature (base64) and seal.public (PEM, SPKI). In Node: crypto.verify(null, Buffer.from(text), seal.public, Buffer.from(seal.signature, 'base64')).";

export function sealKey(home) {
  const file = join(home, "seal-key.json");
  if (!existsSync(file)) {
    const { privateKey, publicKey } = generateKeyPairSync("ed25519");
    const made = { private: privateKey.export({ type: "pkcs8", format: "pem" }), public: publicKey.export({ type: "spki", format: "pem" }) };
    writeFileSync(`${file}.next`, JSON.stringify(made), { mode: 0o600 });
    renameSync(`${file}.next`, file);
  }
  const kept = JSON.parse(readFileSync(file, "utf8"));
  const der = createPublicKey(kept.public).export({ type: "spki", format: "der" });
  return { private: kept.private, public: kept.public, id: createHash("sha256").update(der).digest("hex").slice(0, 16) };
}

// The parts of one run, from the logs of the docs window (docs.mjs) and the diffs of the run's time.
export function packOf(docs, runId, diffs, made) {
  const r = docs.runs.find((x) => x.id === runId);
  if (!r) throw new Error(`No run ${runId} in the docs of this PC.`);
  const of = (key) => docs.logs.find((l) => l.key === key) ?? { rows: [], none: "" };
  const inRun = (row) => row.run === r.id;
  const onLines = (row) => inRun(row) || row.lines.some((l) => r.lines.includes(l));
  const revs = of("revisions").rows.filter(inRun).map((x) => Number(/^r(\d+)/.exec(x.what)?.[1])).filter(Number.isFinite);
  const access = of("access");
  return {
    made,
    run: r.id,
    parts: {
      run: { id: r.id, block: r.block, lines: r.lines, from: r.from, to: r.to },
      revision: docs.stack ? { stack: docs.stack.name, rev: revs.length ? Math.max(...revs) : docs.stack.rev ?? null, link: docs.stack.link } : { none: "No Arch in the config of this PC." },
      verdicts: of("verdicts").rows.filter(onLines),
      provenance: of("provenance").rows.filter(onLines),
      diffs,
      access: { rows: access.rows.filter(onLines), none: access.rows.length ? "" : access.none },
      cost: { per: of("cost").rows.filter(inRun), tokens: of("tokens").rows.filter(inRun) },
    },
  };
}

// The diffs of a run's time: each commit in it with its patch, from the repo here (at most 4 MB a commit, 32 MB in all).
export function readDiffs(repo, commits, r) {
  let room = 32 << 20;
  return commits.filter((c) => c.at && c.at >= r.from && (!r.to || c.at < r.to)).map(({ commit, at, who, subject }) => {
    let diff = "";
    try {
      diff = execFileSync("git", ["-C", repo, "show", "--format=", "--patch", "--no-color", "--no-ext-diff", commit], { encoding: "utf8", maxBuffer: 64 << 20, stdio: ["ignore", "pipe", "ignore"] });
    } catch {}
    const cut = Math.min(diff.length, 4 << 20, Math.max(0, room));
    room -= cut;
    return { commit, at, who, subject, diff: cut < diff.length ? diff.slice(0, cut) + `\n[cut: ${diff.length - cut} more characters; the whole is in the repo at ${commit}]\n` : diff };
  });
}

const signed = (pack) => JSON.stringify({ format: pack.format, made: pack.made, run: pack.run, parts: Object.fromEntries(Object.entries(pack.parts).map(([k, p]) => [k, p.sha256])) });

export function seal({ made, run, parts }, key) {
  const pack = { format: FORMAT, made, run, parts: Object.fromEntries(Object.entries(parts).map(([k, data]) => [k, { sha256: sha(data), data }])) };
  const signature = sign(null, Buffer.from(signed(pack)), createPrivateKey(key.private)).toString("base64");
  return { ...pack, seal: { alg: "Ed25519", key: key.id, public: key.public, signature }, check: CHECK };
}

export function checkPack(pack) {
  const bad = Object.entries(pack.parts ?? {}).filter(([, p]) => sha(p.data) !== p.sha256).map(([k]) => k);
  let sealed = false;
  try {
    sealed = verify(null, Buffer.from(signed(pack)), pack.seal.public, Buffer.from(pack.seal.signature, "base64"));
  } catch {}
  if (!sealed) bad.push("seal");
  return { ok: bad.length === 0, bad };
}
