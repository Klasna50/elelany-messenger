// The app's own chat backgrounds. Each is a see-through drawing in one ink, laid over a plain color,
// so the same drawing fits every theme, light or dark.

/** Line drawings in a box of 40 × 40. */
const DOODLES = {
  chat: [
    "M6 7h28a4 4 0 0 1 4 4v15a4 4 0 0 1-4 4H18l-8 7v-7H6a4 4 0 0 1-4-4V11a4 4 0 0 1 4-4zM12 18.5h.01M20 18.500h.01M28 18.500h.01",
    "M7 15h21v13a7 7 0 0 1-7 7h-7a7 7 0 0 1-7-7zM28 18h2.500a5 5 0 0 1 0 10H28M14 10c-2.500-2.500 2.500-3.500 0-7M21 10c-2.500-2.500 2.500-3.500 0-7",
    "M6 12h6l3-4h10l3 4h6a3 3 0 0 1 3 3v16a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V15a3 3 0 0 1 3-3zM20 16a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM31.500 17h.01",
    "M4 19 36 5l-9 30-9-11zM36 5 18 24v11l5.200-4.700",
    "M20 35C8 27 3 21 3 14a8.500 8.500 0 0 1 17-1.500A8.500 8.500 0 0 1 37 14c0 7-5 13-17 21z",
    "M14 31V8l20-4v23M14 14l20-4M14 31a5 4 0 1 1-10 0 5 4 0 0 1 10 0zM34 27a5 4 0 1 1-10 0 5 4 0 0 1 10 0z",
    "M3 21a17 17 0 0 1 34 0c-3-3-6-3-8.500 0-3-3-6-3-8.500 0-3-3-6-3-8.500 0-3-3-6-3-8.500 0zM20 21v12a4 4 0 0 1-8 0M20 4V2",
    "M20 2.500c6.500 0 11 5 11 11.500 0 7-6 12.500-11 12.500S9 21 9 14C9 7.500 13.500 2.500 20 2.500zM17.700 30l2.300-3.500 2.300 3.500zM20 30c-5 3 5 5 0 8.500M14 13c.3-2.500 1.700-4.300 4-5",
    "M5 16h30v7H5zM8 23h24v13H8zM20 16v20M20 16c-9 0-11-4-9-7s7-1 9 7zM20 16c9 0 11-4 9-7s-7-1-9 7z",
    "M3 27a8 8 0 1 0 16 0 8 8 0 1 0-16 0M21 27a8 8 0 1 0 16 0 8 8 0 1 0-16 0M11 27l5-13h11l2 13M16 14l5 13 7-10M13 14h5M27 14l-1-5h5",
  ],
  koalas: [
    "M9.500 9a6.300 6.300 0 1 0-4 11M30.500 9a6.300 6.300 0 1 1 4 11M20 6c9.500 0 15 6 15 14.500S29 35 20 35 5 29 5 20.500 10.500 6 20 6zM20 17.500c2.600 0 3.700 2.200 3.700 5.200 0 2.800-1.500 4.300-3.700 4.300s-3.700-1.500-3.700-4.300c0-3 1.100-5.200 3.700-5.200zM12.500 18.500h.01M27.500 18.500h.01M17 30.500q3 2 6 0",
    "M7 37C12 25 21 13 35 4M13 26C4 25 2 19 2 14c7 1 11 5 11 12zM20 16.500C12 14 11 8 12 3c7 2 9.500 7 8 13.500zM17 21c4-7 11-7 17-5-3 6-10 9-17 5zM11 30c5-4 11-3 15 1-5 4-11 4-15-1z",
    "M9 35c-4-9-3-18 1-23M10 12c-3-4-1-8 3-8 3 0 4 1 5 3h5c1-2 2-3 5-3 4 0 6 4 3 8M10 12c0-3 3-6 10.500-6S31 9 31 12c0 6-4 9-10.500 9S10 18 10 12zM20.500 11.500c1.600 0 2.200 1.200 2.200 2.900s-.9 2.400-2.200 2.400-2.200-.7-2.200-2.400.6-2.900 2.200-2.900zM15.500 12h.01M25.500 12h.01M12 20c-3 6-3 11 0 15h17c3-4 3-9 0-15M15 35c-3-5 3-8 5-4M26 35c3-5-3-8-5.500-4",
    "M20 37C6 30 5 15 20 3c15 12 14 27 0 34zM20 10v32M20 19l-6-4M20 19l6-4M20 26l-7-4M20 26l7-4",
    "M20 19c6 0 11 6 10 11s-6 4-10 4-9 1-10-4 4-11 10-11zM9 21c-3 0-5-3-4-6s5-3 6 0 1 6-2 6zM31 21c3 0 5-3 4-6s-5-3-6 0-1 6 2 6zM15 13c-3 0-4-3-3-6s5-3 5.500 0 .5 6-2.500 6zM25 13c3 0 4-3 3-6s-5-3-5.500 0-.5 6 2.500 6z",
    "M31 25A14 14 0 1 1 17 6a11 11 0 0 0 14 19zM27 5h7l-7 8h7M34 15h4l-4 5h4",
    "M2 28c10-5 24 3 36-4M9 26c0-6-4-8-7-9-1 5 2 9 7 9zM18 26c-2-6 1-10 5-12 3 5 1 10-5 12zM28 26.500c0 5 3 8 7 9 1-5-2-9-7-9z",
    "M20 35C8 27 3 21 3 14a8.500 8.500 0 0 1 17-1.500A8.500 8.500 0 0 1 37 14c0 7-5 13-17 21z",
  ],
  flowers: [
    "M20 15.500a4.500 4.500 0 1 0 0 9 4.500 4.500 0 0 0 0-9zM17 16.500C12 10 15 3 20 3s8 7 3 13.500M24 18c4-6 11-5 13 0s-4 9-12.500 5M22.500 23.700c6 4 6 11 1 13s-9-4-6-13M16 23.300c-7 4-13 1-14-4s6-8 13.800-1.800",
    "M10 5c4 1 6 4 6 4 1-3 4-6 4-6s3 3 4 6c0 0 2-3 6-4 2 10-1 18-10 18S8 15 10 5zM20 23v15M20 36c-7 0-11-5-11-10 6 0 10 4 11 10zM20 32c1-6 5-9 10-9 0 5-4 9-10 9z",
    "M20 20c-4-9-12-14-16-11s-1 12 6 13c-5 2-5 9 0 10s9-4 10-12c1 8 5 13 10 12s5-8 0-10c7-1 10-10 6-13s-12 2-16 11zM20 20v9M20 20c-1-5-3-7-5-8M20 20c1-5 3-7 5-8",
    "M20 38C19 27 20 15 27 3M20 30c-7 1-11-3-12-8 6-1 11 2 12 8zM20.500 22c-6-1-8-5-8-10 6 1 9 4 8 10zM20.500 25c1-6 5-8 11-8 0 5-4 9-11 8zM22.500 15c2-4 6-6 11-5-1 5-5 7-11 5z",
    "M20 12.500a3.200 3.200 0 1 0 0 6.400 3.200 3.200 0 0 0 0-6.400zM20 12.500c-4-4-3-9.500 0-9.500s4 5.500 0 9.500zM23 14.500c1-5.500 6-8 8-5.500s-1.500 6.500-8 5.500zM22.500 18c5.500 0 9 4 7 6.500s-6.500 0-7-6.500zM17.500 18c-5.500 0-9 4-7 6.500s6.500 0 7-6.500zM17 14.500c-1-5.500-6-8-8-5.500s1.500 6.500 8 5.500zM20 19c-1 7-1 13 1 19M21 33c3-4 7-5 11-4-2 4-6 6-11 4z",
    "M12 22a9 7.500 0 1 0 18 0 9 7.500 0 1 0-18 0M18 15v14M24 15v14M30 22l5 0M15 15.500C9 13 8 6 12 4s8 5 6 10.700M22 14.500c-1-6 4-11 8-9s2 8-4 11M12 19c-2-1-4-1-6 0M12 24c-2 0-4 1-5 3",
    "M20 18c-3-1-4-5-1-7s8 0 8 5-5 8-10 7-7-7-4-12 10-7 15-3 5 13 0 17-13 5-18 0-4-10-2-13M12 29c-2 4-6 6-10 5 0-5 4-7 8-7M28 29c2 4 6 6 10 5 0-5-4-7-8-7",
  ],
  sea: [
    "M4 20C10 9 22 8 30 20 22 32 10 31 4 20zM30 20l7-7c1 4 1 10 0 14zM11 18h.01M17 13c3 4 3 10 0 14M22 18c1 1 1 3 0 4M26 17.500c1 1.500 1 3.500 0 5",
    "M20 34C9 34 3 25 4 17 9 7 31 7 36 17c1 8-5 17-16 17zM20 34V9.500M20 34 11.500 11M20 34l8.500-23M20 34 5 19M20 34l15-15M15 34l-2 4h14l-2-4",
    "M20 3l5 11 12 1-9 8 3 12-11-6-11 6 3-12-9-8 12-1zM20 14h.01M16 20h.01M24 20h.01M20 23h.01",
    "M19 4v24M19 5c8 5 13 12 14 20H19M15 10c-5 4-8 9-9 15h9M3 28h34c-2 5-5 8-9 8H12c-4 0-7-3-9-8z",
    "M20 12v25M20 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 18h16M5 25c0 7 7 12 15 12s15-5 15-12M2 28l3-4 4 3M38 28l-3-4-4 3",
    "M3 24c0-9 7-14 15-14 9 0 13 6 13 11 3 0 5-2 5-5-3 0-5-2-5-5 3-1 5 0 6 2 1-2 2-3 3-3M31 21c0 8-6 12-14 12C9 33 3 30 3 24c6 3 11 2 14-2M10 19h.01M17 7c0-3-2-4-4-4M17 7c0-3 2-4 4-4",
    "M2 15c5-7 10-7 12-2s7 5 12-2 10-6 12-2M2 26c5-7 10-7 12-2s7 5 12-2 10-6 12-2M2 36c5-7 10-7 12-2s7 5 12-2 10-6 12-2",
    "M20 16c7 0 11 4 11 9s-5 8-11 8-11-3-11-8 4-9 11-9zM16 16l-1-5M24 16l1-5M15 9h.01M25 9h.01M10 20c-5-1-7-5-6-10 4 1 5 4 3 7M30 20c5-1 7-5 6-10-4 1-5 4-3 7M10 29l-5 4M13 32l-3 5M30 29l5 4M27 32l3 5M17 26q3 2 6 0",
  ],
  space: [
    "M20 2c7 6 9 15 6 25H14C11 17 13 8 20 2zM20 11a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7zM13 19l-6 7v6l7-5M27 19l6 7v6l-7-5M17 27c0 5 1 7 3 11 2-4 3-6 3-11",
    "M20 9a11 11 0 1 0 0 22 11 11 0 0 0 0-22zM10 25C4 29 1 32 2 34c2 3 13-1 22-8S39 9 37 6c-1-2-5-1-9 1M14 14c2-1 4-1 5 0M22 18c2-1 4 0 5 0",
    "M20 3c1.500 11 6 15.500 17 17-11 1.500-15.500 6-17 17-1.500-11-6-15.500-17-17 11-1.500 15.500-6 17-17z",
    "M29 28A14.500 14.500 0 1 1 17 4a12.500 12.500 0 0 0 12 24zM33 7v6M30 10h6M35 18h.01",
    "M28 21a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM22 24 4 4M25.500 21.500 14 5M20.500 28 5 15M27 27h.01M31 31h.01",
    "M12 19c0-9 16-9 16 0M4 22c0-3 7-5 16-5s16 2 16 5-7 6-16 6-16-3-16-6zM12 23h.01M20 24.500h.01M28 23h.01M13 28l-5 9M27 28l5 9M20 9V4",
    "M20 5a15 15 0 1 0 0 30 15 15 0 0 0 0-30zM13 12a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM26 20a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM15 26a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM25 11h.01",
    "M15 15h10v10H15zM15 20H2v-7h9v7M25 20h13v-7h-9v7M20 15v-5M16 7c2 4 6 4 8 0M20 25v5M17 33l3-3 3 3",
  ],
  sweets: [
    "M11 18 20 38l9-20M8 18h24M13 22.500h14M10 18C6 11 12 7 14 8c1-7 11-7 12 0 3-1 8 3 4 10M16 27l7-4.500M20 32l5-7",
    "M9 21l4 15h14l4-15M6 21h28M8 21c-4-5 0-10 5-9 1-6 13-6 14 0 5-1 9 4 5 9M20 7.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5M16 25l1 8M24 25l-1 8",
    "M20 4a16 16 0 1 0 0 32 16 16 0 0 0 0-32zM20 15a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 11l2 2M27 9l-1 3M31 18l-3 1M28 28l-2-2M17 31l1-3M9 22l3-1",
    "M20 12a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM13 16 3 10c-1 4 0 6 2 8-3 3-3 6-1 10l9-4M27 24l10 6c1-4 0-6-2-8 3-3 3-6 1-10l-9 4M16 13c3 3 3 11 0 14M23 12.500c3 4 3 11 0 15",
    "M20 37C10 33 5 24 7 16c2-6 9-6 13-3 4-3 11-3 13 3 2 8-3 17-13 21zM20 13c-4 0-7-2-9-5 4-1 7 0 9 3 2-3 5-4 9-3-2 3-5 5-9 5zM20 11V4M14 20h.01M20 22h.01M26 20h.01M17 27h.01M23 27h.01M20 32h.01",
    "M11 24a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM28 21a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM12 24c1-9 6-15 14-19M27 21c-2-6-2-11-1-16M26 5c5-3 10-1 12 3-5 2-9 1-12-3z",
    "M20 2a11 11 0 1 0 0 22 11 11 0 0 0 0-22zM20 24v15M20 13c0-2 3-2 3 1s-6 3-6-1 9-6 10 0-10 9-13 2 3-11 8-9",
    "M20 4a16 16 0 1 0 16 17c-4 1-6-1-6-4-4 1-7-2-6-6-3 0-4-4-4-7zM13 15h.01M12 24h.01M20 20h.01M20 29h.01M27 25h.01M32 6h.01M35 12h.01",
  ],
};

export type Doodle = keyof typeof DOODLES;

const SMALL = [
  "M0-4v8M-4 0h8",
  "M0-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  "M0 5c-4-3-6-5-6-7.500A2.900 2.900 0 0 1 0-3a2.900 2.900 0 0 1 6 .5C6 0 4 2 0 5z",
  "M0 0h.01",
  "M-5 1c2-4 4-4 5-1s3 3 5-1",
];

const TILE = 420;
const COLUMNS = 6;
const ROWS = 4;

/** Always the same "chance", so that a background never changes its look. */
function chances(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

/** Drawings strewn over a square that can be repeated without a seam. */
function doodleTile(kind: Doodle, ink: string): string {
  const drawings = DOODLES[kind];
  const chance = chances(7);
  let marks = "";
  const put = (path: string, x: number, y: number, more: string, middle: number) => {
    // What reaches over an edge comes in again at the other side.
    for (const dx of [0, -TILE]) {
      for (const dy of [0, -TILE]) {
        const [left, top] = [x + dx, y + dy];
        if (left < -40 || top < -40 || left > TILE + 40 || top > TILE + 40) continue;
        marks += `<path d="${path}" transform="translate(${left.toFixed(1)} ${top.toFixed(1)}) ${more} translate(${-middle} ${-middle})"/>`;
      }
    }
  };

  // Every other column stands half a step lower, or the drawings would look like lines of writing.
  const [across, down] = [TILE / COLUMNS, TILE / ROWS];
  for (let row = 0; row < ROWS; row += 1) {
    for (let column = 0; column < COLUMNS; column += 1) {
      const x = across * (column + 0.5);
      const y = down * (row + (column % 2 ? 0.75 : 0.25));
      const turn = Math.round(chance() * 44 - 22);
      const size = 1 + chance() * 0.3;
      put(drawings[(row * COLUMNS + column) % drawings.length], x + chance() * 12 - 6, y + chance() * 14 - 7, `rotate(${turn}) scale(${size.toFixed(2)})`, 20);
      put(SMALL[(row * 3 + column) % SMALL.length], x + chance() * 16 - 8, y + down / 2 + chance() * 8 - 4, `rotate(${turn * 2})`, 0);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}" fill="none" stroke="${ink}" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${marks}</svg>`;
}

const CONFETTI = ["#f59e0b", "#ec4899", "#0ea5e9", "#10b981", "#8b5cf6", "#f43f5e"];

function confettiTile(dark: boolean): string {
  const chance = chances(21);
  let marks = "";
  for (let row = 0; row < 6; row += 1) {
    for (let column = 0; column < 6; column += 1) {
      const x = 35 + column * 70 + (row % 2 ? 35 : 0) + chance() * 24 - 12;
      const y = 35 + row * 70 + chance() * 24 - 12;
      const corners = Array.from({ length: 5 }, (_, corner) => {
        const angle = ((corner + chance() * 0.7) / 5) * Math.PI * 2;
        const far = 7 + chance() * 13;
        return `${(x + Math.cos(angle) * far).toFixed(1)},${(y + Math.sin(angle) * far).toFixed(1)}`;
      });
      const color = CONFETTI[Math.floor(chance() * CONFETTI.length)];
      const chip = `<polygon points="${corners.join(" ")}" fill="${color}" stroke="${color}" stroke-width="4" stroke-linejoin="round"`;
      marks += `${chip}/>${x > TILE - 30 ? `${chip} transform="translate(${-TILE})"/>` : ""}`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${TILE}" height="${TILE}"><g opacity="${dark ? 0.26 : 0.24}">${marks}</g></svg>`;
}

/** Fills whatever room there is; its lower middle is always in sight. */
const scene = (content: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900" preserveAspectRatio="xMidYMax slice">${content}</svg>`;

const hills = (ink: string) =>
  scene(
    `<g fill="${ink}"><path d="M0 330C180 230 330 250 520 330S900 440 1200 290V900H0z"/><path d="M0 470C220 560 380 400 600 450S980 560 1200 430V900H0z"/>` +
      `<path d="M0 620C160 540 360 560 540 630S960 700 1200 570V900H0z"/><path d="M0 760C260 840 420 690 640 740S1000 830 1200 720V900H0z"/></g>`
  );

const mountains = (ink: string, dark: boolean) =>
  scene(
    `<circle cx="690" cy="300" r="74" fill="${dark ? "rgb(255 236 200/.2)" : "rgb(255 255 255/.75)"}"/>` +
      `<g fill="${ink}"><path d="M0 560 170 400l90 80 190-230 150 190 90-80 210 190 130-110 170 140V900H0z"/><path d="M0 680l150-110 160 120 170-190 210 220 170-130 140 110 200-140V900H0z"/>` +
      `<path d="M0 780c120-60 200-20 330-50s260-60 420 10 280 30 450-30V900H0z"/></g>` +
      `<g fill="none" stroke="${ink}" stroke-width="5" stroke-linecap="round"><path d="M440 190q14-14 24 0 10-14 24 0M520 150q11-11 19 0 8-11 19 0M560 215q11-11 19 0 8-11 19 0"/></g>`
  );

function aurora(dark: boolean): string {
  const lights = [["#34d399", 420, 260, 420], ["#38bdf8", 800, 200, 420], ["#a78bfa", 620, 560, 460], ["#fb7185", 380, 800, 380], ["#fbbf24", 860, 800, 380]] as const;
  const strength = dark ? 0.26 : 0.34;
  return scene(
    `<defs>${lights.map(([color], index) => `<radialGradient id="l${index}"><stop stop-color="${color}" stop-opacity="${strength}"/><stop offset=".5" stop-color="${color}" stop-opacity="${strength * 0.45}"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></radialGradient>`).join("")}</defs>` +
      lights.map(([, x, y, radius], index) => `<circle cx="${x}" cy="${y}" r="${radius}" fill="url(#l${index})"/>`).join("")
  );
}

export type Drawing = Doodle | "confetti" | "hills" | "mountains" | "aurora";

const made = new Map<string, { image: string; tile: number | null }>();

/** The drawing as a CSS image. With `tile` it is repeated at that size, without it it fills the room. */
export function drawingImage(drawing: Drawing, dark: boolean): { image: string; tile: number | null } {
  const key = `${drawing} ${dark}`;
  const known = made.get(key);
  if (known) return known;

  const soft = dark ? "rgb(255 255 255/.045)" : "rgb(30 25 45/.05)";
  const svg =
    drawing === "confetti" ? confettiTile(dark)
    : drawing === "hills" ? hills(soft)
    : drawing === "mountains" ? mountains(soft, dark)
    : drawing === "aurora" ? aurora(dark)
    : doodleTile(drawing, dark ? "rgb(255 255 255/.1)" : "rgb(40 30 50/.13)");
  const result = { image: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, tile: drawing in DOODLES || drawing === "confetti" ? TILE : null };
  made.set(key, result);
  return result;
}
