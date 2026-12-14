/**
 * Frente Orbital — balance simulator.
 *
 * Plays whole games between AI nations, headless and fast, with the Frente
 * Orbital rules on (natural phenomena, crises, aliens; the tech tree only with
 * --tech, as in the lobbies), and
 * reports what decides them: how long games last, when the first bomb and
 * the first railgun shot come, how often the early leader wins, what the
 * winners researched and built compared with everyone else, and how much
 * the random events changed. Every game is deterministic for its seed, so
 * a tuning change can be measured by running the same seeds before and
 * after.
 *
 * Usage:
 *   npm run sim:balance -- [--games 6] [--map europe] [--nations 8]
 *                          [--minutes 45] [--difficulty hard]
 *                          [--seed frente] [--no-events] [--tech]
 *                          [--json out.json]
 *
 * The summary is printed; --json also writes every game's data (default:
 * tests/perf/output/balance-<seed>.json).
 */
import {
  Difficulty,
  GameMapSize,
  GameMapType,
  GameMode,
  GameType,
  UnitType,
} from "@openfront/engine-api/game/GameTypes";
import {
  FrenteEventUpdate,
  GameUpdateType,
} from "@openfront/engine-api/game/GameUpdates";
import { GameConfig, GameStartInfo } from "@openfront/engine-api/Schemas";
import {
  TECH_BRANCHES,
  TechBranch,
} from "@openfront/engine-lib/configuration/TechTree";
import { loadTerrainMap } from "@openfront/engine-lib/game/TerrainMapLoader";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";
import { simpleHash } from "@openfront/engine-lib/Util";
import { EngineConfig } from "@openfront/engine/configuration/EngineConfig";
import { Executor } from "@openfront/engine/execution/ExecutionManager";
import { Game, Player } from "@openfront/engine/game/Game";
import { createGame } from "@openfront/engine/game/GameImpl";
import { createNationsForGame } from "@openfront/engine/game/NationCreation";
import { GameRunner } from "@openfront/engine/GameRunner";
import { loadMapFiles } from "@openfront/shared/GameMapLoader";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { NodeGameMapLoader } from "../perf/fullgame/NodeGameMapLoader";

const PROJECT_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);
const TICKS_PER_MINUTE = 600;
const MAX_SPAWN_TURNS = 1000;

/** Units whose peak count is tracked for every nation. */
const TRACKED: readonly UnitType[] = [
  UnitType.City,
  UnitType.Factory,
  UnitType.Port,
  UnitType.Airport,
  UnitType.DefensePost,
  UnitType.SAMLauncher,
  UnitType.PulseShield,
  UnitType.Warship,
  UnitType.MilitaryBase,
  UnitType.Fighter,
  UnitType.Submarine,
  UnitType.AircraftCarrier,
  UnitType.MissileSilo,
  UnitType.Railgun,
];

// ── CLI ──

interface Options {
  games: number;
  map: GameMapType;
  nations: number;
  minutes: number;
  difficulty: Difficulty;
  seed: string;
  events: boolean;
  tech: boolean;
  json: string | null;
}

function resolveEnum<T extends Record<string, string>>(
  e: T,
  name: string,
  what: string,
): T[keyof T] {
  const key = Object.keys(e).find(
    (k) => k.toLowerCase() === name.toLowerCase(),
  );
  if (key === undefined) {
    throw new Error(
      `unknown ${what} "${name}". Available: ${Object.keys(e)
        .map((k) => k.toLowerCase())
        .join(", ")}`,
    );
  }
  return e[key as keyof T];
}

function parseArgs(argv: string[]): Options {
  const opts: Options = {
    games: 6,
    map: GameMapType.Europe,
    nations: 8,
    minutes: 45,
    difficulty: Difficulty.Hard,
    seed: "frente",
    events: true,
    tech: false,
    json: null,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`missing value for ${arg}`);
      return v;
    };
    switch (arg) {
      case "--games":
        opts.games = parseInt(next(), 10);
        break;
      case "--map":
        opts.map = resolveEnum(GameMapType, next(), "map");
        break;
      case "--nations":
        opts.nations = parseInt(next(), 10);
        break;
      case "--minutes":
        opts.minutes = parseInt(next(), 10);
        break;
      case "--difficulty":
        opts.difficulty = resolveEnum(Difficulty, next(), "difficulty");
        break;
      case "--seed":
        opts.seed = next();
        break;
      case "--no-events":
        opts.events = false;
        break;
      case "--tech":
        opts.tech = true;
        break;
      case "--json":
        opts.json = next();
        break;
      default:
        throw new Error(`unknown argument: ${arg}`);
    }
  }
  return opts;
}

// ── One game ──

interface NationResult {
  name: string;
  finalTiles: number;
  maxTiles: number;
  alive: boolean;
  tech: Record<TechBranch, number>;
  /** Branches in the order their levels were researched. */
  researchOrder: string[];
  /** Highest number of each unit type owned at once (sampled each minute). */
  peakUnits: Record<string, number>;
  bombs: number;
  railgunShots: number;
  destroyed: number;
  lost: number;
}

interface GameResult {
  gameID: string;
  minutes: number;
  /** Ended by the win check (false: the time cap ended it). */
  decided: boolean;
  winner: string;
  /** Who led on territory at minutes 10, 20 and 30 (null: too short). */
  leaderAt: Record<number, string | null>;
  leadChanges: number;
  firstBombMinute: number | null;
  firstRailgunMinute: number | null;
  events: Record<string, number>;
  structuresHitByQuakes: number;
  crises: number;
  /** Crises that hit the nation leading on territory at that moment. */
  crisesOnLeader: number;
  nations: NationResult[];
}

function leaderOf(game: Game): Player | null {
  let best: Player | null = null;
  for (const p of game.players()) {
    if (p.isAlien() || !p.isAlive()) continue;
    if (best === null || p.numTilesOwned() > best.numTilesOwned()) best = p;
  }
  return best;
}

async function playGame(opts: Options, index: number): Promise<GameResult> {
  const gameID = `${opts.seed}-${index}`;
  const gameConfig: GameConfig = {
    gameMap: opts.map,
    gameMapSize: GameMapSize.Normal,
    gameMode: GameMode.FFA,
    // Singleplayer waits for a human to spawn; with only nations it must be
    // a game whose spawn phase ends on its own timer.
    gameType: GameType.Public,
    difficulty: opts.difficulty,
    nations: opts.nations,
    donateGold: false,
    donateTroops: false,
    bots: 0,
    infiniteGold: false,
    infiniteTroops: false,
    instantBuild: false,
    randomSpawn: false,
    techTree: opts.tech,
    randomEvents: { enabled: opts.events },
    alienInvasion: { enabled: opts.events },
  };
  const gameStart: GameStartInfo = {
    gameID,
    lobbyCreatedAt: 0,
    config: gameConfig,
    players: [],
  };
  const config = new EngineConfig(gameConfig, false);
  const mapLoader = new NodeGameMapLoader(
    path.join(PROJECT_ROOT, "resources/maps"),
  );
  const terrain = await loadTerrainMap(
    await loadMapFiles(mapLoader, gameConfig.gameMap, gameConfig.gameMapSize),
  );
  const nations = createNationsForGame(
    gameStart,
    terrain.nations,
    terrain.additionalNations,
    0,
    new PseudoRandom(simpleHash(gameID)),
  );
  const game = createGame(
    [],
    nations,
    terrain.gameMap,
    terrain.miniGameMap,
    config,
    terrain.teamGameSpawnAreas,
  );

  const events: Record<string, number> = {};
  const research = new Map<number, string[]>();
  let fatal: string | null = null;
  let won: string | null = null;
  let firstBomb: number | null = null;
  let firstRailgun: number | null = null;
  let structuresHit = 0;
  let crises = 0;
  let crisesOnLeader = 0;
  let spawnEnd = 0;

  const onEvent = (e: FrenteEventUpdate) => {
    events[e.kind] = (events[e.kind] ?? 0) + 1;
    const minute = (game.ticks() - spawnEnd) / TICKS_PER_MINUTE;
    if (e.kind === "nuke_launch" && firstBomb === null) firstBomb = minute;
    if (e.kind === "railgun_fire" && firstRailgun === null) {
      firstRailgun = minute;
    }
    if (e.kind === "quake") structuresHit += e.points?.[1] ?? 0;
    if (e.kind === "research_done" && e.player !== null && e.label) {
      const list = research.get(e.player) ?? [];
      list.push(e.label);
      research.set(e.player, list);
    }
    if (e.kind === "crisis_start" && e.player !== null) {
      crises++;
      if (leaderOf(game)?.smallID() === e.player) crisesOnLeader++;
    }
  };

  const runner = new GameRunner(
    game,
    new Executor(game, gameID, undefined),
    (gu) => {
      if ("errMsg" in gu) {
        fatal = `${gu.errMsg}\n${gu.stack ?? ""}`;
        return;
      }
      for (const e of gu.updates[GameUpdateType.FrenteEvent] ?? []) {
        onEvent(e);
      }
      const wins = gu.updates[GameUpdateType.Win] ?? [];
      // In FFA the win check crowns the nation with the most land.
      if (wins.length > 0 && won === null) {
        won =
          wins[0].winner === undefined
            ? "(nobody)"
            : (leaderOf(game)?.displayName() ?? "(nobody)");
      }
    },
  );
  runner.init();

  let turn = 0;
  const step = (): boolean => {
    runner.addTurn({ turnNumber: turn++, intents: [] });
    return runner.executeNextTick() && fatal === null;
  };
  while (game.inSpawnPhase()) {
    if (turn > MAX_SPAWN_TURNS) throw new Error("spawn phase never ended");
    if (!step()) throw new Error(`game ${gameID} errored:\n${fatal}`);
  }
  spawnEnd = game.ticks();

  const peaks = new Map<number, Record<string, number>>();
  const sample = () => {
    for (const p of game.players()) {
      const row = peaks.get(p.smallID()) ?? {};
      for (const t of TRACKED) {
        row[t] = Math.max(row[t] ?? 0, p.units(t).length);
      }
      peaks.set(p.smallID(), row);
    }
  };
  const leaderAt: Record<number, string | null> = {
    10: null,
    20: null,
    30: null,
  };
  let lastLeader: number | null = null;
  let leadChanges = 0;
  const maxTicks = opts.minutes * TICKS_PER_MINUTE;
  for (let i = 0; i < maxTicks && won === null; i++) {
    if (!step()) throw new Error(`game ${gameID} errored:\n${fatal}`);
    if (i % TICKS_PER_MINUTE === 0) {
      sample();
      const leader = leaderOf(game);
      const minute = i / TICKS_PER_MINUTE;
      if (leader !== null) {
        if (lastLeader !== null && leader.smallID() !== lastLeader) {
          leadChanges++;
        }
        lastLeader = leader.smallID();
        if (minute in leaderAt) leaderAt[minute] = leader.displayName();
      }
    }
  }
  sample();

  const minutes = (game.ticks() - spawnEnd) / TICKS_PER_MINUTE;
  const winner = won ?? leaderOf(game)?.displayName() ?? "(nobody)";
  const nationsOut: NationResult[] = game
    .allPlayers()
    .filter((p) => !p.isAlien())
    .map((p) => {
      const s = p.frenteStats();
      return {
        name: p.displayName(),
        finalTiles: p.numTilesOwned(),
        maxTiles: s.maxTiles,
        alive: p.isAlive(),
        tech: { ...p.techLevels() },
        researchOrder: research.get(p.smallID()) ?? [],
        peakUnits: peaks.get(p.smallID()) ?? {},
        bombs: s.bombs,
        railgunShots: s.railgunShots,
        destroyed: s.destroyed,
        lost: s.lost,
      };
    });
  return {
    gameID,
    minutes: round(minutes),
    decided: won !== null,
    winner,
    leaderAt,
    leadChanges,
    firstBombMinute: firstBomb === null ? null : round(firstBomb),
    firstRailgunMinute: firstRailgun === null ? null : round(firstRailgun),
    events,
    structuresHitByQuakes: structuresHit,
    crises,
    crisesOnLeader,
    nations: nationsOut,
  };
}

// ── Report ──

function round(n: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function mean(xs: number[]): number | null {
  return xs.length === 0 ? null : xs.reduce((a, b) => a + b, 0) / xs.length;
}

function fmt(n: number | null, digits = 1): string {
  return n === null ? "—" : round(n, digits).toString();
}

function pct(part: number, whole: number): string {
  return whole === 0 ? "—" : `${Math.round((100 * part) / whole)} %`;
}

function report(opts: Options, games: GameResult[]): void {
  const line = "=".repeat(72);
  console.log(`\n${line}`);
  console.log(
    `Frente Orbital balance: ${games.length} games on ${opts.map}, ` +
      `${opts.nations} nations (${opts.difficulty}), ` +
      `tech ${opts.tech ? "on" : "off"}, events ${opts.events ? "on" : "off"}`,
  );
  console.log(line);

  console.log("\n--- Games ---");
  for (const g of games) {
    console.log(
      `${g.gameID.padEnd(14)} ${fmt(g.minutes).padStart(5)} min  ` +
        `${g.decided ? "won by" : "led by"} ${g.winner}` +
        `  (leader at 10/20/30 min: ${[10, 20, 30]
          .map((m) => g.leaderAt[m] ?? "—")
          .join(" / ")}, ${g.leadChanges} lead changes)`,
    );
  }

  const decided = games.filter((g) => g.decided);
  console.log("\n--- Pace ---");
  console.log(
    `Decided by the win check: ${decided.length}/${games.length}; ` +
      `average length ${fmt(mean(decided.map((g) => g.minutes)))} min ` +
      `(cap ${opts.minutes} min)`,
  );
  const bombs = games.flatMap((g) =>
    g.firstBombMinute === null ? [] : [g.firstBombMinute],
  );
  const rails = games.flatMap((g) =>
    g.firstRailgunMinute === null ? [] : [g.firstRailgunMinute],
  );
  console.log(
    `First bomb: ${fmt(mean(bombs))} min on average (in ${bombs.length}/${games.length} games)`,
  );
  console.log(
    `First railgun shot: ${fmt(mean(rails))} min on average (in ${rails.length}/${games.length} games)`,
  );
  for (const m of [10, 20, 30]) {
    const known = games.filter((g) => g.leaderAt[m] !== null);
    const kept = known.filter((g) => g.leaderAt[m] === g.winner).length;
    console.log(
      `Leader at minute ${m} won: ${kept}/${known.length} (${pct(kept, known.length)})` +
        (m === 10 ? "  ← high = snowball, low = comebacks" : ""),
    );
  }
  console.log(
    `Lead changes per game: ${fmt(mean(games.map((g) => g.leadChanges)))}`,
  );

  console.log("\n--- Winners vs the rest ---");
  const winners = games.flatMap((g) =>
    g.nations.filter((n) => n.name === g.winner),
  );
  const rest = games.flatMap((g) =>
    g.nations.filter((n) => n.name !== g.winner),
  );
  const avg = (rows: NationResult[], f: (n: NationResult) => number) =>
    fmt(mean(rows.map(f)), 2);
  console.log(
    `${"".padEnd(18)}${"winners".padStart(10)}${"others".padStart(10)}`,
  );
  const row = (label: string, f: (n: NationResult) => number) =>
    console.log(
      `${label.padEnd(18)}${avg(winners, f).padStart(10)}${avg(rest, f).padStart(10)}`,
    );
  for (const b of TECH_BRANCHES) row(`tech ${b}`, (n) => n.tech[b]);
  for (const t of TRACKED) row(t, (n) => n.peakUnits[t] ?? 0);
  row("bombs", (n) => n.bombs);
  row("railgun shots", (n) => n.railgunShots);
  row("destroyed", (n) => n.destroyed);
  row("lost", (n) => n.lost);

  const firstBranch = new Map<string, { wins: number; all: number }>();
  for (const g of games) {
    for (const n of g.nations) {
      const b = n.researchOrder[0];
      if (b === undefined) continue;
      const s = firstBranch.get(b) ?? { wins: 0, all: 0 };
      s.all++;
      if (n.name === g.winner) s.wins++;
      firstBranch.set(b, s);
    }
  }
  if (firstBranch.size > 0) {
    console.log("\nFirst research → share of nations that went on to win:");
    for (const [b, s] of firstBranch) {
      console.log(
        `  ${b.padEnd(10)} ${s.wins}/${s.all} (${pct(s.wins, s.all)})`,
      );
    }
  }

  console.log("\n--- Random events ---");
  const totals: Record<string, number> = {};
  for (const g of games) {
    for (const [k, v] of Object.entries(g.events)) {
      totals[k] = (totals[k] ?? 0) + v;
    }
  }
  const shown = Object.entries(totals)
    .filter(([k]) => !["research_done", "shield_up", "alliance"].includes(k))
    .sort((a, b) => b[1] - a[1]);
  console.log(
    shown.map(([k, v]) => `${k} ${fmt(v / games.length)}`).join(", ") || "none",
  );
  const crises = games.reduce((s, g) => s + g.crises, 0);
  const onLeader = games.reduce((s, g) => s + g.crisesOnLeader, 0);
  console.log(
    `Structures hit by quakes per game: ${fmt(mean(games.map((g) => g.structuresHitByQuakes)))}; ` +
      `crises on the leader: ${onLeader}/${crises} (${pct(onLeader, crises)})`,
  );
}

// ── Main ──

async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  console.debug = () => {};
  const log = console.log;
  const warn = console.warn;
  const games: GameResult[] = [];
  for (let i = 0; i < opts.games; i++) {
    const start = performance.now();
    // The engine logs every win and warns about every build the AI tries
    // and can't make; keep the report readable.
    console.log = () => {};
    console.warn = () => {};
    let result: GameResult;
    try {
      result = await playGame(opts, i);
    } finally {
      console.log = log;
      console.warn = warn;
    }
    games.push(result);
    console.log(
      `game ${i + 1}/${opts.games} (${result.gameID}): ${result.minutes} min, ` +
        `${result.decided ? "won by" : "led by"} ${result.winner} ` +
        `[${((performance.now() - start) / 1000).toFixed(0)} s]`,
    );
  }
  report(opts, games);

  const out =
    opts.json ??
    path.join(PROJECT_ROOT, `tests/perf/output/balance-${opts.seed}.json`);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, JSON.stringify({ options: opts, games }, null, 2));
  console.log(`\nEvery game's data: ${path.relative(PROJECT_ROOT, out)}`);
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
