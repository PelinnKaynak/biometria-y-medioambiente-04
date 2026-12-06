// ---------------------------------------------------------------------------
// Fichero:     EscalaMapa.java
// Descripción: Qué se puede ver en el mapa (cada contaminante y la
//              temperatura) y en qué nivel de color cae cada valor. El ozono
//              usa los límites de NivelOzono (los mismos que la web). Para
//              los otros contaminantes: Bueno hasta el valor recomendado por
//              la OMS, Moderado hasta el máximo legal, Malo hasta el umbral de
//              alerta y Muy malo por encima (OMS 2021, Directiva 2008/50/CE).
//              La temperatura tiene su propia escala (frío … mucho calor).
//              Sin Android: se prueba con JUnit. Tarea T013 · H007, H008.
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

// EscalaMapa enum: one thing the map can show, with its unit and the upper
// limit of its first three levels (the fourth has no limit).
public enum EscalaMapa {

    //          código    nombre          unidad    límites de los niveles 1, 2 y 3
    OZONO      ("O3",    "Ozono",        "µg/m³", 100, 180, 240),
    NO2        ("NO2",   "NO₂",          "µg/m³", 25, 200, 400),
    SO2        ("SO2",   "SO₂",          "µg/m³", 40, 350, 500),
    CO         ("CO",    "CO",           "mg/m³", 4, 10, 20),
    PM10       ("PM10",  "PM10",         "µg/m³", 45, 50, 100),
    PM25       ("PM2.5", "PM2.5",        "µg/m³", 15, 25, 50),
    TEMPERATURA("TEMP",  "Temperatura",  "°C",    15, 25, 32);

    public final String codigo;     // lo que se pide al servidor: GET /mediciones?contaminante=<codigo>
    public final String nombre;     // lo que se ve en el selector y en la ficha
    public final String unidad;
    private final double[] limites;

    EscalaMapa(String codigo, String nombre, String unidad, double... limites) {
        this.codigo = codigo;
        this.nombre = nombre;
        this.unidad = unidad;
        this.limites = limites;
    }

    // -----------------------------------------------------------------------
    // esContaminante() --x
    // B <--
    // What it does: true for the six pollutants, false for the temperature.
    // -----------------------------------------------------------------------
    public boolean esContaminante() {
        return this != TEMPERATURA;
    }

    // -----------------------------------------------------------------------
    // valor: R --> nivel() --x
    // N (0..3) <--
    // What it does: 0, 1, 2 or 3: Bueno, Moderado, Malo or Muy malo for a
    //               pollutant; Frío, Templado, Calor or Mucho calor for the
    //               temperature. The ozone gives the same as NivelOzono.
    // -----------------------------------------------------------------------
    public int nivel(double valor) {
        for (int i = 0; i < limites.length; i++) {
            if (valor <= limites[i]) {
                return i;
            }
        }
        return limites.length;
    }

    // -----------------------------------------------------------------------
    // valor: R --> enTexto() --x
    // Text <--
    // What it does: the value with its unit, Spanish style: «122 µg/m³»,
    //               «0,4 mg/m³», «21,5 °C». Without decimals from 10 up.
    // -----------------------------------------------------------------------
    public String enTexto(double valor) {
        String numero = Math.abs(valor) >= 10 || valor == Math.rint(valor)
                ? String.valueOf(Math.round(valor))
                : String.format(java.util.Locale.forLanguageTag("es-ES"), "%.1f", valor);
        return numero + " " + unidad;
    }

    // -----------------------------------------------------------------------
    // codigo: Text --> desdeCodigo() --x
    // EscalaMapa | null <--
    // -----------------------------------------------------------------------
    public static EscalaMapa desdeCodigo(String codigo) {
        for (EscalaMapa escala : values()) {
            if (escala.codigo.equalsIgnoreCase(codigo)) {
                return escala;
            }
        }
        return null;
    }
}
