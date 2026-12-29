import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { loadLinkPreview, type LinkPreviewData } from "./linkPreview";
import { canMove, whenLanded } from "./messageMotion";

/** What has been loaded is there in the first picture of a chat, instead of pushing it up a moment later. */
const known = new Map<string, LinkPreviewData | null>();

const load = async (url: string) => {
  const preview = await loadLinkPreview(url);
  if (preview) known.set(url, preview);
  return preview;
};

/** Waits for the previews of these addresses, but not for long. */
export const linkPreviewsLoaded = (urls: string[], longest: number) =>
  Promise.race([Promise.all(urls.map(load)), new Promise((done) => window.setTimeout(done, longest))]);

export function LinkPreviewCard({ url }: { url: string }) {
  const [preview, setPreview] = useState(() => known.get(url) || null);
  const [imageFailed, setImageFailed] = useState(false);
  const isLateRef = useRef(false);
  const cardRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    let current = true;
    setPreview(known.get(url) || null);
    setImageFailed(false);
    if (!known.has(url)) {
      load(url).then(async (result) => {
        await whenLanded();
        if (!current || !result) return;
        isLateRef.current = true;
        setPreview(result);
      });
    }
    return () => {
      current = false;
    };
  }, [url]);

  // The card makes the message taller after it was scrolled into place. The
  // chat listens for "load" (as with photos) to stay pinned to the bottom.
  useLayoutEffect(() => {
    if (!preview || !isLateRef.current) return;
    isLateRef.current = false;
    cardRef.current?.dispatchEvent(new Event("load"));
    if (canMove()) cardRef.current?.animate([{ opacity: 0 }, { opacity: 1 }], 250);
  }, [preview]);

  if (!preview) return null;

  return (
    <a
      ref={cardRef}
      data-link-preview="true"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 block w-[min(320px,calc(80vw-64px))] overflow-hidden rounded-2xl border border-slate-200 bg-white text-slate-700 no-underline transition hover:border-slate-300"
    >
      {preview.image && !imageFailed ? (
        <img
          src={preview.image}
          alt=""
          referrerPolicy="no-referrer"
          draggable={false}
          className="block h-[168px] w-full bg-slate-100 object-cover"
          onError={() => setImageFailed(true)}
        />
      ) : null}
      <span className="block px-3.5 py-3">
        <span className="block truncate text-[12px] leading-4 text-slate-500">{preview.site}</span>
        <span className="mt-0.5 line-clamp-2 break-words text-[15px] font-bold leading-5">{preview.title}</span>
        {preview.description ? (
          <span className="mt-1 line-clamp-2 break-words text-[13px] leading-[18px] text-slate-500">{preview.description}</span>
        ) : null}
      </span>
    </a>
  );
}
