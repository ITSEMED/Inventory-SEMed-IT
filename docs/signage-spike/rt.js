// THROWAWAY spike — minimal Supabase Realtime (Phoenix) broadcast client, no library (old TV browsers)
function RT(onMsg, onState) {
  var C = window.SPIKE_CFG, ws = null, ref = 0, hb = null, joined = false;
  var topic = "realtime:semed:signage-spike";
  function send(o) { if (ws && ws.readyState === 1) { o.ref = String(++ref); ws.send(JSON.stringify(o)); } }
  function connect() {
    var host = C.url.replace(/^https?:\/\//, "");
    ws = new WebSocket("wss://" + host + "/realtime/v1/websocket?apikey=" + C.key + "&vsn=1.0.0");
    ws.onopen = function () {
      send({ topic: topic, event: "phx_join", payload: { config: { broadcast: { self: false }, presence: { key: "" }, private: false }, access_token: C.key } });
      hb = setInterval(function () { send({ topic: "phoenix", event: "heartbeat", payload: {} }); }, 25000);
    };
    ws.onmessage = function (e) {
      var m = JSON.parse(e.data);
      if (m.event === "phx_reply" && m.topic === topic && m.payload && m.payload.status === "ok" && !joined) { joined = true; onState("connected"); }
      if (m.event === "broadcast" && m.payload) onMsg(m.payload.event, m.payload.payload || {});
    };
    ws.onclose = function () { joined = false; clearInterval(hb); onState("disconnected"); setTimeout(connect, 5000); };
    ws.onerror = function () { onState("error"); };
  }
  this.broadcast = function (event, payload) {
    send({ topic: topic, event: "broadcast", payload: { type: "broadcast", event: event, payload: payload } });
  };
  this.isJoined = function () { return joined; };
  connect();
}
