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
  const find = {
    mira: () => button((label, text) => /^Mira\s*(\n|$)/.test(text)), // not what she reacted to, in any language
    name: () => document.querySelector("main [class*=truncate]"),
    composer: () => document.querySelector(".composer-copy[contenteditable]"),
    send: () => button((label, text) => text.includes("➤")),
    smiley: () => button((label) => /^(Emojis and stickers|Keyboard|Emoji picker)$/.test(label)),
    emoji: () => document.querySelector(".phone-picker[data-open] button[data-item]"),
    back: () => button((label) => label === "Back to chats"),
    settings: () => button((label) => label === "Settings"),
    search: () => [...document.querySelectorAll("aside input")].find((e) => e.offsetParent),
    close: () => button((label) => label === "Close settings"),
    showme: () => button((label, text) => text === "Show me"),
    dismiss: () => button((label) => label === "Dismiss"),
    bubble: () => [...document.querySelectorAll(".message-flow-surface .message-copy")].filter(inView).pop(),
    more: () => [...document.querySelectorAll('button[aria-label="More message actions"]')].filter(inView).pop(),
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
    settingsbox: () => find.newpassword()?.closest(".overflow-y-auto"),
    closesettings: () => document.querySelector('button[aria-pressed][lang="en"]')?.closest(".fixed")?.querySelector("button"),
    film: () => [...document.querySelectorAll(".message-flow-surface [data-video-label]")].filter(inView).pop(),
    play: () => document.querySelector('[role=dialog] button[aria-label="Play"]'),
    signout: () => button((label, text) => text === "Sign out"),
    signin: () => document.querySelector("input[type=password]") && [...document.querySelectorAll("button")].filter((b) => /^(Sign in|Create account)$/.test(b.innerText.trim())).pop(),
    signup: () => button((label, text) => text === "Sign up"),
    who: () => document.querySelector('input[placeholder="Display name"]'),
    email: () => document.querySelector("input[type=email]"),
    password: () => document.querySelector("input[type=password]"),
  };
  for (const language of ["en", "de", "nl", "tr", "es", "it", "ko", "ja", "zh-Hans"]) find[`lang-${language}`] = () => document.querySelector(`button[aria-pressed][lang="${language}"]`);
  for (const nr of [1, 2, 3]) find[`open${nr}`] = () => document.querySelectorAll("[data-xiaomi-switches] button")[nr - 1];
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
  const bars = () => {
    if (!probe.isConnected) document.body?.append(probe);
    const c = getComputedStyle(probe), edges = {};
    const things = {
      tabs: [...document.querySelectorAll("nav")].find((e) => e.offsetParent),
      box: find.composer()?.offsetParent && document.querySelector(".composer-shell"),
      picker: document.querySelector(".phone-picker[data-open] .phone-picker-tabs"),
      settings: find.closesettings()?.closest(".fixed")?.firstElementChild,
      end: button((label) => /^(End call|Hang up|Decline)$/.test(label)),
    };
    for (const name in things) {
      const q = things[name]?.getBoundingClientRect?.();
      if (q?.height) edges[name] = Math.round(q.bottom * 10) / 10;
    }
    return { safe: [c.paddingTop, c.paddingRight, c.paddingBottom, c.paddingLeft].map(parseFloat), inner: innerHeight, view: Math.round(visualViewport.height), screen: screen.height, edges, web: /Chrome\/(\d+)/.exec(navigator.userAgent)?.[1] };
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
    if (find.close()) words.push("settings");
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
    const { pluginId, methodName, data } = JSON.parse(event.data);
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
  const look = () => {
    requestAnimationFrame(look);
    const v = seen(), r = Math.round;
    const list = document.querySelector(".message-flow-surface"), box = document.querySelector(".composer-shell"), panel = document.querySelector(".phone-picker");
    const top = document.querySelector("main")?.getBoundingClientRect();
    const now = `seen ${r(v.height)} from ${r(v.top)} zoom ${v.scale.toFixed(2)} page ${innerHeight} scrolled ${r(scrollY)}` + (list?.clientHeight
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
    post("/where", JSON.stringify({ site: "4173", time: Date.now(), places, height: v.height, page: innerHeight, ratio: devicePixelRatio, standalone: navigator.standalone === true, tapped: tapped || [], taps, view: views, connection: window.demoTest?.connection, news: news(), bars: bars() }));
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
