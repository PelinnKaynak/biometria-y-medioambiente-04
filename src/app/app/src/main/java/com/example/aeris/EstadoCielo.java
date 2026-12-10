// ---------------------------------------------------------------------------
// Fichero:     EstadoCielo.java
// Descripción: Estado del cielo de una hora de la previsión, a partir del código
//              de tiempo WMO que da Open-Meteo. Diseño en doc/app_design.md.
//              Tarea T020 (H036).
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

// EstadoCielo enum: the sky of one forecast hour.
public enum EstadoCielo {

    DESPEJADO, POCO_NUBOSO, NUBLADO, NIEBLA, LLOVIZNA, LLUVIA, NIEVE, TORMENTA;

    // -----------------------------------------------------------------------
    // codigo: Z --> desdeCodigo() --x
    // EstadoCielo | null <--
    // What it does: the sky of a WMO weather code; null if the code is not one
    //               of the table of Open-Meteo.
    // -----------------------------------------------------------------------
    public static EstadoCielo desdeCodigo(int codigo) {
        if (codigo == 0) {
            return DESPEJADO;
        }
        if (codigo == 1 || codigo == 2) {
            return POCO_NUBOSO;
        }
        if (codigo == 3) {
            return NUBLADO;
        }
        if (codigo == 45 || codigo == 48) {
            return NIEBLA;
        }
        if (codigo >= 51 && codigo <= 57) {
            return LLOVIZNA;
        }
        if ((codigo >= 61 && codigo <= 67) || (codigo >= 80 && codigo <= 82)) {
            return LLUVIA;
        }
        if ((codigo >= 71 && codigo <= 77) || codigo == 85 || codigo == 86) {
            return NIEVE;
        }
        if (codigo >= 95 && codigo <= 99) {
            return TORMENTA;
        }
        return null;
    }
}
