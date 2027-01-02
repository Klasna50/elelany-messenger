import DOMPurify from "dompurify";

// Message HTML is written by whoever sent it, and a sender can bypass this app
// entirely, so every message is cleaned here before it touches the page.
// This must be the LAST step: rewriting the HTML string afterwards could undo it.

const ALLOWED_TAGS = [
  "b", "strong", "i", "em", "u", "s", "strike", "del", "br", "div", "p", "span", "font",
  "ul", "ol", "li", "blockquote", "h1", "h2", "h3", "h4", "h5", "h6", "img", "a",
];

const ALLOWED_ATTR = [
  "style", "class", "src", "alt", "width", "height", "draggable", "href", "target", "rel", "download",
  "data-twemoji", "data-fallback-src", "data-animated-emoji", "data-sticker", "data-plain-emoji",
  "data-attachment", "data-attachment-image", "data-attachment-icon", "data-file-name",
  "data-video-poster", "data-video-size", "data-video-seconds", "data-video-label",
  "data-voice-seconds", "data-voice-wave",
  "data-message-context", "data-source-message-id", "data-forwarded-message",
];

// The app's own utility classes (fixed, inset-0, z-50…) would let a message
// cover the whole window, so only the emoji classes are kept.
const ALLOWED_CLASSES = new Set(["twemoji-inline", "twemoji-message", "twemoji-composer"]);

const ALLOWED_STYLE_PROPS =
  /^(color|background|background-color|font-weight|font-style|font-size|line-height|text-align|text-decoration(-(line|style|color|thickness))?|display|flex-direction|flex-shrink|align-items|justify-content|gap|row-gap|column-gap|(min-|max-)?(width|height)|object-fit|vertical-align|(margin|padding)(-(top|right|bottom|left))?|border(-(top|right|bottom|left))?(-(width|style|color))?|border(-(top|bottom)-(left|right))?-radius|box-shadow)$/;

// Large enough for every size the app itself writes (340px at most), too small
// for one message to cover the rest of the window.
const MAX_PX = 400;
const MAX_FONT_PX = 100;

function isSafeStyle(prop: string, value: string): boolean {
  if (!ALLOWED_STYLE_PROPS.test(prop)) return false;
  if (/["'\\<>@]|(url|image|image-set|gradient|attr|env|calc|min|max|clamp|expression)\(/i.test(value)) return false;
  if (/var\((?!--accent-)/i.test(value)) return false;
  if (prop === "box-shadow") return value === "none";
  if (prop === "display") return /^(block|inline|inline-block|flex|inline-flex)$/.test(value);
  if (prop === "color" || prop.endsWith("-color")) return true;

  // Sizes: no negatives, no viewport units, nothing oversized.
  const withoutColors = value.replace(/#[0-9a-f]+/gi, "").replace(/(rgba?|hsla?|color-mix|var)\([^;]*\)/gi, "");
  for (const [, sign, amount, unit] of withoutColors.matchAll(/(-?)(\d*\.?\d+)([a-z%]*)/gi)) {
    const size = Number(amount);
    if (sign && size) return false;
    if (prop === "font-weight") continue;
    if (prop.endsWith("radius")) continue;
    if (unit === "px" || unit === "pt") {
      if (size > (prop === "font-size" ? MAX_FONT_PX : MAX_PX)) return false;
      if (prop.startsWith("border") && size > 8) return false;
    } else if (unit === "%") {
      if (size > (prop === "font-size" || prop === "line-height" ? 300 : 100)) return false;
    } else if (unit === "" || unit === "em" || unit === "rem") {
      if (size > 5) return false;
    } else {
      return false;
    }
  }
  return true;
}

function cleanStyle(element: HTMLElement): void {
  // cssText is the browser's own reading of the style, with escapes resolved.
  const kept = element.style.cssText
    .split(";")
    .map((declaration) => {
      const colon = declaration.indexOf(":");
      if (colon < 0) return "";
      const prop = declaration.slice(0, colon).trim().toLowerCase();
      const value = declaration.slice(colon + 1).replace(/!important/gi, "").trim();
      return value && isSafeStyle(prop, value) ? `${prop}: ${value}` : "";
    })
    .filter(Boolean);

  if (kept.length) element.setAttribute("style", kept.join("; "));
  else element.removeAttribute("style");
}

const SAFE_LINK = /^(https?:|mailto:)/i;
const SAFE_IMAGE = /^(https?:|data:image\/(png|apng|jpe?g|gif|webp|bmp|avif);)/i;

let trustedImages: ReadonlySet<string> = new Set();

const purifier = DOMPurify(window);

purifier.addHook("afterSanitizeAttributes", (node) => {
  const element = node as HTMLElement;

  if (element.hasAttribute("style")) cleanStyle(element);

  if (element.hasAttribute("class")) {
    const classes = Array.from(element.classList).filter((name) => ALLOWED_CLASSES.has(name));
    if (classes.length) element.setAttribute("class", classes.join(" "));
    else element.removeAttribute("class");
  }

  for (const name of ["width", "height"]) {
    if (Number.parseFloat(element.getAttribute(name) || "0") > MAX_PX) element.removeAttribute(name);
  }

  const src = element.getAttribute("src");
  if (src !== null && !SAFE_IMAGE.test(src.trim()) && !trustedImages.has(src)) element.removeAttribute("src");

  const href = element.getAttribute("href");
  if (href !== null && !SAFE_LINK.test(href.trim())) element.removeAttribute("href");

  if (element.tagName === "A") {
    // Always a new tab / the system browser, never this window.
    element.setAttribute("target", "_blank");
    element.setAttribute("rel", "noopener noreferrer");
  }
});

/**
 * Returns the message with only the markup the app itself produces.
 * `ownImages` are the app's bundled pictures, whose addresses are relative or
 * file:// ones that would otherwise be refused.
 */
export function sanitizeMessageHtml(html: string, ownImages: ReadonlySet<string> = new Set()): string {
  if (!html) return "";
  trustedImages = ownImages;
  return purifier.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
    // Addresses are checked in the hook above. DOMPurify's own check also tests
    // plain values such as data-sticker, and refuses the app's file:// pictures.
    ALLOWED_URI_REGEXP: /[\s\S]*/,
  });
}
