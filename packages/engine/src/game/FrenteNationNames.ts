import { Nation, PlayerInfo } from "@openfront/engine-api/game/GameTypes";
import { PseudoRandom } from "@openfront/engine-lib/PseudoRandom";

/**
 * Frente Orbital — computer nations get an invented name instead of the
 * map's real country, to go with their invented flag (the client draws it,
 * see generatedFrenteDesign). Names never repeat, nor match a player's.
 * Uses its own PRNG so the rest of the game's randomness is untouched.
 */
const STARTS = [
  "Val",
  "Kar",
  "Nor",
  "Zan",
  "Tor",
  "Mar",
  "Bel",
  "Ast",
  "Dra",
  "Cor",
  "Lum",
  "Ser",
  "Ox",
  "Vel",
  "Gal",
  "Ter",
  "Ruv",
  "Sil",
  "Hel",
  "Mon",
  "Bra",
  "Esk",
  "Fal",
  "Gor",
  "Ira",
  "Jor",
  "Kel",
  "Lor",
  "Nav",
  "Ost",
];
const MIDDLES = ["", "a", "e", "o", "i", "ar", "en", "or", "is", "an"];
const ENDS = [
  "doria",
  "via",
  "landia",
  "stán",
  "ania",
  "gard",
  "ora",
  "esia",
  "ia",
  "onia",
  "burgo",
  "cia",
  "mar",
  "terra",
  "vania",
  "lis",
];
const FORMS: ((root: string) => string)[] = [
  (r) => r,
  (r) => `Reino de ${r}`,
  (r) => `República de ${r}`,
  (r) => `Imperio de ${r}`,
  (r) => `Unión de ${r}`,
  (r) => `Gran ${r}`,
  (r) => `Nueva ${r}`,
  (r) => `${r} del Norte`,
  (r) => `${r} del Sur`,
];
const MAX_LEN = 20;

function inventName(random: PseudoRandom): string {
  const root =
    random.randElement(STARTS) +
    random.randElement(MIDDLES) +
    random.randElement(ENDS);
  const form = random.randElement(FORMS)(root);
  return form.length <= MAX_LEN ? form : root;
}

export function renameNationsForFrente(
  nations: Nation[],
  takenNames: string[],
  seed: number,
): Nation[] {
  const random = new PseudoRandom(seed);
  const used = new Set(takenNames.map((n) => n.toLowerCase()));
  return nations.map((n) => {
    let name = inventName(random);
    for (let i = 0; used.has(name.toLowerCase()) && i < 50; i++) {
      name = inventName(random);
    }
    if (used.has(name.toLowerCase())) name = `${name} ${used.size}`;
    used.add(name.toLowerCase());
    const p = n.playerInfo;
    return new Nation(
      n.spawnCell,
      new PlayerInfo(
        name,
        p.playerType,
        p.clientID,
        p.id,
        p.isLobbyCreator,
        p.clanTag,
        p.friends,
        p.teamIndex,
        null,
      ),
    );
  });
}
