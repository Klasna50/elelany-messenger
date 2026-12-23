// Reads the title, description and picture a web page offers for link previews.
// The address comes from a chat message, so it may point anywhere: only public
// internet addresses are ever contacted, checked again on every redirect.
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import zlib from "node:zlib";

const MAX_BYTES = 1024 * 1024;
const MAX_REDIRECTS = 4;
const TOTAL_TIMEOUT_MS = 7000;

const blocked = new net.BlockList();
for (const [address, prefix] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16],
  ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16],
  ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 3],
]) blocked.addSubnet(address, prefix, "ipv4");
// Inside 2000::/3, these can wrap a private IPv4 address or are not real hosts.
for (const [address, prefix] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]]) {
  blocked.addSubnet(address, prefix, "ipv6");
}
const globalIpv6 = new net.BlockList();
globalIpv6.addSubnet("2000::", 3, "ipv6");

export function isPublicAddress(address) {
  const family = net.isIP(address);
  if (family === 4) return !blocked.check(address, "ipv4");
  if (family === 6) return globalIpv6.check(address, "ipv6") && !blocked.check(address, "ipv6");
  return false;
}

// Used by the connection itself, so the address checked is the address dialled.
function publicLookup(hostname, options, callback) {
  dns.lookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || addresses.some(({ address }) => !isPublicAddress(address))) {
      return callback(new Error("Address not allowed"));
    }
    if (options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
}

export function parsePublicUrl(value, base) {
  let url;
  try {
    url = new URL(value, base);
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password) return null;
  // Written as a number, a host never goes through the lookup above.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (net.isIP(host) && !isPublicAddress(host)) return null;
  return url;
}

function requestOnce(url, signal, lookup) {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const request = client.get(
      url,
      {
        signal,
        lookup,
        headers: {
          "user-agent": "Mozilla/5.0 (compatible; LinkPreview/1.0)",
          accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5",
          "accept-language": "en",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      resolve
    );
    request.on("error", reject);
  });
}

async function readBody(response) {
  const encoding = String(response.headers["content-encoding"] || "").toLowerCase();
  const decoder =
    encoding === "gzip" ? zlib.createGunzip()
    : encoding === "br" ? zlib.createBrotliDecompress()
    : encoding === "deflate" ? zlib.createInflate()
    : null;
  if (decoder) response.on("error", (error) => decoder.destroy(error));
  const stream = decoder ? response.pipe(decoder) : response;

  const chunks = [];
  let size = 0;
  try {
    for await (const chunk of stream) {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= MAX_BYTES) break;
    }
  } finally {
    response.destroy();
  }
  return Buffer.concat(chunks).subarray(0, MAX_BYTES);
}

async function fetchPublic(startUrl, signal, lookup) {
  let url = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    const response = await requestOnce(url, signal, lookup);
    const { statusCode = 0, headers } = response;
    if (statusCode >= 300 && statusCode < 400 && headers.location) {
      response.destroy();
      url = parsePublicUrl(headers.location, url);
      if (!url) return null;
      continue;
    }
    if (statusCode < 200 || statusCode >= 300) {
      response.destroy();
      return null;
    }
    return { url, response, contentType: String(headers["content-type"] || "").toLowerCase() };
  }
  return null;
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", middot: "·", bull: "•" };

function cleanText(value, max) {
  const text = String(value || "")
    .replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]{2,8}));/gi, (whole, hex, decimal, name) => {
      if (name) return ENTITIES[name.toLowerCase()] ?? whole;
      const code = hex ? parseInt(hex, 16) : Number(decimal);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
  const characters = Array.from(text);
  return characters.length > max ? `${characters.slice(0, max - 1).join("").trim()}…` : text;
}

function decodeHtml(body, contentType) {
  const start = body.subarray(0, 4096).toString("latin1");
  const charset = /charset=["']?([\w-]+)/i.exec(contentType)?.[1] || /<meta[^>]{0,200}charset=["']?([\w-]+)/i.exec(start)?.[1] || "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

// Bounded on purpose: a page built to be slow to read must not tie this up.
function* metaTags(html) {
  const starts = /<meta\s/gi;
  for (let count = 0; count < 300 && starts.exec(html); count += 1) {
    const from = starts.lastIndex;
    const end = Math.min(html.length, from + 5000);
    let quote = "";
    for (let i = from; i < end; i += 1) {
      const character = html[i];
      if (quote) {
        if (character === quote) quote = "";
      } else if (character === '"' || character === "'") {
        quote = character;
      } else if (character === ">") {
        yield html.slice(from, i);
        starts.lastIndex = i;
        break;
      }
    }
  }
}

export function readPageDetails(html, pageUrl) {
  const meta = {};
  for (const tag of metaTags(html)) {
    const attributes = {};
    for (const [, name, double, single, bare] of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attributes[name.toLowerCase()] = double ?? single ?? bare;
    }
    const key = (attributes.property || attributes.name || "").toLowerCase();
    if (key && attributes.content && !(key in meta)) meta[key] = attributes.content;
  }

  const title = cleanText(meta["og:title"] || meta["twitter:title"] || /<title\b[^>]{0,500}>([^<]{1,2000})/i.exec(html)?.[1], 160);
  if (!title) return null;

  const rawImage = cleanText(meta["og:image:secure_url"] || meta["og:image"] || meta["og:image:url"] || meta["twitter:image"] || meta["twitter:image:src"], 2000);
  const image = rawImage ? parsePublicUrl(rawImage, pageUrl) : null;

  return {
    title,
    description: cleanText(meta["og:description"] || meta["twitter:description"] || meta.description, 240),
    site: cleanText(meta["og:site_name"], 60) || pageUrl.hostname.replace(/^www\./, ""),
    // The app is served over https and may not load plain http pictures.
    image: image?.protocol === "https:" ? image.href : "",
  };
}

function isYouTube(url) {
  return /^(www\.|m\.|music\.)?youtube\.com$|^youtu\.be$/.test(url.hostname);
}

/** Returns { title, description, site, image }, or null when the page offers nothing. */
export async function getLinkPreview(address, lookup = publicLookup) {
  const url = parsePublicUrl(address);
  if (!url) return null;
  const signal = AbortSignal.timeout(TOTAL_TIMEOUT_MS);

  // YouTube shows servers a cookie page instead of the video, but it has an
  // official address that returns the video's title and picture.
  if (isYouTube(url)) {
    const page = await fetchPublic(new URL(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url.href)}`), signal, lookup).catch(() => null);
    if (page) {
      const video = JSON.parse((await readBody(page.response)).toString("utf8"));
      const image = parsePublicUrl(video.thumbnail_url || "");
      return { title: cleanText(video.title, 160), description: cleanText(video.author_name, 240), site: "YouTube", image: image?.protocol === "https:" ? image.href : "" };
    }
  }

  const page = await fetchPublic(url, signal, lookup);
  if (!page) return null;
  if (!/^(text\/html|application\/xhtml\+xml)/.test(page.contentType)) {
    page.response.destroy();
    return null;
  }
  return readPageDetails(decodeHtml(await readBody(page.response), page.contentType), page.url);
}
