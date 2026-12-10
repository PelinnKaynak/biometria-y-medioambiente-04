// ---------------------------------------------------------------------------
// Fichero:     PlanArranque.java
// Descripción: Qué hay que volver a poner en marcha cuando el móvil se enciende:
//              la búsqueda de alertas y la recepción de mediciones. No usa
//              Android: lo prueban los tests. Tarea T021 (H015).
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

// PlanArranque class: what to start after the phone restarts.
public final class PlanArranque {

    public final boolean alertas;
    public final boolean mediciones;

    private PlanArranque(boolean alertas, boolean mediciones) {
        this.alertas = alertas;
        this.mediciones = mediciones;
    }

    // -----------------------------------------------------------------------
    // haySesion: B, haySensor: B, permisosMedir: B, ubicacionSiempre: B
    //     --> para() --x
    // PlanArranque <--
    // What it does: alerts with a session; measurements also need a linked
    //               sensor, the permissions to measure and «location all the
    //               time» (without it Android does not let the service start
    //               with the app closed).
    // -----------------------------------------------------------------------
    static PlanArranque para(boolean haySesion, boolean haySensor, boolean permisosMedir,
                             boolean ubicacionSiempre) {
        return new PlanArranque(haySesion, haySesion && haySensor && permisosMedir && ubicacionSiempre);
    }
}
