// Temporary: tells the test where things are on the page, and writes down what moves.
(() => {
  const start = Date.now(), lines = [];
  let was = "", tapped = null, taps = 0, viewed = "";
  const post = (to, body) => fetch(to, { method: "POST", body, keepalive: true }).catch(() => {});
  post("/diary", `0 BEGIN standalone ${navigator.standalone} inner ${innerWidth}x${innerHeight}`);
  addEventListener("error", (e) => post("/diary", `${Date.now() - start} ERROR ${e.message} ${e.filename || e.target?.src || e.target?.href}:${e.lineno}`), true);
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
    mira: () => button((label, text) => /^Mira(?! reacted)/.test(text)),
    name: () => document.querySelector("main [class*=truncate]"),
    composer: () => document.querySelector(".composer-copy[contenteditable]"),
    send: () => button((label, text) => text.includes("➤")),
    smiley: () => button((label) => /^(Emojis and stickers|Keyboard|Emoji picker)$/.test(label)),
    emoji: () => document.querySelector(".phone-picker[data-open] button[data-item]"),
    back: () => button((label) => label === "Back to chats"),
    settings: () => button((label) => label === "Settings"),
    search: () => [...document.querySelectorAll("aside input")].find((e) => e.offsetParent),
    close: () => button((label) => label === "Close settings"),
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
    endcall: () => button((label) => label === "Close call") || button((label, text) => /^(End|Hang up|Cancel call)/.test(text)),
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
    closeown: () => button((label) => label === "Close profile editor"),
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
    signout: () => button((label, text) => text === "Sign out"),
    signin: () => document.querySelector("input[type=password]") && [...document.querySelectorAll("button")].filter((b) => /^(Sign in|Create account)$/.test(b.innerText.trim())).pop(),
    signup: () => button((label, text) => text === "Sign up"),
    who: () => document.querySelector('input[placeholder="Display name"]'),
    email: () => document.querySelector("input[type=email]"),
    password: () => document.querySelector("input[type=password]"),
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
      const v = seen(), from = top - v.top, to = bottom - v.top;
      words.push(`cursor in "${typing.getAttribute("aria-label") || typing.placeholder || typing.type}" ${Math.round(from)}-${Math.round(to)} of ${Math.round(v.height)}, ${from >= 0 && to <= v.height && hit(top + 3) && hit(bottom - 3) ? "in full view" : "NOT IN FULL VIEW"}, has "${typing.value}"`);
    }
    if (find.composer()?.offsetParent) words.push(find.name()?.innerText);
    if (find.endcall()) words.push(`a call: ${button((label) => label === "Close call")?.parentElement?.innerText.replace(/\s+/g, " ").trim()}`);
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
    post("/where", JSON.stringify({ site: location.port, time: Date.now(), places, height: v.height, page: innerHeight, ratio: devicePixelRatio, standalone: navigator.standalone === true, tapped: tapped || [], taps, view: views, connection: window.demoTest?.connection }));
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
