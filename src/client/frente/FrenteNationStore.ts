import {
  FRENTE_EMBLEMS,
  FRENTE_LAYOUTS,
  FrenteNation,
  FrenteNationSchema,
  generatedFrenteDesign,
} from "@openfront/shared/FrenteNation";
import { z } from "zod";

/**
 * Frente Orbital — the nation this player designed, kept in localStorage so
 * the next game starts from it.
 */
const KEY = "frenteOrbitalNation";

const StoredSchema = z.object({
  name: z.string().min(1).max(20),
  design: FrenteNationSchema,
});
export type StoredFrenteNation = z.infer<typeof StoredSchema>;

export function loadFrenteNation(): StoredFrenteNation | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return null;
    const parsed = StoredSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function saveFrenteNation(nation: StoredFrenteNation): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(nation));
  } catch {
    // Private mode: the nation lasts for this session only.
  }
}

/** A random starting design for a player who has none yet. */
export function randomFrenteDesign(): FrenteNation {
  const i = Math.floor(Math.random() * 100_000);
  const d = generatedFrenteDesign(i);
  return {
    ...d,
    layout: FRENTE_LAYOUTS[1 + (i % (FRENTE_LAYOUTS.length - 1))],
    emblem: FRENTE_EMBLEMS[i % FRENTE_EMBLEMS.length],
  };
}

/**
 * Opens the nation creator and resolves true once the player confirms a
 * nation (false if they close it). With `onlyIfMissing`, a player who
 * already has a nation goes straight through.
 */
export async function ensureFrenteNation(
  opts: { onlyIfMissing?: boolean; warning?: string } = {},
): Promise<boolean> {
  if (opts.onlyIfMissing && loadFrenteNation() !== null) return true;
  return openNationCreator(opts.warning ?? "");
}

/**
 * Runs `go` once the player has confirmed their nation — the creator opens
 * at the start of every game, already filled in with the last one.
 */
export function withFrenteNation(go: () => void): void {
  void openNationCreator("").then((ok) => {
    if (ok) go();
  });
}

async function openNationCreator(warning: string): Promise<boolean> {
  const opts = { warning };
  await import("./FrenteNationModal");
  const modal = document.createElement("frente-nation-modal") as HTMLElement & {
    warning: string;
    result: Promise<boolean>;
  };
  modal.warning = opts.warning ?? "";
  document.body.appendChild(modal);
  try {
    return await modal.result;
  } finally {
    modal.remove();
  }
}
