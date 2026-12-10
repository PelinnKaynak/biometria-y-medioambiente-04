// -*- mode: c++ -*-

// ---------------------------------------------------------------------------
// Fichero:     EmuladorTemperatura.h
// Descripción: Temperatura EMULADA, para cuando el sensor no funciona (va con
//              EmuladorOzono: las dos se usan si Configuracion::EMULAR_OZONO
//              es true). Da valores como los de Gandia en invierno: entre
//              unos 11 y 17 °C, que suben y bajan despacio (una onda de 2
//              horas) con un poco de ruido, sin saltos bruscos. Cambia
//              bastante menos que el ozono, como el aire de verdad.
//              Solo llegan valores nuevos mientras la placa funciona.
//              Diseño en doc/arduino_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       10/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------

#ifndef EMULADOR_TEMPERATURA_H_INCLUIDO
#define EMULADOR_TEMPERATURA_H_INCLUIDO

#include <math.h>
#include <stdint.h>

// ----------------------------------------------------------
// EmuladorTemperatura class: realistic made-up temperatures (°C).
// ----------------------------------------------------------
class EmuladorTemperatura {

public:

  // --- Cómo se comportan los valores (°C y ms) ---
  static constexpr float MEDIA = 14.0;               // centro de la onda
  static constexpr float AMPLITUD = 3.0;             // 14 ± 3: de 11 a 17 °C (Frío / casi Templado)
  static constexpr unsigned long PERIODO_MS = 7200000UL;   // la onda tarda 2 h en subir y bajar
  static constexpr float RUIDO = 0.15;               // ± °C en cada medición
  static constexpr float ACERCAMIENTO = 0.2;         // qué parte de la distancia al objetivo avanza cada vez
  static constexpr float PASO_MAXIMO = 0.3;          // nunca cambia más de esto de una medición a otra
  static constexpr float MINIMO = 5.0;
  static constexpr float MAXIMO = 30.0;

private:

  uint32_t semilla;
  unsigned long fase;          // cada nodo empieza la onda en un punto distinto
  float valor = 0;
  bool empezado = false;

  // ------------------------------------------------------------
  // --> aleatorio() --> N (0 .. 65535)
  // What it does: small pseudo-random generator (the same numbers with the
  //               same seed, so the tests can check it).
  // ------------------------------------------------------------
  uint32_t aleatorio() {
    semilla = semilla * 1103515245UL + 12345UL;
    return (semilla >> 16) & 0xFFFF;
  } // ()

public:

  // ------------------------------------------------------------
  // texto: Texto --> EmuladorTemperatura() -->
  // What it does: the seed and the phase come from the serial number (with
  //               a different start than the ozone), so two nodes do not
  //               give the same values.
  // ------------------------------------------------------------
  EmuladorTemperatura(const char * numeroSerie) {
    uint32_t h = 2166136261UL;                         // FNV-1a
    for (const char * c = numeroSerie; *c != '\0'; c++) {
      h = (h ^ (uint8_t) *c) * 16777619UL;
    }
    h = (h ^ 'T') * 16777619UL;                        // otra semilla que la del ozono
    semilla = h;
    fase = h % PERIODO_MS;
  } // ()

  // ------------------------------------------------------------
  // ms: N --> objetivo() --> R
  // What it does: where the temperature is going at that moment (the wave).
  // ------------------------------------------------------------
  float objetivo(unsigned long ms) const {
    const float t = (float) ((ms + fase) % PERIODO_MS) / (float) PERIODO_MS;
    return MEDIA + AMPLITUD * sinf(2.0f * 3.14159265f * t);
  } // ()

  // ------------------------------------------------------------
  // ms: N (millis()) --> siguiente() --> R
  // What it does: the next made-up temperature: it starts at the wave and
  //               then moves a part of the way towards it (never more than
  //               PASO_MAXIMO) with a little noise, between MINIMO and
  //               MAXIMO.
  // ------------------------------------------------------------
  float siguiente(unsigned long ms) {
    const float meta = objetivo(ms);
    if (!empezado) {
      valor = meta;
      empezado = true;
    } else {
      float paso = (meta - valor) * ACERCAMIENTO;
      if (paso > PASO_MAXIMO) paso = PASO_MAXIMO;
      if (paso < -PASO_MAXIMO) paso = -PASO_MAXIMO;
      valor += paso;
    }
    float conRuido = valor + ((float) aleatorio() / 65535.0f * 2.0f - 1.0f) * RUIDO;
    if (conRuido < MINIMO) conRuido = MINIMO;
    if (conRuido > MAXIMO) conRuido = MAXIMO;
    return conRuido;
  } // ()

}; // class

#endif
