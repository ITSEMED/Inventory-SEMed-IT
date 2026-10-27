// THROWAWAY: listen to player status broadcasts for N seconds
const cfgText = await (await fetch("http://127.0.0.1:8787/config.js")).text();
const cfg = JSON.parse(cfgText.replace(/^window\.SPIKE_CFG=/, "").replace(/;$/, ""));
const secs = Number(process.argv[2] || 25);
const ws = new WebSocket(`wss://${cfg.url.replace(/^https?:\/\//, "")}/realtime/v1/websocket?apikey=${cfg.key}&vsn=1.0.0`);
let ref = 0; const send = (o) => ws.send(JSON.stringify({ ...o, ref: String(++ref) }));
const topic = "realtime:semed:signage-spike";
ws.onopen = () => send({ topic, event: "phx_join", payload: { config: { broadcast: { self: false }, presence: { key: "" }, private: false }, access_token: cfg.key } });
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.event === "phx_reply" && m.topic === topic && ref === 1) { console.log("joined"); send({ topic, event: "broadcast", payload: { type: "broadcast", event: "cmd", payload: { target: "*", cmd: "playlist", items: [] } } }); }
  if (m.event === "broadcast" && m.payload?.event === "status") { const s = m.payload.payload; console.log(JSON.stringify({ name: s.name, rot: s.rot, current: s.current, plays: s.plays, boots: s.boots, up: s.uptimeMin, secure: s.secure, caches: s.cachesApi, idb: s.idb, hit: s.cacheHits, miss: s.cacheMiss, quota: s.quota, view: s.view, errors: s.errors, rt: s.rt })); }
};
setTimeout(() => { ws.close(); process.exit(0); }, secs * 1000);
