// ---------------------------------------------------------------------------
// Fichero:     PeriodoMapa.java
// Descripción: Qué enseña el mapa: «Ahora» (por defecto) es la última
//              medición de cada sensor de las últimas 24 h; «24 h», «3 días»,
//              «7 días» y «1 mes» son la media de cada sensor en ese periodo
//              (los límites legales del aire también son medias). El servidor
//              acepta de 1 a 720 horas y calculo=ultima|media
//              (GET /mediciones y /mapa/interpolado).
//              Sin Android para probarlo con JUnit.
//              Diseño en doc/app_design.md. Tarea T013 · H007, H008.
// Autores:     Equipo 04 – SenseTech
// Fecha:       08/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

// PeriodoMapa enum: the newest measurement now, or the mean of a period.
public enum PeriodoMapa {
    AHORA(24, false, "Ahora", "las últimas 24 horas", ""),
    HORAS_24(24, true, "24 h", "las últimas 24 horas", "24 h"),
    DIAS_3(72, true, "3 días", "los últimos 3 días", "3 días"),
    DIAS_7(168, true, "7 días", "los últimos 7 días", "7 días"),
    MES(720, true, "1 mes", "el último mes", "1 mes");

    public final int horas;
    public final boolean media;        // true: la media del periodo; false: la última medición
    public final String nombre;        // en el botón y en la lista: «24 h»
    public final String enFrase;       // en el aviso: «No hay mediciones de ozono en …»
    public final String enFicha;       // en la ficha: «Media de 7 días · …»

    PeriodoMapa(int horas, boolean media, String nombre, String enFrase, String enFicha) {
        this.horas = horas;
        this.media = media;
        this.nombre = nombre;
        this.enFrase = enFrase;
        this.enFicha = enFicha;
    }

    // -----------------------------------------------------------------------
    // --> calculo() --x
    // Text <--
    // What it does: the value of «calculo» for the server: "media" or "ultima".
    // -----------------------------------------------------------------------
    public String calculo() {
        return media ? "media" : "ultima";
    }

    // -----------------------------------------------------------------------
    // --> porDefecto() --x
    // PeriodoMapa <--
    // What it does: «Ahora», the air of now (ozone changes a lot in a day).
    // -----------------------------------------------------------------------
    public static PeriodoMapa porDefecto() {
        return AHORA;
    }
}
