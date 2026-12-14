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
            "new_military_base": "Military Base",
            "new_military_base_desc": "Home of your F-35 fighters",
            "new_fighter": "F-35 Fighters",
            "new_fighter_desc": "Patrol around their base or carrier, hunt planes and ships, and come back to repair",
            "new_carrier": "Aircraft Carriers",
            "new_carrier_desc": "Up to 2. Hold a sea point (select one to move it), flak against ships and missiles against fighters",
            "new_railgun": "Railgun",
            "new_railgun_desc": "One per player, on land or on a carrier. Hits anywhere on the map in a straight line",
            "new_em_zone": "Electromagnetic zone",
            "new_em_zone_desc": "The railgun leaves no radiation: an EM zone nobody can take, which shrinks over 5 min until it is gone",
            "public_title": "Public games on this server",
            "public_hint": "Public games appear here when someone on this server opens one. For private games use Play with friends.",
            "based_on": "Frente Orbital is a modified version of OpenFront (AGPL-3.0). Not an official OpenFront game.",
            "source_code": "Source code"
        },
        "unit_type": {
            "airport": "Airport",
            "military_base": "Military Base",
            "fighter": "F-35 Fighter",
            "aircraft_carrier": "Aircraft Carrier",
            "railgun": "Railgun",
            "railgun_shot": "Electromagnetic Ammo",
        },
        "build_menu.desc": {
            "airport": "Sends cargo planes to other airports. Both sides earn gold when they land",
            "military_base": "Home of your fighters. Needed (or a carrier) to buy fighters",
            "fighter": "Patrols near its base or carrier, attacks enemy planes and ships and returns to repair",
            "aircraft_carrier": "Max 3. Holds a sea point. Flak against ships, missiles against fighters",
            "railgun": "Only 1. On your land or on your aircraft carrier. Needs electromagnetic ammo",
            "railgun_shot": "Charges 10 s, then fires anywhere: 75% of a hydrogen bomb and an EM zone that fades over 5 min. 20 min reload",
        },
        "events_display": {
            "railgun_inbound": "{name} - RAILGUN FIRED AT YOU",
            "railgun_impact": "{name} hit you with the railgun",
            "fighter_lost": "A fighter crashed: it had no base or carrier left",
        },
        "user_setting": {
            "build_airport": "Build Airport",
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
            "new_military_base": "Base militar",
            "new_military_base_desc": "El hogar de tus cazas F-35",
            "new_fighter": "Cazas F-35",
            "new_fighter_desc": "Patrullan junto a su base o portaaviones, cazan aviones y barcos y vuelven a repararse",
            "new_carrier": "Portaaviones",
            "new_carrier_desc": "Hasta 2. Se quedan en un punto del mar (selecciónalos para moverlos): flak contra barcos y misiles contra cazas",
            "new_railgun": "Cañón de rieles",
            "new_railgun_desc": "Uno por jugador, en tierra o sobre un portaaviones. Alcanza cualquier punto en línea recta",
            "new_em_zone": "Zona electromagnética",
            "new_em_zone_desc": "El cañón no deja radiación: una zona EM que nadie puede tomar y que se va encogiendo durante 5 min hasta desaparecer",
            "public_title": "Partidas públicas en este servidor",
            "public_hint": "Aquí salen las partidas públicas cuando alguien del servidor abre una. Para jugar en privado usa Partida con amigos.",
            "based_on": "Frente Orbital es una versión modificada de OpenFront (AGPL-3.0). No es un juego oficial de OpenFront.",
            "source_code": "Código fuente"
        },
        "unit_type": {
            "airport": "Aeropuerto",
            "military_base": "Base militar",
            "fighter": "Caza F-35",
            "aircraft_carrier": "Portaaviones",
            "railgun": "Cañón de rieles",
            "railgun_shot": "Munición electromagnética",
        },
        "build_menu.desc": {
            "airport": "Manda aviones comerciales a otros aeropuertos. Los dos ganan oro al aterrizar",
            "military_base": "Hogar de tus cazas. Hace falta (o un portaaviones) para comprar cazas",
            "fighter": "Patrulla junto a su base o portaaviones, ataca aviones y barcos enemigos y vuelve a repararse",
            "aircraft_carrier": "Máx. 3. Se queda fijo en el mar. Flak contra barcos y misiles contra cazas",
            "railgun": "Solo 1. En tu territorio o sobre tu portaaviones. Necesita munición electromagnética",
            "railgun_shot": "Carga 10 s y dispara a cualquier punto: 75% de una bomba H y zona EM que se desvanece en 5 min. Recarga de 20 min",
        },
        "events_display": {
            "railgun_inbound": "{name} - ¡EL CAÑÓN DE RIELES TE HA DISPARADO!",
            "railgun_impact": "{name} te ha alcanzado con el cañón de rieles",
            "fighter_lost": "Un caza se ha estrellado: no le quedaba base ni portaaviones",
        },
        "user_setting": {
            "build_airport": "Construir aeropuerto",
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



# Version 3: pulse shield, nations, battle feed, random events, levels.
STRINGS_V3 = {
    "en": {
        "frente": {
            "new_pulse_shield": "Pulse Shield",
            "new_pulse_shield_desc": "Protects an area from railgun slugs: deflects them (50%), stops them (20%) or fails (30%). On its own or on a SAM",
            "new_nation": "Your own nation",
            "new_nation_desc": "Choose a name, three colours and design your flag. Your land and units take its colours",
            "new_feed": "Battle feed",
            "new_feed_desc": "Nukes, railgun shots, shields, sunk carriers, alliances and betrayals, with flags. Open the full history any time",
            "new_events": "Random events",
            "new_events_desc": "Storms that slow ships and planes, and economic crises that cut a nation's income",
            "new_levels": "Levels 1–15",
            "new_levels_desc": "Structures go up to level 15 and their frame changes: bronze, silver, gold and a shining top level",
            "nation_title": "Create your nation",
            "nation_sub": "Its name, colours and flag are shown on the map, in the player list and in messages.",
            "nation_name": "Nation name",
            "nation_name_placeholder": "e.g. Republic of Valdoria",
            "nation_name_invalid": "Choose another name",
            "nation_color_main": "Main colour",
            "nation_color_second": "Secondary 1",
            "nation_color_third": "Secondary 2",
            "nation_layout": "Flag design",
            "nation_emblem": "Emblem",
            "nation_random": "Random",
            "nation_ready": "Ready",
            "nation_name_taken": "Another player in this room already uses that nation name. Choose a different one.",
            "nation_flag_taken": "Another player in this room already has that exact flag. Change a colour, the design or the emblem.",
            "events_every": "Minutes between events",
            "events_storm": "Storm length (min)",
            "events_crisis": "Crisis length (min)",
        },
        "frente.feed": {
            "history": "History",
            "empty": "Nothing has happened yet.",
            "abomb": "an atom bomb",
            "hbomb": "a hydrogen bomb",
            "mirv": "a MIRV",
            "launched": "launched",
            "against": "at",
            "railgun_at": "fired the railgun at",
            "railgun": "fired the railgun",
            "shield_deflect": "Shield deflected a railgun slug:",
            "shield_stop": "Shield stopped a railgun slug:",
            "shield_fail": "Shield failed against a railgun slug:",
            "sank_carrier_of": "sank the aircraft carrier of",
            "carrier_lost": "Aircraft carrier lost:",
            "allied_with": "allied with",
            "betrayed": "betrayed",
            "eliminated": "has been eliminated",
            "storm_start": "A storm is forming: ships and planes inside it go at half speed",
            "storm_end": "A storm has died out",
            "crisis_start": "Economic crisis in",
            "crisis_end": "is out of its economic crisis",
        },
        "frente.end": {
            "winner": "Winner",
            "nation": "Nation",
            "gold": "Gold",
            "destroyed": "Destroyed",
            "lost": "Lost",
            "territory": "Max land",
            "bombs": "Bombs",
            "railgun": "Railgun",
        },
        "unit_type": {"pulse_shield": "Pulse Shield"},
        "build_menu.desc": {
            "pulse_shield": "Protects the area around it from railgun slugs: deflects (50%), stops (20%) or fails (30%). Build it next to a SAM to mount it there",
        },
        "user_setting": {"build_pulse_shield": "Build Pulse Shield"},
    },
    "es": {
        "frente": {
            "new_pulse_shield": "Escudo de pulso",
            "new_pulse_shield_desc": "Protege una zona contra el cañón de rieles: desvía el disparo (50 %), lo detiene (20 %) o falla (30 %). Solo o junto a un SAM",
            "new_nation": "Tu propia nación",
            "new_nation_desc": "Elige nombre, tres colores y diseña tu bandera. Tu territorio y tus unidades llevan sus colores",
            "new_feed": "Historial de batalla",
            "new_feed_desc": "Bombas, disparos del cañón, escudos, portaaviones hundidos, alianzas y traiciones, con banderas. Abre el historial completo cuando quieras",
            "new_events": "Eventos aleatorios",
            "new_events_desc": "Tormentas que frenan barcos y aviones, y crisis económicas que reducen el oro de una nación",
            "new_levels": "Niveles 1–15",
            "new_levels_desc": "Las estructuras suben hasta el nivel 15 y su marco cambia: bronce, plata, oro y un último nivel brillante",
            "nation_title": "Crea tu nación",
            "nation_sub": "Su nombre, colores y bandera se ven en el mapa, en la tabla de jugadores y en los mensajes.",
            "nation_name": "Nombre de la nación",
            "nation_name_placeholder": "p. ej. República de Valdoria",
            "nation_name_invalid": "Elige otro nombre",
            "nation_color_main": "Color principal",
            "nation_color_second": "Secundario 1",
            "nation_color_third": "Secundario 2",
            "nation_layout": "Diseño de la bandera",
            "nation_emblem": "Emblema",
            "nation_random": "Aleatoria",
            "nation_ready": "Listo",
            "nation_name_taken": "Otro jugador de esta sala ya usa ese nombre de nación. Elige otro.",
            "nation_flag_taken": "Otro jugador de esta sala ya tiene exactamente esa bandera. Cambia un color, el diseño o el emblema.",
            "events_every": "Minutos entre eventos",
            "events_storm": "Duración de la tormenta (min)",
            "events_crisis": "Duración de la crisis (min)",
        },
        "frente.feed": {
            "history": "Historial",
            "empty": "Todavía no ha pasado nada.",
            "abomb": "una bomba atómica",
            "hbomb": "una bomba de hidrógeno",
            "mirv": "un MIRV",
            "launched": "lanzó",
            "against": "contra",
            "railgun_at": "disparó el cañón de rieles contra",
            "railgun": "disparó el cañón de rieles",
            "shield_deflect": "Un escudo desvió un disparo del cañón:",
            "shield_stop": "Un escudo detuvo un disparo del cañón:",
            "shield_fail": "Un escudo falló contra un disparo del cañón:",
            "sank_carrier_of": "hundió el portaaviones de",
            "carrier_lost": "Portaaviones perdido:",
            "allied_with": "se alió con",
            "betrayed": "traicionó a",
            "eliminated": "ha sido eliminada",
            "storm_start": "Se forma una tormenta: los barcos y aviones dentro van a mitad de velocidad",
            "storm_end": "Una tormenta se ha disipado",
            "crisis_start": "Crisis económica en",
            "crisis_end": "sale de su crisis económica",
        },
        "frente.end": {
            "winner": "Ganador",
            "nation": "Nación",
            "gold": "Oro",
            "destroyed": "Destruidas",
            "lost": "Perdidas",
            "territory": "Máx. territorio",
            "bombs": "Bombas",
            "railgun": "Cañón",
        },
        "unit_type": {"pulse_shield": "Escudo de pulso"},
        "build_menu.desc": {
            "pulse_shield": "Protege la zona a su alrededor del cañón de rieles: desvía (50 %), detiene (20 %) o falla (30 %). Constrúyelo junto a un SAM para montarlo en él",
        },
        "user_setting": {"build_pulse_shield": "Construir Escudo de pulso"},
    },
}
for _lang, _sections in STRINGS_V3.items():
    for _dotted, _entries in _sections.items():
        STRINGS[_lang].setdefault(_dotted, {}).update(_entries)

# Version 4: natural phenomena, submarines, aliens, tech tree, day/night,
# replay.
STRINGS_V4 = {
    "en": {
        "frente": {
            "new_nature": "Natural phenomena",
            "new_nature_desc": "Storms, wildfires, earthquakes, hurricanes, tsunamis and volcanoes, coloured by how rare they are",
            "new_submarine": "Submarines",
            "new_submarine_desc": "Hidden under water, max 2; the only launchers of MIRVs",
            "new_aliens": "Alien invasion",
            "new_aliens_desc": "Sometimes, mid-game, aliens attack everyone. Shooting down saucers pays gold",
            "new_tech": "Tech tree",
            "new_tech_desc": "Research naval, air, nuclear and energy technology with gold",
            "new_daynight": "Day and night",
            "new_daynight_desc": "The map darkens at night, cities light up and you see less",
            "new_replay": "Replay",
            "new_replay_desc": "Watch the whole game again, fast, from the end screen",
            "events_power": "Phenomena strength %",
            "rarity_weight_common": "Common %",
            "rarity_weight_uncommon": "Uncommon %",
            "rarity_weight_rare": "Rare %",
            "rarity_weight_veryRare": "Very rare %",
            "tech_tree": "Tech tree",
            "aliens": "Alien invasion %",
            "alien_strength": "Alien strength %",
            "day_minutes": "Day/night · day min",
            "night_minutes": "Night min",
        },
        "frente.rarity": {
            "common": "Common",
            "uncommon": "Uncommon",
            "rare": "Rare",
            "very_rare": "Very rare",
        },
        "frente.feed": {
            "fire_start": "A wildfire breaks out",
            "fire_end": "The wildfire is out",
            "quake": "Earthquake!",
            "structures_hit": "structures hit",
            "tsunami": "Tsunami hits the coast!",
            "units_lost": "lost",
            "hurricane_start": "A hurricane forms at sea",
            "hurricane_landfall": "The hurricane reaches land!",
            "hurricane_end": "The hurricane dies out",
            "volcano": "Volcanic eruption! The ash grounds planes",
            "ash_end": "The ash cloud clears: planes fly again",
            "sank_sub_of": "sank a submarine of",
            "sub_lost": "Submarine lost:",
            "alien_start": "ALIEN INVASION!",
            "alien_start_hint": "They attack everyone — ally up or take advantage",
            "alien_defeated": "The aliens have been defeated",
            "alien_left": "The aliens leave Earth",
            "alien_bounty": "shot down an alien saucer",
            "research_done": "researched",
        },
        "frente.tech": {
            "title": "Tech tree",
            "button": "Research",
            "hint": "Spend gold to research. One research at a time; each level unlocks what it shows.",
            "level": "Level",
            "research": "Research",
            "branch_naval": "Naval",
            "branch_air": "Air",
            "branch_nuclear": "Nuclear",
            "branch_energy": "Energy",
            "naval_1": "Warships",
            "naval_2": "Submarines",
            "naval_3": "Aircraft carriers",
            "air_1": "Airports",
            "air_2": "Military bases and fighters",
            "air_3": "Fighter Mk II",
            "fighter_mk2": "Fighters +50% damage, tougher",
            "nuclear_1": "Atom bomb",
            "nuclear_2": "Hydrogen bomb",
            "energy_1": "Pulse shield",
            "energy_2": "Railgun",
            "needs_research": "Research it first in the tech tree",
        },
        "frente.replay": {
            "title": "Game replay",
            "button": "Watch the replay",
            "play": "Play",
            "pause": "Pause",
            "speed": "Speed",
            "ev_nuke_launch": "Bomb",
            "ev_railgun_fire": "Railgun",
            "ev_alien_start": "Alien invasion",
            "ev_alien_end": "Aliens gone",
            "ev_quake": "Earthquake",
            "ev_tsunami": "Tsunami",
            "ev_volcano": "Volcano",
            "ev_hurricane_start": "Hurricane",
            "ev_fire_start": "Wildfire",
            "ev_storm_start": "Storm",
            "ev_eliminated": "Eliminated",
        },
        "unit_type": {"submarine": "Submarine", "alien_ship": "Alien saucer"},
        "build_menu.desc": {
            "submarine": "Leaves from a port, dives and stays hidden. Max 2. The only MIRV launcher",
            "mirv": "Huge explosion, only targets selected player. Launched from a submarine",
        },
        "user_setting": {"build_submarine": "Build Submarine"},
    },
    "es": {
        "frente": {
            "new_nature": "Fenómenos naturales",
            "new_nature_desc": "Tormentas, incendios, terremotos, huracanes, tsunamis y volcanes, con su color de rareza",
            "new_submarine": "Submarinos",
            "new_submarine_desc": "Ocultos bajo el agua, máximo 2; los únicos que lanzan MIRV",
            "new_aliens": "Invasión alienígena",
            "new_aliens_desc": "A veces, a mitad de partida, los aliens atacan a todos. Derribar platillos da oro",
            "new_tech": "Árbol tecnológico",
            "new_tech_desc": "Investiga tecnología naval, aérea, nuclear y de energía con oro",
            "new_daynight": "Día y noche",
            "new_daynight_desc": "De noche el mapa se oscurece, las ciudades se iluminan y ves menos",
            "new_replay": "Repetición",
            "new_replay_desc": "Vuelve a ver toda la partida, a cámara rápida, desde la pantalla final",
            "events_power": "Fuerza de fenómenos %",
            "rarity_weight_common": "Común %",
            "rarity_weight_uncommon": "Poco común %",
            "rarity_weight_rare": "Raro %",
            "rarity_weight_veryRare": "Muy raro %",
            "tech_tree": "Árbol tecnológico",
            "aliens": "Invasión alien %",
            "alien_strength": "Fuerza alien %",
            "day_minutes": "Día/noche · min de día",
            "night_minutes": "Min de noche",
        },
        "frente.rarity": {
            "common": "Común",
            "uncommon": "Poco común",
            "rare": "Raro",
            "very_rare": "Muy raro",
        },
        "frente.feed": {
            "fire_start": "Se declara un incendio forestal",
            "fire_end": "El incendio se ha apagado",
            "quake": "¡Terremoto!",
            "structures_hit": "estructuras dañadas",
            "tsunami": "¡Un tsunami golpea la costa!",
            "units_lost": "perdidos",
            "hurricane_start": "Se forma un huracán en el mar",
            "hurricane_landfall": "¡El huracán toca tierra!",
            "hurricane_end": "El huracán se disipa",
            "volcano": "¡Erupción volcánica! La ceniza deja los aviones en tierra",
            "ash_end": "La nube de ceniza se disipa: los aviones vuelven a volar",
            "sank_sub_of": "hundió un submarino de",
            "sub_lost": "Submarino perdido:",
            "alien_start": "¡INVASIÓN ALIENÍGENA!",
            "alien_start_hint": "Atacan a todos — aliaos o aprovechad el caos",
            "alien_defeated": "Los aliens han sido derrotados",
            "alien_left": "Los aliens abandonan la Tierra",
            "alien_bounty": "derribó un platillo alien",
            "research_done": "investigó",
        },
        "frente.tech": {
            "title": "Árbol tecnológico",
            "button": "Investigar",
            "hint": "Gasta oro para investigar. Una investigación a la vez; cada nivel desbloquea lo que muestra.",
            "level": "Nivel",
            "research": "Investigar",
            "branch_naval": "Naval",
            "branch_air": "Aérea",
            "branch_nuclear": "Nuclear",
            "branch_energy": "Energía",
            "naval_1": "Buques de guerra",
            "naval_2": "Submarinos",
            "naval_3": "Portaaviones",
            "air_1": "Aeropuertos",
            "air_2": "Bases militares y cazas",
            "air_3": "Cazas Mk II",
            "fighter_mk2": "Cazas +50% de daño, más resistentes",
            "nuclear_1": "Bomba atómica",
            "nuclear_2": "Bomba de hidrógeno",
            "energy_1": "Escudo de pulso",
            "energy_2": "Railgun",
            "needs_research": "Primero hay que investigarlo en el árbol tecnológico",
        },
        "frente.replay": {
            "title": "Repetición de la partida",
            "button": "Ver la repetición",
            "play": "Reproducir",
            "pause": "Pausa",
            "speed": "Velocidad",
            "ev_nuke_launch": "Bomba",
            "ev_railgun_fire": "Railgun",
            "ev_alien_start": "Invasión alien",
            "ev_alien_end": "Fin de los aliens",
            "ev_quake": "Terremoto",
            "ev_tsunami": "Tsunami",
            "ev_volcano": "Volcán",
            "ev_hurricane_start": "Huracán",
            "ev_fire_start": "Incendio",
            "ev_storm_start": "Tormenta",
            "ev_eliminated": "Eliminado",
        },
        "unit_type": {"submarine": "Submarino", "alien_ship": "Platillo alien"},
        "build_menu.desc": {
            "submarine": "Sale de un puerto, se sumerge y queda oculto. Máximo 2. El único que lanza MIRV",
            "mirv": "Explosión enorme, solo afecta al objetivo seleccionado. Se lanza desde un submarino",
        },
        "user_setting": {"build_submarine": "Construir submarino"},
    },
}
for _lang, _sections in STRINGS_V4.items():
    for _dotted, _entries in _sections.items():
        STRINGS[_lang].setdefault(_dotted, {}).update(_entries)

# Version 4.5: device picker (phone, laptop or PC).
STRINGS_V5 = {
    "en": {
        "frente.device": {
            "title": "Where are you playing?",
            "subtitle": "The game adjusts how much it asks of your device. You can change it later.",
            "mobile": "Phone",
            "mobile_desc": "30 fps, lower resolution and lighter effects: saves battery and stays cool",
            "laptop": "Laptop",
            "laptop_desc": "45 fps and balanced effects",
            "pc": "PC",
            "pc_desc": "Full frame rate, full resolution and every effect",
            "change": "change",
            "detected": "detected",
        },
    },
    "es": {
        "frente.device": {
            "title": "¿Dónde vas a jugar?",
            "subtitle": "El juego ajusta cuánto exige a tu dispositivo. Puedes cambiarlo luego.",
            "mobile": "Móvil",
            "mobile_desc": "30 fps, menos resolución y efectos más ligeros: gasta menos batería y no se calienta",
            "laptop": "Portátil",
            "laptop_desc": "45 fps y efectos equilibrados",
            "pc": "PC",
            "pc_desc": "Todos los fps, resolución completa y todos los efectos",
            "change": "cambiar",
            "detected": "detectado",
        },
    },
}
for _lang, _sections in STRINGS_V5.items():
    for _dotted, _entries in _sections.items():
        STRINGS[_lang].setdefault(_dotted, {}).update(_entries)

TITLE = "Frente Orbital"

# Keys from earlier Frente Orbital versions (bombers, orbital cannon, space
# port and satellites).
OBSOLETE = {
    "frente": [
        "new_airport",
        "new_airport_desc",
        "new_bomber",
        "new_bomber_desc",
        "new_orbital",
        "new_orbital_desc",
        "new_space_port",
        "new_space_port_desc",
        "new_satellite",
        "new_satellite_desc",
        "events_title",
        "events_enabled",
    ],
    "unit_type": ["bomber", "orbital_strike", "space_port", "satellite"],
    "frente.tech": ["nuclear_3"],
    "build_menu.desc": ["bomber", "orbital_strike", "space_port", "satellite"],
    "events_display": [
        "bombers_inbound",
        "bombed",
        "bomber_shot_down",
        "orbital_strike_inbound",
        "orbital_strike_hit",
        "satellite_launched",
    ],
    "user_setting": [
        "build_bomber",
        "build_orbital_strike",
        "build_space_port",
        "build_satellite",
    ],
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
