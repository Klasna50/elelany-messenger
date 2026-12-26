import { canMove, slideUp } from "./messageMotion";
import { onTouchScreen } from "./platform";

/** Nearer to the end than this counts as reading the newest message. */
const AT_THE_END = 60;
const OWN_MS = 400;
/** The list has come to rest when it has not moved for so long. A smooth scroll may take a while to set out. */
const REST_MS = 150;
const SET_OUT_MS = 600;

/** Resolves as soon as it is `ready`, and after `atMost` milliseconds in any case. */
const once = (ready: () => boolean, atMost = Infinity) =>
  new Promise<void>((done) => {
    const latest = Date.now() + atMost;
    const look = () => {
      if (ready() || Date.now() > latest) done();
      else window.setTimeout(look, 40);
    };
    look();
  });

/**
 * Keeps the place in a phone's chat. What is above the message box stays above it when the keyboard, the
 * emoji picker or the message box itself takes room. And whoever reads the newest message goes on seeing
 * it when pictures turn up late: only the reader, or a jump to another message, leads away from there.
 */
export function followNewest(list: HTMLElement, content: Element) {
  const end = () => list.scrollHeight - list.clientHeight;
  const fromEnd = () => end() - list.scrollTop;
  const since = Date.now();

  let follows = !list.scrollTop || fromEnd() < AT_THE_END;
  let away = fromEnd();
  let height = list.clientHeight;
  // Until then it is the app that moves the list, and not the reader.
  let ownUntil = 0;
  let lastTouch = 0;
  let lastMove = 0;
  let fingers = 0;
  // Where a smooth scroll is going.
  let goal: number | null = null;
  let patience = REST_MS;
  let rest = 0;
  let stopped = false;

  const own = (ms = OWN_MS) => {
    ownUntil = Date.now() + ms;
  };

  const goBack = () => {
    const distance = follows ? 0 : away;
    // Never against the finger.
    if (Date.now() - lastTouch < 100 || Math.abs(fromEnd() - distance) <= 1) return;
    own();
    list.scrollTop = list.scrollHeight - list.clientHeight - distance;
  };
  // Only at rest: a smooth scroll to the end must not be cut short, but one that got stuck is finished.
  const onceAtRest = () => {
    window.clearTimeout(rest);
    rest = window.setTimeout(() => {
      goal = null;
      patience = REST_MS;
      if (!height) return;
      if (fromEnd() < AT_THE_END) follows = true;
      if (follows) goBack();
      away = fromEnd();
    }, patience);
  };

  /** Resolves once neither a finger nor its swing moves the list. Until then an iPhone ignores any other place. */
  const atRest = () => once(() => stopped || (!fingers && Date.now() - lastMove > 120));

  const onScroll = () => {
    lastMove = Date.now();
    patience = REST_MS;
    // The observer below hears of a new size later than this.
    if (Date.now() < ownUntil || list.clientHeight !== height) {
      own();
      onceAtRest();
      return;
    }
    away = fromEnd();
    follows = away < AT_THE_END;
  };
  const onTouch = (event: Event) => {
    fingers = (event as TouchEvent).touches.length;
    lastMove = Date.now();
  };
  const onTouchMove = () => {
    lastTouch = Date.now();
    ownUntil = 0;
    goal = null;
  };
  const onWheel = () => {
    ownUntil = 0;
  };

  const sizes = new ResizeObserver(() => {
    const before = height;
    height = list.clientHeight;
    // It has none while the phone shows the list of chats.
    if (!height) return;
    own();
    if (height === before) away = fromEnd();
    // At once, so that nobody sees it move.
    else goBack();
    onceAtRest();
  });
  sizes.observe(list);
  sizes.observe(content);

  const events: [string, (event: Event) => void][] = [
    ["scroll", onScroll],
    ["touchstart", onTouch],
    ["touchmove", onTouchMove],
    ["touchend", onTouch],
    ["touchcancel", onTouch],
    ["wheel", onWheel],
  ];
  events.forEach(([name, handler]) => list.addEventListener(name, handler, { passive: true }));

  return {
    follows: () => follows,
    /** Nobody is just opening the chat, reading older messages or holding on to it. */
    canGlide: () => follows && !fingers && Date.now() - since > 800,
    /** The app is about to scroll to the newest message. */
    follow: () => {
      follows = true;
      own(1000);
      onceAtRest();
    },
    /** The app is about to show another message. */
    leave: () => {
      follows = false;
      goal = null;
      own(1000);
      onceAtRest();
    },
    /** Goes to the newest message, and resolves once it is there. */
    toEnd: (gently = true) => {
      const way = fromEnd();
      follows = true;
      own(1000);
      // The message box may have changed its size in the same moment, which must not end a smooth scroll.
      height = list.clientHeight;
      if (way > 0 && goal !== end()) {
        const smooth = gently && canMove() && way < height * 3;
        goal = smooth ? end() : null;
        patience = smooth ? SET_OUT_MS : REST_MS;
        list.scrollTo({ top: list.scrollHeight, behavior: smooth ? "smooth" : "auto" });
      }
      onceAtRest();
      return once(() => stopped || fromEnd() <= 1, 1000);
    },
    atRest,
    /** `added` pixels of older messages have come in above, and the list was moved on by as much. */
    olderCame: async (added: number) => {
      const place = list.scrollTop;
      await new Promise((done) => window.setTimeout(done, 120));
      // A finger that landed in this very moment made the iPhone forget the new place.
      if (added < 2000 || place - list.scrollTop < added / 2) return;
      await atRest();
      if (!stopped) list.scrollTop += added;
    },
    stop: () => {
      stopped = true;
      window.clearTimeout(rest);
      sizes.disconnect();
      events.forEach(([name, handler]) => list.removeEventListener(name, handler));
    },
  };
}

/** Nearer to the end than this, a computer's chat goes along with what comes in. */
const NEAR_THE_END = 180;

/**
 * The same for a computer, where nothing takes room from the chat by itself. So its place is never held here:
 * the chat only goes to what is new, gently, and leaves that to the reader as soon as they scroll up.
 */
export function watchNewest(list: HTMLElement, content: HTMLElement): ReturnType<typeof followNewest> {
  // Sliding content counts as `scrollHeight` too, though nothing is there once it has arrived.
  const below = parseFloat(getComputedStyle(list).paddingBottom);
  const end = () => Math.max(0, content.offsetTop + content.offsetHeight + below - list.clientHeight);
  const fromEnd = () => end() - list.scrollTop;
  const since = Date.now();

  // Before the latest message was added, that is: the observer below hears of it last.
  let away = fromEnd();
  let top = list.scrollTop;
  let goal: number | null = null;
  let rest = 0;
  let arrived = Promise.resolve();

  const follows = () => goal !== null || away < NEAR_THE_END;
  const letGo = () => {
    goal = null;
  };
  // A smooth scroll that got stuck is finished.
  const onceAtRest = (patience: number) => {
    window.clearTimeout(rest);
    rest = window.setTimeout(() => {
      if (goal !== null && fromEnd() > 1) list.scrollTop = list.scrollHeight;
      letGo();
      away = fromEnd();
    }, patience);
  };
  const onScroll = () => {
    // The app itself never goes up from here.
    if (list.scrollTop < top) letGo();
    top = list.scrollTop;
    away = fromEnd();
    if (goal !== null) onceAtRest(REST_MS);
  };

  const sizes = new ResizeObserver(() => {
    away = fromEnd();
  });
  sizes.observe(list);
  sizes.observe(content);
  list.addEventListener("scroll", onScroll, { passive: true });

  return {
    follows,
    canGlide: () => follows() && Date.now() - since > 800,
    follow: () => undefined,
    leave: letGo,
    toEnd: (gently = true) => {
      const way = fromEnd();
      if (way > 0 && goal !== end()) {
        const smooth = gently && canMove() && way < list.clientHeight * 3;
        // An iPad would show the new place too late (messageMotion.ts), and keeps its own smooth scroll.
        if (smooth && !onTouchScreen()) {
          goal = null;
          list.scrollTop = end();
          return (arrived = slideUp(content, way));
        }
        goal = smooth ? end() : null;
        if (smooth) onceAtRest(SET_OUT_MS);
        list.scrollTo({ top: end(), behavior: smooth ? "smooth" : "auto" });
      }
      return arrived.then(() => once(() => fromEnd() <= 1, 1000));
    },
    atRest: () => Promise.resolve(),
    olderCame: () => Promise.resolve(),
    stop: () => {
      window.clearTimeout(rest);
      // The next chat must not slide in with this one's message.
      content.getAnimations().forEach((slide) => slide.cancel());
      sizes.disconnect();
      list.removeEventListener("scroll", onScroll);
    },
  };
}
