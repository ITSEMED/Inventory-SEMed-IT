// THROWAWAY spike static server with HTTP Range support (TV <video> needs it) + /config.js from .env.local
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(process.argv[2]);
const ENV = fs.readFileSync(process.argv[3], "utf8");
const pick = (k) => (ENV.match(new RegExp("^" + k + "=(.*)$", "m")) || [])[1]?.trim().replace(/^"|"$/g, "");
const CFG = `window.SPIKE_CFG=${JSON.stringify({ url: pick("NEXT_PUBLIC_SUPABASE_URL"), key: pick("NEXT_PUBLIC_SUPABASE_ANON_KEY") })};`;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mp4": "video/mp4", ".jpg": "image/jpeg" };
const PORT = Number(process.argv[4] || 8787);

http.createServer((req, res) => {
  const url = decodeURIComponent(req.url.split("?")[0]);
  console.log(new Date().toISOString(), req.socket.remoteAddress, req.method, req.url, req.headers.range || "", (req.headers["user-agent"] || "").slice(0, 90));
  if (url === "/config.js") { res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" }); return res.end(CFG); }
  const file = path.join(ROOT, url === "/" ? "index.html" : url);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end("not found"); }
  const size = fs.statSync(file).size;
  const type = TYPES[path.extname(file)] || "application/octet-stream";
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (m) {
    const start = m[1] ? Number(m[1]) : 0, end = m[2] ? Number(m[2]) : size - 1;
    res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${start}-${end}/${size}`, "Accept-Ranges": "bytes", "Content-Length": end - start + 1 });
    return fs.createReadStream(file, { start, end }).pipe(res);
  }
  res.writeHead(200, { "Content-Type": type, "Content-Length": size, "Accept-Ranges": "bytes", "Cache-Control": "no-cache" });
  fs.createReadStream(file).pipe(res);
}).listen(PORT, "0.0.0.0", () => console.log("spike server on :" + PORT));
