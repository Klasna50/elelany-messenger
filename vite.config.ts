import { writeFileSync } from "node:fs";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

// Second line of defence behind sanitizeMessageHtml: even if a message slipped
// markup through, the browser refuses to run any script that is not one of the
// app's own files. Build only, because the dev server needs inline scripts.
const contentSecurityPolicy: Plugin = {
  name: "elelany-content-security-policy",
  apply: "build",
  transformIndexHtml: () => [
    {
      tag: "meta",
      attrs: {
        "http-equiv": "Content-Security-Policy",
        content: "script-src 'self'; object-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'",
      },
      injectTo: "head-prepend",
    },
  ],
};

// The functions run on Netlify, which does not know the build's VITE_* values,
// so they are handed over in small generated files.
let functionConfig = "";
const functionsConfig: Plugin = {
  name: "elelany-functions-config",
  apply: "build",
  configResolved: ({ mode, root }) => {
    const env = loadEnv(mode, root);
    functionConfig =
      `export const SUPABASE_URL = ${JSON.stringify(env.VITE_SUPABASE_URL || "")};\n` +
      `export const SUPABASE_ANON_KEY = ${JSON.stringify(env.VITE_SUPABASE_ANON_KEY || "")};\n`;
  },
  closeBundle: () => {
    for (const name of ["link-preview", "push"]) writeFileSync(`netlify/functions/${name}/generated-config.mjs`, functionConfig);
  },
};

export default defineConfig({
  plugins: [
    contentSecurityPolicy,
    functionsConfig,
    react(),
    VitePWA({
      // Ship new versions instantly, matching the website's update behaviour:
      // the service worker updates itself and takes over on the next open.
      registerType: "autoUpdate",
      // We register the SW ourselves in main.tsx so we can skip it under
      // file:// (the Electron desktop build, where service workers don't apply).
      injectRegister: null,
      includeAssets: ["apple-touch-icon.png", "favicon-32.png"],
      manifest: {
        name: "Elelany Messenger",
        short_name: "Elelany",
        description: "Private and group chats, calls, and more.",
        theme_color: "#fb923c",
        background_color: "#fff7ed",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        scope: "/",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
          // Same art flagged maskable: the "E" is centred, so it survives the
          // circle/squircle crop Android applies.
          { src: "pwa-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,woff2,png,svg,ico}"],
        // The stickers are several MB, and the animated settings koala is
        // only needed on hover; don't precache them on install. They load on
        // demand and are then cached at runtime (rules below). The PDF viewer is
        // 2 MB and loads when the first PDF is opened.
        globIgnores: ["**/flower-*.png", "**/sticker-*.png", "**/PdfPages-*.js", "**/pdf.worker*", "**/koala-animated-*.png"],
        navigateFallback: "/index.html",
        cleanupOutdatedCaches: true,
        // The precache is the app shell only. Never let the SW serve cached
        // Supabase responses — auth, realtime and messages must hit the
        // network every time, or the chat would show stale data offline.
        navigateFallbackDenylist: [/^\/rest\//, /^\/auth\//, /^\/realtime\//, /^\/storage\//],
        runtimeCaching: [
          {
            // Sticker images: cache the first time they're shown, then serve
            // from cache (offline-friendly without bloating the install).
            urlPattern: /\/assets\/(flower|sticker)-[^/]+\.(png|webp)$/,
            handler: "CacheFirst",
            options: {
              cacheName: "elelany-stickers",
              expiration: { maxEntries: 120, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
          {
            // Animated settings koala: fetched the first time it's hovered,
            // then served from cache.
            urlPattern: /\/assets\/koala-animated-[^/]+\.png$/,
            handler: "CacheFirst",
            options: {
              cacheName: "elelany-ui",
              expiration: { maxEntries: 5, maxAgeSeconds: 60 * 60 * 24 * 90 },
            },
          },
        ],
      },
      // The dev server doesn't need the SW; enable only when debugging it.
      devOptions: { enabled: false },
    }),
  ],
  // Relative asset paths so the same build works both on Netlify (served at "/")
  // and inside Electron (loaded over the file:// protocol).
  base: "./",
  worker: { format: "es" },
  server: {
    port: 5173,
    host: true,
  },
});
