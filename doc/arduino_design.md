# Diseño del componente: nodo sensor (arduino)

**Tarea:** T004 · **Historias:** H003 · **Implementación:** `src/arduino/NodoAERIS/` · **Tests:** `src/arduino/test/`

Programa del nodo AERIS: placa **SparkFun Pro nRF52840 Mini** (núcleo *Adafruit nRF52*), sensor de ozono **SPEC Sensors ULPSM-O3 968-046** y batería. Mide el ozono y la temperatura y los emite por **Bluetooth LE en tramas iBeacon**. La app (H003) recibe las tramas, se queda solo con las de su sensor y las envía al servidor con la hora y la ubicación.

Parte del `HolaMundoIBeacon` del Sprint 0 (código de Jordi Bataller i Mascarell). `EmisoraBLE.h`, `ServicioEnEmisora.h` y `LED.h` se usan tal cual. `PuertoSerie.h` tiene dos cambios pequeños. El resto es nuevo o se ha rehecho.

## 1. Montaje

| Pin del ULPSM-O3 | Placa | Uso |
|---|---|---|
| 1 · Vgas (gris) | 28 (AIN4) | Señal del gas |
| 2 · Vref (morado) | 5 (AIN3) | Referencia (≈ V+/2) |
| 3 · Vtemp | 29 (AIN5) | Temperatura (opcional, ver abajo) |
| 7, 8 · V+ | 3V3 | Alimentación (2,7–3,3 V; nunca a VBAT ni a 5 V) |
| 6 · GND | 4 | Masa: la placa no tiene pin GND soldado, así que el pin 4 hace de GND (el programa lo pone como salida a 0 V; el sensor gasta unos µA). Solo se activa si al arrancar el pin no tiene más de 2 V (`V_MAXIMA_PIN_GND`); si no, el monitor serie avisa y no se toca |

Solo leen tensiones las entradas analógicas del nRF52840: los pines 2, 3, 4, 5, 28, 29, 30 y 31. Si el montaje usa otros de esa lista, se cambian en `Configuracion.h`.

Vtemp es opcional. Con `HAY_VTEMP = false` (montaje de 4 cables: V+, GND, Vgas, Vref; el que se usa ahora) no se lee y siempre se toma `TEMPERATURA_POR_DEFECTO`. Con `true`, si da una temperatura fuera de −20…55 °C (sin cable, mal conectado o saturado a 3 V, que son 61 °C), `Medidor` usa `TEMPERATURA_POR_DEFECTO` (25 °C) para pasar a µg/m³ y el monitor serie lo indica con «T=25.0 C (fija)». Entre 20 y 30 °C el resultado solo cambia un 3 %, así que basta con conectar V+, GND, Vgas y Vref.

Comprobación con el polímetro (sensor alimentado, aire limpio): Vref ≈ 1,65 V; Vgas muy cerca de Vref (unos pocos mV por debajo); Vtemp ≈ 1,6 V a 25 °C.

## 2. Trama iBeacon

```text
TramaIBeacon = ( beaconUUID: [N]_16, major: N, minor: Z, txPower: Z )   fabricante 0x004C (Apple)

   beaconUUID = "AERI" (4 bytes ASCII) + numeroSerie (12 bytes ASCII, las cifras de la etiqueta)
                p. ej. "AERI092021011003"
   major      = tipo * 256 + contador          (byte alto: tipo; byte bajo: contador 0..255)
   minor      = valor (int16, con signo)

TipoMedicion = { OZONO = 11, TEMPERATURA = 12 }
   OZONO:       minor = µg/m³ (ya calibrado, nunca negativo)
   TEMPERATURA: minor = décimas de °C (215 = 21,5 °C)

Nombre del dispositivo: "AERIS"
```

- El **número de serie** es el mismo que lee la app al escanear la etiqueta y que guarda el servidor en `Sensores.numeroSerie`. Así la app puede aceptar solo las tramas de su sensor (T005) sin conocer el `idSensor` de la base de datos. En el Sprint 0 el UUID era `"EPSG-GTI-PELIN"` + IdSensor (2 bytes).
- El **contador** es el mismo para el ozono y la temperatura de una vuelta. Cambia en cada vuelta, así la app sabe si una trama es nueva o repetida.

En cada vuelta (≈ 9 s) se mide, el LED parpadea 100 ms, se emite el ozono durante 6 s y la temperatura durante 3 s.

## 3. Cálculos (`ConversorOzono.h`)

Fórmulas del datasheet del ULPSM-O3 y del *Analog SDK Users Manual* de SPEC Sensors:

```text
V      = lectura × Vref_ADC / (2^bits − 1)
M      = sensibilidad (nA/ppm) × ganancia TIA (kV/A) × 10⁻⁶           (V/ppm; con el ozono es negativa)
ppm    = (Vgas − (Vref + Voffset)) / M
T (°C) = 87 / V+ × Vtemp − 18                                          (±3 °C entre −10 y 50 °C)
µg/m³  = ppm × 48 × 1000 / (22,414 × (T + 273,15) / 273,15)            (1 ppm ≈ 1962 µg/m³ a 25 °C)
ozono  = max(0, µg/m³ × factor)
```

- Sensibilidad: la de la etiqueta del sensor (−38,11 nA/ppm en el del nodo de Pelin, etiqueta «092021011003 110406 O3 2109 -38.11»). Ganancia TIA del módulo de ozono: 499 kV/A.
- **ADC:** 1 ppm mueve Vgas solo unos 22 mV (100 µg/m³ ≈ 1,1 mV), así que se lee a 14 bits con referencia de 3,0 V (un paso ≈ 0,18 mV ≈ 16 µg/m³). Cada lectura es la media de 64 muestras, guardando los decimales. La salida Vgas del ULPSM no carga el condensador del ADC al instante, así que al cambiar de pin se tira la primera lectura y se esperan 5 ms, y 2 ms entre muestras (sin esto Vgas salía mezclada con el pin leído antes y saltaba cientos de mV). Aun así Vgas − Vref tiene decenas de mV de ruido de una medición a otra: el ozono se calcula con la media de las últimas `MEDICIONES_MEDIA` (10, ~1,5 min) y la orden «cero» guarda la media de `MEDICIONES_CERO` (10) mediciones seguidas. El monitor serie enseña la diferencia de cada medición y su media.

```text
lectura: R, bits: N, vReferencia: R   --> voltiosDesdeLectura() --> R
sensibilidad: R, gananciaTIA: R      --> factorM() --> R
vGas: R, vRef: R, vOffset: R, m: R   --> ppmOzono() --> R
vTemp: R, vAlimentacion: R           --> temperatura() --> R
ppm: R, temperaturaC: R              --> microgramosPorM3() --> R
valor: R, factor: R                  --> ajustar() --> R
valor: R                             --> valorParaTrama() --> Z      (redondea y limita a int16)
```

## 4. Calibración (`Calibracion.h`, `OrdenesSerie.h`)

El ajuste se guarda en la flash de la placa (`InternalFS`, fichero `/calibracion.dat`), así que no se pierde al apagarla. Tiene dos valores:

- **vOffset** (V): lo que marca el sensor con aire limpio (Vgas0 = Vref + Voffset). Por defecto 0.
- **factor**: corrección frente a un valor de referencia. Por defecto 1.

Se calibra con el nodo conectado por USB, escribiendo órdenes en el Monitor Serie (115200 baudios):

| Orden | Qué hace |
|---|---|
| `ver` | Enseña la lectura (Vgas, Vref, temperatura, ozono con y sin ajustar) y la calibración |
| `cero` | El sensor está en aire limpio (tras estabilizarse; SPEC recomienda tenerlo encendido 24 h antes): guarda Voffset = Vgas − Vref |
| `ref 85` | En el mismo sitio, la referencia (p. ej. la estación oficial más cercana) marca 85 µg/m³: guarda factor = 85 / ozono sin ajustar |
| `borrar` | Vuelve a offset 0 y factor 1 |

Para que varios sensores en el mismo sitio den valores parecidos, se calibran todos con `ref` frente a la misma referencia. No se guardan valores absurdos (offset de más de ±0,3 V o factor fuera de 0,2–5): se avisa y no cambia nada.

```text
                                       --------- Calibracion --------------------
                                       | vOffset: R, factor: R
                                       |
                                       cargar() --> V/F            (false: no hay o no es válida → 0 y 1)
  vGasMenosVRef: R                 --> ponerCero() --> V/F
  valorReferencia: R, valorSinAjustar: R
                                   --> ponerReferencia() --> V/F
                                       borrar() --> V/F
                                       getVOffset() --> R  ||  getFactor() --> R
                                       ------------------------------------------

TipoOrden = { NINGUNA, VER, CERO, REFERENCIA, BORRAR, DESCONOCIDA }
Orden = ( tipo: TipoOrden, valor: R )
  texto: Texto --> interpretarOrden() --> Orden
  LectorLineas: hayLinea() --> V/F  ||  linea() --> Texto     (lee el puerto serie sin parar el programa)
```

## 5. Clases

```text
Lectura = ( vGas: R, vRef: R, vTemp: R, temperatura: R, ozonoSinAjustar: R, ozono: R )

                                       --------- Medidor ------------------------
  calibracion: Calibracion         --> Medidor() -->
                                       iniciarMedidor() -->        (ADC a 14 bits, referencia 3,0 V)
                                       medir() --> Lectura
                                       ------------------------------------------

                                       --------- Publicador ---------------------
                                       | laEmisora: EmisoraBLE ("AERIS", 0x004C, 4)
                                       Publicador() -->            (UUID = "AERI" + numeroSerie)
                                       encenderEmisora() -->
  tipo: TipoMedicion, valor: Z, contador: N, tiempoEspera: Z
                                   --> publicar() -->              (emite y para a los tiempoEspera ms)
                                       getUUID() --> [N]_16
                                       ------------------------------------------
```

                                       --------- LuzAviso (H033) ----------------
                                       | elLED; activa: V/F (en la flash, /luz.dat)
  ozono: R                         --> ponerOzono() -->
  activa: V/F                      --> pedir() -->             (desde Bluetooth; se aplica en loop)
                                       atenderPedido() --> V/F
  ms: Z                            --> esperar() -->           (si está activa, el LED parpadea
                                                                 durante la espera)
                                       ------------------------------------------

                                       --------- ServicioLuz --------------------
                                       servicio "AERIS-SERVICIO-1"
                                       característica "AERIS-LUZ-ACTIVA" (1 byte, leer/escribir)
  alEscribir: F, activa: V/F       --> activar() -->
  activa: V/F                      --> mostrar() -->
                                       ------------------------------------------

Luz de aviso: con la luz activada, el LED parpadea más rápido cuanto más ozono hay
(< 100 µg/m³ cada 2 s, < 180 cada 1 s, < 240 cada 0,5 s y a partir de 240 cada 0,25 s).
La app escribe 1 (activar) o 0 (desactivar) en la característica; la orden se guarda en la
flash para que se mantenga tras reiniciar. Con la luz desactivada el LED solo hace el brillo
corto de cada medición.

Programa principal (`NodoAERIS.ino`):

```text
setup()    espera el puerto serie como mucho 3 s (con batería no hay USB), carga la calibración,
           prepara el ADC y enciende Bluetooth
loop()     cont := cont + 1; órdenes; l := medir(); luz de aviso; LED; publicar(OZONO, l.ozono, cont, 6 s);
           órdenes; publicar(TEMPERATURA, l.temperatura × 10, cont, 3 s)
```

`Configuracion.h` reúne lo que cambia de un nodo a otro: número de serie y sensibilidad (de la etiqueta), pines, ADC y tiempos.

### Ozono emulado (`EmuladorOzono.h`, Sprint 3)

En el Sprint 3 el sensor ULPSM-O3 se estropeó (daba saltos bruscos aunque los cables estaban bien) y el profesor nos dijo que siguiéramos con datos emulados hasta tener uno nuevo. Con `Configuracion::EMULAR_OZONO = true` el `Medidor` no lee el sensor: `medir()` devuelve el ozono de `EmuladorOzono` y la temperatura de `EmuladorTemperatura` (sin voltios). Con el sensor estropeado Vtemp también da valores sin sentido (−10 °C dentro de casa), así que emulando no se usa. Todo lo demás es igual: la trama iBeacon, la luz de aviso, la app y el servidor. El nodo solo emite mientras está encendido, así que **solo llegan mediciones nuevas mientras la placa funciona**.

Los valores se parecen a los de un sensor real:

- Una onda lenta de 1 hora entre unos 45 y 125 µg/m³ (Bueno y Moderado). Cada nodo empieza la onda en un punto distinto (la fase y la semilla salen del número de serie).
- Cada medición se acerca un 15 % al valor de la onda (o del episodio), más un ruido de ±2 µg/m³: no hay saltos bruscos.
- Cada 20-25 minutos, más o menos (probabilidad 1/150 en cada medición), empieza un episodio de 6 min en el que el valor sube despacio hasta ~210 µg/m³ (Malo) y luego vuelve a bajar. Así se pueden enseñar el color Malo, la luz de aviso y las notificaciones de alerta (el servidor no repite el mismo aviso hasta que pasa su tiempo de espera).
- Cada medición se mueve como mucho 5 µg/m³ (más el ruido).
- Siempre entre 20 y 220 µg/m³.

**Temperatura emulada (`EmuladorTemperatura.h`).** Con el mismo `EMULAR_OZONO`, la temperatura también es inventada, como la de Gandia en invierno: una onda lenta de 2 horas entre unos 11 y 17 °C, que se acerca un 20 % cada vez, se mueve como mucho 0,3 °C por medición y tiene un ruido de ±0,15 °C (siempre entre 5 y 30 °C). La semilla y la fase salen del número de serie, distintas de las del ozono. Va en la trama de temperatura (décimas de °C) y la app la manda con el ozono (T018, columna `Mediciones.temperatura`); el mapa la enseña en «Temperatura».

**Con el sensor de verdad no se inventa nada.** Sin emular y sin una Vtemp válida, la trama de temperatura lleva -32768 (T018) en vez de los 25 °C por defecto; la app la entiende como «sin temperatura». `Lectura.temperaturaEmulada` dice si la temperatura es la emulada.

En el Monitor Serie, cada medición sale como `[EMULADO] O3=… ug/m3  T=… C` (con «(emulada)» si la temperatura es la inventada) y `setup()` avisa de que el ozono es emulado.

```text
                                       --------- EmuladorOzono ------------------
  numeroSerie: Texto               --> EmuladorOzono() -->          (semilla y fase del número de serie)
  ms: N                            --> siguiente() --> R            (µg/m³)
  ms: N                            --> objetivo() --> R             (onda u OZONO_EPISODIO)
  ms: N                            --> empezarEpisodio() -->
                                       hayEpisodio() --> V/F
                                       ------------------------------------------
  Medidor:  si: V/F --> emularOzono() -->  ||  emulando() --> V/F  ||  medirEmulado() --> Lectura
```

**Cuando llegue el sensor nuevo:** poner `EMULAR_OZONO = false` en `Configuracion.h`, cambiar `NUMERO_SERIE` y `SENSIBILIDAD` por los de su etiqueta y volver a cargar el programa (y calibrar con `cero` y `ref`).

## 6. Cambios respecto al Sprint 0

| Sprint 0 | AERIS |
|---|---|
| `Medidor` devolvía 123 (CO2 ficticio) | Lee el ULPSM-O3 por el ADC y da ozono en µg/m³ y temperatura |
| UUID `"EPSG-GTI-PELIN"` + IdSensor | UUID `"AERI"` + número de serie del sensor |
| Nombre `PelinIBeacon`, tipo CO2 = 11 | Nombre `AERIS`, tipos OZONO = 11 y TEMPERATURA = 12 |
| Sin calibración | Offset y factor en la flash, órdenes por el puerto serie |
| `esperarDisponible()` esperaba el USB para siempre | Espera como mucho 3 s, para que funcione con batería |

## 7. Tests

`npm test` desde `src/arduino` (hace falta `npm install` la primera vez y `g++`; si no hay `g++`, el test se omite). Compila el programa en el ordenador con los dobles de prueba de `test/stubs/`: `bluefruit.h` (Arduino y Bluetooth; el test elige los voltios de cada pin) y `Adafruit_LittleFS.h` / `InternalFileSystem.h` (la flash, en memoria). Comprueban las fórmulas, la calibración (que se guarda y se recupera tras reiniciar, y que no acepta valores absurdos), la medida con voltios conocidos, la trama, las órdenes y una vuelta completa de `setup()` y `loop()`. Las pruebas del sensor real apagan el ozono emulado (`emularOzono(false)`); `pruebaEmulador()` comprueba que los valores emulados están en un rango realista, no saltan, cambian con el tiempo, tienen algún episodio alto y salen en la trama; `pruebaEmuladorTemperatura()`, que la temperatura está entre 11 y 17 °C, cambia despacio y es distinta en cada nodo. Emulando, la temperatura es siempre la emulada (aunque Vtemp dé un valor); sin emular y con Vtemp saturado, «sin temperatura». `millis()` del doble avanza con los `delay()`.

Antes de subir el programa a la placa hay que instalar en el Arduino IDE el núcleo *Adafruit nRF52* y elegir la placa *SparkFun Pro nRF52840 Mini*. Las tramas se pueden ver con la app *nRF Connect* (nombre `AERIS`).
