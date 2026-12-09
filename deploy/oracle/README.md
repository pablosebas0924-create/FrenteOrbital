# Frente Orbital en Oracle Cloud

El juego se sirve desde una VM gratuita de Oracle y se vuelve a desplegar
solo cada vez que se sube algo a `main` y el CI sale en verde.

```
GitHub (push a main) ──► CI 🧪 ──► Deploy 🚀 ──ssh──► VM: deploy.sh
                                                     └─ docker compose: Caddy (HTTPS) ─► juego (proxy :8080 ─► servidor + 2 workers)
```

| Archivo                              | Para qué                                                                     |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| `Dockerfile`                         | Compila el cliente y arranca servidor + proxy (lo mismo que `jugar.command`) |
| `entrypoint.sh`                      | Arranca los dos procesos; si uno cae, Docker reinicia el contenedor          |
| `compose.yaml`                       | El juego y Caddy, que pone el HTTPS (certificado gratis y automático)        |
| `Caddyfile`                          | Caddy → juego                                                                |
| `env.example`                        | Plantilla de `.env` (la dirección del juego)                                 |
| `setup-vm.sh`                        | Preparación de la VM, una sola vez                                           |
| `deploy.sh`                          | Pone la VM al día con un commit de `main` (lo lanza GitHub, o tú a mano)     |
| `../../.github/workflows/deploy.yml` | El despliegue automático                                                     |

## 1. Crear la VM

En [cloud.oracle.com](https://cloud.oracle.com): **Compute → Instances → Create instance**

- Imagen: **Ubuntu 24.04** (la normal, no la Minimal).
- Shape: **Ampere `VM.Standard.A1.Flex`**, 2–4 OCPU y 12–24 GB (gratis hasta 4 y 24).
  Compilar el juego necesita unos 4 GB de memoria; con menos falla.
- Red: VCN nueva con subred pública y **IP pública**.
- SSH: genera o sube tu clave y guarda la privada.

Si sale _Out of capacity_, reintenta más tarde, prueba otro _Availability Domain_
o pide menos OCPU. Pasar la cuenta a _Pay As You Go_ (sigue siendo gratis
dentro de los límites; pon una alerta de presupuesto) evita que Oracle
recupere la VM por estar ociosa.

**Abre los puertos** en la VCN: instancia → _Subnet_ → _Security List_ →
_Add Ingress Rules_, origen `0.0.0.0/0`:

- TCP, puerto **80**
- TCP, puerto **443**
- UDP, puerto **443** (HTTP/3, opcional)

## 2. Una dirección con HTTPS (gratis)

Sin HTTPS algunas cosas del navegador no funcionan (por ejemplo, copiar el
enlace de la sala). Lo más fácil y gratis es un subdominio de
[DuckDNS](https://www.duckdns.org): entra con tu cuenta de GitHub o Google,
crea `mijuego.duckdns.org` y escribe en _current ip_ la IP pública de la VM.
Si tienes un dominio propio, crea un registro **A** a esa IP.

## 3. Preparar la VM (una vez)

Conéctate (desde PowerShell en Windows):

```powershell
ssh -i C:\ruta\a\tu-clave.key ubuntu@IP_DE_LA_VM
```

Y en la VM:

```bash
curl -fsSL https://raw.githubusercontent.com/pablosebas0924-create/FrenteOrbital/main/deploy/oracle/setup-vm.sh -o setup-vm.sh
bash setup-vm.sh mijuego.duckdns.org
```

Instala Docker, abre los puertos en el cortafuegos de Ubuntu, clona el
repositorio en `~/FrenteOrbital` y arranca el juego. La primera compilación
tarda unos minutos. Al terminar, el juego está en `https://mijuego.duckdns.org`.

## 4. Despliegue automático desde GitHub

**a) Una clave SSH solo para GitHub.** En tu PC:

```powershell
ssh-keygen -t ed25519 -f frente_deploy -N '""' -C "github-deploy"
```

Añade la clave **pública** a la VM (una línea en `authorized_keys`):

```bash
# en la VM; pega el contenido de frente_deploy.pub entre las comillas
echo 'ssh-ed25519 AAAA... github-deploy' >> ~/.ssh/authorized_keys
```

**b) La huella de la VM**, para que GitHub sepa que habla con tu servidor y
no con otro. En tu PC:

```powershell
ssh-keyscan -t ed25519 IP_DE_LA_VM
```

**c) Los secretos.** En GitHub: _Settings → Secrets and variables → Actions →
New repository secret_:

| Secreto              | Valor                                                     |
| -------------------- | --------------------------------------------------------- |
| `ORACLE_HOST`        | IP pública de la VM                                       |
| `ORACLE_USER`        | `ubuntu`                                                  |
| `ORACLE_SSH_KEY`     | contenido entero del archivo `frente_deploy` (la privada) |
| `ORACLE_KNOWN_HOSTS` | la línea que ha sacado `ssh-keyscan`                      |

Desde ese momento, cada push a `main` con el CI en verde se despliega solo
(pestaña **Actions → 🚀 Deploy**). También puedes lanzarlo a mano con
**Run workflow**. Despliega exactamente el commit que pasó el CI, y si ya
hay uno más nuevo desplegado no vuelve atrás.

> Cada despliegue reinicia el servidor: **las partidas en curso se cortan**.
> Evita subir a `main` mientras alguien juega.

## Mantenimiento

```bash
cd ~/FrenteOrbital/deploy/oracle
docker compose ps                 # estado (game debe salir "healthy")
docker compose logs -f game       # logs del juego
docker compose logs -f caddy      # logs de HTTPS
docker compose restart game       # reiniciar el juego
bash deploy.sh                    # desplegar a mano el último main
```

Los errores `fetch failed` / `ECONNREFUSED` en los logs son normales: el
servidor intenta hablar con la API cerrada de OpenFront, que aquí no existe.

Para cambiar la dirección, edita `deploy/oracle/.env` (`SITE_ADDRESS=...`) y
ejecuta `docker compose up -d`.
