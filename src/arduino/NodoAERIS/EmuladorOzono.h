// -*- mode: c++ -*-

// ---------------------------------------------------------------------------
// Fichero:     EmuladorOzono.h
// Descripción: Ozono EMULADO para cuando el sensor no funciona (Sprint 3: el
//              ULPSM-O3 está estropeado y el profesor nos dijo que siguiéramos
//              con datos emulados hasta tener uno nuevo). Da valores que se
//              parecen a los de un sensor de verdad: entre unos 45 y 125
//              µg/m³, que suben y bajan despacio (una onda de 1 hora) con un
//              poco de ruido, sin saltos bruscos. Cada 20-25 minutos, más o
//              menos, hay un episodio de unos 6 minutos en el que sube
//              despacio hasta ~210 (nivel Malo, para que se vean los avisos)
//              y vuelve a bajar.
//              Solo se usa si Configuracion::EMULAR_OZONO es true; el nodo
//              solo emite mientras está encendido, así que solo llegan
//              valores nuevos mientras la placa funciona.
//              Diseño en doc/arduino_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       08/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------

#ifndef EMULADOR_OZONO_H_INCLUIDO
#define EMULADOR_OZONO_H_INCLUIDO

#include <math.h>
#include <stdint.h>

// ----------------------------------------------------------
// EmuladorOzono class: realistic made-up ozone values (µg/m³).
// ----------------------------------------------------------
class EmuladorOzono {

public:

  // --- Cómo se comportan los valores (µg/m³ y ms) ---
  static constexpr float MEDIA = 85.0;               // centro de la onda
  static constexpr float AMPLITUD = 40.0;            // 85 ± 40: de 45 a 125 (Bueno / Moderado)
  static constexpr unsigned long PERIODO_MS = 3600000UL;   // la onda tarda 1 h en subir y bajar
  static constexpr float RUIDO = 2.0;                // ± µg/m³ en cada medición
  static constexpr float ACERCAMIENTO = 0.15;        // qué parte de la distancia al objetivo avanza cada vez
  static constexpr float PASO_MAXIMO = 5.0;          // nunca cambia más de esto de una medición a otra
  static constexpr float MINIMO = 20.0;
  static constexpr float MAXIMO = 220.0;
  static constexpr float OZONO_EPISODIO = 210.0;     // episodio: sube hasta aquí (Malo, > 180)
  static constexpr unsigned long DURACION_EPISODIO_MS = 360000UL;   // 6 minutos
  static constexpr uint32_t UNO_DE_CADA = 150;       // probabilidad de empezar un episodio en cada
                                                     // medición (~9 s): 1/150 ≈ uno cada 22 min

private:

  uint32_t semilla;
  unsigned long fase;          // cada nodo empieza la onda en un punto distinto
  float valor = 0;
  bool empezado = false;
  bool enEpisodio = false;
  unsigned long finEpisodio = 0;

  // ------------------------------------------------------------
  // --> aleatorio() --> N (0 .. 65535)
  // What it does: small pseudo-random generator (the same numbers with the
  //               same seed, so the tests can check it).
  // ------------------------------------------------------------
  uint32_t aleatorio() {
    semilla = semilla * 1103515245UL + 12345UL;
    return (semilla >> 16) & 0xFFFF;
  } // ()

  // ------------------------------------------------------------
  // --> ruido() --> R (-RUIDO .. RUIDO)
  // ------------------------------------------------------------
  float ruido() {
    return ((float) aleatorio() / 65535.0f * 2.0f - 1.0f) * RUIDO;
  } // ()

public:

  // ------------------------------------------------------------
  // texto: Texto --> EmuladorOzono() -->
  // What it does: the seed and the phase come from the serial number, so
  //               two nodes do not give the same values.
  // ------------------------------------------------------------
  EmuladorOzono(const char * numeroSerie) {
    uint32_t h = 2166136261UL;                         // FNV-1a
    for (const char * c = numeroSerie; *c != '\0'; c++) {
      h = (h ^ (uint8_t) *c) * 16777619UL;
    }
    semilla = h;
    fase = h % PERIODO_MS;
  } // ()

  // ------------------------------------------------------------
  // ms: N --> objetivo() --> R
  // What it does: where the value is going at that moment: the slow wave,
  //               or OZONO_EPISODIO during an episode.
  // ------------------------------------------------------------
  float objetivo(unsigned long ms) const {
    if (enEpisodio) {
      return OZONO_EPISODIO;
    }
    const float t = (float) ((ms + fase) % PERIODO_MS) / (float) PERIODO_MS;
    return MEDIA + AMPLITUD * sinf(2.0f * 3.14159265f * t);
  } // ()

  // ------------------------------------------------------------
  // ms: N (millis()) --> siguiente() --> R
  // What it does: the next made-up measurement. The first one starts at the
  //               wave; then each one moves a part of the way towards the
  //               target (never more than PASO_MAXIMO) plus a little noise,
  //               and stays between MINIMO and MAXIMO.
  // ------------------------------------------------------------
  float siguiente(unsigned long ms) {
    if (enEpisodio && ms >= finEpisodio) {
      enEpisodio = false;
    }
    if (!enEpisodio && empezado && aleatorio() % UNO_DE_CADA == 0) {
      enEpisodio = true;
      finEpisodio = ms + DURACION_EPISODIO_MS;
    }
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
    float conRuido = valor + ruido();
    if (conRuido < MINIMO) conRuido = MINIMO;
    if (conRuido > MAXIMO) conRuido = MAXIMO;
    return conRuido;
  } // ()

  // ------------------------------------------------------------
  // ms: N --> empezarEpisodio() -->
  // What it does: starts an episode now (for the tests and to show it).
  // ------------------------------------------------------------
  void empezarEpisodio(unsigned long ms) {
    enEpisodio = true;
    finEpisodio = ms + DURACION_EPISODIO_MS;
  } // ()

  bool hayEpisodio() const { return enEpisodio; }

}; // class

#endif
