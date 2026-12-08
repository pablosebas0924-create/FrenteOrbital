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
            "sound_on": "Turn sound on",
            "sound_off": "Turn sound off",
            "allies_trade_on": "Trade with allies only",
            "allies_trade_on_desc": "Your ports and airports will only trade with allies (less gold, but allied trade pays +15%)",
            "allies_trade_off": "Trade with everyone again",
            "allies_trade_off_desc": "Go back to trading with every player you have no embargo against",
            "new_ships": "Real ships",
            "new_ships_desc": "Boats, cargo ships and warships with their shape, facing where they sail",
            "new_cargo_planes": "Airports and airliners",
            "new_cargo_planes_desc": "Cargo planes fly to other airports and bring gold, like trade ships",
            "new_space_port": "Space Port",
            "new_space_port_desc": "Launch up to 3 satellites into orbit (with a launch animation)",
            "new_satellite": "Satellites",
            "new_satellite_desc": "Earn gold from orbit every second",
            "new_military_base": "Military Base",
            "new_military_base_desc": "Home of your F-35 fighters",
            "new_fighter": "F-35 Fighters",
            "new_fighter_desc": "Patrol around their base or carrier, hunt planes and ships, and come back to repair",
            "new_carrier": "Aircraft Carriers",
            "new_carrier_desc": "Up to 3. Hold a sea point, flak against ships and missiles against fighters",
            "new_railgun": "Railgun",
            "new_railgun_desc": "One per player, on land or on a carrier. Hits anywhere on the map in a straight line",
            "new_em_zone": "Electromagnetic zone",
            "new_em_zone_desc": "The railgun leaves no radiation: an EM zone nobody can take, which shrinks over 10 min until it is gone",
            "public_title": "Public games on this server",
            "public_hint": "Public games appear here when someone on this server opens one. For private games use Play with friends.",
            "based_on": "Frente Orbital is a modified version of OpenFront (AGPL-3.0). Not an official OpenFront game.",
            "source_code": "Source code"
        },
        "unit_type": {
            "airport": "Airport",
            "space_port": "Space Port",
            "satellite": "Satellite",
            "military_base": "Military Base",
            "fighter": "F-35 Fighter",
            "aircraft_carrier": "Aircraft Carrier",
            "railgun": "Railgun",
            "railgun_shot": "Electromagnetic Ammo",
        },
        "build_menu.desc": {
            "airport": "Sends cargo planes to other airports. Both sides earn gold when they land",
            "space_port": "Launches satellites into orbit",
            "satellite": "Earns gold from orbit (max 3)",
            "military_base": "Home of your fighters. Needed (or a carrier) to buy fighters",
            "fighter": "Patrols near its base or carrier, attacks enemy planes and ships and returns to repair",
            "aircraft_carrier": "Max 3. Holds a sea point. Flak against ships, missiles against fighters",
            "railgun": "Only 1. On your land or on your aircraft carrier. Needs electromagnetic ammo",
            "railgun_shot": "Charges 10 s, then fires anywhere: 75% of a hydrogen bomb and an EM zone that fades over 10 min. 10 min reload",
        },
        "events_display": {
            "satellite_launched": "{name} launched a satellite into orbit",
            "railgun_inbound": "{name} - RAILGUN FIRED AT YOU",
            "railgun_impact": "{name} hit you with the railgun",
            "fighter_lost": "A fighter crashed: it had no base or carrier left",
        },
        "user_setting": {
            "build_airport": "Build Airport",
            "build_space_port": "Build Space Port",
            "build_satellite": "Launch Satellite",
            "build_military_base": "Build Military Base",
            "build_fighter": "Send F-35 Fighter",
            "build_aircraft_carrier": "Deploy Aircraft Carrier",
            "build_railgun": "Build Railgun",
            "build_railgun_shot": "Fire Railgun (EM ammo)",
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
            "sound_on": "Activar sonido",
            "sound_off": "Quitar sonido",
            "allies_trade_on": "Comerciar solo con aliados",
            "allies_trade_on_desc": "Tus puertos y aeropuertos solo comerciarán con aliados (menos oro, pero el comercio entre aliados da un 15% más)",
            "allies_trade_off": "Volver a comerciar con todos",
            "allies_trade_off_desc": "Vuelve a comerciar con todos los jugadores sin embargo",
            "new_ships": "Barcos de verdad",
            "new_ships_desc": "Lanchas, mercantes y buques de guerra con su forma, mirando hacia donde navegan",
            "new_cargo_planes": "Aeropuertos y aviones comerciales",
            "new_cargo_planes_desc": "Los aviones vuelan a otros aeropuertos y traen oro, como los barcos mercantes",
            "new_space_port": "Base espacial",
            "new_space_port_desc": "Pon hasta 3 satélites en órbita (con animación de lanzamiento)",
            "new_satellite": "Satélites",
            "new_satellite_desc": "Dan oro desde la órbita cada segundo",
            "new_military_base": "Base militar",
            "new_military_base_desc": "El hogar de tus cazas F-35",
            "new_fighter": "Cazas F-35",
            "new_fighter_desc": "Patrullan junto a su base o portaaviones, cazan aviones y barcos y vuelven a repararse",
            "new_carrier": "Portaaviones",
            "new_carrier_desc": "Hasta 3. Se quedan en un punto del mar: flak contra barcos y misiles contra cazas",
            "new_railgun": "Cañón de rieles",
            "new_railgun_desc": "Uno por jugador, en tierra o sobre un portaaviones. Alcanza cualquier punto en línea recta",
            "new_em_zone": "Zona electromagnética",
            "new_em_zone_desc": "El cañón no deja radiación: una zona EM que nadie puede tomar y que se va encogiendo durante 10 min hasta desaparecer",
            "public_title": "Partidas públicas en este servidor",
            "public_hint": "Aquí salen las partidas públicas cuando alguien del servidor abre una. Para jugar en privado usa Partida con amigos.",
            "based_on": "Frente Orbital es una versión modificada de OpenFront (AGPL-3.0). No es un juego oficial de OpenFront.",
            "source_code": "Código fuente"
        },
        "unit_type": {
            "airport": "Aeropuerto",
            "space_port": "Base espacial",
            "satellite": "Satélite",
            "military_base": "Base militar",
            "fighter": "Caza F-35",
            "aircraft_carrier": "Portaaviones",
            "railgun": "Cañón de rieles",
            "railgun_shot": "Munición electromagnética",
        },
        "build_menu.desc": {
            "airport": "Manda aviones comerciales a otros aeropuertos. Los dos ganan oro al aterrizar",
            "space_port": "Lanza satélites a la órbita",
            "satellite": "Da oro desde la órbita (máx. 3)",
            "military_base": "Hogar de tus cazas. Hace falta (o un portaaviones) para comprar cazas",
            "fighter": "Patrulla junto a su base o portaaviones, ataca aviones y barcos enemigos y vuelve a repararse",
            "aircraft_carrier": "Máx. 3. Se queda fijo en el mar. Flak contra barcos y misiles contra cazas",
            "railgun": "Solo 1. En tu territorio o sobre tu portaaviones. Necesita munición electromagnética",
            "railgun_shot": "Carga 10 s y dispara a cualquier punto: 75% de una bomba H y zona EM que se desvanece en 10 min. Recarga de 10 min",
        },
        "events_display": {
            "railgun_inbound": "{name} - ¡EL CAÑÓN DE RIELES TE HA DISPARADO!",
            "satellite_launched": "{name} ha puesto un satélite en órbita",
            "railgun_impact": "{name} te ha alcanzado con el cañón de rieles",
            "fighter_lost": "Un caza se ha estrellado: no le quedaba base ni portaaviones",
        },
        "user_setting": {
            "build_airport": "Construir aeropuerto",
            "build_space_port": "Construir base espacial",
            "build_satellite": "Lanzar satélite",
            "build_military_base": "Construir base militar",
            "build_fighter": "Enviar caza F-35",
            "build_aircraft_carrier": "Desplegar portaaviones",
            "build_railgun": "Construir cañón de rieles",
            "build_railgun_shot": "Disparar cañón de rieles (munición EM)",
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

# Keys from earlier Frente Orbital versions (bombers, orbital cannon).
OBSOLETE = {
    "frente": [
        "new_airport",
        "new_airport_desc",
        "new_bomber",
        "new_bomber_desc",
        "new_orbital",
        "new_orbital_desc",
    ],
    "unit_type": ["bomber", "orbital_strike"],
    "build_menu.desc": ["bomber", "orbital_strike"],
    "events_display": [
        "bombers_inbound",
        "bombed",
        "bomber_shot_down",
        "orbital_strike_inbound",
        "orbital_strike_hit",
    ],
    "user_setting": ["build_bomber", "build_orbital_strike"],
}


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
        for dotted, keys in OBSOLETE.items():
            node = data
            for part in dotted.split("."):
                node = node.get(part, {})
            for k in keys:
                node.pop(k, None)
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
