# Gladys Trafikverket Train

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-trafikverket-train?sort=semver)](https://github.com/William-De71/gladys-trafikverket-train/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-trafikverket-train/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-trafikverket-train/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Trafikverket Train para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para los **trenes suecos**, a través de la API abierta de **Trafikverket** (la administración sueca de transportes): los próximos trenes de tus estaciones en tiempo real, con su retraso, su vía y los suprimidos, y los mensajes de las pantallas de tus estaciones, con escenas y widgets de panel. Lee la API abierta de Trafikverket (datos bajo CC0) con tu clave personal gratuita.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Integración comunitaria, sin afiliación con Trafikverket ni respaldo de su parte. **Nunca probada con una clave real por ahora**: escrita a partir de los formatos documentados de la API (pytrafikverket, la biblioteca de Home Assistant, y tagradar); cuéntanos lo que ves.

## Funciones

- **Un dispositivo por estación seguida** (tres en el formulario, hasta 10 más con el botón **Añadir una estación**), indicada por signatura («Cst», «G») o por nombre, y filtrada por **producto u operador** («Pendeltåg», «SJ») y **dirección** (el destino o una estación donde para el tren): próximo tren con su retraso y su vía, espera de los dos próximos trenes, retraso del próximo.
- **Los mensajes de cada estación** en su dispositivo: los textos de sus pantallas, avisos por megafonía y paneles de andén, en una línea, y su número en curso.
- **Tiempo real**: la hora prevista y el retraso tal como los da Trafikverket, los cambios de vía («Spårändrat»), los trenes suprimidos.
- **6 disparadores de escena**, **2 acciones de escena** y **2 widgets de panel** (abajo).
- Una petición por estación seguida, cada minuto por defecto (30 s a 5 min, cada 10 min de noche cuando no se anuncia ningún tren), mensajes cada 5 minutos, siempre por debajo de un presupuesto de 150 peticiones cada 5 minutos; las estaciones de Trafikverket se guardan en `/data`.
- Botones de configuración: probar la conexión, buscar una estación (con su signatura), añadir / quitar / listar estaciones, diagnóstico.
- Cuatro idiomas en todas partes: inglés, francés, alemán, español.

## Funcionamiento

![Arquitectura: Gladys habla con el contenedor de la integración, que lee la API abierta de Trafikverket por Internet con tu clave (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[Gladys Assistant] <-->|REST /api/integration/v1/* + WebSocket| I[contenedor gladys-trafikverket-train]
  I -->|HTTPS POST, consulta XML, clave LOGIN| A[api.trafikinfo.trafikverket.se/v2/data.json<br/>TrainStation, TrainAnnouncement, TrainStationMessage]
  I --- D[(/data<br/>estaciones, eventos vistos)]
```

Al arrancar, la integración lee las estaciones anunciadas (`TrainStation`, esquema 1.5) y resuelve lo que has escrito: «Cst», «Stockholm C» o «Stockholms central» es la estación `Cst`. Después lee las próximas salidas de cada estación seguida (`TrainAnnouncement`, esquema 2.0, `ActivityType` «Avgang») a su propio ritmo, una petición por estación, y conserva los trenes de los productos y la dirección elegidos; cada 5 minutos lee los mensajes de cada estación (`TrainStationMessage`). Cada lectura se compara con la anterior para disparar las escenas. Cada petición es una consulta XML enviada a la API, con cada texto escapado; la respuesta es JSON.

```mermaid
sequenceDiagram
  participant U as Usuario
  participant G as Gladys
  participant I as Integración
  participant A as API de Trafikverket
  I->>A: estaciones (una vez por semana)
  I->>G: dispositivos descubiertos (estaciones)
  U->>G: crea «Trafikverket Stockholm C (Pendeltåg → Uppsala)»
  G->>I: device-created
  loop cada minuto (salidas), cada 5 minutos (mensajes)
    I->>A: salidas y mensajes de cada estación seguida
    A-->>I: respuestas
    I->>G: estados (próximo tren, esperas, retraso, tráfico)
    I->>G: eventos de escena (salida próxima, suprimido, retraso, vía, mensaje…)
  end
  G->>I: widget-get / acción de escena
  I-->>G: contenido de la última lectura (releída si tiene más de 90 s)
```

### Transporte

Solo nube (`"transports": ["cloud"]`): el catálogo muestra la insignia de nube. La integración contacta con `api.trafikinfo.trafikverket.se` con tu clave; solo se piden las estaciones seguidas. El flujo en directo (SSE) de la API no se usa. No hay acceso local, así que no hay botón «Preferir la conexión local».

## Dispositivos y funciones

| Dispositivo               | Función                      | Categoría / tipo             | Valores                                                               |
| ------------------------- | ---------------------------- | ---------------------------- | --------------------------------------------------------------------- |
| Trafikverket \<estación\> | Próximo tren                 | `text` / `text`              | «SJ Regional 3529 → Karlstad C · 11 min (+8 min de retraso) · vía 15» |
| Trafikverket \<estación\> | Espera, espera del siguiente | `duration` / `integer`       | 0 … 180 min                                                           |
| Trafikverket \<estación\> | Retraso                      | `duration` / `integer`       | 0 … 180 min                                                           |
| Trafikverket \<estación\> | Tráfico                      | `text` / `text`              | «Información: Signalfel mellan Stockholm C och Uppsala C»             |
| Trafikverket \<estación\> | Mensajes en curso            | `counter-sensor` / `integer` | 0 … 20                                                                |

De noche, sin ningún tren, las esperas conservan su último valor (un 0 anunciaría un tren ahora); el retraso solo se publica cuando Trafikverket da una hora prevista.

## Disparadores, acciones de escena y widgets

![Los dos widgets: el panel de salidas de Stockholm C y los mensajes de dos estaciones (ilustración generada, no una captura de pantalla)](docs/assets/widgets.es.png)

**Disparadores de escena** (una vez por transición; la primera lectura sirve de referencia y no lanza nada):

- **Tren a punto de salir**: un tren de una estación seguida sale dentro de 2, 5, 10, 15, 20 o 30 minutos, según su hora estimada. Filtros: estación, minutos.
- **Tren suprimido**: un tren de las dos próximas horas en una estación seguida se suprime. Filtro: estación.
- **Tren con retraso**: el retraso de un tren de las dos próximas horas llega a 5, 10, 15 o 30 minutos. Filtros: estación, retraso alcanzado.
- **Cambio de vía**: un tren de las dos próximas horas sale de otra vía. Filtro: estación.
- **Mensaje en una estación**: se publica un mensaje de las pantallas, avisos o paneles de andén de una estación seguida. Filtros: estación, tipo.
- **Mensaje terminado**: ha terminado. Filtros: estación, tipo.

**Acciones de escena**: **próximos trenes** de una estación (tren, destino, espera, hora, vía, retraso, el siguiente, una frase) y **mensajes de una estación** (estado, número, título, texto, una frase).

**Widgets**: **Salidas Trafikverket** (una estación seguida, varias en una misma lista o cualquier estación escrita en los ajustes) y **Mensajes Trafikverket** (tus estaciones, o las pantallas de todas las estaciones suecas).

Ejemplos:

- Cuando **el pendeltåg a Märsta sale de Stockholm C dentro de 10 minutos** → encender en verde la lámpara de la entrada.
- Cuando **tu tren se suprime**, **lleva 15 minutos de retraso** o **cambia de vía** → enviar `{{triggerEvent.data.summary}}` a tu teléfono.
- Cada día laborable a las 7:30 → **leer los próximos trenes** de tu estación y que el altavoz de la cocina diga el `summary`.

## Requisitos

- Gladys Assistant **5.3.0** o posterior (widgets y disparadores de escena de las integraciones externas, palabras clave y países del catálogo de Gladys 5.3). Las instancias más antiguas no pueden instalar la integración.
- Una clave personal gratuita de la API abierta de Trafikverket: regístrate en el [portal de datos de Trafikverket](https://data.trafikverket.se/) y copia tu clave.

## Instalación

- **Desde la tienda** de Gladys (Integraciones → Integraciones externas), con un clic, una vez indexada.
- **Desde la URL del repositorio**: `https://github.com/William-De71/gladys-trafikverket-train`.
- **Modo desarrollador**: construye la imagen en local (`docker build -t gladys-trafikverket-train .`) e instálala desde Gladys.

## Configuración

| Campo                     | Descripción                                                                                      |
| ------------------------- | ------------------------------------------------------------------------------------------------ |
| Clave de API              | Tu clave personal de la API abierta de Trafikverket (secreta).                                   |
| Estación (1 a 3)          | Una signatura («Cst», «G») o un nombre («Stockholm C», «Göteborg C»).                            |
| Tipos de tren             | «Pendeltåg», «SJ Snabbtåg», «SJ \| Mälartåg». Vacío: todos los trenes.                           |
| Dirección                 | Estaciones a las que va el tren o en las que para: «Uppsala \| Märsta». Vacío: todos los trenes. |
| Lectura de las estaciones | 30 s, 1 min (por defecto), 2 min o 5 min.                                                        |
| Idioma de los textos      | Nombres de los dispositivos, resúmenes y salidas de las escenas.                                 |

Botones: **Probar la conexión**, **Buscar una estación** (nombre y signatura de cada estación encontrada), **Añadir una estación**, **Quitar una estación**, **Listar las estaciones** (las estaciones además de las tres del formulario, guardadas en la configuración de Gladys) y **Diagnóstico** (escribe las estaciones, los últimos trenes, los mensajes, los errores y las peticiones en la pestaña Registros, nunca la clave).

## Uso

1. Introduce tu clave de API y de una a tres estaciones — más con **Añadir una estación** — (con sus tipos de tren y su dirección si quieres) y guarda.
2. En la pestaña **Descubrir**, crea los dispositivos «Trafikverket …».
3. Añade los widgets **Salidas Trafikverket** y **Mensajes Trafikverket** a un panel, y crea escenas con los disparadores de arriba.

## Desarrollo

```bash
npm install
npm test                       # node --test, nunca toca la red
npm run lint && npm run format:check
npx github:GladysAssistant/integration-store . --skip-image-check
scripts/build-cover.sh         # cover.jpg a partir de docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<lang>.png
node .github/scripts/release.mjs next
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR`; `TRAFIKVERKET_API_URL` dirige la integración a otra dirección (un simulador); `DEBUG=gladys-integration-sdk` muestra los registros del SDK y comprueba cada contenido de widget. Las pruebas usan respuestas inventadas a partir de los formatos documentados de la API (`test/fixtures/`): la integración nunca se ha ejecutado con una clave real. Las reglas del proyecto están en [CLAUDE.md](CLAUDE.md).

## Proceso de publicación

![Cadena de publicación (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` lanza la CI y luego calcula la versión a partir de los [Conventional Commits](https://www.conventionalcommits.org/) desde la última etiqueta: `feat` → menor, `fix` / `perf` → parche, `!` o `BREAKING CHANGE` → mayor (una menor antes de 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` por sí solos no publican nada. Se genera la sección del changelog, se sube la etiqueta, se construye la imagen multiarquitectura, después `main` recibe el commit de publicación, se crea la GitHub Release y un último job comprueba la imagen pública, el validador de la tienda y el topic.

- El título de la pull request se convierte en el commit squash y luego en la línea del changelog: escríbelo en inglés, para el usuario (`pr-title.yml` lo comprueba). No edites nunca `CHANGELOG.md` a mano.
- La 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar nada.
- **Rama protegida**: unos rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La publicación hace push con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución lanzada desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la publicación los llama, o lánzelos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una publicación.
- Tras la primera publicación, haz público el paquete de `ghcr.io` (Package settings → Change visibility), o Gladys no podrá descargarlo.

## Solución de problemas

Consulta [docs/es.md](docs/es.md#solución-de-problemas). Informa de los problemas con las versiones de Gladys y de la integración, la estación afectada y las líneas del botón **Diagnóstico**.

## Contribuir

Las issues y pull requests son bienvenidas. Ejecuta `npm run format:check && npm run lint && npm test` antes de abrir una pull request, y no cambies ningún identificador externo ni ninguna clave guardada (consulta [CLAUDE.md](CLAUDE.md)).

## Seguridad

Consulta [SECURITY.md](SECURITY.md): informa de las vulnerabilidades en privado. Gladys guarda la clave de API como secreto, solo se envía a la API de Trafikverket (dentro de la consulta XML) y nunca se escribe en los registros; la integración se ejecuta en solo lectura, sin ser root, en su contenedor.

## Capturas pendientes

Las imágenes de arriba son ilustraciones, no capturas de pantalla. Las capturas reales irán en `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licencia

[Apache License 2.0](LICENSE) — consulta también [NOTICE](NOTICE). Las estaciones, salidas y mensajes proceden de la API abierta de Trafikverket, publicada bajo CC0 y leída con tu propia clave: los widgets indican la fuente y la hora de cada lectura. Gracias a la documentación y al SDK de Gladys, a Trafikverket por sus datos abiertos, y a pytrafikverket y tagradar (MIT) por documentar las consultas.
