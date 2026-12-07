# Frente Orbital

Versión modificada de [OpenFront](https://github.com/openfrontio/OpenFrontIO) para jugar con amigos, con mecánicas nuevas.

## Novedades

| Qué | Cómo funciona |
| --- | --- |
| **Barcos de verdad** | Lanchas de desembarco, mercantes y buques de guerra se dibujan con su forma y miran hacia donde navegan (antes eran puntitos). |
| **Aeropuerto** (`Z`) | Estructura en tierra. Cada nivel es un escuadrón: un bombardero en el aire a la vez por nivel. Tras aterrizar necesita 15 s para repostar. Mejóralo para tener más escuadrones. |
| **Bombardero** (`V`) | Haz clic en territorio enemigo: despega del aeropuerto libre más cercano, vuela en línea recta, bombardea (mata tropas, baja un nivel a cada edificio en un radio de 9 casillas, daña buques) y vuelve a casa. **No conquista terreno.** Los SAM enemigos le disparan: cada disparo quita 180 de vida (tiene 300) y deja el SAM recargando, así que también sirve para gastar las defensas antes de lanzar una nuclear. |
| **Base espacial** (`Shift+Z`) | Estructura cara que permite lanzar satélites. |
| **Satélite** (`Shift+V`) | Máximo 3 por jugador. Orbita el planeta dando la vuelta al mapa, da +150 de oro por tick y carga el cañón orbital. |
| **Cañón orbital** (`Shift+X`) | Necesita un satélite cargado. Aviso de 3 s con un círculo en el mapa y después impacto: quema el terreno enemigo en un radio de 7 (queda sin dueño), mata tropas y destruye todo lo enemigo dentro. No se puede interceptar ni deja radiación. El satélite tarda 45 s en recargar. |
| **Menú de inicio nuevo** | Pantalla «¿Cómo quieres jugar?» con Partida con amigos, Unirse a una sala, Contra la IA y Tutorial. Sin tienda, clanes ni anuncios. |

Precios: aeropuerto 750k (sube con cada uno), bombardero 400k por salida, base espacial 3M, satélite 2M (sube), cañón orbital 1M por disparo. Todo se ajusta en `packages/engine-lib/src/configuration/Config.ts` (sección *Frente Orbital tuning*) y `packages/engine/src/configuration/EngineConfig.ts` (precios).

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

- Motor (simulación): `packages/engine/src/execution/AirportExecution.ts`, `BomberExecution.ts`, `SpacePortExecution.ts`, `SatelliteExecution.ts`, `OrbitalStrikeExecution.ts`, `StrikeUtil.ts`; reglas de dónde se puede construir en `packages/engine/src/game/PlayerImpl.ts` (busca *Frente Orbital*).
- Dibujo de barcos/aviones/satélites: `src/client/render/gl/passes/UnitPass.ts` y `scripts/frente/build_unit_sprites.py` (los sprites se dibujan ahí con letras y se regeneran con `python3 scripts/frente/build_unit_sprites.py`).
- Iconos: `resources/images/*IconWhite.svg` y `scripts/frente/build_icon_atlas.py`.
- Menú de inicio: `src/client/GameModeSelector.ts`, `src/client/components/FrenteLogo.ts`.
- Textos: `scripts/frente/add_translations.py` (español e inglés).

## Licencia

El código de OpenFront es AGPL-3.0, así que esta versión también. Como el juego se usa por red, cualquiera que juegue en tu servidor tiene derecho a ver el código: súbelo a un repositorio público (por ejemplo un fork en GitHub) y pon su dirección en `src/client/components/FrenteConfig.ts` (`FRENTE_SOURCE_URL`), que es el enlace «Código fuente» del pie de página. La licencia también obliga a mantener el aviso «© OpenFront and Contributors» (está en el pie) y a no presentar el juego como OpenFront oficial, por eso se llama Frente Orbital.
