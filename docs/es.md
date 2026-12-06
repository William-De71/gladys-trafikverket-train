# Trafikverket Train

## Presentación

Esta integración trae los **trenes suecos** a Gladys, a través de la API abierta de **Trafikverket**, la administración sueca de transportes. Da los **próximos trenes en tiempo real, con su retraso y su vía**, en las estaciones que elijas (tres en el formulario, hasta 10 más con un botón), filtrados por producto u operador y por dirección. También sigue los **mensajes** de cada estación: los textos de sus pantallas, avisos por megafonía y paneles de andén (obras, autobuses de sustitución, ascensor averiado…). Cada estación se convierte en un dispositivo para mostrar en un panel y usar en escenas.

Los datos proceden de la **API abierta de Trafikverket** (`api.trafikinfo.trafikverket.se`), con tu propia clave gratuita; se publican bajo CC0. Cada estación seguida se lee con una petición, cada minuto por defecto (cada 10 minutos mientras ninguna estación anuncia un tren en la próxima media hora, de noche). Los mensajes se leen cada 5 minutos. La integración guarda la lista de estaciones y la vuelve a leer una vez por semana. Trafikverket no publica cuota: la integración se queda de todos modos por debajo de 150 peticiones cada 5 minutos.

Trafikverket da la **hora prevista** de cada tren: el retraso es la diferencia con el horario. Los **cambios de vía** (la nota «Spårändrat») y los **trenes suprimidos** se señalan. Los nombres de estaciones, los productos, las notas y los mensajes quedan en sueco, tal como los escribe Trafikverket.

**Nunca probada con una clave real por ahora**: la integración se escribió a partir de los formatos documentados de la API. Cuéntanos lo que ves (botón **Diagnóstico**).

Es una integración **cloud**: contacta con `api.trafikinfo.trafikverket.se` con tu clave. Nada más sale de tu red. Sin relación con Trafikverket.

## Requisitos

- Gladys Assistant 5.3.0 o posterior.
- Una clave gratuita de la API abierta de Trafikverket: regístrate en el portal de datos [data.trafikverket.se](https://data.trafikverket.se/) y copia la clave que te da. Guárdala para ti: Trafikverket pide no compartirla.

## Configuración

| Campo                      | Qué escribir                                                                                                    |
| -------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Clave de API               | Tu clave personal de la API abierta de Trafikverket.                                                            |
| Estación 1, 2, 3           | La signatura de la estación («Cst», «G», los códigos de los horarios suecos) o su nombre («Stockholm C»).       |
| Tipos de tren u operadores | Solo estos trenes: «Pendeltåg», «SJ Snabbtåg», «SJ \| Mälartåg». Vacío: todos los trenes.                       |
| Dirección                  | Solo los trenes que van a estas estaciones o paran en ellas: «Uppsala \| Märsta». Vacío: todas las direcciones. |
| Lectura de las estaciones  | Cada 30 segundos, minuto, 2 minutos o 5 minutos.                                                                |
| Idioma de los textos       | Nombres de los dispositivos, resúmenes y salidas de las escenas. Los textos de Trafikverket quedan en sueco.    |

El botón **Buscar una estación** da las estaciones que contienen unas palabras, con su signatura («Göteborg C [G]»). Un nombre también sirve («Stockholm C», «Stockholms central»), con o sin las letras suecas; cuando varias estaciones lo comparten («Stockholm»), escribe el nombre completo o la signatura. **Probar la conexión** comprueba la clave y lee cada estación de inmediato.

La **dirección** mira el destino y las estaciones donde para el tren a continuación: «Uppsala» conserva el tren a Gävle C que para en Uppsala C. Los **tipos de tren** comparan el producto («Pendeltåg», «SJ Regional») y el operador («SJ», «MTRN»).

Más estaciones que las tres del formulario (casa, trabajo, colegio…): **Añadir una estación** usa los mismos tres campos — estación, tipos de tren, dirección — y sigue hasta 10 estaciones más. **Listar las estaciones** muestra todas las estaciones seguidas, numeradas; **Quitar una estación** usa ese número (o el nombre). Las estaciones añadidas se guardan en la configuración de Gladys, así que siguen sus copias de seguridad.

## Uso

### Dispositivos

En la pestaña **Descubrir**, crea los dispositivos que quieras, **Trafikverket \<estación\>**:

- el próximo tren como texto («SJ Regional 3529 → Karlstad C · 11 min (+8 min de retraso) · vía 15 (cambiada)»);
- la espera del próximo tren y del siguiente (minutos), y el retraso del próximo (minutos);
- los mensajes como texto («Información: Signalfel mellan Stockholm C och Uppsala C») y el número de mensajes en curso.

De noche, sin trenes, las esperas conservan su último valor.

### Mensajes

Trafikverket publica los textos de las **pantallas** de una estación, de sus **avisos por megafonía** y de sus **paneles de andén**, cada uno con un periodo. El mismo texto suele llegar en varios de ellos: se conserva una vez. Trafikverket no les da gravedad: una estación con un mensaje en curso está en «Información», si no en «Servicio normal». Los mensajes que empiezan en los próximos tres días se muestran como próximos.

### Widgets del panel

![El widget de salidas Trafikverket de Stockholm C y el widget de mensajes Trafikverket de dos estaciones (ilustración generada, no una captura)](https://raw.githubusercontent.com/William-De71/gladys-trafikverket-train/main/docs/assets/widgets.es.png)

- **Salidas Trafikverket**: el panel de salidas de una estación: una fila por tren, con su hora prevista, su producto, su destino, su retraso («+8») y su vía. La fila se pone naranja cuando el tren lleva 5 minutos de retraso o más o cambia de vía, roja cuando está suprimido. El ajuste **Trenes mostrados** fija el número de filas. Elige una estación seguida, o escribe cualquier estación (y tipos de tren) en los ajustes del widget. Con **Varias estaciones**, un widget muestra varios dispositivos de estación.
- **Mensajes Trafikverket**: el estado de tus estaciones, y luego los mensajes en curso y próximos, con su periodo. Toca una tarjeta para el texto completo. Con **Todas las estaciones**, los mensajes de las pantallas de todas las estaciones suecas.

### Escenas

Disparadores, una vez por cambio (la primera lectura es solo una referencia):

- **Trafikverket: tren a punto de salir**: un tren de una estación seguida sale dentro de 2, 5, 10, 15, 20 o 30 minutos, contado sobre su hora prevista.
- **Trafikverket: tren suprimido**: un tren de las próximas dos horas en una estación seguida está suprimido.
- **Trafikverket: tren con retraso**: el retraso de un tren de las próximas dos horas alcanza 5, 10, 15 o 30 minutos (el umbral más alto alcanzado). Marca 5, 10, 15 y 30 para cualquier retraso de 5 minutos o más.
- **Trafikverket: cambio de vía**: un tren de las próximas dos horas sale de otra vía.
- **Trafikverket: mensaje en una estación**: se publica un mensaje de las pantallas, avisos o paneles de andén de una estación seguida.
- **Trafikverket: mensaje terminado**: ha terminado.

Cada uno da una frase lista, `{{triggerEvent.data.summary}}`, y sus valores (tren, destino, hora, vía, retraso, título, texto…). Las acciones **Trafikverket: próximos trenes** y **Trafikverket: mensajes de una estación** devuelven el mismo tipo de valores, para ponerlos en un mensaje o comprobarlos en una condición.

Ejemplos:

- Cuando el pendeltåg a Märsta sale de Stockholm C dentro de 10 minutos → poner verde la lámpara de la entrada.
- Cuando tu tren está suprimido, lleva 15 minutos de retraso o cambia de vía → enviar el resumen a tu teléfono.
- Cada día laborable a las 7:30 → leer los próximos trenes de tu estación y que el altavoz de la cocina los anuncie.

### Transporte

Solo cloud: los datos vienen de internet. Solo las estaciones que sigues se piden a la API de Trafikverket, una a una.

## Solución de problemas

- **«Trafikverket rechaza la clave de API»**: comprueba la clave en data.trafikverket.se; una clave rechazada nunca se reintenta en bucle: guarda de nuevo la configuración una vez corregida.
- **«Desconocido o ambiguo»**: usa **Buscar una estación** y copia el nombre exacto o la signatura.
- **«Demasiadas peticiones a Trafikverket»**: se leen demasiadas estaciones cada 30 segundos; elige un intervalo de lectura más largo.
- **Ningún tren**: de noche la red duerme; la estación se lee cada 10 minutos.
- **«No se puede contactar con Trafikverket»**: la integración lo vuelve a intentar en cada lectura; los últimos trenes se quedan en los widgets.
- **Para informar de un problema**: pulsa **Diagnóstico** y copia las líneas que empiezan por «Trafikverket diagnostic» de la pestaña Registros en un issue de GitHub o una respuesta en el foro, con las versiones de Gladys y de la integración. La clave nunca se escribe ahí.
