#!/usr/bin/env python3
"""Add the Frente Orbital strings to en.json and es.json (keys kept sorted)."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

STRINGS = {
    "en": {
        "frente": {
            "how_to_play": "How do you want to play?",
            "how_to_play_sub": "Pick a mode. To play with friends, one creates the room and shares the code.",
            "mode_friends": "Play with friends",
            "mode_friends_desc": "Create a private room, choose map and rules, and send the code to your friends.",
            "mode_friends_cta": "Create room",
            "mode_join": "Join a room",
            "mode_join_desc": "Enter the code a friend sent you, or pick an open room on this server.",
            "mode_join_cta": "Enter code",
            "mode_solo": "Against the AI",
            "mode_solo_desc": "Practise against nations and bots, with every setting you want.",
            "mode_solo_cta": "Play solo",
            "mode_tutorial": "Tutorial",
            "mode_tutorial_desc": "Learn the basics in a few minutes before your first match.",
            "mode_tutorial_cta": "Start",
            "new_title": "New in Frente Orbital",
            "new_ships": "Real ships",
            "new_ships_desc": "Boats, cargo ships and warships with their shape, facing where they sail",
            "new_airport": "Airports",
            "new_airport_desc": "Each level adds a bomber squadron",
            "new_bomber": "Bombers",
            "new_bomber_desc": "Bomb troops and structures; SAMs can shoot them down",
            "new_space_port": "Space Port",
            "new_space_port_desc": "Launch up to 3 satellites into orbit",
            "new_satellite": "Satellites",
            "new_satellite_desc": "Earn gold from orbit and charge the cannon",
            "new_orbital": "Orbital Cannon",
            "new_orbital_desc": "Precise strike that burns land. Can't be intercepted",
            "public_title": "Public games on this server",
            "public_hint": "Public games appear here when someone on this server opens one. For private games use Play with friends.",
            "based_on": "Frente Orbital is a modified version of OpenFront (AGPL-3.0). Not an official OpenFront game.",
            "source_code": "Source code"
        },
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
        "frente": {
            "how_to_play": "¿Cómo quieres jugar?",
            "how_to_play_sub": "Elige un modo. Para jugar con amigos, uno crea la sala y comparte el código.",
            "mode_friends": "Partida con amigos",
            "mode_friends_desc": "Crea una sala privada, elige mapa y reglas, y pasa el código a tus amigos.",
            "mode_friends_cta": "Crear sala",
            "mode_join": "Unirse a una sala",
            "mode_join_desc": "Mete el código que te ha pasado un amigo o entra en una sala abierta del servidor.",
            "mode_join_cta": "Meter código",
            "mode_solo": "Contra la IA",
            "mode_solo_desc": "Practica contra naciones y bots, con todos los ajustes que quieras.",
            "mode_solo_cta": "Jugar solo",
            "mode_tutorial": "Tutorial",
            "mode_tutorial_desc": "Aprende lo básico en unos minutos antes de tu primera partida.",
            "mode_tutorial_cta": "Empezar",
            "new_title": "Novedades de Frente Orbital",
            "new_ships": "Barcos de verdad",
            "new_ships_desc": "Lanchas, mercantes y buques de guerra con su forma, mirando hacia donde navegan",
            "new_airport": "Aeropuertos",
            "new_airport_desc": "Cada nivel añade un escuadrón de bombarderos",
            "new_bomber": "Bombarderos",
            "new_bomber_desc": "Bombardean tropas y edificios; los SAM pueden derribarlos",
            "new_space_port": "Base espacial",
            "new_space_port_desc": "Pon hasta 3 satélites en órbita",
            "new_satellite": "Satélites",
            "new_satellite_desc": "Dan oro desde la órbita y cargan el cañón",
            "new_orbital": "Cañón orbital",
            "new_orbital_desc": "Disparo preciso que quema el terreno. No se puede interceptar",
            "public_title": "Partidas públicas en este servidor",
            "public_hint": "Aquí salen las partidas públicas cuando alguien del servidor abre una. Para jugar en privado usa Partida con amigos.",
            "based_on": "Frente Orbital es una versión modificada de OpenFront (AGPL-3.0). No es un juego oficial de OpenFront.",
            "source_code": "Código fuente"
        },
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


def deep_sort(v):
    if isinstance(v, dict):
        return {k: deep_sort(v[k]) for k in sorted(v)}
    return v


def top_sort(d):
    return {k: d[k] for k in sorted(d)}


def sort_dict(d):
    return {k: d[k] for k in sorted(d)}


TITLE = "Frente Orbital"


def main() -> None:
    # The fork must not use "OpenFront" as its title (LICENSE, AGPL §7).
    for path in sorted((ROOT / "resources" / "lang").glob("*.json")):
        if path.name == "metadata.json":
            continue
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data.get("main"), dict) and "title" in data["main"]:
            data["main"]["title"] = TITLE
            path.write_text(
                json.dumps(data, ensure_ascii=False, indent=2) + "\n",
                encoding="utf-8",
            )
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
        # en.json is kept sorted at every level (tests/EnJsonSorted).
        if lang == "en" or "frente" not in data or list(data)[-1] == "frente":
            data = deep_sort(data) if lang == "en" else top_sort(data)
        path.write_text(
            json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
        )
        print("updated", path)


if __name__ == "__main__":
    main()
