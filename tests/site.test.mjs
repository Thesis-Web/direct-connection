// The half on the site (server.mjs): who may read the ticks, how a PC is
// connected, and what is kept.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import test from "node:test";
import { codeOf, unpack, versionOf } from "../pc/version.mjs";
import { call, folder, freePort, root, run } from "./help.mjs";

const OWNER = "owner-token-0123456789abcdef";
const WORKER = "worker-token-0123456789abcde";
// A Keel that knows two tokens: the owner's of the account acme, and a worker's.
async function site(t) {
  const keelPort = await freePort();
  const keel = createServer((req, res) => {
    const token = (req.headers.authorization ?? "").slice(7);
    const status = req.url !== "/keel/api/settings" ? 404 : token === OWNER ? 200 : token === WORKER ? 403 : 401;
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(status === 200 ? { signIns: [{ account: "acme", name: "ann" }] } : { error: "no" }));
  }).listen(keelPort, "127.0.0.1");
  t.after(() => keel.close());
  const port = await freePort();
  const data = folder();
  await run(t, "server.mjs", [], { DIRECT_PORT: String(port), DIRECT_KEEL: `http://127.0.0.1:${keelPort}`, DIRECT_DATA: data }, port);
  const at = `http://127.0.0.1:${port}/direct`;
  const signIn = async () => {
    const got = await call(`${at}/in`, { method: "POST", body: { token: OWNER } });
    return { got, cookie: (got.headers.get("set-cookie") ?? "").split(";")[0] };
  };
  const connect = async (cookie) => {
    const { code } = (await call(`${at}/code`, { method: "POST", body: {}, headers: { cookie } })).json;
    return { code, ...(await call(`${at}/pair`, { method: "POST", body: { code, pc: "desk" } })).json };
  };
  return { at, data, signIn, connect };
}
const ping = (at, key, body) => call(`${at}/ping`, { method: "POST", body, headers: { authorization: `Bearer ${key}` } });

test("the page of Keel is served, and it may not be framed", async (t) => {
  const { at } = await site(t);
  const got = await call(`${at}/keel`);
  assert.equal(got.status, 200);
  assert.match(got.headers.get("content-type"), /text\/html/);
  assert.equal(got.headers.get("x-frame-options"), "DENY");
  assert.match(got.text, /<title>Keel/);
});

test("the download is served", async (t) => {
  const { at } = await site(t);
  const got = await call(`${at}/direct-connection.tgz`);
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("content-type"), "application/gzip");
});

test("nothing is read without the sign-in", async (t) => {
  const { at } = await site(t);
  assert.equal((await call(`${at}/ticks`)).status, 401);
  assert.equal((await call(`${at}/code`, { method: "POST", body: {} })).status, 401);
  assert.equal((await call(`${at}/forget`, { method: "POST", body: {} })).status, 401);
  assert.equal((await call(`${at}/ticks`, { headers: { cookie: "direct=made-up" } })).status, 401);
});

test("only the owner of an account signs in, by a token Keel knows", async (t) => {
  const { at, signIn } = await site(t);
  assert.equal((await call(`${at}/in`, { method: "POST", body: { token: "x".repeat(30) } })).status, 401);
  assert.equal((await call(`${at}/in`, { method: "POST", body: { token: WORKER } })).status, 403);
  assert.equal((await call(`${at}/in`, { method: "POST", body: {} })).status, 401);
  const { got } = await signIn();
  assert.equal(got.status, 200);
  assert.equal(got.json.account, "acme");
  const cookie = got.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Strict/);
  assert.match(cookie, /Path=\/direct\//);
});

test("a reload gets the sign-in back by the cookie, and sign-out ends it", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  const back = await call(`${at}/resume`, { method: "POST", body: {}, headers: { cookie } });
  assert.deepEqual(back.json, { token: OWNER, account: "acme" });
  assert.deepEqual((await call(`${at}/resume`, { method: "POST", body: {} })).json, {});
  await call(`${at}/out`, { method: "POST", body: {}, headers: { cookie } });
  assert.deepEqual((await call(`${at}/resume`, { method: "POST", body: {}, headers: { cookie } })).json, {});
  assert.equal((await call(`${at}/ticks`, { headers: { cookie } })).status, 401);
});

test("a PC is connected by a code that works once", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const { code } = (await call(`${at}/code`, { method: "POST", body: {}, headers: { cookie } })).json;
  assert.equal((await call(`${at}/who`, { method: "POST", body: { code } })).json.account, "acme");
  assert.equal((await call(`${at}/who`, { method: "POST", body: { code: "made-up" } })).status, 410);
  const first = await call(`${at}/pair`, { method: "POST", body: { code, pc: "desk" } });
  assert.equal(first.status, 200);
  assert.equal(first.json.account, "acme");
  assert.ok(first.json.key.length >= 40);
  assert.equal((await call(`${at}/pair`, { method: "POST", body: { code, pc: "desk" } })).status, 410);
  assert.notEqual((await connect(cookie)).key, first.json.key);
});

test("the key of a PC is kept as a hash only", async (t) => {
  const { data, signIn, connect } = await site(t);
  const { key } = await connect((await signIn()).cookie);
  const kept = readFileSync(join(data, "keys.json"), "utf8");
  assert.ok(!kept.includes(key));
  assert.match(kept, /"account": "acme"/);
});

test("a tick comes only from a connected PC, and reaches the page", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const before = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.deepEqual([before.on, before.tick, before.paired], [false, null, false]);
  assert.equal((await ping(at, "made-up", { build: "x" })).status, 401);
  const { key } = await connect(cookie);
  assert.equal((await ping(at, key, { build: "Keel", workers: [] })).status, 200);
  const after = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.deepEqual([after.on, after.paired], [true, true]);
  assert.deepEqual(after.tick, { build: "Keel", workers: [] });
});

test("the page is answered when something changed, not before", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const { key } = await connect(cookie);
  await ping(at, key, { n: 1 });
  const { v } = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  let answered = false;
  const held = call(`${at}/ticks?after=${v}`, { headers: { cookie } }).then((got) => ((answered = true), got));
  await ping(at, key, { n: 1 });
  await new Promise((done) => setTimeout(done, 300));
  assert.equal(answered, false, "the same tick again must not wake the page");
  await ping(at, key, { n: 2 });
  const got = (await held).json;
  assert.deepEqual(got.tick, { n: 2 });
  assert.ok(got.v > v);
});

test("a tick that is too long is refused", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { key } = await connect((await signIn()).cookie);
  assert.equal((await ping(at, key, { text: "x".repeat(70_000) })).status, 413);
  assert.equal((await ping(at, key, "not json")).status, 400);
});

test("Disconnect forgets every PC of the account", async (t) => {
  const { at, data, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const { key } = await connect(cookie);
  await ping(at, key, { n: 1 });
  assert.equal((await call(`${at}/forget`, { method: "POST", body: {}, headers: { cookie } })).status, 200);
  assert.equal((await ping(at, key, { n: 2 })).status, 401);
  const now = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.deepEqual([now.on, now.tick, now.paired], [false, null, false]);
  assert.equal(readFileSync(join(data, "keys.json"), "utf8").trim(), "{}");
});

test("there is no way from the site to a PC", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  for (const path of ["type", "watch", "earlier", "screen", "prompt"]) {
    assert.equal((await call(`${at}/${path}`, { method: "POST", body: {}, headers: { cookie } })).status, 404, path);
  }
});

// Owner, 12-23: "when we refresh the browser both the droplet and connected are refreshed... also in the header a message
// site updated refresh your browser, when the servers need refresh".
test("the ticks name the release of the site and the version of the PC half it hands out, the version of the download", async (t) => {
  const { at, signIn } = await site(t);
  const { cookie } = await signIn();
  const got = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.match(got.site, /^[0-9a-f]{12,}$/);
  assert.equal(got.pc, versionOf(codeOf(join(root, "pc"))));
  const pack = Buffer.from(await (await fetch(`${at}/direct-connection.tgz`)).arrayBuffer());
  assert.equal(versionOf(unpack(pack)), got.pc);
});

test("a load of the page asks the PC to renew: the next answer to its tick names the version, once", async (t) => {
  const { at, signIn, connect } = await site(t);
  const { cookie } = await signIn();
  const { key } = await connect(cookie);
  assert.deepEqual((await ping(at, key, { n: 1 })).json, {});
  assert.equal((await call(`${at}/refresh`, { method: "POST", body: {} })).status, 401);
  assert.equal((await call(`${at}/refresh`, { method: "POST", body: {}, headers: { cookie } })).status, 200);
  const { pc } = (await call(`${at}/ticks`, { headers: { cookie } })).json;
  assert.deepEqual((await ping(at, key, { n: 1 })).json, { renew: pc });
  assert.deepEqual((await ping(at, key, { n: 1 })).json, {});
});
