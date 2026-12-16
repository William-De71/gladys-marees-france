# Gladys Marées France

[English](README.md) · [Français](README.fr.md) · [Deutsch](README.de.md) · **Español**

[![Licencia: Apache-2.0](https://img.shields.io/badge/licencia-Apache--2.0-blue.svg)](LICENSE)
[![Última versión](https://img.shields.io/github/v/release/William-De71/gladys-marees-france?sort=semver)](https://github.com/William-De71/gladys-marees-france/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/William-De71/gladys-marees-france/release.yml?branch=main&label=CI)](https://github.com/William-De71/gladys-marees-france/actions/workflows/release.yml)
[![Gladys](https://img.shields.io/badge/Gladys-%E2%89%A5%205.3.0-2f6fb5)](https://gladysassistant.com)

![Marées France para Gladys Assistant](cover.jpg)

Integración externa de [Gladys Assistant](https://gladysassistant.com) para las **mareas de los puertos franceses**: horas y alturas de pleamares y bajamares, coeficientes y la altura del agua en todo momento, calculados en local con datos abiertos: las constantes de mareógrafos de [TICON-4](https://www.seanoe.org/data/00980/109129/) y los niveles de referencia publicados por el [SHOM](https://www.data.gouv.fr/datasets/references-altimetriques-maritimes) (Francia metropolitana y ultramar). Las escenas se activan antes de cada marea o en las mareas vivas, y tres widgets muestran la curva del día, las próximas mareas y los coeficientes.

Documentación de usuario: [English](docs/en.md) · [Français](docs/fr.md) · [Deutsch](docs/de.md) · [Español](docs/es.md).

> Integración comunitaria, sin afiliación con el SHOM ni respaldo suyo. No son predicciones oficiales: no las use nunca para navegar.

## Funciones

- Hasta **5 puertos** entre 190: elegidos en una lista desplegable o por su nombre (búsqueda sin acentos ni mayúsculas), nunca JSON. 82 tienen su propio mareógrafo; los otros 108, marcados con **≈**, se deducen de un puerto vecino.
- Un **dispositivo por puerto**: altura del agua actual, marea subiendo o bajando, próxima marea en texto, minutos hasta la próxima pleamar y bajamar y sus alturas, coeficiente de la próxima pleamar y coeficiente máximo de mañana.
- **2 disparadores de escena** (pleamar o bajamar en N minutos o ahora; marea viva de coeficiente ≥ N), **1 acción de escena** (leer la próxima marea) y **3 widgets** (abajo).
- **Sin red ni cuenta**: las mareas se calculan en el contenedor, cada día, y los estados cada minuto.
- Cuatro idiomas en todas partes: inglés, francés, alemán, español.

## Funcionamiento

![Arquitectura: Gladys dialoga con el contenedor de la integración, que calcula las mareas con los datos que incluye (ilustración)](docs/assets/architecture.svg)

```mermaid
flowchart LR
  G[(Gladys)] -- "REST /api/integration/v1/* + WebSocket" --> I[contenedor gladys-marees-france]
  I -- "dispositivos, estados, eventos de escena, widgets" --> G
  T["TICON-4: constantes de 80 mareógrafos"] --> I
  L["SHOM: niveles de referencia de los puertos"] --> I
  I --> D[("/data: eventos ya disparados")]
```

De la configuración a un estado:

```mermaid
sequenceDiagram
  participant U as Usuario
  participant G as Gladys
  participant I as Integración
  U->>G: elige «Brest» en la configuración
  G->>I: configuración actualizada
  I->>I: calcula mareas, alturas, coeficientes
  I->>G: dispositivo «Marea Brest» descubierto
  U->>G: Descubrir, y añade el dispositivo
  G->>I: dispositivo creado
  I->>G: todos sus estados
  loop cada minuto
    I->>G: cuentas atrás, altura (pasos de 5 min)
    I->>G: eventos de escena alcanzados (una vez)
  end
```

El cálculo es una predicción armónica ([neaps](https://github.com/openwatersio/neaps), MIT) con las constantes de los mareógrafos (TICON-4, CC BY 4.0, a través de la [base slackwater](https://github.com/openwatersio/slackwater-database)). Las alturas se refieren al cero hidrográfico gracias al nivel medio que el SHOM publica con la Licence Ouverte 2.0. Los coeficientes siguen su definición, a partir de la marea semidiurna de Brest. Un puerto sin mareógrafo (≈) toma la marea de un vecino, desplazada en el tiempo y escalada entre sus niveles de referencia.

Precisión, frente a 8 días de predicciones oficiales: 5 minutos (13 como máximo) y 3 cm en Brest, coeficientes a 2 puntos; 10 minutos (26 como máximo) y 1 cm en Fort-de-France. Para los puertos aproximados, las pruebas entre mareógrafos dan una mediana de 4 minutos y 5 cm, con diferencias que pueden superar los 20 minutos en algunos lugares. La meteorología (viento, presión) nunca se tiene en cuenta.

### Transporte

`transports: ["local"]`: la integración nunca usa la red, todos sus datos están en la imagen.

## Dispositivos y funciones

| Función                                | Categoría / tipo             | Unidad  |
| -------------------------------------- | ---------------------------- | ------- |
| Altura del agua                        | `level-sensor` / `decimal`   | m       |
| Marea (subiendo / bajando)             | `text` / `text`              | —       |
| Próxima marea (en texto)               | `text` / `text`              | —       |
| Pleamar en / Bajamar en                | `duration` / `integer`       | minutos |
| Altura de la próxima pleamar / bajamar | `level-sensor` / `decimal`   | m       |
| Coeficiente, coeficiente máximo mañana | `counter-sensor` / `integer` | —       |

Un dispositivo «Marea &lt;puerto&gt;» por puerto, con un identificador externo basado en el código SHOM del puerto (`BREST`, `FORT-DE-FRANCE`). Los coeficientes solo existen para los puertos del canal de la Mancha y del Atlántico. Las alturas son sobre el cero hidrográfico.

## Disparadores, acciones de escena y widgets

![Los tres widgets: marea del día con su curva, próximas mareas, coeficientes (ilustración generada, no una captura de pantalla)](docs/assets/widgets.es.png)

**Widgets**: Marea del día (altura del agua, tendencia, próxima marea, coeficiente, curva del día con sus pleamares y bajamares), Próximas mareas (las ocho siguientes, fechadas, con su coeficiente), Coeficientes de marea (dos semanas en barras, pico y próxima marea viva). Ajuste común: el puerto (vacío = el primero de la configuración).

**Disparadores**:

- **Marea: pleamar o bajamar** — a la hora de la marea o de 15 min a 6 h antes; filtros puerto y tipo de marea.
- **Marea: marea viva** — una pleamar de coeficiente ≥ 70 a 115, a su hora o hasta el día antes; se da la bajamar siguiente (marisqueo).

**Acción**: leer la próxima marea (pleamar, bajamar o la próxima) de un puerto, con un resumen listo para un mensaje.

Ejemplos:

- 1 h antes de la pleamar en Saint-Malo → enviar «Pleamar a las 10:40 (10,49 m, coef. 56)» por Telegram.
- El día antes de una marea viva de coeficiente ≥ 95 → avisar a la familia con la hora de la bajamar, para el marisqueo.
- En la bajamar → cerrar la persiana del pontón (u otro dispositivo).

## Requisitos

- Gladys Assistant **5.3.0** o más reciente (palabras clave y países del catálogo de Gladys 5.3, widgets y escenas): las instancias más antiguas no pueden instalar la integración.
- Sin acceso a Internet, sin cuenta ni clave.

## Instalación

- **Desde la tienda**: Integraciones → Marées France → Instalar.
- **Desde la URL del repositorio**: Integraciones → integración externa → `https://github.com/William-De71/gladys-marees-france`.
- **Modo desarrollador**: ejecute `npm start` con las variables que da Gladys (ver Desarrollo).

## Configuración

| Campo                | Por defecto | Función                                                                   |
| -------------------- | ----------- | ------------------------------------------------------------------------- |
| Puerto               | —           | El puerto principal, en la lista (escriba sus primeras letras)            |
| Otros puertos        | —           | Hasta cuatro más, por nombre, separados por comas (`Saint-Malo, Roscoff`) |
| Idioma de los textos | automático  | Nombres de dispositivos, estados de texto y resúmenes de escenas          |

Botones: **Buscar un puerto** (comprueba un nombre), **Volver a calcular**, **Diagnóstico** (escribe el estado de la integración en la pestaña Registros, para adjuntar a un informe de error: Gladys no pasa `DEBUG` al contenedor).

## Uso

1. Elija un puerto, y quizá otros por su nombre.
2. **Descubra** y añada los dispositivos «Marea …».
3. Añada los widgets a un panel y cree escenas con los disparadores y la acción.

## Desarrollo

```bash
npm install
npm test                       # node --test, nunca toca la red
npm run lint                   # ESLint
npm run format:check           # Prettier
npx github:GladysAssistant/integration-store . --skip-image-check
node scripts/build-ports.mjs  # datos de los puertos, desde datos abiertos (ver el script)
scripts/build-cover.sh         # cover.jpg desde docs/assets/cover.svg
docs/illustrations/render.sh   # docs/assets/widgets.<idioma>.png
```

En local, el SDK lee `GLADYS_HOST_API_URL`, `GLADYS_INTEGRATION_TOKEN` y `GLADYS_INTEGRATION_SELECTOR` (proporcionadas por Gladys en modo desarrollador); `TZ` fija la zona horaria. `DEBUG=gladys-integration-sdk` muestra los registros del SDK.

Las pruebas comparan el cálculo local con las predicciones oficiales grabadas para Brest y Fort-de-France, y cubren los 190 puertos, días locales y cambio de hora, dispositivos (los campos que exige la pantalla de descubrimiento), eventos de escena (una sola vez, margen de 10 min), widgets (`validateWidgetContent`), manifiesto, cuatro idiomas, script de release y la integración completa frente al Gladys falso del SDK. `test/structure.test.js` congela todas las claves guardadas por los usuarios, códigos de puerto incluidos.

## Proceso de release

![Pipeline de release (ilustración)](docs/assets/release-pipeline.svg)

Cada fusión en `main` lanza la CI y calcula la versión según los [Conventional Commits](https://www.conventionalcommits.org/) desde la última etiqueta: `feat` → menor, `fix` / `perf` → parche, `!` o `BREAKING CHANGE` → mayor (una menor mientras sea inferior a 1.0.0); `docs`, `chore`, `ci`, `test`, `style`, `refactor`, `build` solos no publican nada. Se genera la sección del changelog, se empuja la etiqueta, se construye la imagen multiarquitectura, luego `main` recibe el commit de release, se crea la GitHub Release y un último job comprueba la imagen pública, el validador de la tienda y el topic.

- El título de la pull request se convierte en el commit squash y luego en la línea del changelog: escríbalo en inglés, para el usuario (`pr-title.yml` lo comprueba). Nunca edite `CHANGELOG.md` a mano.
- 1.0.0 es una decisión: Actions → Release → Run workflow con `release-as: 1.0.0`. `dry-run` muestra la versión y las notas sin publicar nada.
- **Rama protegida**: unos rulesets exigen una pull request en `main` y bloquean las etiquetas `v*`; solo pasan el mantenedor y las deploy keys. La publicación hace push con la deploy key del entorno `release` (secreto `RELEASE_DEPLOY_KEY`, solo `main`): una ejecución lanzada desde otra rama nunca la obtiene. `build.yml` y `github-release.yml` no arrancan con una etiqueta: la publicación los llama, o lánzelos a mano (Actions → Run workflow, con `version` para la imagen) para terminar una publicación.
- Tras la primera release, haga público el paquete `ghcr.io` (Package settings → Change visibility); si no, Gladys no puede descargarlo.

## Solución de problemas

Ver [docs/es.md](docs/es.md#solución-de-problemas). Informe de los problemas con las versiones de Gladys y de la integración, el puerto afectado y la salida del botón **Diagnóstico** (pestaña Registros).

## Contribuir

Issues y pull requests bienvenidos. Ejecute `npm run format:check && npm run lint && npm test` antes de abrir una pull request, y mantenga sin cambios todos los identificadores externos y claves guardadas (ver [CLAUDE.md](CLAUDE.md)).

## Seguridad

Ver [SECURITY.md](SECURITY.md): informe de vulnerabilidades en privado. La integración no tiene secreto ni cuenta; solo escribe en `/data`.

## Capturas por venir

Las imágenes de arriba son ilustraciones, no capturas de pantalla. Las capturas reales irán a `docs/assets/screenshots/` (PNG, 1280 × 800): `configuration.png`, `discovery.png`, `device.png`, `scene.png`.

## Licencia

[Licencia Apache 2.0](LICENSE) — ver también [NOTICE](NOTICE). Constantes de marea: TICON-4 (Hart-Davis, Dettmering, Seitz), CC BY 4.0. Niveles de referencia: SHOM, Références Altimétriques Maritimes, Licence Ouverte 2.0. Gracias a la documentación y al SDK de Gladys, y al proyecto neaps / slackwater.
