import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadLinkPreview, type LinkPreviewData } from "./linkPreview";
import { canMove, whenLanded } from "./messageMotion";

// As in WhatsApp: a tinted card at the top of the bubble. A wide picture goes over its whole width, a small or
// upright one stands as a square beside the words. Below the title and the description is the address of the website.

type Card = LinkPreviewData & { picture: "wide" | "small" | "none" };

/** What has been loaded is there in the first picture of a chat, instead of pushing it up a moment later. */
const known = new Map<string, Card | null>();
const LONGEST_FOR_PICTURE_MS = 5000;

/** The card's shape follows from the picture, so its size has to be known first. */
const shapeOf = (src: string) =>
  new Promise<Card["picture"]>((done) => {
    if (!src) return done("none");
    const picture = new Image();
    picture.referrerPolicy = "no-referrer";
    picture.onload = () => done(picture.naturalWidth < 48 ? "none" : picture.naturalWidth >= 280 && picture.naturalWidth >= picture.naturalHeight * 1.25 ? "wide" : "small");
    picture.onerror = () => done("none");
    picture.src = src;
    window.setTimeout(() => done("none"), LONGEST_FOR_PICTURE_MS);
  });

const load = async (url: string): Promise<Card | null> => {
  const already = known.get(url);
  if (already) return already;
  const preview = await loadLinkPreview(url);
  if (!preview) return null;
  const card = { ...preview, picture: await shapeOf(preview.image) };
  known.set(url, card);
  return card;
};

/** Waits for the previews of these addresses, but not for long. */
export const linkPreviewsLoaded = (urls: string[], longest: number) =>
  Promise.race([Promise.all(urls.map(load)), new Promise((done) => window.setTimeout(done, longest))]);

function websiteOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function LinkPreviewCard({ url, below, belowLabel = false }: { url: string; /** Under the words, where an answered message stands above them. */ below: boolean; /** "Forwarded" stands above the card. */ belowLabel?: boolean }) {
  const [card, setCard] = useState(() => known.get(url) || null);
  const isLateRef = useRef(false);
  const cardRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    let current = true;
    setCard(known.get(url) || null);
    if (!known.has(url)) {
      load(url).then(async (result) => {
        await whenLanded();
        if (!current || !result) return;
        isLateRef.current = true;
        setCard(result);
      });
    }
    return () => {
      current = false;
    };
  }, [url]);

  // The card makes the message taller after it was scrolled into place. The
  // chat listens for "load" (as with photos) to stay pinned to the bottom.
  useLayoutEffect(() => {
    if (!card || !isLateRef.current) return;
    isLateRef.current = false;
    cardRef.current?.dispatchEvent(new Event("load"));
    if (canMove()) cardRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], 250);
  }, [card]);

  if (!card) return null;

  const small = card.picture === "small";
  return (
    <a
      ref={cardRef}
      data-link-preview={card.picture}
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      // Close to the bubble's edge, past the gap that only the words have.
      className={`link-preview -mx-3 w-[min(340px,calc(80vw-34px))] min-w-[calc(100%+24px)] max-w-[calc(100%+24px)] overflow-hidden rounded-[20px] bg-shade/[0.06] text-slate-700 no-underline transition hover:bg-shade/10 ${small ? "flex min-h-[88px] items-stretch" : "block"} ${below ? "mt-3" : belowLabel ? "-mt-[18px] mb-3 max-md:mb-2 max-md:mt-[3px]" : "-mt-[46px] mb-3 max-md:-mt-[21px] max-md:mb-2"}`}
    >
      {card.picture === "none" ? null : (
        <img src={card.image} alt="" referrerPolicy="no-referrer" draggable={false} className={`block bg-shade/5 object-cover ${small ? "w-[88px] shrink-0" : "aspect-[1.91] w-full"}`} />
      )}
      <span className={`block min-w-0 flex-1 px-3 py-2.5 ${small ? "self-center" : ""}`}>
        <span className="line-clamp-2 break-words text-[15px] font-bold leading-[19px] text-slate-800">{card.title}</span>
        {card.description ? <span className={`mt-0.5 break-words text-[13px] leading-[17px] text-slate-600 ${small ? "line-clamp-1" : "line-clamp-2"}`}>{card.description}</span> : null}
        <span className="mt-1 flex items-center gap-1 text-[12px] leading-4 text-slate-500">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true" className="shrink-0"><path d="M10 14a4.500 4.500 0 0 0 6.400 0l3-3A4.500 4.500 0 0 0 13 4.600l-1 1M14 10a4.500 4.500 0 0 0-6.400 0l-3 3a4.500 4.500 0 0 0 6.400 6.400l1-1" /></svg>
          <span className="truncate">{websiteOf(url) || card.site}</span>
        </span>
      </span>
    </a>
  );
}
