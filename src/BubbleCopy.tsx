import { useLayoutEffect, useRef, type CSSProperties } from "react";

/** A picture of a message that is in the chat, to show it somewhere else as well. */
export function BubbleCopy({ of, className = "", style }: { of: HTMLElement; className?: string; style?: CSSProperties }) {
  const holder = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const copy = of.cloneNode(true) as HTMLElement;
    copy.style.width = "100%";
    copy.style.maxWidth = "none";
    copy.style.visibility = "";
    // Else a photo is white until it has been decoded once more.
    copy.querySelectorAll("img").forEach((image) => (image.decoding = "sync"));
    copy.querySelectorAll("a, button, [tabindex]").forEach((part) => part.setAttribute("tabindex", "-1"));
    holder.current?.replaceChildren(copy);
  }, [of]);

  return <div ref={holder} aria-hidden="true" className={`pointer-events-none ${className}`} style={style} />;
}
