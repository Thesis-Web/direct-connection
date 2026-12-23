// For trying the whole on one machine: one door on localhost that does what
// nginx does on the site. Not used on the site.
//   DIRECT=8798 KEEL=8796 ARCH=https://exnulla.com node dev.mjs [port]
import { createServer, request as plain } from "node:http";
import { request as secure } from "node:https";

const port = Number(process.argv[2] || 8799);
const direct = `http://127.0.0.1:${process.env.DIRECT || 8798}`;
const keel = `http://127.0.0.1:${process.env.KEEL || 8795}`;
const arch = process.env.ARCH || "http://127.0.0.1:8787";
// The same four rules as deploy/nginx.conf.
function where(path) {
  if (path.startsWith("/direct/")) return [direct, path];
  if (path === "/keel/" || path === "/keel") return [direct, "/direct/keel"];
  if (path === "/keel/setup") return [keel, "/keel/"];
  if (path.startsWith("/keel/")) return [keel, path];
  return [arch, path];
}
createServer((req, res) => {
  const [to, path] = where(req.url);
  const url = new URL(path, to);
  const headers = { ...req.headers, host: url.host };
  if (to === arch && headers.origin) headers.origin = url.origin;
  const up = (url.protocol === "https:" ? secure : plain)(url, { method: req.method, headers }, (answer) => {
    const out = { ...answer.headers };
    if (out["set-cookie"]) out["set-cookie"] = out["set-cookie"].map((one) => one.replace(/;\s*Domain=[^;]*/i, ""));
    res.writeHead(answer.statusCode, out);
    answer.pipe(res);
  });
  up.on("error", () => res.writeHead(502).end());
  req.pipe(up);
}).listen(port, "127.0.0.1", () => console.log(`http://localhost:${port}/keel/`));
