/** Nearer to the end than this counts as reading the newest message. */
const AT_THE_END = 60;
const OWN_MS = 400;

/**
 * Keeps the place in a phone's chat. What is above the message box stays above it when the keyboard, the
 * emoji picker or the message box itself takes room. And whoever reads the newest message goes on seeing
 * it when pictures turn up late: only the reader, or a jump to another message, leads away from there.
 */
export function followNewest(list: HTMLElement, content: Element) {
  const fromEnd = () => list.scrollHeight - list.scrollTop - list.clientHeight;
  const rows = () => [...content.children] as HTMLElement[];
  const since = Date.now();

  let follows = !list.scrollTop || fromEnd() < AT_THE_END;
  let away = fromEnd();
  let height = list.clientHeight;
  // Until then it is the app that moves the list, and not the reader.
  let ownUntil = 0;
  let lastTouch = 0;
  let lastMove = 0;
  let fingers = 0;
  let rest = 0;
  let stopped = false;
  // Where everything stood, to tell what has moved.
  let top = list.scrollTop;
  const places = new WeakMap<HTMLElement, number>();
  const remember = () => {
    top = list.scrollTop;
    rows().forEach((row) => places.set(row, row.offsetTop));
  };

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
      if (!height) return;
      if (fromEnd() < AT_THE_END) follows = true;
      if (follows) goBack();
      away = fromEnd();
    }, 150);
  };

  /** Resolves once neither a finger nor its swing moves the list. Until then an iPhone ignores any other place. */
  const atRest = () =>
    new Promise<void>((done) => {
      const look = () => {
        if (stopped || (!fingers && Date.now() - lastMove > 120)) done();
        else window.setTimeout(look, 40);
      };
      look();
    });

  const onScroll = () => {
    lastMove = Date.now();
    top = list.scrollTop;
    if (Date.now() < ownUntil) {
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
    remember();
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
      own(1000);
      onceAtRest();
    },
    /** Shows the newest message at once, and tells how far up that has moved everything else. */
    toEnd: () => {
      const before = top;
      follows = true;
      own(1000);
      list.scrollTop = list.scrollHeight;
      height = list.clientHeight;
      const moved = new Map(rows().map((row) => [row, (places.get(row) ?? row.offsetTop) - before - (row.offsetTop - list.scrollTop)]));
      remember();
      onceAtRest();
      return moved;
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
