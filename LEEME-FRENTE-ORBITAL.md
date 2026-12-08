# Frente Orbital

Versión modificada de [OpenFront](https://github.com/openfrontio/OpenFrontIO) para jugar con amigos, con mecánicas nuevas.

## Novedades

| Qué | Tecla | Cómo funciona |
| --- | --- | --- |
| **Barcos de verdad** | — | Lanchas, mercantes, buques de guerra y portaaviones se dibujan con su forma y miran hacia donde navegan. |
| **Aeropuerto** | `Z` | Como un puerto pero por aire: cada cierto tiempo manda un **avión comercial** a otro aeropuerto (preferiblemente de otro jugador con el que puedas comerciar; si no hay, a otro tuyo lejano). Al aterrizar, los dos dueños ganan oro. Subir de nivel hace que salgan más aviones. Los cazas enemigos pueden derribarlos. |
| **Base militar** | `Shift+N` | Estructura nueva en tierra. Es la casa de los cazas: sin base militar (o portaaviones) no puedes comprar cazas. |
| **Caza F-35** | `V` | Sustituye al bombardero. Funciona como un buque de guerra del aire: despega de la base o portaaviones más cercano al clic, da vueltas despacio en una órbita grande a su alrededor (45 casillas) y acelera para atacar y ataca aviones, cazas y barcos enemigos que se acerquen. Si baja del 40 % de vida vuelve a su base a repararse. Si se queda sin base ni portaaviones, se estrella. Los SAM enemigos le disparan. |
| **Portaaviones** | `Shift+C` | Máximo 3. Haz clic en el mar: sale de tu puerto más cercano, navega hasta ese punto y **se queda fijo**. Dispara flak a los barcos enemigos que se acercan y misiles a los cazas enemigos. Si baja del 50 % de vida va al puerto más cercano a repararse y luego vuelve a su sitio. Sirve de base para **hasta 4 cazas** y para montar el cañón de rieles. |
| **Cañón de rieles** | `Shift+G` | Solo 1 por jugador y lo más caro del juego. Se construye en tu territorio o sobre uno de tus portaaviones (clic en el mar junto al portaaviones). No dispara solo: necesita **munición electromagnética**. |
| **Munición electromagnética** | `Shift+X` | Clic en cualquier punto del mapa: el cañón **carga la bala 10 segundos** (con sonido de carga y el objetivo ya marcado), luego dispara en línea recta soltando rayos por el camino. No se puede interceptar. Hace el **75 % del daño de una bomba de hidrógeno**. Después tiene que recargar **10 minutos**. |
| **Zona electromagnética** | — | El cañón no deja radiación sino una zona EM (azul eléctrico) donde nadie puede conquistar ni construir. **Dura 10 minutos y se va haciendo más pequeña** hasta desaparecer; el terreno que va dejando libre queda limpio. |
| **Base espacial** | `Shift+Z` | Permite lanzar satélites. |
| **Satélite** | `Shift+V` | Máximo 3. Despega con una animación de cohete con estela de fuego y luego orbita el planeta dando la vuelta al mapa. Da +150 de oro por tick. |
| **Sonidos** | — | El juego empieza con sonido. Botón de altavoz arriba a la derecha para quitarlo o ponerlo. Carga, disparo e impacto del cañón de rieles, explosión propia para cada bomba (atómica, de hidrógeno, MIRV y cañón) y sirena nuclear cada vez que alguien lanza una bomba o munición del cañón. |
| **Comercio con aliados** | — | En tu panel de jugador (clic en tu territorio): «Comerciar solo con aliados». Tus puertos y aeropuertos solo comerciarán con aliados y compañeros de equipo. El comercio entre aliados da siempre un **15 % más de oro**. |
| **Naciones (IA)** | — | Las naciones también usan todo: construyen aeropuertos, bases militares, base espacial y cañón de rieles según su economía, lanzan satélites, mandan cazas (más si hay enemigos cerca), despliegan portaaviones y disparan el cañón de rieles al objetivo enemigo que más daño haga sin tocar su territorio ni el de sus aliados. |
| **Menú de inicio nuevo** | — | Pantalla «¿Cómo quieres jugar?» con Partida con amigos, Unirse a una sala, Contra la IA y Tutorial. |

Todas las teclas se pueden cambiar en **Ajustes → Teclas**. Precios: aeropuerto 750k (sube), base militar 1M (sube), caza 300k (sube), portaaviones 2,5M (sube), base espacial 3M, satélite 2M (sube), cañón de rieles 40M, munición electromagnética 6M por disparo. Todo se ajusta en `packages/engine-lib/src/configuration/Config.ts` (sección *Frente Orbital tuning*) y `packages/engine/src/configuration/EngineConfig.ts` (precios).

## Jugar con tus amigos (Mac)

1. Instala **Node.js 24 o más nuevo** desde <https://nodejs.org> (o `brew install node@24`).
2. Para que entren amigos desde su casa, instala **cloudflared**: `brew install cloudflared` (gratis, sin cuenta).
3. Doble clic en **`jugar.command`** (la primera vez: clic derecho → Abrir, por el aviso de seguridad de macOS).
   - La primera vez instala y compila (unos minutos). Las siguientes arranca al momento.
   - Se abre el juego en tu navegador y en la ventana sale un enlace `https://algo.trycloudflare.com`, ya copiado al portapapeles. Pásaselo a tus amigos.
   - Amigos en tu misma WiFi también pueden entrar con la dirección `http://192.168.x.x:8080` que sale en la ventana.
4. En el juego: **Partida con amigos → Crear sala**, elige mapa y reglas y comparte el código o el enlace de la sala. Tus amigos entran con **Unirse a una sala**.
5. Tu Mac hace de servidor: tiene que estar encendido con la ventana abierta mientras jugáis. El enlace de cloudflared cambia cada vez que lo arrancas.

Si cambias código, recompila con `./jugar.command --rebuild`.

## Para programar

```bash
npm run inst        # instalar dependencias
npm run dev         # cliente + servidor con recarga en caliente → http://localhost:9000
npx vitest tests/FrenteOrbital.test.ts --run   # tests de las mecánicas nuevas
npm run typecheck
```

Archivos principales de las mecánicas nuevas:

- Motor (simulación): `packages/engine/src/execution/AirportExecution.ts`, `CargoPlaneExecution.ts`, `FighterExecution.ts`, `AircraftCarrierExecution.ts`, `RailgunExecution.ts`, `RailgunShotExecution.ts`, `EMFieldExecution.ts`, `SpacePortExecution.ts`, `SatelliteExecution.ts`, `StrikeUtil.ts`; reglas de dónde se puede construir en `packages/engine/src/game/PlayerImpl.ts` (busca *Frente Orbital*).
- Dibujo de barcos/aviones/satélites: `src/client/render/gl/passes/UnitPass.ts` y `scripts/frente/build_unit_sprites.py` (los sprites se dibujan ahí con letras y se regeneran con `python3 scripts/frente/build_unit_sprites.py`).
- Iconos: `resources/images/*IconWhite.svg` y `scripts/frente/build_icon_atlas.py`.
- Menú de inicio: `src/client/GameModeSelector.ts`, `src/client/components/FrenteLogo.ts`.
- Textos: `scripts/frente/add_translations.py` (español e inglés).
- Sonidos: `scripts/frente/make_sounds.py` (genera la sirena y el disparo del cañón).

## Licencia

El código de OpenFront es AGPL-3.0, así que esta versión también. Como el juego se usa por red, cualquiera que juegue en tu servidor tiene derecho a ver el código: súbelo a un repositorio público (por ejemplo un fork en GitHub) y pon su dirección en `src/client/components/FrenteConfig.ts` (`FRENTE_SOURCE_URL`), que es el enlace «Código fuente» del pie de página. La licencia también obliga a mantener el aviso «© OpenFront and Contributors» (está en el pie) y a no presentar el juego como OpenFront oficial, por eso se llama Frente Orbital.
