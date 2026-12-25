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

  let follows = !list.scrollTop || fromEnd() < AT_THE_END;
  let away = fromEnd();
  let height = list.clientHeight;
  // Until then it is the app that moves the list, and not the reader.
  let ownUntil = 0;
  let lastTouch = 0;
  let rest = 0;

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

  const onScroll = () => {
    if (Date.now() < ownUntil) {
      own();
      onceAtRest();
      return;
    }
    away = fromEnd();
    follows = away < AT_THE_END;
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
    onceAtRest();
  });
  sizes.observe(list);
  sizes.observe(content);

  const events: [string, () => void][] = [["scroll", onScroll], ["touchmove", onTouchMove], ["wheel", onWheel]];
  events.forEach(([name, handler]) => list.addEventListener(name, handler, { passive: true }));

  return {
    follows: () => follows,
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
    stop: () => {
      window.clearTimeout(rest);
      sizes.disconnect();
      events.forEach(([name, handler]) => list.removeEventListener(name, handler));
    },
  };
}
