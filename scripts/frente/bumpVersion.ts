/**
 * Frente Orbital — sube el número de versión del juego.
 *
 *   npm run bump            # parche: 4.4.0 → 4.4.1 (arreglos, retoques)
 *   npm run bump -- minor   # menor:  4.4.1 → 4.5.0 (algo nuevo en el juego)
 *   npm run bump -- major   # mayor:  4.5.0 → 5.0.0 (un cambio muy grande)
 *
 * La versión vive en resources/version.txt; el menú y el pie de página la
 * enseñan, y al cambiar, la campana del menú avisa a los jugadores. Cada
 * subida a main tiene que subirla (LEEME-FRENTE-ORBITAL.md, «Versión»).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export type BumpKind = "patch" | "minor" | "major";

const VERSION_RE = /^(\d+)\.(\d+)\.(\d+)$/;

/** The version after `current` for a change of the given kind. */
export function nextVersion(current: string, kind: BumpKind): string {
  const match = VERSION_RE.exec(current.trim().replace(/^v/, ""));
  if (match === null) {
    throw new Error(
      `resources/version.txt no es una versión X.Y.Z: "${current.trim()}"`,
    );
  }
  const [major, minor, patch] = match.slice(1).map(Number);
  switch (kind) {
    case "major":
      return `${major + 1}.0.0`;
    case "minor":
      return `${major}.${minor + 1}.0`;
    case "patch":
      return `${major}.${minor}.${patch + 1}`;
  }
}

function main(): void {
  const arg = process.argv[2] ?? "patch";
  if (arg !== "patch" && arg !== "minor" && arg !== "major") {
    console.error(
      `Tipo de subida desconocido: ${arg} (usa patch, minor o major)`,
    );
    process.exit(1);
  }
  const root = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const file = path.join(root, "resources", "version.txt");
  const current = fs.readFileSync(file, "utf8");
  const next = nextVersion(current, arg);
  fs.writeFileSync(file, `${next}\n`);
  console.log(`Versión: ${current.trim()} → ${next}`);
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  main();
}
