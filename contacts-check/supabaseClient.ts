// Temporary: stands in for src/supabaseClient.ts while the phone app is checked. No network: made-up
// people and chats live in memory and reset when the page is reloaded.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;
const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const ago = (min: number) => new Date(Date.now() - min * 60000).toISOString();
const ME = id(1), MIRA = id(2), JONAS = id(3), PETRA = id(4);
const C_MIRA = id(101), C_GROUP = id(102);

const face = (letter: string, a: string, b: string) => {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const x = c.getContext("2d")!; const g = x.createLinearGradient(0, 0, 128, 128);
  g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  x.fillStyle = "#fff"; x.font = "700 62px Lato, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(letter, 64, 68);
  return c.toDataURL("image/png");
};
export const photo = (tint = "") => {
  const c = document.createElement("canvas"); c.width = 640; c.height = 420; const x = c.getContext("2d")!;
  const s = x.createLinearGradient(0, 0, 0, 280); s.addColorStop(0, "#f7a072"); s.addColorStop(1, "#ffe0b5"); x.fillStyle = s; x.fillRect(0, 0, 640, 280);
  x.fillStyle = "#fff4d6"; x.beginPath(); x.arc(440, 210, 46, 0, 7); x.fill();
  const w = x.createLinearGradient(0, 250, 0, 420); w.addColorStop(0, "#3f7f93"); w.addColorStop(1, "#1f4e63"); x.fillStyle = w; x.fillRect(0, 250, 640, 170);
  x.fillStyle = "#54667a"; x.beginPath(); x.moveTo(0, 252); x.lineTo(110, 150); x.lineTo(210, 220); x.lineTo(300, 170); x.lineTo(400, 252); x.fill();
  x.fillStyle = "rgba(255,240,205,.55)"; for (let i = 0; i < 9; i++) x.fillRect(440 - 34 + i * 3, 262 + i * 15, 68 - i * 6, 4);
  if (tint) { x.globalCompositeOperation = "color"; x.fillStyle = tint; x.fillRect(0, 0, 640, 420); }
  return c.toDataURL("image/png");
};

// Every call to the made-up server is counted, so the bar can show how busy the app is.
// Test switches: demoTest.liveOff drops live updates, demoTest.refuseCombined refuses the one-request chat list.
// demoTest.insert("messages", {...}) plays the part of another person. demoTest.takes = (query) => ms makes some requests slower.
const test: Row = ((window as any).demoTest = { rpcs: [], ...(window as any).demoStart });
const request = (what: string) => window.dispatchEvent(new CustomEvent("demo-request", { detail: what }));

const db: Record<string, Row[]> = {
  profiles: [
    { id: ME, display_name: "You (demo)", avatar_url: face("Y", "#fb923c", "#f43f5e") },
    { id: MIRA, display_name: "Mira", avatar_url: face("M", "#38bdf8", "#6366f1") },
    { id: JONAS, display_name: "Jonas", avatar_url: face("J", "#34d399", "#0f766e") },
    { id: PETRA, display_name: "Petra", avatar_url: face("P", "#c084fc", "#be185d") },
  ],
  conversations: [
    { id: C_MIRA, title: "Mira", type: "direct", direct_key: [ME, MIRA].sort().join(":"), created_by: ME, owner_id: ME },
    { id: C_GROUP, title: "Weekend trip", type: "group", direct_key: null, created_by: ME, owner_id: ME, avatar_url: photo() },
  ].map((c) => ({ is_public: false, created_at: ago(9000), ...c })),
  conversation_members: [[C_MIRA, ME], [C_MIRA, MIRA], [C_GROUP, ME], [C_GROUP, MIRA], [C_GROUP, JONAS]]
    .map(([conversation_id, user_id]) => ({ conversation_id, user_id, created_at: ago(9000) })),
  messages: [], reactions: [], message_reads: [], contact_requests: [
    { id: id(901), requester_id: PETRA, recipient_id: ME, status: "pending", created_at: ago(30) },
  ], calls: [], call_signals: [], contact_details: [
    { user_id: MIRA, about: "Always up for a walk by the lake", phone: "+49 30 0000 0000", email: "mira@demo.example" },
    { user_id: JONAS, about: "", phone: "", email: "jonas@demo.example" },
  ],
};
db.profiles.forEach((p, i) => (p.created_at = ago(60 * 24 * 40 * (i + 1))));

const say = (conversation_id: string, sender_id: string, min: number, body_html: string, body_text = body_html.replace(/<[^>]+>/g, " ").trim()) =>
  db.messages.push({ id: id(n++), conversation_id, sender_id, body_text, body_html, created_at: ago(min), edited_at: null, seen_at: min > 3 ? ago(min - 1) : null });

const img = (src: string) => `<div data-attachment="image" data-file-name="lake.png" style="display:flex;flex-direction:column;gap:8px;"><a href="https://example.com/lake.png" target="_blank" rel="noreferrer"><img data-attachment-image="true" src="${src}" alt="Attachment image" style="display:block;max-width:320px;max-height:320px;width:auto;height:auto;object-fit:cover;border-radius:20px;" /></a></div>`;
const sticker = (sid: string) => `<img data-sticker="${sid}" src="x" alt="Sticker" width="220" height="220" style="display:block;width:220px;height:220px;max-width:220px;max-height:220px;object-fit:contain;background:transparent;border:0;box-shadow:none;padding:0;margin:0;" />`;
let n = 1000;
// Files get an address like the real storage's; the viewer looks the contents up here.
const files: Record<string, string> = ((window as any).demoFiles = {});
const store = (name: string, data: string) => {
  const url = `https://demo.supabase.co/storage/v1/object/public/chat-uploads/${n++}/${encodeURIComponent(name)}`;
  files[new URL(url).pathname] = data; return url;
};
const fileCard = (name: string, what: string, url: string) => `<a data-attachment="file" href="${url}" target="_blank" rel="noreferrer" download="${name}" style="display:flex;align-items:center;gap:12px;min-width:220px;max-width:340px;padding:14px 16px;border-radius:22px;border:1px solid rgba(15,23,42,0.08);background:rgba(255,255,255,0.9);text-decoration:none;color:#334155;"><span data-attachment-icon="true" style="display:inline-flex;align-items:center;justify-content:center;width:42px;height:42px;border-radius:14px;background:rgba(15,23,42,0.05);font-size:18px;">📎</span><span style="min-width:0;display:flex;flex-direction:column;"><span style="font-size:15px;font-weight:700;line-height:1.25;">File</span><span style="font-size:12px;line-height:1.25;color:#64748b;">${what}</span></span></a>`;
const quote = (who: string, what: string) => `<div data-message-context="quote" data-source-message-id="1" style="display:flex;gap:10px;align-items:flex-start;border-left:3px solid var(--accent-300,#fdba74);background:color-mix(in srgb,var(--accent-50,#fff7ed) 82%,white);border-radius:14px;padding:8px 10px;margin-bottom:8px;color:#475569;font-size:13px;line-height:18px;"><div style="min-width:0;"><div style="font-weight:700;color:#334155;margin-bottom:2px;">Quoted ${who}</div><div>${what}</div></div></div>`;

say(C_MIRA, MIRA, 95, 'Good morning! <b>Bold</b>, <i>italic</i>, <u>underlined</u> and <span style="color: rgb(220, 38, 38);">coloured</span> text all still work.');
say(C_MIRA, ME, 90, "And lists:<ul><li>tickets</li><li>sandwiches</li><li>sun cream</li></ul>");
say(C_MIRA, MIRA, 80, img(photo()), "Attachment");
say(C_MIRA, ME, 74, `${quote("Mira", "Attachment")}<span style="font-size: 24px; line-height: 1.35;">What a view!</span>`);
say(C_MIRA, MIRA, 60, sticker("flower-05"), "Sticker: Flower");
say(C_MIRA, MIRA, 20, "😀👍");
say(C_MIRA, MIRA, 14, 'Have a look at this 🙂');
say(C_MIRA, MIRA, 12, 'Write something back, and try the <span style="background-color: rgb(254, 240, 138);">stickers</span> and emojis 🙂');
say(C_GROUP, JONAS, 300, "I booked the cabin for Saturday.");
["#4f7fbf", "#b0628a", "#6d9a5a", "#c28f3e"].forEach((tint, i) => say(C_GROUP, i % 2 ? MIRA : JONAS, 60 * 24 * (9 - i), img(photo(tint)), "Attachment"));
say(C_GROUP, JONAS, 284, img(photo()), "Attachment");
say(C_GROUP, ME, 283, img("https://elelany-messenger.netlify.app/pwa-512.png"), "Attachment");
say(C_GROUP, JONAS, 282, "More at https://elelany-messenger.netlify.app/manifest.webmanifest");
say(C_GROUP, ME, 280, "Perfect, thank you both!");
db.reactions.push({ id: id(801), message_id: db.messages[2].id, user_id: ME, emoji: "❤️", created_at: ago(78) });
db.reactions.push({ id: id(802), message_id: db.messages[1].id, user_id: MIRA, emoji: "👍", created_at: ago(70) });

// More chats than fit on the screen, and some calls.
["Lena", "Tom", "Ada", "Nils", "Sara", "Omar", "Ivy", "Paul"].forEach((name, i) => {
  const who = id(20 + i), chat = id(120 + i);
  db.profiles.push({ id: who, display_name: name, avatar_url: face(name[0], ["#fbbf24", "#60a5fa", "#a3e635", "#f472b6"][i % 4], "#64748b") });
  db.conversations.push({ id: chat, title: name, type: "direct", is_public: false, direct_key: [ME, who].sort().join(":"), created_by: ME, owner_id: ME, created_at: ago(9000) });
  [ME, who].forEach((user_id) => db.conversation_members.push({ conversation_id: chat, user_id, created_at: ago(9000) }));
  say(chat, who, 60 * 24 * (i + 1), `Message from ${name}.`);
});
// A long history: a message every three hours, and a photo now and then.
for (let i = 239; i > 0; i--) say(id(121), i % 3 ? id(21) : ME, 60 * 3 * i + 60 * 24 * 2, i % 12 ? `Older message ${i}` : img(photo(["#4f7fbf", "#b0628a", "#6d9a5a", "#c28f3e"][(i / 12) % 4])));
const call = (nr: number, chat: string, caller: string, mode: string, min: number, answer = "", seconds = 0, reason = "") => {
  const at = (extra: number) => new Date(Date.now() - min * 60000 + extra * 1000).toISOString();
  db.calls.push({ id: id(nr), conversation_id: chat, caller_id: caller, mode, status: "ended", created_at: at(0), ended_at: at(9 + seconds) });
  if (answer) db.call_signals.push({ id: id(nr + 100), call_id: id(nr), conversation_id: chat, sender_id: caller, recipient_id: null, type: answer, payload: reason ? { reason } : {}, created_at: at(9) });
};
call(700, C_MIRA, MIRA, "video", 50);
call(701, C_MIRA, ME, "voice", 200, "call-accepted", 754);
call(702, id(120), id(20), "voice", 60 * 24, "call-accepted", 41);
call(703, id(121), ME, "video", 60 * 24 * 3);
call(704, id(122), id(22), "voice", 60 * 24 * 4, "call-declined");
call(705, C_MIRA, MIRA, "voice", 60 * 24 * 12, "call-declined", 0, "busy");


const session = () => ({ access_token: "demo", refresh_token: "demo", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600,
  user: { id: ME, email: "you@demo.example", user_metadata: { display_name: "You (demo)" }, app_metadata: {}, aud: "authenticated", created_at: ago(9000) } });
let current: any = session();
const authCbs = new Set<(e: string, s: any) => void>();
const setSession = (event: string, s: any) => { current = s; authCbs.forEach((cb) => cb(event, s)); };

const channels = new Set<any>();
const changed = (table: string, eventType: string, row: Row, old: Row = {}) => setTimeout(() => {
  if (test.liveOff) return;
  for (const ch of channels) for (const h of ch.handlers) {
    if (h.type !== "postgres_changes" || h.filter.table !== table) continue;
    if (h.filter.event !== "*" && h.filter.event !== eventType) continue;
    const f = /^(\w+)=eq\.(.+)$/.exec(h.filter.filter || "");
    const data = eventType === "DELETE" ? old : row;
    if (f && String(data[f[1]]) !== f[2]) continue;
    h.cb({ eventType, table, new: eventType === "DELETE" ? {} : { ...row }, old });
  }
}, test.liveAfter ?? (table === "messages" && eventType === "INSERT" ? [2, 6, 12, 25, 40][n % 5] : 40)); // as on a real connection, sometimes right after the answer
const broadcast = (topic: string, event: string, payload: any) => {
  for (const ch of channels) if (ch.topic === topic) for (const h of ch.handlers) if (h.type === "broadcast" && h.filter.event === event) h.cb({ event, payload });
};

const profile = (uid: string) => db.profiles.find((p) => p.id === uid) || null;
const withJoins = (table: string, row: Row): Row => {
  const r = { ...row };
  if (table === "messages") r.profiles = profile(r.sender_id);
  if (table === "conversation_members") { r.profiles = profile(r.user_id); const c = db.conversations.find((x) => x.id === r.conversation_id);
    r.conversations = c ? { ...c, conversation_members: db.conversation_members.filter((m) => m.conversation_id === c.id).map((m) => ({ user_id: m.user_id, profiles: profile(m.user_id) })),
      messages: db.messages.filter((m) => m.conversation_id === c.id).sort((x, y) => (x.created_at < y.created_at ? 1 : -1)).slice(0, 1).map((m) => ({ ...m, profiles: profile(m.sender_id) })) } : null; }
  if (table === "reactions") { r.profiles = profile(r.user_id); const m = db.messages.find((x) => x.id === r.message_id); r.messages = m ? { ...m, profiles: profile(m.sender_id) } : null; }
  if (table === "contact_requests") { r.requester = profile(r.requester_id); r.recipient = profile(r.recipient_id); }
  return r;
};
const val = (r: Row, path: string) => path.split(".").reduce((o: any, k) => o?.[k], r);

const answers = ["Sounds good! 😀", "Ha, I was just thinking the same.", "Got it. This is an automatic demo reply.", "<b>Nice!</b> Try right-clicking a message to forward or edit it."];
let a = 0;
// As on the real server, every message that has been seen comes back as a change.
const seen = (conv: string, mine: boolean) => db.messages.filter((m) => m.conversation_id === conv && (m.sender_id === ME) === mine && !m.seen_at)
  .forEach((m) => { m.seen_at = new Date().toISOString(); changed("messages", "UPDATE", m); });
const autoReply = (conv: string) => {
  const who = db.conversation_members.find((m) => m.conversation_id === conv && m.user_id !== ME)?.user_id;
  if (!who) return;
  const name = profile(who)?.display_name;
  setTimeout(() => { insert("message_reads", { message_id: db.messages.filter((m) => m.conversation_id === conv && m.sender_id === ME).pop()?.id, user_id: who });
    seen(conv, true);
    broadcast(`typing-${conv}`, "typing", { user_id: who, name, typing: true }); }, 900);
  setTimeout(() => { broadcast(`typing-${conv}`, "typing", { user_id: who, name, typing: false });
    const html = answers[a++ % answers.length]; insert("messages", { conversation_id: conv, sender_id: who, body_html: html, body_text: html.replace(/<[^>]+>/g, "") }); }, 2900);
};
const insert = (table: string, values: Row): Row => {
  const row: Row = { id: id(n++), created_at: new Date().toISOString(), ...values };
  if (table === "messages") { row.edited_at = null; row.seen_at = null; }
  if (table === "conversations") row.created_by = row.created_by || ME;
  (db[table] = db[table] || []).push(row); changed(table, "INSERT", row);
  if (table === "call_signals") void peer(row);
  return row;
};

Object.assign(test, { insert, db, ids: { ME, MIRA, C_MIRA, C_GROUP } });

// Mira picks up, and calls when somebody writes "Call me". She is a second end of a real connection in the same page.
let hers: RTCPeerConnection | null = null, early: RTCIceCandidateInit[] = [];
// "overtaken" (milliseconds): offers and answers arrive later than the addresses sent after them. "forgetful": she drops such addresses, as versions before 1.1.55 do.
const signal = (from: Row, type: string, payload: Row = {}) => {
  const send = () => insert("call_signals", { call_id: from.call_id, conversation_id: from.conversation_id, sender_id: MIRA, recipient_id: ME, type, payload });
  if (test.overtaken && /^(offer|answer)$/.test(type)) setTimeout(send, test.overtaken); else send();
};
const herPicture = () => {
  const wide = test.herWide, c = Object.assign(document.createElement("canvas"), wide ? { width: 1280, height: 720 } : { width: 720, height: 1280 }), g = c.getContext("2d")!;
  let t = 0;
  const draw = () => {
    if (!hers) return;
    g.fillStyle = "#3f7d6b"; g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#f2d3b3"; g.beginPath(); g.arc(c.width / 2, c.height * 0.4, 170, 0, 7); g.fill();
    g.fillStyle = "#2b2b2b"; for (const x of [-60, 60]) { g.beginPath(); g.arc(c.width / 2 + x, c.height * 0.38, 16, 0, 7); g.fill(); }
    g.fillRect(c.width / 2 - 60, c.height * 0.44, 120, 10 + 8 * Math.sin(t++ / 5));
    g.font = "60px sans-serif"; g.fillText("Mira", c.width / 2 - 60, c.height * 0.75); g.strokeStyle = "#fff"; g.lineWidth = 16; g.strokeRect(8, 8, c.width - 16, c.height - 16);
    setTimeout(draw, 66);
  };
  draw();
  return (c as any).captureStream(15) as MediaStream;
};
const pickUp = (from: Row, video: boolean) => {
  hers = new RTCPeerConnection(); test.hers = hers;
  if (!test.oldVersion) { const ch = hers.createDataChannel("state", { negotiated: true, id: 1 }); ch.onmessage = (e) => { test.heard = e.data; }; test.tell = (o: any) => ch.send(JSON.stringify(o)); }
  test.gotVideo = async () => [...(await hers!.getStats() as any).values()].some((x: any) => x.type === "inbound-rtp" && x.kind === "video" && x.framesDecoded > 3);
  test.herCamera = async () => { for (const t of herPicture().getTracks()) hers!.addTrack(t); await hers!.setLocalDescription(await hers!.createOffer()); signal(from, "offer", { description: hers!.localDescription!.toJSON() }); };
  hers.onicecandidate = (e) => { if (e.candidate) signal(from, "ice-candidate", { candidate: e.candidate.toJSON() }); };
  hers.onconnectionstatechange = () => { test.connection = hers?.connectionState; };
  if (video) for (const track of herPicture().getTracks()) hers.addTrack(track);
  const sound = new AudioContext().createMediaStreamDestination(); hers.addTrack(sound.stream.getAudioTracks()[0]);
};
const reachHer = async () => { if (hers?.remoteDescription) for (const c of early.splice(0)) await hers.addIceCandidate(c); };
const peer = async (row: Row) => {
  if (row.sender_id !== ME) return;
  const video = db.calls.find((c) => c.id === row.call_id)?.mode === "video";
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  if (test.overtaken && /^(offer|answer)$/.test(row.type)) await wait(test.overtaken);
  if (row.type === "incoming-call") { if (test.noAnswer) return; early = []; await wait(2500); if (db.calls.find((c) => c.id === row.call_id)?.status !== "ended") signal(row, "call-accepted"); }
  if (row.type === "call-accepted") { pickUp(row, video); await hers!.setLocalDescription(await hers!.createOffer()); signal(row, "offer", { description: hers!.localDescription!.toJSON() }); }
  if (row.type === "offer") {
    if (hers?.remoteDescription) { test.reoffers = (test.reoffers || 0) + 1; if (test.deaf) return; } else pickUp(row, video);
    if (hers!.signalingState === "have-local-offer" && test.sheCalled) return; // the caller goes first
    await hers!.setRemoteDescription(row.payload.description); await reachHer();
    await hers!.setLocalDescription(await hers!.createAnswer()); signal(row, "answer", { description: hers!.localDescription!.toJSON() });
  }
  if (row.type === "answer" && hers?.signalingState === "have-local-offer") { await hers!.setRemoteDescription(row.payload.description); await reachHer(); }
  if (row.type === "ice-candidate" && !(test.forgetful && !hers?.remoteDescription)) { early.push(row.payload.candidate); await reachHer(); }
  if (/ended|declined/.test(row.type)) { hers?.close(); hers = null; }
};
const callMe = (mode: string) => { early = []; test.sheCalled = true; const c = insert("calls", { conversation_id: C_MIRA, caller_id: MIRA, mode, status: "ringing" }); signal({ call_id: c.id, conversation_id: C_MIRA }, "incoming-call", { mode, callerName: "Mira", conversationTitle: "Mira" }); };
test.callMe = callMe;
if (test.ringsAtStart) callMe("voice");

// Two words do something: "Slow" slows down how messages arrive, and "Photo" sends one a little later.
const spell = (text: string) => {
  if (text.trim() === "Slow") (window as any).slowMotion?.();
  if (text.trim() === "Call me") setTimeout(() => callMe("video"), 4000);
  if (text.trim() !== "Photo") return;
  setTimeout(() => {
    const input = document.querySelector<HTMLInputElement>("main input[type=file][multiple]")!;
    const bytes = Uint8Array.from(atob(photo("#8a6fc0").split(",")[1]), (x) => x.charCodeAt(0));
    const box = new DataTransfer(); box.items.add(new File([bytes], "lake.png", { type: "image/png" }));
    input.files = box.files; input.dispatchEvent(new Event("change", { bubbles: true }));
  }, 5000);
};

class Query implements PromiseLike<any> {
  private tests: Array<(r: Row) => boolean> = []; private action = "select"; private values: any; private sort?: [string, boolean]; private max = Infinity; private one = ""; private back = false;
  constructor(private table: string) {}
  private columns = "";
  select(c = "") { this.back = true; this.columns = c; return this; }
  insert(v: any) { this.action = "insert"; this.values = v; return this; }
  upsert(v: any) { this.action = "upsert"; this.values = v; return this; }
  update(v: any) { this.action = "update"; this.values = v; return this; }
  delete() { this.action = "delete"; return this; }
  eq(k: string, v: any) { this.tests.push((r) => String(val(r, k)) === String(v)); return this; }
  neq(k: string, v: any) { this.tests.push((r) => String(val(r, k)) !== String(v)); return this; }
  in(k: string, v: any[]) { const s = new Set(v.map(String)); this.tests.push((r) => s.has(String(val(r, k)))); return this; }
  is(k: string, v: any) { this.tests.push((r) => (val(r, k) ?? null) === v); return this; }
  gt(k: string, v: any) { this.tests.push((r) => val(r, k) > v); return this; }
  gte(k: string, v: any) { this.tests.push((r) => val(r, k) >= v); return this; }
  lt(k: string, v: any) { this.tests.push((r) => val(r, k) < v); return this; }
  lte(k: string, v: any) { this.tests.push((r) => val(r, k) <= v); return this; }
  like(k: string, v: string) { const t = v.replace(/%/g, ""); this.tests.push((r) => String(val(r, k) || "").includes(t)); return this; }
  ilike(k: string, v: string) { const t = v.replace(/%/g, "").toLowerCase(); this.tests.push((r) => String(val(r, k) || "").toLowerCase().includes(t)); return this; }
  or() { return this; }
  order(k: string, o?: { ascending?: boolean; referencedTable?: string }) { if (o?.referencedTable) return this; this.sort = [k, o?.ascending !== false]; return this; }
  limit(v: number, o?: { referencedTable?: string }) { if (o?.referencedTable) return this; this.max = v; return this; }
  single() { this.one = "single"; return this; }
  maybeSingle() { this.one = "maybe"; return this; }
  private run() {
    request(`${this.action} ${this.table}`);
    if (test.refuseCombined && this.columns.includes("conversation_members(")) return { data: null, error: { message: "Refused", code: "PGRST200" } };
    const rows = (db[this.table] = db[this.table] || []);
    const hit = (r: Row) => { const j = withJoins(this.table, r); return this.tests.every((t) => t(j)); };
    let out: Row[];
    if (this.action === "insert" || this.action === "upsert") {
      out = [].concat(this.values).map((v: Row) => {
        const same = this.table === "conversation_members" && rows.find((r) => r.conversation_id === v.conversation_id && r.user_id === v.user_id);
        const own = this.table === "contact_details" && rows.find((r) => r.user_id === v.user_id);
        const mark = this.table === "chat_unread_marks" && rows.find((r) => r.user_id === v.user_id && r.conversation_id === v.conversation_id);
        if (mark) { Object.assign(mark, v); changed(this.table, "UPDATE", mark); return mark; }
        return same || (own && Object.assign(own, v)) || insert(this.table, v);
      });
      if (this.table === "messages") out.forEach((m) => { if (m.sender_id === ME) { autoReply(m.conversation_id); spell(m.body_text || ""); } });
    } else if (this.action === "update") {
      out = rows.filter(hit); out.forEach((r) => { Object.assign(r, this.values); changed(this.table, "UPDATE", r); });
    } else if (this.action === "delete") {
      out = rows.filter(hit); db[this.table] = rows.filter((r) => !out.includes(r)); out.forEach((r) => changed(this.table, "DELETE", {}, r));
    } else out = rows.filter(hit);
    out = out.map((r) => withJoins(this.table, r));
    if (this.sort) { const [k, up] = this.sort; out.sort((x, y) => (val(x, k) < val(y, k) ? -1 : val(x, k) > val(y, k) ? 1 : 0) * (up ? 1 : -1)); }
    out = out.slice(0, this.max);
    if (this.one) return out.length || this.one === "maybe" ? { data: out[0] || null, error: null } : { data: null, error: { message: "Not found in the demo", code: "PGRST116" } };
    return { data: this.back || this.action === "select" ? out : null, error: null };
  }
  then(ok: any, bad?: any): any { // A new message takes as long as on a real connection, so its answer comes while the chat still moves.
    const slow = this.action !== "select" && /^calls$|^call_signals$/.test(this.table) ? test.slowCalls || 0 : 0; // half on the way there, half on the way back
    return new Promise((r) => setTimeout(() => { const done = this.run(); setTimeout(() => r(done), slow / 2); }, slow / 2 + (test.takes?.(this) ?? (this.action === "insert" && this.table === "messages" ? 180 : 30)))).then(ok, bad); }
}

const unread = () => db.conversations.map((c) => ({ conversation_id: c.id, unread_count: db.messages.filter((m) => m.conversation_id === c.id && m.sender_id !== ME && !m.seen_at).length })).filter((r) => r.unread_count);
const rpcs: Record<string, (p: any) => any> = {
  get_unread_conversation_counts: unread,
  mark_conversation_seen: (p) => { seen(p.target_conversation_id, false); return null; },
  get_message_seen_summaries: (p) => db.messages.filter((m) => m.conversation_id === p.target_conversation_id && m.sender_id === ME).map((m) => {
    const others = db.conversation_members.filter((x) => x.conversation_id === m.conversation_id && x.user_id !== ME);
    return { message_id: m.id, seen_count: m.seen_at ? others.length : 0, total_other_members: others.length, seen_names: m.seen_at ? others.map((o) => profile(o.user_id)?.display_name) : [] };
  }),
  send_contact_request: () => ({ status: "sent", display_name: "Demo person" }),
  respond_to_contact_request: (p) => {
    const r = db.contact_requests.find((x) => x.id === p.request_id); if (!r) return { status: "not_found" };
    r.status = p.accept ? "accepted" : "ignored"; if (!p.accept) return { status: "ignored" };
    const c = insert("conversations", { title: "Chat", type: "direct", is_public: false, direct_key: [ME, r.requester_id].sort().join(":"), owner_id: ME });
    insert("conversation_members", { conversation_id: c.id, user_id: ME }); insert("conversation_members", { conversation_id: c.id, user_id: r.requester_id });
    return { status: "accepted", conversation_id: c.id };
  },
};

const uploads: Record<string, string> = {};
export const supabase: any = {
  from: (t: string) => new Query(t),
  rpc: async (name: string, p?: any) => (request(name), test.rpcs.push([name, p]), test.broken === name ? { data: null, error: { message: "Could not find the function" } } : { data: rpcs[name] ? rpcs[name](p) : null, error: null }),
  auth: {
    getSession: async () => ({ data: { session: current }, error: null }),
    getUser: async () => ({ data: { user: current?.user || null }, error: null }),
    onAuthStateChange: (cb: any) => { authCbs.add(cb); return { data: { subscription: { unsubscribe: () => authCbs.delete(cb) } } }; },
    // Any text signs in, and nothing typed here is kept or sent.
    signInWithPassword: async () => { setTimeout(() => setSession("SIGNED_IN", session()), 0); return { data: {}, error: null }; },
    signUp: async () => ({ data: {}, error: { message: "Sign-up is switched off in the demo." } }),
    resetPasswordForEmail: async () => ({ data: {}, error: { message: "The demo does not send emails." } }),
    updateUser: async () => ({ data: {}, error: { message: "Changing the password is switched off in the demo." } }),
    signOut: async () => { setSession("SIGNED_OUT", null); return { error: null }; },
  },
  storage: { from: () => ({
    upload: (path: string, f: Blob) => new Promise((ok) => { const r = new FileReader(); r.onload = () => { uploads[path] = String(r.result); setTimeout(() => ok({ data: { path }, error: null }), (window as unknown as { uploadTakes?: number }).uploadTakes ?? 900); }; r.onerror = () => ok({ data: null, error: { message: "Could not read the file." } }); r.readAsDataURL(f); }),
    getPublicUrl: (path: string) => { const data = uploads[path] || ""; return { data: { publicUrl: data.startsWith("data:image/") ? data : store(path.split("/").pop() || "file", data) } }; },
    remove: async () => ({ data: [], error: null }),
  }) },
  channel: (topic: string) => {
    const ch: any = { topic, handlers: [] as any[],
      on(type: string, filter: any, cb: any) { ch.handlers.push({ type, filter, cb }); return ch; },
      subscribe(cb?: (s: string) => void) { channels.add(ch); setTimeout(() => { cb?.("SUBSCRIBED"); ch.handlers.filter((h: any) => h.type === "presence" && h.filter.event === "sync").forEach((h: any) => h.cb()); }, 30); return ch; },
      track: async () => "ok", untrack: async () => "ok", send: async () => "ok",
      presenceState: () => ({ [ME]: [{}], [MIRA]: [{}] }), unsubscribe: async () => channels.delete(ch) };
    return ch;
  },
  removeChannel: async (ch: any) => channels.delete(ch),
};
