#!/usr/bin/env python3
"""Add the Frente Orbital strings to en.json and es.json (keys kept sorted)."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

STRINGS = {
    "en": {
        "unit_type": {
            "airport": "Airport",
            "bomber": "Bomber",
            "space_port": "Space Port",
            "satellite": "Satellite",
            "orbital_strike": "Orbital Cannon",
        },
        "build_menu.desc": {
            "airport": "Launches bombers. Each level adds a squadron",
            "bomber": "Flies from an airport, bombs the target and returns. SAMs can shoot it down",
            "space_port": "Launches satellites into orbit",
            "satellite": "Earns gold from orbit and powers the orbital cannon (max 3)",
            "orbital_strike": "Precise strike from a satellite. Burns land, can't be intercepted",
        },
        "events_display": {
            "bombers_inbound": "{name} - enemy bombers inbound",
            "bombed": "{name} bombed your territory",
            "bomber_shot_down": "Your bomber was shot down",
            "satellite_launched": "{name} launched a satellite into orbit",
            "orbital_strike_inbound": "{name} - ORBITAL CANNON LOCKED ON YOU",
            "orbital_strike_hit": "{name} hit you with the orbital cannon",
        },
        "user_setting": {
            "build_airport": "Build Airport",
            "build_bomber": "Send Bomber",
            "build_space_port": "Build Space Port",
            "build_satellite": "Launch Satellite",
            "build_orbital_strike": "Fire Orbital Cannon",
        },
    },
    "es": {
        "unit_type": {
            "airport": "Aeropuerto",
            "bomber": "Bombardero",
            "space_port": "Base espacial",
            "satellite": "Satélite",
            "orbital_strike": "Cañón orbital",
        },
        "build_menu.desc": {
            "airport": "Lanza bombarderos. Cada nivel añade un escuadrón",
            "bomber": "Despega de un aeropuerto, bombardea el objetivo y vuelve. Los SAM pueden derribarlo",
            "space_port": "Lanza satélites a la órbita",
            "satellite": "Da oro desde la órbita y carga el cañón orbital (máx. 3)",
            "orbital_strike": "Disparo preciso desde un satélite. Quema el terreno y no se puede interceptar",
        },
        "events_display": {
            "bombers_inbound": "{name} - ¡bombarderos enemigos en camino!",
            "bombed": "{name} ha bombardeado tu territorio",
            "bomber_shot_down": "Han derribado tu bombardero",
            "satellite_launched": "{name} ha puesto un satélite en órbita",
            "orbital_strike_inbound": "{name} - ¡EL CAÑÓN ORBITAL TE APUNTA!",
            "orbital_strike_hit": "{name} te ha alcanzado con el cañón orbital",
        },
        "user_setting": {
            "build_airport": "Construir aeropuerto",
            "build_bomber": "Enviar bombardero",
            "build_space_port": "Construir base espacial",
            "build_satellite": "Lanzar satélite",
            "build_orbital_strike": "Disparar cañón orbital",
        },
    },
}


def sort_dict(d):
    return {k: d[k] for k in sorted(d)}


def main() -> None:
    for lang, sections in STRINGS.items():
        path = ROOT / "resources" / "lang" / f"{lang}.json"
        data = json.loads(path.read_text(encoding="utf-8"))
        for dotted, entries in sections.items():
            node = data
            for part in dotted.split("."):
                node = node.setdefault(part, {})
            node.update(entries)
            # re-sort the leaf dict in place
            sorted_items = sort_dict(node)
            node.clear()
            node.update(sorted_items)
        path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print("updated", path)


if __name__ == "__main__":
    main()
