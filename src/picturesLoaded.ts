/** Waits until the pictures in these messages know their size, but not for long. */
export async function picturesLoaded(messages: string[], longest = 1500) {
  // Emojis have a fixed size.
  const pictures = new DOMParser().parseFromString(messages.join(""), "text/html").querySelectorAll<HTMLImageElement>("img[src]:not([data-twemoji])");
  const loading = [...new Set([...pictures].map((picture) => picture.src))].map(
    (src) =>
      new Promise((done) => {
        const picture = new Image();
        picture.onload = picture.onerror = done;
        picture.src = src;
      }),
  );
  if (loading.length) await Promise.race([Promise.all(loading), new Promise((done) => window.setTimeout(done, longest))]);
}
