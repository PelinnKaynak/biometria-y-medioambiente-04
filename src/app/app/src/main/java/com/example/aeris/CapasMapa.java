// ---------------------------------------------------------------------------
// Fichero:     CapasMapa.java
// Descripción: Qué puntos se ven en el mapa: los de los sensores ciudadanos,
//              los de las estaciones oficiales de la GVA o los dos (los dos
//              botones de debajo del mapa). Sin Android para probarla con
//              JUnit. Diseño en doc/app_design.md. Tarea T033 · H007, H008, H010.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.util.ArrayList;
import java.util.List;

// CapasMapa class: the «Sensores ciudadanos» and «Estaciones oficiales» layers.
public class CapasMapa {

    private boolean ciudadanos = true;
    private boolean oficiales = true;

    public boolean ciudadanos() {
        return ciudadanos;
    }

    public boolean oficiales() {
        return oficiales;
    }

    // -----------------------------------------------------------------------
    // --> cambiarCiudadanos() / cambiarOficiales() -->
    // What it does: shows the layer if it was hidden and hides it if it was
    //               shown.
    // -----------------------------------------------------------------------
    public void cambiarCiudadanos() {
        ciudadanos = !ciudadanos;
    }

    public void cambiarOficiales() {
        oficiales = !oficiales;
    }

    // -----------------------------------------------------------------------
    // m: MedicionMapa --> seVe() --x
    // B <--
    // -----------------------------------------------------------------------
    public boolean seVe(MedicionMapa m) {
        return m.esOficial() ? oficiales : ciudadanos;
    }

    // -----------------------------------------------------------------------
    // mediciones: Lista<MedicionMapa> --> filtrar() --x
    // Lista<MedicionMapa> <--
    // What it does: only the measurements of the layers that are shown, in
    //               the same order.
    // -----------------------------------------------------------------------
    public List<MedicionMapa> filtrar(List<MedicionMapa> mediciones) {
        List<MedicionMapa> visibles = new ArrayList<>();
        for (MedicionMapa m : mediciones) {
            if (seVe(m)) {
                visibles.add(m);
            }
        }
        return visibles;
    }
}
