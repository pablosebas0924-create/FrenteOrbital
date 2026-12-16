import { z } from "zod";

/**
 * Frente Orbital — a player's nation: name, three colours and a flag built
 * from those colours. The design travels with the join message (as a
 * cosmetic), the server checks that nobody else in the lobby uses the same
 * name or flag, and every client draws the territory, units and flag from it.
 * Nations and tribes get a generated design (generatedFrenteDesign).
 */

export const FRENTE_LAYOUTS = [
  "plain",
  "h2",
  "h3",
  "v2",
  "v3",
  "cross",
  "nordic",
  "saltire",
  "diagonal",
  "chevron",
  "quarters",
  "border",
] as const;
export type FrenteLayout = (typeof FRENTE_LAYOUTS)[number];

export const FRENTE_EMBLEMS = [
  "none",
  "circle",
  "star",
  "ring",
  "diamond",
  "moon",
  "triangle",
] as const;
export type FrenteEmblem = (typeof FRENTE_EMBLEMS)[number];

const HexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);

export const FrenteNationSchema = z.object({
  colors: z.tuple([HexColor, HexColor, HexColor]),
  layout: z.enum(FRENTE_LAYOUTS),
  emblem: z.enum(FRENTE_EMBLEMS),
});
export type FrenteNation = z.infer<typeof FrenteNationSchema>;

export const FRENTE_NAME_MAX = 24;

/** Same flag = same layout, emblem and colours (case-insensitive). */
export function frenteDesignKey(d: FrenteNation): string {
  return [d.layout, d.emblem, ...d.colors.map((c) => c.toLowerCase())].join(
    "|",
  );
}

/** Names compare without case, accents or surrounding spaces. */
export function frenteNameKey(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase();
}

function star(cx: number, cy: number, r: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.42;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    pts.push(
      `${(cx + rad * Math.cos(a)).toFixed(2)},${(cy + rad * Math.sin(a)).toFixed(2)}`,
    );
  }
  return `<polygon points="${pts.join(" ")}"/>`;
}

/** The flag as a 60×40 SVG document. */
export function frenteFlagSvg(d: FrenteNation): string {
  const [a, b, c] = d.colors;
  const W = 60;
  const H = 40;
  let body = `<rect width="${W}" height="${H}" fill="${a}"/>`;
  switch (d.layout) {
    case "plain":
      break;
    case "h2":
      body += `<rect y="20" width="60" height="20" fill="${b}"/>`;
      break;
    case "h3":
      body += `<rect y="13.33" width="60" height="13.34" fill="${b}"/><rect y="26.67" width="60" height="13.33" fill="${c}"/>`;
      break;
    case "v2":
      body += `<rect x="30" width="30" height="40" fill="${b}"/>`;
      break;
    case "v3":
      body += `<rect x="20" width="20" height="40" fill="${b}"/><rect x="40" width="20" height="40" fill="${c}"/>`;
      break;
    case "cross":
      body += `<rect x="24" width="12" height="40" fill="${b}"/><rect y="14" width="60" height="12" fill="${b}"/><rect x="27" width="6" height="40" fill="${c}"/><rect y="17" width="60" height="6" fill="${c}"/>`;
      break;
    case "nordic":
      body += `<rect x="16" width="12" height="40" fill="${b}"/><rect y="14" width="60" height="12" fill="${b}"/><rect x="19" width="6" height="40" fill="${c}"/><rect y="17" width="60" height="6" fill="${c}"/>`;
      break;
    case "saltire":
      body += `<path d="M0 0L60 40M60 0L0 40" stroke="${b}" stroke-width="9"/><path d="M0 0L60 40M60 0L0 40" stroke="${c}" stroke-width="3.5"/>`;
      break;
    case "diagonal":
      body += `<polygon points="60,0 60,40 0,40" fill="${b}"/><path d="M0 40L60 0" stroke="${c}" stroke-width="6"/>`;
      break;
    case "chevron":
      body += `<rect y="20" width="60" height="20" fill="${b}"/><polygon points="0,0 26,20 0,40" fill="${c}"/>`;
      break;
    case "quarters":
      body += `<rect x="30" width="30" height="20" fill="${b}"/><rect y="20" width="30" height="20" fill="${b}"/><rect x="30" y="20" width="30" height="20" fill="${c}"/>`;
      break;
    case "border":
      body += `<rect x="5" y="5" width="50" height="30" fill="${b}"/><rect x="5" y="5" width="50" height="30" fill="none" stroke="${c}" stroke-width="2"/>`;
      break;
  }
  // The emblem sits in the canton for crosses, in the middle otherwise.
  const cx = d.layout === "nordic" || d.layout === "cross" ? 12 : 30;
  const cy = d.layout === "nordic" || d.layout === "cross" ? 8 : 20;
  const r = d.layout === "nordic" || d.layout === "cross" ? 5 : 9;
  // Emblem colour: whichever of the three stands out on the middle field.
  const field = d.layout === "plain" ? a : b;
  const ink = field.toLowerCase() === c.toLowerCase() ? a : c;
  switch (d.emblem) {
    case "none":
      break;
    case "circle":
      body += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${ink}"/>`;
      break;
    case "ring":
      body += `<circle cx="${cx}" cy="${cy}" r="${r * 0.8}" fill="none" stroke="${ink}" stroke-width="${r * 0.35}"/>`;
      break;
    case "star":
      body += `<g fill="${ink}">${star(cx, cy, r * 1.15)}</g>`;
      break;
    case "diamond":
      body += `<polygon points="${cx},${cy - r} ${cx + r * 0.8},${cy} ${cx},${cy + r} ${cx - r * 0.8},${cy}" fill="${ink}"/>`;
      break;
    case "moon":
      body += `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${ink}"/><circle cx="${cx + r * 0.45}" cy="${cy - r * 0.15}" r="${r * 0.85}" fill="${field}"/>`;
      break;
    case "triangle":
      body += `<polygon points="${cx},${cy - r} ${cx + r},${cy + r * 0.8} ${cx - r},${cy + r * 0.8}" fill="${ink}"/>`;
      break;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W * 4}" height="${H * 4}">${body}</svg>`;
}

/** The flag as a data: URL, usable anywhere a flag image URL goes. */
export function frenteFlagDataUrl(d: FrenteNation): string {
  return "data:image/svg+xml;utf8," + encodeURIComponent(frenteFlagSvg(d));
}

/**
 * The aliens fly no flag: their emblem is a glossy green alien head with
 * big black eyes, on a clear field, the size of a flag (60×40).
 */
export function alienEmblemSvg(): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 60 40" width="60" height="40">
<defs>
<radialGradient id="h" cx="0.38" cy="0.28" r="0.8">
<stop offset="0" stop-color="#d6ff8a"/><stop offset="0.35" stop-color="#7fdc3a"/>
<stop offset="0.8" stop-color="#2f9418"/><stop offset="1" stop-color="#17520b"/>
</radialGradient>
<radialGradient id="e" cx="0.4" cy="0.35" r="0.75">
<stop offset="0" stop-color="#2c4a22"/><stop offset="0.55" stop-color="#0b140a"/>
<stop offset="1" stop-color="#000"/>
</radialGradient>
</defs>
<path d="M30 1.5C43.5 1.5 47 12.5 43 21.5C39.5 29.5 34 38.5 30 38.5C26 38.5 20.5 29.5 17 21.5C13 12.5 16.5 1.5 30 1.5Z" fill="url(#h)" stroke="#0f3a07" stroke-width="0.9"/>
<ellipse cx="23.2" cy="20.5" rx="6.6" ry="3.5" transform="rotate(32 23.2 20.5)" fill="url(#e)"/>
<ellipse cx="36.8" cy="20.5" rx="6.6" ry="3.5" transform="rotate(-32 36.8 20.5)" fill="url(#e)"/>
<ellipse cx="21.6" cy="18.9" rx="1.6" ry="0.9" transform="rotate(32 21.6 18.9)" fill="#fff" opacity="0.85"/>
<ellipse cx="35.2" cy="18.9" rx="1.6" ry="0.9" transform="rotate(-32 35.2 18.9)" fill="#fff" opacity="0.85"/>
<ellipse cx="25.4" cy="22.6" rx="1.2" ry="0.5" transform="rotate(32 25.4 22.6)" fill="#9cff6a" opacity="0.5"/>
<ellipse cx="39" cy="22.6" rx="1.2" ry="0.5" transform="rotate(-32 39 22.6)" fill="#9cff6a" opacity="0.5"/>
<circle cx="29" cy="29.2" r="0.45" fill="#14400a"/><circle cx="31" cy="29.2" r="0.45" fill="#14400a"/>
<path d="M27.6 32.6Q30 33.8 32.4 32.6" fill="none" stroke="#14400a" stroke-width="0.6" stroke-linecap="round"/>
<ellipse cx="24.5" cy="7.5" rx="6" ry="2.6" transform="rotate(-18 24.5 7.5)" fill="#fff" opacity="0.4"/>
</svg>`;
}

export function alienEmblemDataUrl(): string {
  return "data:image/svg+xml;utf8," + encodeURIComponent(alienEmblemSvg());
}

/** A colour from an index, spread around the hue wheel. */
function hueColor(index: number, sat: number, light: number): string {
  const h = (index * 137.508) % 360;
  const s = sat / 100;
  const l = light / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const f = (n: number) =>
    l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  const hex = (x: number) =>
    Math.round(x * 255)
      .toString(16)
      .padStart(2, "0");
  return `#${hex(f(0))}${hex(f(8))}${hex(f(4))}`;
}

const NEUTRALS = ["#ffffff", "#111111", "#f2c230", "#e8e0cc"];

/**
 * A design for a computer-controlled nation, different for every `index`
 * (and different from every design in `taken`).
 */
export function generatedFrenteDesign(
  index: number,
  taken: ReadonlySet<string> = new Set(),
): FrenteNation {
  for (let i = index; ; i += 997) {
    const layout = FRENTE_LAYOUTS[1 + (i % (FRENTE_LAYOUTS.length - 1))];
    const emblem = FRENTE_EMBLEMS[Math.floor(i / 11) % FRENTE_EMBLEMS.length];
    const design: FrenteNation = {
      colors: [
        hueColor(i, 70, 45),
        NEUTRALS[Math.floor(i / 7) % NEUTRALS.length],
        hueColor(i + 3, 75, 35),
      ],
      layout,
      emblem,
    };
    if (!taken.has(frenteDesignKey(design))) return design;
  }
}
