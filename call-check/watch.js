// Temporary: tells the walk what the page shows and how the call goes.
(() => {
  const post = (to, body) => fetch(`http://localhost:4173${to}`, { method: "POST", mode: "no-cors", body, keepalive: true }).catch(() => {});
  const log = (text) => post("/diary", `${new Date().toISOString().slice(11, 23)} ${text}`);
  addEventListener("error", (e) => log(`ERROR ${e.message}`), true);
  addEventListener("unhandledrejection", (e) => log(`REJECTED ${e.reason}`));
  for (const kind of ["warn", "error"]) { const was = console[kind]; console[kind] = (...all) => { log(`${kind} ${all.map(String).join(" ").slice(0, 300)}`); was.apply(console, all); }; }
  document.addEventListener("visibilitychange", () => log(`PAGE ${document.visibilityState}`));
  let tapped = null, outputs = "";
  addEventListener("pointerdown", (e) => (tapped = [e.clientX, e.clientY]), true);
  const media = navigator.mediaDevices, open = media.getUserMedia.bind(media);
  media.getUserMedia = async (want) => {
    try { const s = await open(want); log(`GOT ${s.getTracks().map((t) => t.label + " " + JSON.stringify(t.getSettings())).join(", ").slice(0, 400)}`);
      for (const t of s.getTracks()) for (const n of ["mute", "unmute", "ended"]) t.addEventListener(n, () => log(`own ${t.kind} ${n}, page ${document.visibilityState}`));
      outputs = (await media.enumerateDevices()).map((d) => `${d.kind}:${d.label}`).join(", "); log(`DEVICES ${outputs}`); return s; }
    catch (e) { log(`NOT GOT ${JSON.stringify(want)} ${e}`); throw e; }
  };
  const tell = async () => {
    const places = {};
    for (const b of document.querySelectorAll("button")) {
      const q = b.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2;
      if (!q.width || !b.contains(document.elementFromPoint(x, y))) continue;
      places[b.getAttribute("aria-label") || (b.innerText || "").trim().split("\n")[0]] ??= [x, y];
    }
    const stats = { sound: 0, energy: 0, frames: 0 };
    try { for (const x of (await window.demoTest.hers.getStats()).values()) if (x.type === "inbound-rtp") { if (x.kind === "audio") { stats.sound = x.packetsReceived; stats.energy = x.totalAudioEnergy; } else stats.frames = x.framesDecoded; } } catch {}
    const screen = document.querySelector("[data-call-screen]");
    post("/where", JSON.stringify({ time: Date.now(), places, tapped, ratio: devicePixelRatio, size: [innerWidth, innerHeight], line: screen?.querySelector("[role=status]")?.innerText.replace(/\n/g, " | ") || "", screen: screen?.dataset.callScreen || "", videos: [...document.querySelectorAll("[data-call-screen] video")].map((v) => `${v.videoWidth}x${v.videoHeight}@${v.currentTime.toFixed(1)}`), connection: window.demoTest?.connection, heard: window.demoTest?.heard, visible: document.visibilityState, ...stats }));
  };
  addEventListener("DOMContentLoaded", () => { log(navigator.userAgent); setInterval(tell, 300); });
})();
