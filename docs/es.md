# Marées France

## Presentación

Esta integración trae a Gladys las mareas de los puertos franceses, calculadas en su Gladys con datos abiertos (registros de mareógrafos y niveles de referencia): horas y alturas de pleamares y bajamares, coeficientes y la altura del agua en todo momento. Cubre 190 puertos en Francia metropolitana y ultramar.

Cada puerto se convierte en un dispositivo, las escenas se activan antes de cada marea o en las mareas vivas, y tres widgets muestran la curva del día, las próximas mareas y los coeficientes.

![Los tres widgets: marea del día con su curva, próximas mareas, coeficientes de marea (ilustración generada, no una captura de pantalla)](https://raw.githubusercontent.com/William-De71/gladys-marees-france/main/docs/assets/widgets.es.png)

**No son predicciones oficiales: no las use nunca para navegar.** Suelen estar a entre 5 y 10 minutos y unos centímetros de las oficiales, y no tienen en cuenta la meteorología. Esta integración comunitaria no está afiliada al SHOM.

## Requisitos

- Gladys Assistant 5.3.0 o más reciente.
- Sin acceso a Internet, sin cuenta ni clave.

## Configuración

| Campo                | Función                                                                                      |
| -------------------- | -------------------------------------------------------------------------------------------- |
| Puerto               | El puerto principal, en la lista. Escriba sus primeras letras para ir a él.                  |
| Otros puertos        | Hasta cuatro más, por nombre, separados por comas: `Saint-Malo, Roscoff`.                    |
| Idioma de los textos | Idioma de los nombres de dispositivos, estados de texto y resúmenes. Automático por defecto. |

El botón **Buscar un puerto** comprueba un nombre (sin importar acentos ni mayúsculas) y muestra los puertos que coinciden. **Volver a calcular** calcula de nuevo las mareas (se hace solo cada día). El estado de conexión indica los puertos seguidos y los nombres no encontrados.

El signo **≈** marca un puerto sin mareógrafo: sus mareas se deducen de un puerto vecino, por lo que son aproximadas (la diferencia puede superar los 20 minutos en algunos lugares).

## Uso

### Dispositivos

Abra la pestaña **Descubrir** y añada los dispositivos «Marea &lt;puerto&gt;». Cada uno tiene: la altura del agua (m, en pasos de 5 minutos), la marea (subiendo o bajando), la próxima marea en texto («Pleamar a las 20:22 (6,07 m, coef. 62)»), los minutos hasta la próxima pleamar y bajamar y sus alturas, el coeficiente de la próxima pleamar y el coeficiente máximo de mañana (puertos del canal de la Mancha y del Atlántico). Las alturas son sobre el cero hidrográfico; las horas siguen la zona horaria de Gladys.

### Widgets del panel

- **Marea del día**: altura del agua, tendencia, próxima marea, coeficiente y curva del día con sus pleamares y bajamares.
- **Próximas mareas**: las ocho siguientes, fechadas, con su coeficiente.
- **Coeficientes de marea**: dos semanas en barras, el pico y la próxima marea viva (coeficiente ≥ 95).

Cada widget tiene un ajuste **Puerto** (un dispositivo de puerto ya añadido); vacío, muestra el primer puerto de la configuración.

### Escenas

- **Marea: pleamar o bajamar**: a la hora de la marea o de 15 minutos a 6 horas antes. Filtros: puerto, tipo de marea.
- **Marea: marea viva**: una pleamar cuyo coeficiente alcanza un umbral (70 a 115), a su hora o hasta el día antes. Se da la hora de la bajamar siguiente.
- Acción **Marea: leer la próxima marea**: hora, altura, coeficiente, altura actual y un resumen listo para un mensaje.

Ejemplos: una hora antes de la pleamar, enviar su hora y altura por Telegram; el día antes de una marea viva de coeficiente 95 o más, avisar para el marisqueo; en la bajamar, cerrar una persiana.

Un evento perdido por más de 10 minutos (Gladys detenido) no se reproduce, y cada evento se envía una sola vez, incluso tras un reinicio.

### Transporte

Todo se calcula en el contenedor (insignia «local»): nada sobre usted sale de su red, y las mareas funcionan sin Internet.

## Solución de problemas

- **«Puerto no encontrado»**: use el botón Buscar un puerto y copie el nombre exacto en «Otros puertos».
- **«Ya no disponible»**: hasta la versión 0.2.0, las mareas venían del sitio del SHOM, que cerró este acceso. 197 de los 387 puertos (la mayoría de los extranjeros, parte de los de ultramar y algunos de Francia metropolitana) no tienen datos abiertos utilizables: elija otro puerto y elimine el dispositivo del antiguo.
- **Sin coeficiente**: solo existen para los puertos del canal de la Mancha y del Atlántico.
- **Informe de error**: pulse **Diagnóstico** y copie las líneas «Diagnostic:» de la pestaña Registros, con las versiones de Gladys y de la integración (Gladys no pasa `DEBUG` al contenedor).
