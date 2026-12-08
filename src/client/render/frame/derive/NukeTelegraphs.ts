import type { NukeTelegraphData, UnitState } from "../../types";
import { NUKE_MAGNITUDES, UT_EM_FIELD } from "../../types";

// Must match RelationMatrix.ts
const RELATION_FRIENDLY = 1;

export const TELEGRAPH_SELF = 0;
export const TELEGRAPH_FRIENDLY = 1;
export const TELEGRAPH_ENEMY = 2;
/** Frente Orbital: a railgun electromagnetic zone (drawn in cyan). */
export const TELEGRAPH_EM_ZONE = 3;
/** Must match Config.unitInfo(EMField).maxHealth. */
const EM_FIELD_MAX_HEALTH = 1000;

/**
 * Classify a nuke owner relative to the local player:
 * 0 = own nuke, 1 = ally/teammate, 2 = everyone else.
 * No local player (replay / spectator) → everything is 2 (enemy color).
 */
function classifyOwner(
  ownerID: number,
  localPlayerID: number,
  relationMatrix: Uint8Array | undefined,
  relationSize: number,
): number {
  if (localPlayerID <= 0) return TELEGRAPH_ENEMY;
  if (ownerID === localPlayerID) return TELEGRAPH_SELF;
  if (
    relationMatrix &&
    ownerID > 0 &&
    ownerID < relationSize &&
    localPlayerID < relationSize &&
    relationMatrix[localPlayerID * relationSize + ownerID] === RELATION_FRIENDLY
  ) {
    return TELEGRAPH_FRIENDLY;
  }
  return TELEGRAPH_ENEMY;
}

/**
 * Extract nuke telegraph circles for active nukes with targets.
 *
 * Each telegraph carries a `relation` (self / friendly / enemy) so the
 * renderer can color it by who launched the nuke. Pass the local player's
 * smallID plus the relation matrix from RelationMatrix.ts; omit them in
 * replay / spectator mode to color everything as enemy.
 */
export function extractNukeTelegraphs(
  units: ReadonlyMap<number, UnitState>,
  mapW: number,
  localPlayerID = 0,
  relationMatrix?: Uint8Array,
  relationSize = 0,
  motionPlans?: ReadonlyMap<number, { startTick: number }>,
  currentTick = 0,
): NukeTelegraphData[] {
  const telegraphs: NukeTelegraphData[] = [];
  for (const u of units.values()) {
    if (u.targetTile === null || !u.isActive || u.waitTicks > 0) continue;

    const plan = motionPlans?.get(u.id);
    if (plan && plan.startTick > currentTick) continue;

    let mag = NUKE_MAGNITUDES[u.unitType];
    if (!mag) continue;
    // Frente Orbital: an EM zone shrinks; its health is the fraction left.
    if (u.unitType === UT_EM_FIELD && u.health !== null) {
      const f = Math.max(0, Math.min(1, u.health / EM_FIELD_MAX_HEALTH));
      mag = { inner: mag.inner * f, outer: mag.outer * f };
    }
    telegraphs.push({
      x: u.targetTile % mapW,
      y: (u.targetTile - (u.targetTile % mapW)) / mapW,
      innerRadius: mag.inner,
      outerRadius: mag.outer,
      relation:
        u.unitType === UT_EM_FIELD
          ? TELEGRAPH_EM_ZONE
          : classifyOwner(
              u.ownerID,
              localPlayerID,
              relationMatrix,
              relationSize,
            ),
    });
  }
  return telegraphs;
}
