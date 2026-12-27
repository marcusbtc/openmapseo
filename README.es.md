<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/logo-escuro.svg">
    <img src="docs/logo.svg" alt="Open Map SEO" width="360">
  </picture>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-AGPL--3.0-blue" alt="Licencia: AGPL-3.0"></a>
  <a href="https://openmapseo.com/es"><img src="https://img.shields.io/badge/cloud-openmapseo.com-2f6fed" alt="Open Map SEO Cloud"></a>
  <a href="https://openmapseo.com/es/docs/self-host"><img src="https://img.shields.io/badge/self--host-Docker-0db7ed" alt="Alójalo con Docker"></a>
</p>

<p align="center"><b>SEO local para Google Maps, en código abierto.</b><br>Mira dónde aparece un Perfil de Empresa en Google, por qué, y cuánto cuesta cada lectura antes de gastar un crédito.</p>

<p align="center">
  <a href="https://openmapseo.com/es"><b>Usar en la nube</b></a> ·
  <a href="https://openmapseo.com/es/demo">Demo en vivo</a> ·
  <a href="https://openmapseo.com/es/docs">Documentación</a> ·
  <a href="#alójalo-tú-mismo">Alojarlo tú mismo</a>
</p>

<p align="center"><img src="docs/screenshots/rank-grid.webp" alt="Cuadrícula de posiciones de un dentista de ejemplo en Austin: 49 puntos en el mapa, verdes donde la empresa está en el top 3" width="900"></p>

<p align="center"><a href="README.md">English</a> · <a href="README.pt.md">Português</a> · <b>Español</b></p>

# Open Map SEO

Open Map SEO es una alternativa de código abierto a GBP Check, BrightLocal y Local Falcon. Lee datos públicos de Google Maps, evalúa un perfil de empresa frente a los competidores cercanos, sigue las posiciones en una cuadrícula sobre el mapa y redacta el trabajo: respuestas a reseñas, publicaciones e informes mensuales para el cliente. Nada se publica sin tu aprobación, salvo respuestas a reseñas si activas la respuesta automática.

**Open Map SEO Cloud**, en [openmapseo.com](https://openmapseo.com/es), es la versión alojada: sin servidor, sin cuenta en un proveedor de datos, y cada lectura se paga con créditos prepagos. La misma app es abierta bajo la AGPL-3.0, así que también puedes [ejecutarlo en tu propio servidor](#alójalo-tú-mismo) con tus claves.

Open Map SEO no tiene relación, respaldo ni afiliación con Google, GBP Check, BrightLocal o Local Falcon. Los nombres de productos pertenecen a sus dueños.

## ¿Por qué Open Map SEO?

- **Paga por los datos, no por usuario.** Sin cuota mensual por usuario, hagas una lectura o mil. En la nube compras créditos; si lo alojas tú, pagas cada llamada de datos desde tu propio saldo en DataForSEO.
- **Todo costo se ve antes.** Cada lectura paga muestra su precio antes de ejecutarse y queda en un registro que puedes revisar.
- **Nada sale sin ti.** Las respuestas a reseñas, las publicaciones y los cambios en el perfil quedan como borrador hasta que los apruebes. La única excepción es la respuesta automática, y la activas tú.
- **Hecho para agencias.** Roles en el equipo, marca propia e informes de cliente con enlace privado y PDF.
- **Listo para agentes.** Las herramientas de la cuenta están disponibles por MCP y por una API REST.
- **Tus datos siguen siendo tuyos.** Borra la cuenta entera cuando quieras, o guarda todo en tu propio servidor.

## Funciones

| Función | Qué hace |
| --- | --- |
| **Salud del perfil** | Conecta una empresa por su nombre o enlace de Maps y evalúa el perfil frente a los competidores cercanos. |
| **Cuadrícula de posiciones** | La posición de una palabra clave en una cuadrícula sobre el mapa alrededor de la empresa, una vez o con agenda. |
| **Categorías y palabras clave** | Análisis de categorías a partir de los primeros resultados, volumen local de Google Ads y las palabras que tienen los competidores y tú no. |
| **Posición en Google** | Posiciones orgánicas del sitio de la empresa en Google. |
| **Reseñas y publicaciones** | Borradores de respuesta con el tono de la marca y un calendario mensual de publicaciones. |
| **Alertas del perfil** | Reseñas nuevas o negativas, cambios en la ficha y suspensiones, por correo. |
| **Auditoría del sitio y Search Console** | Velocidad, revisiones en la página y rendimiento de búsqueda del sitio de la empresa. |
| **Búsqueda de leads** | Empresas en Maps para una búsqueda y una ciudad, con enlace al análisis previo de cada una. |
| **Agencias** | Ubicaciones, roles en el equipo, marca propia e informes mensuales para el cliente. |
| **Extensión de Chrome** | Análisis rápido o completo de un negocio, con un clic en la Búsqueda de Google o en Google Maps. |
| **MCP y API** | Llama a las mismas herramientas desde Claude, otro agente o tu propio código. |

### Pantallas

<table>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/competitors.webp"><img src="docs/screenshots/competitors.webp" alt="Competidores"></a><br><b>Competidores</b><br>Quién aparece a tu alrededor, con notas y número de reseñas.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/posts.webp"><img src="docs/screenshots/posts.webp" alt="Calendario de publicaciones"></a><br><b>Calendario de publicaciones</b><br>El mes de publicaciones de Google, del borrador a lo publicado.</td>
  </tr>
  <tr>
    <td width="50%" valign="top"><a href="docs/screenshots/ai-overview.webp"><img src="docs/screenshots/ai-overview.webp" alt="Resumen de IA"></a><br><b>Resumen de IA</b><br>Si las respuestas de IA nombran la empresa y a quién más nombran.</td>
    <td width="50%" valign="top"><a href="docs/screenshots/client-report.webp"><img src="docs/screenshots/client-report.webp" alt="Informe del cliente"></a><br><b>Informe del cliente</b><br>Una página mensual y un PDF con el nombre de tu agencia, listos para compartir.</td>
  </tr>
</table>

<p align="center"><sub>La app en inglés, con datos de ejemplo. Mapas © colaboradores de OpenStreetMap.</sub></p>

Un recorrido con datos de ejemplo corre en [openmapseo.com/es/demo](https://openmapseo.com/es/demo). La lista completa está en [openmapseo.com/es/features](https://openmapseo.com/es/features).

## Inicio rápido

1. Crea una cuenta en [openmapseo.com](https://openmapseo.com/es).
2. Conecta tu empresa por su nombre o enlace de Google Maps. Conectar no gasta créditos.
3. Ejecuta una lectura de salud o una cuadrícula de posiciones. El botón muestra el costo en créditos antes de ejecutar.

¿Prefieres alojarlo tú? Ve a [Alójalo tú mismo](#alójalo-tú-mismo).

## Úsalo con tu agente

Open Map SEO habla el [Model Context Protocol](https://modelcontextprotocol.io). En la app, abre **Conexiones → API y MCP** y crea una clave. Empieza con `oms_` y se muestra una sola vez. La misma pantalla muestra un comando listo para Claude y un bloque JSON para otros clientes MCP.

```bash
curl -X POST https://openmapseo.com/api/account/mcp \
  -H "Authorization: Bearer $OPENMAPSEO_KEY" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

Las herramientas son las acciones de la cuenta que permite el alcance de la clave, como `get_account`, `list_profiles`, `get_credits`, `run_grid` y `run_health`. La clave tiene alcances: `read` para datos guardados, `write` para cambiarlos, `run` para lecturas que gastan créditos. Los mismos nombres funcionan como API REST en `/api/account/v1`. Una clave solo alcanza su propia cuenta. En openmapseo.com, un agente también puede [preparar una compra de créditos](https://openmapseo.com/es/docs/buy-credits). En una instalación propia, usa tu dominio en lugar de `openmapseo.com`.

## Alójalo tú mismo

Necesitas [Docker](https://docs.docker.com/get-docker/).

```bash
git clone https://github.com/marcusbtc/openmapseo openmapseo && cd openmapseo
docker compose up -d
```

Abre http://localhost:3000 y crea la cuenta del dueño. Eso es todo: la base de datos, el secreto de cifrado y las tareas programadas (rondas de la cuadrícula, alertas del perfil, informes de cliente) quedan listos dentro de los contenedores. Pon el usuario y la contraseña de DataForSEO y las demás claves en un archivo `.env` junto al `docker-compose.yml` (copia el [`.env.example`](.env.example)) y ejecuta `docker compose up -d` otra vez.

Los datos de mapa, posiciones y palabras vienen de [DataForSEO](https://dataforseo.com), que cobra cada llamada desde un saldo prepago: crea una cuenta, carga saldo y pon el usuario y la contraseña de API de su panel en `DATAFORSEO_LOGIN` y `DATAFORSEO_PASSWORD`. No hay suscripción.

Una instalación propia no vende nada y no necesita cuenta con nosotros. Docker arranca con `BILLING=off`: toda lectura cuesta 0 créditos, y pagas a DataForSEO y a Google directamente, con tus propias claves.

¿Prefieres no abrir cuentas en los proveedores? Conecta una cuenta de openmapseo.com en **Ajustes → Cuenta de openmapseo.com** y elige qué funciona con ella: datos de mapa y búsqueda, textos con IA o imágenes con IA. Esas lecturas gastan los créditos prepagos de esa cuenta a los precios de la nube, que aparecen antes de cada clic. El resto sigue con tus propias claves. Esto necesita `BILLING=off`.

### Sin Docker

Necesitas [Node.js 22.23.4 o más nuevo](https://nodejs.org). Clona el repositorio como arriba y ejecuta estos pasos dentro de su carpeta.

1. Instala las dependencias.

```bash
npm install
```

2. Crea el archivo `.env`.

```bash
cp .env.example .env
```

Los valores por defecto usan un archivo SQLite en `dados/app.db` y [cuentan créditos](#cuenta-créditos). Una cuenta nueva no tiene ninguno, así que no puede hacer una lectura de pago. Abre el `.env` y define `BILLING="off"` para que toda lectura sea gratis en la app, como hace Docker.

3. Crea la base de datos y compila la app.

```bash
npm run build
```

4. Inicia la app.

```bash
npm start
```

Abre http://localhost:3000. En una instalación nueva, `/` y `/login` llevan a `/setup`, que crea la cuenta del dueño con "Continuar con Google"; así que define antes `GOOGLE_OAUTH_CLIENT_ID` y `GOOGLE_OAUTH_CLIENT_SECRET` (URI de redirección `APP_URL` + `/api/auth/callback/google`). Para usar otro puerto, ejecuta `npm start -- -p 3143`. Sin las credenciales de DataForSEO no se ejecuta ninguna lectura paga, y pantallas como la cuadrícula de posiciones y la salud del perfil muestran datos de ejemplo, así que puedes explorar gratis.

Para trabajar en el código, ejecuta `npm run dev` en lugar de los pasos 3 y 4. `npm run setup` es una alternativa interactiva al paso 2: pregunta si es SQLite o Postgres y la dirección pública, escribe el `.env` con un `APP_SECRET` nuevo y crea la base de datos. Cuando ya existe un `.env`, cambia solo las respuestas que des y conserva el secreto en uso y todas las demás líneas.

### Configuración

Todas las variables están explicadas en [`.env.example`](.env.example). Las que importan primero:

| Variable | Para qué |
| --- | --- |
| `DATABASE_URL` | `file:./dados/app.db` (SQLite, por defecto) o `postgresql://…` |
| `APP_SECRET` | Cifra las claves y los tokens guardados. 32 o más caracteres aleatorios. Vacío: la app escribe uno aleatorio en `dados/.segredo`. |
| `APP_URL` | Dirección pública, usada en los retornos de OAuth y los enlaces canónicos |
| `DATAFORSEO_LOGIN`, `DATAFORSEO_PASSWORD` | Datos reales, cobrados por llamada desde tu saldo en DataForSEO. Cada llamada registra su costo. |
| `BILLING` | `off` hace gratis toda lectura; la app muestra "lecturas ilimitadas" en vez del saldo. Docker usa `off` cuando está vacío. Cualquier otro valor, como `on`, o vacío sin Docker: la app [cuenta créditos](#cuenta-créditos). Solo con `off` se puede conectar una cuenta de openmapseo.com. |
| `OPENMAPSEO_ADMINS` | Correos de los admins, separados por comas. Ven las pantallas de admin y reciben los reportes de errores. |
| `BUG_REPORTS_EMAIL`, `TELEGRAM_BOT_TOKEN`, `BUG_REPORTS_TELEGRAM_CHAT_ID` | Opcional. A dónde llega "Informar un error": correos separados por comas (vacío: `OPENMAPSEO_ADMINS`) y un grupo de Telegram. El bot debe estar en el grupo, y el id del grupo empieza con `-`. |
| `CRON_SECRET` | Protege las rutas programadas de abajo |
| `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET` | "Continuar con Google", la única forma de registrarse y entrar, y "Conectar con Google" (Perfil de Empresa y Search Console). URIs de redirección: `/api/auth/callback/google` y `/api/app/connect/google-empresa/callback` |
| `BETTER_AUTH_SECRET` | Firma las sesiones de inicio de sesión. 32+ caracteres aleatorios. Vacío: derivado de `APP_SECRET`. |
| `SOURCE_CODE_URL` | Enlace a tu código fuente en el pie del sitio (sección 13 de la AGPL) |
| `SCRIPT_HOSTS` | Direcciones de los scripts que tu proxy añade a las páginas, separadas por comas, como `https://static.cloudflareinsights.com`. El navegador ejecuta solo los scripts de la app y estos. |
| `SCRIPT_POLICY` | `report-only` ejecuta también los scripts que no están en la lista y muestra un aviso en la consola del navegador por cada uno. Úsalo cuando tu proxy añade un script sin dirección. Vacío: se bloquean. |
| `GOOGLE_MAPS_BROWSER_KEY` | Opcional. Clave de la Google Maps JavaScript API para el mapa del preanálisis completo. El navegador ve esta clave, así que restríngela a tu dirección y a esa API. Vacía, o rechazada por Google: el mapa usa OpenStreetMap. |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Opcional. Textos con IA: borradores de publicaciones, respuestas a reseñas, descripciones e ideas. También puedes guardar una clave de Claude, OpenAI o Gemini en **Ajustes → IA**; la clave guardada tiene prioridad. Modelo por defecto: `claude-haiku-5-5`. |
| `GEMINI_API_KEY`, `GEMINI_IMAGE_MODEL` | Opcional. Imágenes de publicación con IA: "Generar imagen con IA" en el editor de publicaciones y en "Llenar el mes". Una clave de Gemini guardada en Ajustes también activa las imágenes y tiene prioridad. Sin clave, la acción se oculta. Modelo por defecto: `gemini-3.1-flash-image`. |

### Cuenta créditos

Esto es para quien comparte una instalación con otras personas. Cuando está encendido, cada cuenta tiene un saldo, cada lectura de pago le quita créditos, y en cero la app rechaza la lectura. Las pantallas que no cuestan nada siguen funcionando. Está encendido cuando `BILLING` está vacío. En Docker, escribe `BILLING=on`.

Una cuenta nueva empieza con 0 créditos. Quien cuida el servidor agrega más, en la carpeta de la app:

```bash
npm run credits:adjust -- --email ada@example.com --credits 500 --reason top-up-1
```

Con Docker, pon `docker compose exec sistema` delante de esa línea. Cada motivo (`--reason`) agrega créditos a una cuenta una sola vez, así que escribe uno nuevo cada vez. Para dejar de contar, define `BILLING=off` y arranca la app de nuevo. Los saldos y el historial se quedan.

### En producción

**Docker.** `docker compose up -d` primero ejecuta `prepare`, un paso único que crea los secretos generados y aplica el esquema de la base, y después levanta la app y `agenda`, que llama a las tareas programadas de abajo. Si `prepare` falla, por ejemplo en un cambio de esquema que perdería datos, la app arranca igual con el esquema anterior de la base, `prepare` queda en `Exited (1)` y `docker compose logs prepare` muestra el motivo. Los datos viven en el volumen `dados`, junto con el secreto de cifrado generado; el `CRON_SECRET` generado vive en el volumen `segredos`. Los valores del `.env` tienen prioridad sobre los generados. Para publicar con un Cloudflare Tunnel, define `COMPOSE_PROFILES=tunel` y apunta `CLOUDFLARED_TOKEN_FILE` al archivo del token; en Cloudflare, dirige el dominio a `http://sistema:3000`. Define `PORTA_PUBLICA` (por ejemplo `127.0.0.1:3015`) para cambiar dónde escucha la app en el servidor. Para usar un Postgres que corre fuera de este compose, como una base creada en tu panel de hosting, apunta `DATABASE_URL` a ella, define `DATABASE_NETWORK` con su red Docker (por ejemplo `shared-db`) y `DATABASE_NETWORK_EXTERNAL=true`. La app se ejecuta como el usuario `node` (1000:1000), y cada inicio le entrega los archivos de `dados`. [`docs/architecture.md`](docs/architecture.md) dice qué cambia con una carpeta de tu servidor, con `user:` y con una base de datos en otro lugar. Mira el [`Dockerfile`](Dockerfile) y el [`docker-compose.yml`](docker-compose.yml).

**Tareas programadas sin Docker.** Llama a estas rutas con `Authorization: Bearer $CRON_SECRET`:

```bash
7 * * * *    curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<dominio>/api/cron/scheduled-runs
5 */2 * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<dominio>/api/cron/profile-alerts
30 12 * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<dominio>/api/cron/client-reports
*/5 * * * *  curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<dominio>/api/cron/scheduled-posts
17 * * * *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<dominio>/api/cron/profile-protection
```

**Copias de seguridad (SQLite).** `npm run backup` escribe una copia con fecha y hora en `BACKUP_DIR` y conserva las `BACKUP_KEEP` más nuevas (14 por defecto). Pon `BACKUP_DIR` en otro disco y ejecútalo desde cron. `npm run backup:verify` revisa la copia más nueva. Para restaurar, detén la app y ejecuta `npm run backup:restore -- <archivo> --app-stopped`; la base anterior queda guardada al lado. Con Postgres, usa las copias de tu proveedor.

**Actualizaciones.** Haz una copia de seguridad antes y ejecuta `git pull`. Con Docker, ejecuta `docker compose up -d --build`. Sin Docker, ejecuta `npm install` y `npm run build`, y reinicia la app. Los dos caminos ejecutan `scripts/db.mjs`, que aplica el schema nuevo de la base de datos.

**Si vendías créditos con tu propia clave de Stripe.** La app ya no recibe pagos: no hay compra, renovación, recibo ni reembolso. Antes de actualizar, cancela todas las suscripciones activas en el panel de Stripe, en el momento y no al final del mes. Stripe sigue cobrando un plan que queda activo, y la app ya no suma sus créditos. Cancela antes de actualizar, y no después: una cuenta con un plan que la app todavía ve como activo no se puede borrar. Después de actualizar, quita las claves de Stripe del `.env` y borra el webhook en Stripe. Los saldos y el historial se quedan, y las personas gastan sus créditos como antes. Una cuenta ya no espera un primer pago para abrirse. Para seguir vendiendo, quédate en la versión que tienes.

**Salud.** `GET /api/health` responde 200 cuando la base de datos responde.

**Errores.** Los errores del servidor salen por stderr, una línea JSON por error.

**Admins.** Todos entran con Google. Pon el correo de Google del admin en `OPENMAPSEO_ADMINS`; no hay contraseña que restablecer.

## Código abierto o nube

Open Map SEO es abierto bajo la [AGPL-3.0](LICENSE). Las dos versiones son la misma app, con todas las funciones. La nube vende créditos y se encarga de la instalación y de las cuentas en los proveedores.

| | Nube | Instalación propia |
| --- | --- | --- |
| Instalación | Crea la cuenta y úsalo | Docker o Node.js en tu servidor |
| Datos de mapa, posiciones y palabras | Incluidos, pagados por lectura con créditos prepagos | Tu cuenta de DataForSEO, cobrada por llamada, o una cuenta de openmapseo.com |
| Créditos | Prepagos, con un plan mensual o un solo pago | Nada que comprar. Toda lectura con tus propias claves es gratis en la app, o [cuentas créditos](#cuenta-créditos) para cada cuenta |
| Registro, correo y login con Google | Listos | Tú configuras el correo y la app OAuth de Google |
| Rondas programadas, alertas e informes | Listos | Incluidos en Docker, o con tu cron |
| Actualizaciones y copias de seguridad | Las hacemos nosotros | Tú actualizas y haces las copias |
| Dónde viven tus datos | En nuestros servidores | En tu servidor, SQLite o Postgres |

## Desarrollo

Instala los paquetes de la extensión una vez. La revisión de tipos y las pruebas los usan.

```bash
npm install --prefix extension
```

Después ejecuta las revisiones.

```bash
npm run typecheck
npm run lint
npm test          # algunas pruebas necesitan los binarios sqlite3 y pdftotext
npx next build
```

### Estructura del proyecto

```text
src/
  app/          solo las rutas de Next.js: páginas, layouts y route handlers
  features/     una carpeta por función del producto: pantallas, server actions, lógica, estilos y pruebas juntos
                (health, grid, reviews, posts, competitors, keywords, credits, connections, team, site, ...)
  platform/     infraestructura común: login y sesión, base de datos, i18n, cifrado de secretos,
                cliente de la API de Google Business, cliente de DataForSEO, correo, uploads, config
  ui/           el armazón de la app (barra lateral, encabezados, íconos), estados comunes y estilos globales
  demo/         datos y componentes de ejemplo de las páginas de demostración
  generated/    cliente de Prisma, generado por scripts/db.mjs (no se edita a mano)
messages/       textos de la interfaz en en, pt-BR y es
prisma/         schema de la base de datos
scripts/        scripts de instalación, base de datos, copias y admin
extension/      la extensión de Chrome
```

Una función importa de `platform/` y `ui/`, y de otra función solo a través de las funciones que exporta. Las pruebas están junto al archivo que prueban, como `*.test.ts`, y `npm test` las encuentra solo. El código está en inglés; la interfaz sale en inglés, portugués y español (`messages/`). Las notas de arquitectura están en [`docs/architecture.md`](docs/architecture.md).

## Contribuciones

Las contribuciones son bienvenidas. Lee [`CONTRIBUTING.md`](CONTRIBUTING.md) antes de abrir un pull request. Reporta vulnerabilidades en privado, como explica [`SECURITY.md`](SECURITY.md), y no en un issue público. Todos los que participan siguen el [Código de Conducta](CODE_OF_CONDUCT.md).

## Licencia

Open Map SEO tiene licencia [GNU Affero General Public License v3.0 only](LICENSE), de Meridian AI Labs, LLC. Puedes usarlo, cambiarlo y alojarlo. Si ofreces una versión modificada como servicio a otras personas, debes ofrecerles su código fuente (sección 13).

El [`NOTICE`](NOTICE) agrega un término de atribución (sección 7(b)): las copias y versiones modificadas mantienen "Based on Open Map SEO by Meridian AI Labs, LLC" visible en su interfaz, por ejemplo en el pie de página.

Meridian AI Labs, LLC también licencia Open Map SEO en términos comerciales, para quien lo cambia y no quiere publicar sus cambios, lo vende con su propia marca sin la atribución, lo integra en un producto cerrado o no puede usar software AGPL. Mira el [`COMMERCIAL.md`](COMMERCIAL.md).

El nombre, el logo y los íconos de Open Map SEO son marcas y no tienen licencia AGPL. Mira el [`TRADEMARKS.md`](TRADEMARKS.md). El código y los materiales de terceros conservan sus propias licencias, listadas en [`THIRD_PARTY.md`](THIRD_PARTY.md).

<p align="right"><a href="#open-map-seo">↑ Volver arriba</a></p>
