// Temporary: tells the test where things are on the page, and writes down what moves.
(() => {
  const start = Date.now(), lines = [];
  let was = "", tapped = null, taps = 0, viewed = "";
  const post = (to, body) => fetch(`http://localhost:4173${to}`, { method: "POST", mode: "no-cors", body, keepalive: true }).catch(() => {});
  post("/diary", `0 BEGIN standalone ${navigator.standalone} inner ${innerWidth}x${innerHeight}`);
  addEventListener("error", (e) => post("/diary", `${Date.now() - start} ERROR ${e.message} ${e.filename || e.target?.src || e.target?.href}:${e.lineno}`), true);
  const { warn } = console;
  console.warn = (...words) => { post("/diary", `${Date.now() - start} ERROR? warned ${words.join(" ").slice(0, 200)}`); warn(...words); };
  addEventListener("unhandledrejection", (e) => post("/diary", `${Date.now() - start} REJECTED ${e.reason}`));
  // Whether this browser can read and show a chosen file, at once and some seconds later, and a copy of its bytes.
  const hex = (bytes) => [...new Uint8Array(bytes)].map((n) => n.toString(16).padStart(2, "0")).join("");
  const load = (blob) => new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(`${image.naturalWidth}x${image.naturalHeight}`);
    image.onerror = () => reject("broken");
    image.src = URL.createObjectURL(blob);
  });
  const bitmap = async (blob) => (({ width, height }) => `${width}x${height}`)(await createImageBitmap(blob));
  const tryFile = async (file, when) => {
    const told = [], one = async (what, how) => { try { told.push(`${what} ${await how()}`); } catch (e) { told.push(`${what} FAILS ${e?.name || e} ${e?.message || ""}`); } };
    let copy = null;
    await one("bytes", async () => {
      const bytes = await file.arrayBuffer();
      copy = new Blob([bytes], { type: file.type });
      return `${bytes.byteLength} ${hex(bytes.slice(0, 8))}..${hex(bytes.slice(-4))} sha ${hex(await crypto.subtle.digest("SHA-1", bytes)).slice(0, 10)}`;
    });
    await one("bitmap", () => bitmap(file));
    await one("picture", () => load(file));
    if (copy) { await one("bitmap of a copy", () => bitmap(copy)); await one("picture of a copy", () => load(copy)); }
    post("/diary", `${Date.now() - start} ASKED to read ${file.name}, ${file.type}, ${file.size} bytes, of ${new Date(file.lastModified).toISOString()}, ${when}: ${told.join(" | ")}`);
  };
  // How the browser took every picture that the app has made smaller.
  const makeBitmap = window.createImageBitmap;
  window.createImageBitmap = (source, ...how) => {
    const began = Date.now();
    const told = (what) => source instanceof Blob && post("/diary", `${Date.now() - start} ASKED for a bitmap of ${source.size} bytes, ${JSON.stringify(how)}, after ${Date.now() - began} ms: ${what}`);
    return makeBitmap.call(window, source, ...how).then((made) => { told(`${made.width}x${made.height}`); return made; }, (e) => { told(`FAILS ${e?.name} ${e?.message}`); throw e; });
  };
  const { error: complain } = console;
  console.error = (...words) => { post("/diary", `${Date.now() - start} ERROR? said ${words.map((w) => w?.message || w).join(" ").slice(0, 200)}`); complain(...words); };
  // What became of a picture chosen in the phone's own list. Asked of the field itself, which may no longer be on the page by then.
  const { click } = HTMLInputElement.prototype;
  HTMLInputElement.prototype.click = function () {
    // Asking a file for its size may change how it can be read later, so that is only done when it is the experiment ("sized").
    const tellFile = (what) => {
      const file = this.files?.[0];
      post("/diary", `${Date.now() - start} ASKED for a file: ${what}, ${file ? `${file.type} ${/sized/.test(window.fileWay || "") ? file.size : ""}` : "none"}, the field is ${this.isConnected ? "" : "NO LONGER "}on the page`);
    };
    if (this.type === "file") {
      tellFile("opened");
      for (const what of ["change", "cancel"]) this.addEventListener(what, (e) => {
        tellFile(what);
        const file = this.files?.[0], way = window.fileWay;
        if (!file || !way) return;
        // An experiment: "empty 0 bytes" empties the field first and then reads, "keep 1500 bitmap" leaves it and waits.
        e.stopImmediatePropagation();
        const [field, wait, how] = way.split("-"), began = Date.now();
        if (field === "empty") this.value = "";
        // When can it be read, and when not? Asked five times a second.
        const timeline = async () => {
          const told = [];
          for (let n = 0, was = ""; n < 50; n++) {
            const at = Date.now() - began, now = await file.arrayBuffer().then((b) => `${b.byteLength} bytes`, (e) => e?.name || "FAILS");
            if (now !== was) told.push(`${at}-${Date.now() - began} ${now}`);
            was = now;
            await new Promise((r) => setTimeout(r, 200));
          }
          const until = Date.now() - began, size = file.size;
          const after = await file.arrayBuffer().then((b) => `${b.byteLength} bytes`, (e) => e?.name || "FAILS");
          return `${told.join(", ")}, until ${until}, then asked for its size (${size}): ${after}`;
        };
        // Is there another way to a photo that is refused? Asked for up to three seconds, then every way is tried once.
        const tries = async () => {
          let first = "never refused";
          for (let n = 0; n < 15 && first === "never refused"; n++) {
            await file.arrayBuffer().catch((e) => (first = `refused after ${Date.now() - began} ms: ${e?.name}`));
            await new Promise((r) => setTimeout(r, 200));
          }
          const ways = {
            again: () => file.arrayBuffer(), "a part": () => file.slice(0, file.size).arrayBuffer(), "a blob of it": () => new Blob([file]).arrayBuffer(), "a file of it": () => new File([file], "x.jpg").arrayBuffer(),
            answer: () => new Response(file).arrayBuffer(), address: () => fetch(URL.createObjectURL(file)).then((r) => r.arrayBuffer()), clone: () => structuredClone(file).arrayBuffer(),
            stream: async () => { const r = file.stream().getReader(); let size = 0; for (;;) { const { done, value } = await r.read(); if (done) return { byteLength: size }; size += value.length; } },
            form: async () => { const f = new FormData(); f.append("x", file); return new Response(f).arrayBuffer(); },
            "the field's own": () => this.files[0].arrayBuffer(), handle: async () => "getAsFileSystemHandle" in DataTransferItem.prototype ? (await new Response("none").arrayBuffer()) : { byteLength: -1 },
          };
          const told = [];
          for (const [name, way] of Object.entries(ways)) told.push(`${name}: ${await way().then((b) => b.byteLength, (e) => e?.name || e)}`);
          return `${first}, size ${file.size}, of ${new Date(file.lastModified).toISOString()} | ${told.join(" | ")}`;
        };
        const read = () => (how === "tries" ? tries() : how === "timeline" ? timeline() : how === "bytes" ? file.arrayBuffer().then(async (b) => `${b.byteLength} bytes, ${hex(b.slice(0, 4))}, a copy shows ${await load(new Blob([b], { type: file.type })).catch(() => "NOTHING")}`) : how === "bitmap" ? bitmap(file) : load(file))
          .then((r) => r, (e) => `FAILS ${e?.name || e} ${e?.message || ""}`)
          .then((r) => post("/diary", `${Date.now() - start} ASKED way ${way} after ${Date.now() - began} ms: ${r}`));
        if (+wait) setTimeout(read, +wait); else read();
      }, { capture: true, once: true });
    }
    click.call(this);
  };
  const { decode } = HTMLImageElement.prototype;
  HTMLImageElement.prototype.decode = function () {
    const tellSize = (how) => post("/diary", `${Date.now() - start} ASKED to decode ${this.naturalWidth}x${this.naturalHeight}, loaded ${this.complete}: ${how}`);
    return decode.call(this).then(() => tellSize("done"), (e) => { tellSize(`${e.name} ${e.message}`); throw e; });
  };
  document.addEventListener("readystatechange", () => post("/diary", `${Date.now() - start} STATE ${document.readyState} inner ${innerWidth}x${innerHeight}`));
  const button = (test) => [...document.querySelectorAll("button")].find((b) => b.offsetParent && test(b.getAttribute("aria-label") || "", (b.innerText || "").trim()));
  // Only what is in view of the chat's list, not what lies below the message box or above the chat's name.
  const inView = (e) => {
    const q = e.getBoundingClientRect(), middle = q.top + q.height / 2, box = document.querySelector(".composer-shell");
    return e.offsetParent && getComputedStyle(e.parentElement).visibility !== "hidden" && middle > 100 && middle < box.getBoundingClientRect().top - 12;
  };
  // Whether a finger can get at it: it may lie under something else, or further down in its window.
  const isFree = (e) => {
    const { left, width, top, height } = e.getBoundingClientRect();
    return e.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  };
  const settings = () => document.querySelector('[role=dialog][aria-label="Settings"]');
  const find = {
    mira: () => button((label, text) => /^Mira\s*(\n|$)/.test(text)), // not what she reacted to, in any language
    name: () => document.querySelector("main [class*=truncate]"),
    composer: () => document.querySelector(".composer-copy[contenteditable]"),
    send: () => button((label, text) => text.includes("➤") || text === "✓"),
    smiley: () => button((label) => /^(Emojis and stickers|Keyboard|Emoji picker)$/.test(label)),
    emoji: () => document.querySelector(".phone-picker[data-open] button[data-item]"),
    back: () => button((label) => label === "Back to chats"),
    settings: () => button((label) => label === "Settings"),
    search: () => [...document.querySelectorAll("aside input")].find((e) => e.offsetParent),
    close: () => button((label) => label === "Close settings"),
    dismiss: () => button((label) => label === "Dismiss"),
    bubble: () => [...document.querySelectorAll(".message-flow-surface .message-copy")].filter(inView).pop(),
    more: () => [...document.querySelectorAll('button[aria-label="More message actions"]')].filter(inView).pop(),
    reaction: () => document.querySelector("[data-reaction-panel] button"),
    answer: () => button((label, text) => /^Answer/.test(text)),
    animated: () => document.querySelector(".phone-picker[data-open]") && button((label, text) => text === "Animated"),
    find: () => document.querySelector(".phone-picker[data-open]") && button((label) => label === "Search animated emojis"),
    cancel: () => button((label, text) => text === "Cancel"),
    attach: () => button((label) => label === "Send files or photos"),
    call: () => button((label) => label === "Voice call"),
    video: () => button((label) => label === "Video call"),
    camera: () => button((label, text) => /^Camera (on|off)$/.test(text)),
    endcall: () => button((label, text) => /^(Close call|End call|Hang up)$/.test(label) || /^(End|Hang up|Cancel call)/.test(text)),
    picture: () => [...document.querySelectorAll(".message-flow-surface img[data-attachment-image]")].filter(inView).pop(),
    download: () => [...document.querySelectorAll('a[aria-label="Download"]')].find((e) => e.offsetParent),
    link: () => [...document.querySelectorAll('.message-flow-surface .message-copy a[href^="http"]:not([data-attachment])')].filter((e) => !e.querySelector("img[data-attachment-image]") && inView(e)).pop(),
    viewerback: () => button((label) => label === "Back"),
    trip: () => button((label, text) => /^Weekend trip/.test(text)),
    calls: () => button((label, text) => /^Calls/.test(text)),
    contacts: () => [...document.querySelectorAll("nav button")].find((b) => b.offsetParent && /Contacts/.test(b.innerText)),
    messages: () => [...document.querySelectorAll("nav button")].find((b) => b.offsetParent && /Messages/.test(b.innerText)),
    profile: () => document.querySelector('[role=dialog][aria-label^="Profile of"]'),
    closeprofile: () => button((label) => label === "Close profile"),
    tel: () => document.querySelector('[role=dialog] a[href^="tel:"]'),
    mail: () => document.querySelector('[role=dialog] a[href^="mailto:"]'),
    write: () => find.profile() && button((label, text) => text === "Message"),
    pencil: () => button((label) => label === "Edit profile name and avatar"),
    ownwindow: () => button((label) => label === "Close profile editor")?.closest(".fixed"),
    ownname: () => find.ownwindow()?.querySelector("input"),
    ownabout: () => document.querySelector('input[aria-label="About you"]'),
    // Words that are nothing to press.
    owntext: () => [...(find.ownwindow()?.querySelectorAll("div, label, p") || [])].filter((e) => !e.children.length && e.innerText).find(isFree),
    ownphone: () => document.querySelector('input[aria-label="Phone number"]'),
    ownemail: () => document.querySelector('input[aria-label="Email address"]'),
    save: () => button((label, text) => text === "Save"),
    searchcontacts: () => [...document.querySelectorAll('input[aria-label="Search contacts"]')].find((e) => e.offsetParent),
    addcontact: () => button((label, text) => text === "Add contact +" || text === "Close ✕"),
    theiremail: () => [...document.querySelectorAll('input[placeholder="Their email address"]')].find((e) => e.offsetParent),
    contactsbox: () => find.searchcontacts()?.parentElement.nextElementSibling,
    newpassword: () => document.querySelector('input[placeholder^="New password"]'),
    settingsbox: () => [...(settings()?.querySelectorAll(".overflow-y-auto") || [])].pop(),
    settingsback: () => settings()?.querySelector('button[aria-label="Back"]'),
    settingssearch: () => settings()?.querySelector('input[aria-label="Search settings"]'),
    settingsfound: () => settings()?.querySelector(".overflow-y-auto button"),
    setname: () => settings()?.querySelector("input"),
    setabout: () => settings()?.querySelector('input[aria-label="About you"]'),
    setemail: () => settings()?.querySelector('input[aria-label="Email address"]'),
    setpassword: () => settings()?.querySelectorAll("input[type=password]")[1],
    setsave: () => [...(settings()?.querySelectorAll("button") || [])].find((b) => /^(Save|Update password)$/.test(b.innerText.trim())),
    edit: () => button((label, text) => /^Edit\s*$/.test(text)),
    ownbubble: () => [...document.querySelectorAll(".message-flow-surface .mine-message-bubble")].filter(inView).pop(),
    theirbubble: () => [...document.querySelectorAll(".message-flow-surface .other-message-bubble")].filter(inView).pop(),
    // The "…" of the message that was tapped.
    moreopen: () => [...document.querySelectorAll('button[aria-label="More message actions"]')].filter(inView).find((e) => e.checkVisibility({ opacityProperty: true, visibilityProperty: true, checkOpacity: true, checkVisibilityCSS: true })),
    showme: () => button((label, text) => text === "Show me"),
    appdark: () => button((label, text) => text === "Dark"),
    applight: () => button((label, text) => text === "Light"),
    appauto: () => button((label, text) => text === "Automatic"),
    closesettings: () => settings()?.querySelector('button[aria-label="Close settings"]'),
    film: () => [...document.querySelectorAll(".message-flow-surface [data-video-label]")].filter(inView).pop(),
    play: () => document.querySelector('[role=dialog] button[aria-label="Play"]'),
    signout: () => button((label, text) => text === "Sign out"),
    signin: () => document.querySelector("input[type=password]") && [...document.querySelectorAll("button")].filter((b) => /^(Sign in|Create account)$/.test(b.innerText.trim())).pop(),
    signup: () => button((label, text) => text === "Sign up"),
    who: () => document.querySelector('input[placeholder="Display name"]'),
    email: () => document.querySelector("input[type=email]"),
    password: () => document.querySelector("input[type=password]"),
  };
  for (const [name, words] of Object.entries({ setprofile: /^You \(demo\)/, setaccount: /^Account/, setprivacy: /^Privacy/, setappearance: /^Appearance/, setchats: /^Chats/, setnotifications: /^Notifications/, setlanguage: /^Language/, setapp: /^App and updates/, setsignout: /^Sign out/ }))
    find[name] = () => [...(settings()?.querySelectorAll("button") || [])].find((b) => words.test(b.innerText.trim()));
  for (const language of ["en", "de", "nl", "tr", "es", "it", "ko", "ja", "zh-Hans"]) find[`lang-${language}`] = () => document.querySelector(`button[aria-pressed][lang="${language}"]`);
  // Themes, backgrounds behind the chat, the row of emojis and unread marks (1.1.70).
  for (const [name, words] of Object.entries({ appgray: "Gray", appsand: "Sand", appmonochrome: "Monochrome", appgraphite: "Graphite", appmidnight: "Midnight", appblack: "Black",
    bgnone: "None", bgphoto: "Your photo", bgchat: "Chit-chat", bgkoalas: "Koalas", bgflowers: "Flowers", bgspace: "Space", bghills: "Hills", changephoto: "Change photo", removephoto: "Remove photo" }))
    find[name] = () => settings() && button((label, text) => text === words);
  for (const color of ["Theme color", "Sky", "Mint"]) find[`bgcolor${color.slice(0, 3).toLowerCase()}`] = () => settings()?.querySelector(`[role=group][aria-label="Background color"] button[aria-label="${color}"]`);
  Object.assign(find, {
    slider: () => settings()?.querySelector(".settings-slider"),
    emojirow: () => document.querySelector(".emoji-row"),
    emojilast: () => [...document.querySelectorAll(".emoji-row button")].pop(),
    emojiplus: () => document.querySelector('[data-reaction-panel] button[aria-label="Choose your quick reactions"]'),
    emojiadd: () => [...document.querySelectorAll('[data-reaction-panel] button[title="Add to quick reactions"]')].find(isFree),
    miramenu: () => find.mira()?.parentElement.querySelector("button[data-chat-menu]"),
    markunread: () => button((label, text) => /^Mark as unread/.test(text)),
    markread: () => button((label, text) => /^Mark as read/.test(text)),
  });
  // The ten updates of 2026-12-29 (1.1.73).
  const rowOf = (name) => [...document.querySelectorAll(".active-chat-title")].filter((e) => e.offsetParent).find((e) => e.innerText.replace("★ ", "") === name)?.closest("button");
  for (const name of ["Weekend trip", "Lena", "Tom", "Ada", "Nils", "Sara"]) find[`row${name.split(" ")[0].toLowerCase()}`] = () => rowOf(name);
  Object.assign(find, {
    swipeaction: () => [...document.querySelectorAll(".chat-swipe-action")].find((e) => getComputedStyle(e).visibility === "visible")?.querySelector("span"),
    saturation: () => settings()?.querySelector('input[aria-label="Color saturation"]'),
    saturationreset: () => [...(settings()?.querySelectorAll("button") || [])].find((e) => e.innerText.trim() === "Reset"),
    stickers: () => document.querySelector(".phone-picker[data-open]") && button((label, text) => text === "Stickers"),
    emojis: () => document.querySelector(".phone-picker[data-open]") && button((label, text) => text === "Emojis"),
    sticker: () => [...document.querySelectorAll(".phone-picker[data-open] button[data-item]")].find((e) => e.querySelector("img") && isFree(e)),
  });
  // Where the list of chats itself begins: what scrolls there.
  const listTop = () => { let e = document.querySelector(".chat-swipe-action"); while (e && !/auto|scroll/.test(getComputedStyle(e).overflowY)) e = e.parentElement; return e?.offsetParent ? Math.round(e.getBoundingClientRect().top) : undefined; };
  const edges = (e) => { if (!e?.getClientRects().length) return null; const q = e.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map((n) => Math.round(n * 10) / 10); };
  const rows = () => [...document.querySelectorAll(".active-chat-title")].filter((e) => e.offsetParent).map((title) => {
    const line = title.parentElement, row = title.closest("button"), moved = row.parentElement, action = moved.previousElementSibling;
    return {
      name: title.innerText.replace("★ ", ""), time: line.querySelector(".md\\:hidden")?.innerText ?? "", number: line.querySelector(".rounded-full")?.innerText ?? "",
      row: edges(row), title: edges(title), times: edges(line.querySelector(".md\\:hidden")), numbers: edges(line.querySelector(".rounded-full")), menu: edges(moved.querySelector("[data-chat-menu]")),
      at: Math.round(new DOMMatrix(getComputedStyle(moved).transform).m41), says: action && getComputedStyle(action).visibility === "visible" ? action.innerText.trim() : "", far: Boolean(action?.hasAttribute("data-far")),
    };
  });
  // The bubbles in view, their dates, ticks and reactions: does one lie over another?
  const messages = () => [...document.querySelectorAll(".message-flow-surface [data-message-id]")].map((e) => ({
    bubble: edges(e.querySelector(".mine-message-bubble, .other-message-bubble, .message-copy")), tick: edges(e.querySelector(".chat-tick")), reactions: edges(e.querySelector("[data-reactions] > div")),
  })).filter((m) => m.bubble && m.bubble[3] > 100 && m.bubble[1] < innerHeight);
  // Pictures of the picker that a finger could get at and that are not there yet.
  const missing = () => [...document.querySelectorAll(".phone-picker[data-open] button[data-item] img")].filter((e) => { const q = e.getBoundingClientRect(); return q.width && q.bottom > 0 && q.top < innerHeight && !(e.complete && e.naturalWidth); }).length;
  const waiting = () => Object.fromEntries((window.demoTest?.db.conversations || []).map((c) => [c.title, window.demoTest.db.messages.filter((m) => m.conversation_id === c.id && m.sender_id !== window.demoTest.ids.ME && !m.seen_at).length]).filter(([, n]) => n));
  // Whether anything of a movement was left behind.
  const left = () => {
    const list = document.querySelector("aside"), chat = document.querySelector("main"), flow = document.querySelector(".message-flow-surface"), box = document.querySelector(".composer-shell"), panel = document.querySelector(".phone-picker");
    const moved = (e) => e && getComputedStyle(e).transform !== "none";
    return [list && getComputedStyle(list).position === "absolute" && "list absolute", moved(list) && "list moved", moved(chat) && "chat moved", moved(box) && "box moved", moved(panel) && "picker moved",
      flow?.style.marginBottom && `flow ${flow.style.marginBottom}`, document.getAnimations().filter((a) => [list, chat, box, panel].includes(a.effect?.target)).length && "animations"].filter(Boolean).join(", ");
  };
  // What may not move: every message in view, and what is drawn behind them.
  const calm = () => {
    const list = document.querySelector(".message-flow-surface"), row = find.emojirow();
    if (!list?.offsetParent) return { note: [...document.querySelectorAll("p.text-rose-600")].map((e) => e.innerText).join(" "), marked: [...document.querySelectorAll(".active-chat-title")].filter((e) => e.offsetParent && e.nextElementSibling?.matches(".rounded-full")).map((e) => `${e.innerText} ${e.nextElementSibling.innerText}`) };
    const c = getComputedStyle(list), from = list.getBoundingClientRect().top;
    return {
      messages: [...list.querySelectorAll(".message-copy")].filter(inView).map((e) => Math.round(e.getBoundingClientRect().top * 10) / 10),
      reactions: list.querySelectorAll("[data-reactions] button").length,
      stickers: ((here) => {
        const all = window.demoTest?.db.messages || [], conv = all.find((m) => here.includes(m.id) || document.querySelector(`.message-flow-surface [data-message-id="${m.id}"]`))?.conversation_id;
        const mine = all.filter((m) => m.conversation_id === conv && m.sender_id === window.demoTest.ids.ME && /data-sticker/.test(m.body_html || "")).map((m) => m.id);
        // By their names, not by their number: a chat that is still being loaded shows fewer older ones.
        return { sent: mine.length, onTheirWay: here.filter((id) => id.startsWith("temp-")).length, twice: here.filter((id, i) => here.indexOf(id) !== i).length, missing: mine.filter((id) => !here.includes(id)).length };
      })([...list.querySelectorAll("[data-message-id]")].filter((e) => e.querySelector("[data-sticker]")).map((e) => e.dataset.messageId)),
      sent: (window.demoTest?.db.messages || []).filter((m) => m.sender_id === window.demoTest.ids.ME && /data-sticker/.test(m.body_html || "")).length,
      background: list.hasAttribute("data-chat-background") ? `${c.backgroundSize} at ${c.backgroundPosition} from ${Math.round(from * 10) / 10}`.replace(/(\.\d)\d+/g, "$1") : "none",
      row: row && { emojis: row.childElementCount, high: row.offsetHeight, lines: new Set([...row.children].map((e) => e.offsetTop)).size, wide: row.clientWidth, all: row.scrollWidth, moved: Math.round(row.scrollLeft), fades: `${row.hasAttribute("data-more-before") ? "<" : ""}${row.hasAttribute("data-more-after") ? ">" : ""}` },
      panel: document.querySelector("[data-reaction-panel]") && (({ left, right }) => [Math.round(left), Math.round(innerWidth - right)])(document.querySelector("[data-reaction-panel]").getBoundingClientRect()),
      wide: list.scrollWidth - list.clientWidth,
    };
  };
  for (const nr of [1, 2, 3, 4]) find[`tab${nr}`] = () => [...document.querySelectorAll("nav button")].filter((b) => b.offsetParent)[nr - 1];
  // What is new in 1.1.62 to 1.1.64.
  const looks = (e) => { const c = e && getComputedStyle(e); return c ? `${c.fontSize} ${c.fontWeight}` : ""; };
  const news = () => ({
    lang: document.documentElement.lang,
    tabs: [...document.querySelectorAll("nav button")].filter((b) => b.offsetParent).map((b) => (b.innerText || b.getAttribute("aria-label")).trim().replace(/\s+/g, " ")),
    listname: looks([...document.querySelectorAll(".active-chat-title")].find((e) => e.offsetParent)),
    openname: looks([...document.querySelectorAll(".open-chat-title")].find((e) => e.offsetParent)),
    films: [...document.querySelectorAll(".message-flow-surface [data-video-label]")].map((e) => {
      const picture = e.querySelector("img");
      return `${e.dataset.videoLabel} ${picture.getAttribute("src") ? (picture.complete && picture.naturalWidth ? "picture" : "LOADING") : "NONE"} ${picture.naturalWidth}x${picture.naturalHeight} shown ${e.offsetWidth}x${e.offsetHeight}`;
    }),
    playing: document.querySelector("[role=dialog] video")?.currentTime ?? -1,
    // Words that are cut off, apart from what people wrote.
    cut: [...document.querySelectorAll("nav *, header *, h1, h2, label, button, button *, .fixed *")].filter((e) => {
      if (!e.offsetParent || !e.innerText?.trim() || e.closest(".message-flow-surface")) return false;
      const { overflowX, textOverflow } = getComputedStyle(e);
      return (textOverflow === "ellipsis" && overflowX !== "visible" && e.scrollWidth > e.clientWidth + 1) || e.getBoundingClientRect().right > innerWidth + 1;
    }).map((e) => e.innerText.trim().slice(0, 40).replace(/\s+/g, " ")).slice(0, 12),
    wide: document.documentElement.scrollWidth > innerWidth + 1,
  });
  // The room that the phone names for its own bars, and how far down the app's things reach.
  const probe = document.createElement("div");
  probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)";
  const room = () => getComputedStyle(document.documentElement).getPropertyValue("--phone-bottom").trim();
  const bars = () => {
    if (!probe.isConnected) document.body?.append(probe);
    const c = getComputedStyle(probe), edges = {};
    const lowest = () => {
      const all = [...find.settingsbox().querySelectorAll("*")].filter((e) => !e.children.length && e.getBoundingClientRect().height);
      return all.sort((a, b) => a.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom).pop();
    };
    const things = {
      tabs: [...document.querySelectorAll("nav")].find((e) => e.offsetParent),
      box: find.composer()?.offsetParent && document.querySelector(".composer-shell"),
      picker: [...document.querySelectorAll(".phone-picker[data-open] .phone-picker-tabs button")].pop(),
      settings: settings()?.querySelector("button[aria-label=Back]") && lowest(),
      end: button((label) => /^(End call|Hang up|Decline)$/.test(label)),
    };
    for (const name in things) {
      const q = things[name]?.getBoundingClientRect?.();
      if (q?.height) edges[name] = Math.round(q.bottom * 10) / 10;
    }
    // The menu bar stands in front of the list of the settings, so the last row must end above it.
    const bar = things.tabs?.getBoundingClientRect(), rows = settings() && !things.settings && lowest()?.closest("button, p, div")?.getBoundingClientRect();
    return { scrolled: Math.round(scrollY), barfrom: bar && Math.round(bar.top * 10) / 10, rows: rows ? Math.round(rows.bottom * 10) / 10 : undefined, left: find.settingsbox() ? Math.round(find.settingsbox().scrollHeight - find.settingsbox().clientHeight - find.settingsbox().scrollTop) : -1, room: room(), safe: [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(parseFloat), inner: innerHeight, view: Math.round(visualViewport.height), screen: screen.height, edges, web: /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] };
  };
  // The made-up storage: what was sent lies in the page, other films lie beside serve.mjs.
  const made = {};
  const real = (address) => {
    const path = /^https:\/\/demo\.supabase\.co([^?]*)/.exec(address)?.[1];
    if (!path) return address;
    const data = window.demoFiles?.[path];
    if (!data) return `http://localhost:4173/files/${path.split("/").pop()}`;
    return (made[path] ??= URL.createObjectURL(new Blob([Uint8Array.from(atob(data.split(",")[1]), (c) => c.charCodeAt(0))], { type: data.slice(5, data.indexOf(";")) })));
  };
  const source = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, "src"), { setAttribute } = Element.prototype;
  const noted = new WeakSet();
  const note = (film, address) => {
    const began = performance.now(), name = String(address).split("/").pop().split("?")[0];
    if (!name || noted.has(film)) return;
    noted.add(film);
    for (const what of ["loadstart", "loadedmetadata", "loadeddata", "canplay", "playing", "pause", "seeked", "stalled", "suspend", "error"])
      film.addEventListener(what, () => line(`FILM ${name} ${what} after ${Math.round(performance.now() - began)} ms, ready ${film.readyState}${film.error ? ` ${film.error.message}` : ""}`), { once: true });
  };
  Object.defineProperty(HTMLMediaElement.prototype, "src", { ...source, set(address) { note(this, address); source.set.call(this, real(address)); } });
  HTMLMediaElement.prototype.setAttribute = function (name, value) { setAttribute.call(this, name, name === "src" ? real(value) : value); };
  // What the walk asks for: "old film.mp4" is a film that Mira sent long ago, without a picture. "send film.mp4" sends one without the phone's own list.
  const ask = (text) => {
    const [what, name] = text.trim().split(" ");
    line(`ASKED ${text}`);
    if (what === "old") window.demoTest.insert("messages", { conversation_id: window.demoTest.ids.C_MIRA, sender_id: window.demoTest.ids.MIRA, body_text: `File: ${name}`,
      body_html: `<a data-attachment="file" href="https://demo.supabase.co/storage/v1/object/public/chat-uploads/old/${name}?download=${name}" target="_blank" rel="noreferrer" download="${name}" style="display:flex;"><span data-attachment-icon="true">📎</span><span><span>${name}</span><span>VIDEO</span></span></a>` });
    if (what === "way") window.fileWay = name === "app" ? "" : name;
    // Other ways to leave a chat with the keyboard up: "noselection" also takes the cursor away, with "fixed" the page cannot slide.
    if (what === "try") document.documentElement.dataset.try = name;
    // What a swipe from the edge does to the page. The simulated iPhone knows no such swipe.
    if (what === "leave") window.history.back();
    if (what === "message") {
      const { db, ids, insert } = window.demoTest, chat = db.conversations.find((c) => c.title === name).id;
      insert("messages", { conversation_id: chat, sender_id: db.conversation_members.find((m) => m.conversation_id === chat && m.user_id !== ids.ME).user_id, body_text: "Are you there?", body_html: "Are you there?" });
    }
    if (what === "turnback") { find.mira().click(); setTimeout(() => window.history.back(), +name || 150); }
    if (what === "again") { window.history.back(); setTimeout(() => find.mira()?.click(), +name || 150); }
    if (what === "xiaomi") localStorage.setItem("walk-xiaomi", "yes");
    // Another device of the same person marks a chat; "quietly" while this one hears nothing.
    if (what === "marks" || what === "quietly") {
      const chat = window.demoTest.db.conversations.find((c) => c.title === name).id, mark = { user_id: window.demoTest.ids.ME, conversation_id: chat, unread: true };
      window.demoTest.liveOff = what === "quietly";
      if (what === "marks") window.demoTest.insert("chat_unread_marks", mark); else (window.demoTest.db.chat_unread_marks ??= []).push(mark);
    }
    if (what === "send") fetch(`http://localhost:4173/files/${name}`).then((r) => r.blob()).then((film) => {
      const input = document.querySelector("main input[type=file][multiple]"), box = new DataTransfer();
      box.items.add(new File([film], name, { type: film.type }));
      input.files = box.files;
      input.dispatchEvent(new Event("change", { bubbles: true }));
    });
  };
  // What the page shows, in words.
  const view = () => {
    const words = [document.querySelector("[data-phone-view]")?.dataset.phoneView || "?"];
    const title = [...document.querySelectorAll("h1")].find((e) => e.offsetParent)?.innerText;
    if (title) words.push(title);
    if (find.profile()) words.push(find.profile().getAttribute("aria-label"));
    if (find.ownwindow()) words.push(`editing the own profile: ${[...find.ownwindow().querySelectorAll("input")].map((e) => e.value).join("|")}`);
    if (settings()) words.push(`settings: ${settings().querySelector("h2")?.innerText}`);
    if (find.showme()) words.push("the card for Xiaomi");
    if (visualViewport.scale > 1.01) words.push(`ZOOMED ${visualViewport.scale.toFixed(2)}`);
    const typing = document.activeElement;
    if (typing?.matches("input")) {
      // Is all of the field above the keyboard, and nothing in front of it?
      const { left, width, top, bottom } = typing.getBoundingClientRect(), hit = (y) => document.elementFromPoint(left + width / 2, y) === typing;
      words.push(`cursor in "${typing.getAttribute("aria-label") || typing.placeholder || typing.type}" ${Math.round(top)}-${Math.round(bottom)} of ${Math.round(visualViewport.height)}, ${top >= 0 && bottom <= visualViewport.height && hit(top + 3) && hit(bottom - 3) ? "in full view" : "NOT IN FULL VIEW"}, has "${typing.value}"`);
    }
    if (find.composer()?.offsetParent) words.push(find.name()?.innerText);
    // The call's screen since 1.1.63 counts the time once the call stands.
    const call = document.querySelector("[data-call-screen]")?.querySelector("[role=status]")?.innerText.replace(/\s+/g, " ").trim();
    if (call !== undefined) words.push(`a call: ${call}${/\d:\d\d$/.test(call) ? ", In call" : ""}`);
    const lit = document.querySelector(".activity-message-highlight");
    if (lit) words.push(`${inView(lit) ? "lit" : "lit out of view"} "${lit.innerText.trim().slice(0, 30)}"`);
    return words.join(", ");
  };
  // What the phone's part tells the page.
  const bridge = window.androidBridge, hear = bridge?.onmessage;
  if (hear) bridge.onmessage = function (event) {
    const told = JSON.parse(event.data), { pluginId, methodName, data } = told;
    // Plays one of Xiaomi's phones, once the walk has asked for it.
    if (pluginId === "PhoneNotifications" && methodName === "start" && localStorage.getItem("walk-xiaomi")) {
      Object.assign(told, { success: true, error: undefined, data: { allowed: true, phone: "made up", xiaomi: true } });
      return hear.call(this, { data: JSON.stringify(told) });
    }
    if (pluginId === "PhoneNotifications" && methodName === "addListener" && data) line(`HEARD ${data.kind} ${data.accept ?? ""} ${data.call || data.message || data.chat}, page ${document.visibilityState}`);
    return hear.call(this, event);
  };
  const line = (text) => lines.push(`${String(Date.now() - start).padStart(6)} ${text}`);
  const seen = () => {
    const v = window.visualViewport, page = document.documentElement.getBoundingClientRect();
    // Safari's offsetTop is out of date once the keyboard has moved the page.
    const iphone = /iPhone/.test(navigator.userAgent);
    return { left: iphone ? scrollX + page.left : v.offsetLeft, top: iphone ? scrollY + page.top : v.offsetTop, width: v.width, height: v.height, scale: v.scale };
  };
  addEventListener("pointerdown", (e) => {
    const v = seen();
    taps += 1;
    tapped = [Math.round(e.clientX - v.left), Math.round((e.clientY - v.top) * 10) / 10];
    line(`TAP ${tapped} on ${(e.target.closest("button")?.getAttribute("aria-label") || e.target.closest("button")?.innerText || e.target.className || e.target.tagName).toString().slice(0, 40).replace(/\n/g, " ")}`);
  }, true);
  // A tap that only counts as hovering ends after mousemove.
  let after = 0;
  for (const type of ["touchstart", "touchend", "touchcancel", "pointercancel", "mousemove", "mousedown", "mouseup", "click", "contextmenu"]) {
    addEventListener(type, (e) => {
      if (type === "touchstart") after = performance.now();
      const mouse = /mousedown|click/.test(type), on = mouse && (e.target.closest("button,a") || e.target);
      line(`  ${type} +${Math.round(performance.now() - after)}${mouse ? ` #${e.detail} on ${(on.getAttribute("aria-label") || on.innerText || on.className).toString().slice(0, 24).replace(/\n/g, " ")}` : ""}`);
    }, { capture: true, passive: true });
  }
  // A click that the page has not kept back.
  addEventListener("click", (e) => line(`  click #${e.detail} counts`));
  addEventListener("scroll", () => line(`  scroll ${Math.round(scrollY)}`));
  visualViewport.addEventListener("resize", () => line(`  view ${Math.round(visualViewport.height)} of ${innerHeight}`));
  addEventListener("focusout", () => document.documentElement.dataset.try === "noselection" && getSelection().removeAllRanges());
  addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = 'html[data-try="fixed"] [data-phone-view] { position: fixed; inset: 0 0 auto 0; } html[data-try="fixed"] .app-bg { min-height: 0; }';
    document.head.append(style);
  });
  for (const type of ["focusin", "focusout"]) addEventListener(type, (e) => line(`${type} ${e.target.className?.toString().slice(0, 30) || e.target.tagName}`), true);
  // Where the field with the cursor lies in its form.
  const inForm = () => {
    const field = document.activeElement, form = field?.matches("input") && field.closest(".overflow-y-auto");
    if (!form) return "";
    const f = field.getBoundingClientRect(), b = form.getBoundingClientRect(), r = Math.round;
    return ` | form ${r(b.top)}-${r(b.bottom)} scrolled ${r(form.scrollTop)} field ${r(f.top)}-${r(f.bottom)}`;
  };
  // The two lists of colors in the settings, and the settings themselves.
  const inSettings = () => {
    if (!find.close()) return "";
    const lists = [...document.querySelectorAll(".grid.overflow-y-auto")].filter((e) => e.offsetParent);
    const box = lists[0]?.parentElement.closest(".overflow-y-auto"), n = (e) => `${e.scrollTop.toFixed(2)}/${e.scrollHeight - e.clientHeight}`;
    return box ? ` | settings ${n(box)} lists ${lists.map(n).join(" ")}` : "";
  };
  let slid = "", pull = "";
  const look = () => {
    requestAnimationFrame(look);
    const at = (e, side = "left") => (e?.getClientRects().length ? Math.round(e.getBoundingClientRect()[side]) : "-");
    const slides = `chat ${at(document.querySelector("main"))} list ${at(document.querySelector("aside"))} box ${at(document.querySelector(".composer-shell"), "top")} picker ${at(document.querySelector(".phone-picker"), "top")} last ${at([...document.querySelectorAll(".message-flow-surface [data-message-id]")].pop(), "bottom")}`;
    if (slides !== slid) line(`SLIDE ${slides}`);
    slid = slides;
    const pulled = [...document.querySelectorAll(".chat-swipe-action")].map((e) => e.nextElementSibling).filter((e) => e && getComputedStyle(e).transform !== "none").map((e) => `${e.querySelector(".active-chat-title")?.innerText} ${Math.round(new DOMMatrix(getComputedStyle(e).transform).m41)}${e.previousElementSibling.hasAttribute("data-far") ? " far" : ""}`).join(", ");
    if (pulled !== pull) line(`ROW ${pulled || "all in place"}`);
    pull = pulled;
    const v = seen(), r = Math.round;
    const list = document.querySelector(".message-flow-surface"), box = document.querySelector(".composer-shell"), panel = document.querySelector(".phone-picker");
    const top = document.querySelector("main")?.getBoundingClientRect();
    const menu = [...document.querySelectorAll("nav")].find((e) => e.offsetParent)?.getBoundingClientRect();
    const now = `seen ${r(v.height)} from ${r(v.top)} zoom ${v.scale.toFixed(2)} page ${innerHeight} room ${room()}${menu ? ` menu to ${r(menu.bottom)}` : ""} scrolled ${r(scrollY)}` + (list?.clientHeight
      ? ` | chat top ${r(top.top - v.top)} list ${list.clientHeight} end ${r(list.scrollHeight - list.scrollTop - list.clientHeight)} box ${r(box.getBoundingClientRect().top - v.top)}-${r(box.getBoundingClientRect().bottom - v.top)}${panel ? ` panel ${panel.offsetHeight}${panel.hasAttribute("data-open") ? "+" : ""}` : ""}` : " | list")
      + inSettings() + inForm() + (document.activeElement?.matches("input,[contenteditable]") ? ` cursor in ${document.activeElement.className.toString().slice(0, 16)}` : "") + (find.composer()?.textContent ? ` "${find.composer().textContent}"` : "") + (find.composer()?.querySelector("img") ? " WITH AN EMOJI" : "");
    if (now !== was) line(now);
    was = now;
  };
  document.addEventListener("visibilitychange", () => line(`PAGE ${document.visibilityState}`));
  let stood = "";
  const tell = () => {
    const stands = `STANDS ${find.composer()?.offsetParent ? "chat" : "list"}${document.querySelector("[role=dialog]") ? ", viewer" : ""}${find.composer()?.offsetParent && find.more()?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ? ", a message with buttons" : ""}, emojis written ${find.composer()?.querySelectorAll("img").length ?? 0}`;
    if (stands !== stood) line(stands);
    stood = stands;
    const views = view();
    if (views !== viewed) line(`VIEW ${views}`);
    viewed = views;
    const v = seen(), places = {};
    for (const name in find) {
      const e = find[name](), q = e?.getBoundingClientRect();
      if (q?.width && isFree(e)) places[name] = [q.left + q.width / 2 - v.left, q.top + q.height / 2 - v.top];
    }
    post("/where", JSON.stringify({ site: "4173", time: Date.now(), places, height: v.height, page: innerHeight, ratio: devicePixelRatio, standalone: navigator.standalone === true, tapped: tapped || [], taps, view: views, connection: window.demoTest?.connection, news: news(), bars: bars(), calm: calm(), rows: rows(), messages: messages(), listtop: listTop(), missing: missing(), waiting: waiting(), left: left(), marks: (window.demoTest?.db.chat_unread_marks || []).map((m) => `${window.demoTest.db.conversations.find((c) => c.id === m.conversation_id)?.title} ${m.unread}`), look: `${document.documentElement.dataset.theme} ${document.documentElement.dataset.palette || ""}` }));
    fetch("http://localhost:4173/todo").then((r) => r.text()).then((text) => text && ask(text), () => {});
    if (lines.length) post("/diary", lines.splice(0).join("\n"));
  };
  addEventListener("DOMContentLoaded", () => {
    line(`${navigator.userAgent} screen ${screen.width}x${screen.height} standalone ${navigator.standalone} anchors ${CSS.supports("overflow-anchor", "none")}`);
    look();
    setInterval(tell, 250);
    // Can this browser keep the screen on when a page asks for it?
    addEventListener("pointerup", () => {
      if (!navigator.wakeLock) return line("WAKE LOCK unknown here");
      navigator.wakeLock.request("screen").then((lock) => { line("WAKE LOCK granted"); lock.release(); }, (e) => line(`WAKE LOCK refused ${e}`));
    }, { once: true });
  });
})();
