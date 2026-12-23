// The version of the half on the PC: a hash of its code (the .mjs and .html files of its folder), reckoned the same way
// by the site, over the folder it packs, and by the PC, over the folder it runs from or a package it was handed.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";

const isCode = (name) => /^[\w.-]+\.(mjs|html)$/.test(name);
// The code of a folder: name -> content.
export const codeOf = (folder) => new Map(readdirSync(folder).filter(isCode).map((name) => [name, readFileSync(join(folder, name))]));
export function versionOf(code) {
  const hash = createHash("sha256");
  for (const name of [...code.keys()].sort()) hash.update(`${name}\0`).update(code.get(name)).update("\0");
  return hash.digest("hex").slice(0, 16);
}
// The code in a package (direct-connection.tgz: a tar, gzipped, of the folder direct-connection/), read without tar.
export function unpack(gz) {
  const tar = gunzipSync(gz);
  const code = new Map();
  for (let at = 0; at + 512 <= tar.length; ) {
    const head = tar.subarray(at, at + 512);
    if (head.every((byte) => byte === 0)) break;
    const field = (from, size) => head.subarray(from, from + size).toString("utf8").replace(/\0[\s\S]*$/, "");
    const size = parseInt(field(124, 12).trim() || "0", 8);
    // A POSIX tar may put the start of a long name in a prefix; GNU tar keeps other things there.
    const prefix = head.subarray(257, 263).toString("latin1") === "ustar\0" ? field(345, 155) : "";
    const name = [prefix, field(0, 100)].filter(Boolean).join("/");
    const kind = field(156, 1) || "0";
    const own = /^(?:\.\/)?direct-connection\/([^/]+)$/.exec(name)?.[1];
    if (kind === "0" && own && isCode(own)) code.set(own, Buffer.from(tar.subarray(at + 512, at + 512 + size)));
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return code;
}
