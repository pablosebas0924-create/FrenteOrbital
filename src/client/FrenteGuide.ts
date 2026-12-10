import { UnitType } from "@openfront/engine-api/game/GameTypes";
import {
  techRequirement,
  TechBranch,
} from "@openfront/engine-lib/configuration/TechTree";
import { translateText } from "./Utils";

/**
 * Frente Orbital — the unit guide: what each buildable unit does, what it
 * needs and what beats it (or what it beats). Shown as a card when hovering
 * a unit in the build menu, and as the encyclopedia in the help screen.
 * Texts live under `frente.guide.<id>` in resources/lang.
 */
export interface GuideEntry {
  type: UnitType;
  /** Suffix of the translation keys (frente.guide.<id>, unit_type.<id>). */
  id: string;
  icon: string;
  group: "economy" | "defence" | "forces" | "strategic";
}

export const GUIDE: readonly GuideEntry[] = [
  {
    type: UnitType.City,
    id: "city",
    icon: "images/CityIconWhite.svg",
    group: "economy",
  },
  {
    type: UnitType.Factory,
    id: "factory",
    icon: "images/FactoryIconWhite.svg",
    group: "economy",
  },
  {
    type: UnitType.Port,
    id: "port",
    icon: "images/PortIcon.svg",
    group: "economy",
  },
  {
    type: UnitType.Airport,
    id: "airport",
    icon: "images/AirportIconWhite.svg",
    group: "economy",
  },
  {
    type: UnitType.DefensePost,
    id: "defense_post",
    icon: "images/ShieldIconWhite.svg",
    group: "defence",
  },
  {
    type: UnitType.SAMLauncher,
    id: "sam_launcher",
    icon: "images/SamLauncherIconWhite.svg",
    group: "defence",
  },
  {
    type: UnitType.PulseShield,
    id: "pulse_shield",
    icon: "images/PulseShieldIconWhite.svg",
    group: "defence",
  },
  {
    type: UnitType.Warship,
    id: "warship",
    icon: "images/BattleshipIconWhite.svg",
    group: "forces",
  },
  {
    type: UnitType.MilitaryBase,
    id: "military_base",
    icon: "images/MilitaryBaseIconWhite.svg",
    group: "forces",
  },
  {
    type: UnitType.Fighter,
    id: "fighter",
    icon: "images/FighterIconWhite.svg",
    group: "forces",
  },
  {
    type: UnitType.Submarine,
    id: "submarine",
    icon: "images/SubmarineIconWhite.svg",
    group: "forces",
  },
  {
    type: UnitType.AircraftCarrier,
    id: "aircraft_carrier",
    icon: "images/AircraftCarrierIconWhite.svg",
    group: "forces",
  },
  {
    type: UnitType.MissileSilo,
    id: "missile_silo",
    icon: "images/MissileSiloIconWhite.svg",
    group: "strategic",
  },
  {
    type: UnitType.AtomBomb,
    id: "atom_bomb",
    icon: "images/NukeIconWhite.svg",
    group: "strategic",
  },
  {
    type: UnitType.HydrogenBomb,
    id: "hydrogen_bomb",
    icon: "images/MushroomCloudIconWhite.svg",
    group: "strategic",
  },
  {
    type: UnitType.MIRV,
    id: "mirv",
    icon: "images/MIRVIcon.svg",
    group: "strategic",
  },
  {
    type: UnitType.Railgun,
    id: "railgun",
    icon: "images/RailgunIconWhite.svg",
    group: "strategic",
  },
  {
    type: UnitType.RailgunShot,
    id: "railgun_shot",
    icon: "images/RailgunAmmoIconWhite.svg",
    group: "strategic",
  },
];

export const GUIDE_GROUPS: readonly GuideEntry["group"][] = [
  "economy",
  "defence",
  "forces",
  "strategic",
];

export function guideEntry(type: UnitType): GuideEntry | undefined {
  return GUIDE.find((g) => g.type === type);
}

/** The guide's three lines for a unit, translated. */
export function guideText(id: string): {
  what: string;
  needs: string;
  counter: string;
} {
  return {
    what: translateText(`frente.guide.${id}.what`),
    needs: translateText(`frente.guide.${id}.needs`),
    counter: translateText(`frente.guide.${id}.counter`),
  };
}

/** "Energy · level 2": the research that unlocks `type`, if any. */
export function researchNeeded(type: UnitType): string | null {
  const need = techRequirement(type);
  if (need === null) return null;
  return translateText("frente.guide.research_level", {
    branch: branchName(need.branch),
    level: need.level,
  });
}

export function branchName(branch: TechBranch): string {
  return translateText(`frente.tech.branch_${branch}`);
}
