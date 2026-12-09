// ---------------------------------------------------------------------------
// Fichero:     CapasMapa.java
// Descripción: Qué puntos se ven en el mapa: los de los sensores ciudadanos,
//              los de las estaciones oficiales de la GVA o los dos (los dos
//              botones de arriba a la derecha del mapa). Sin Android para
//              probarla con JUnit. Diseño en doc/app_design.md. Tarea T033 · H007, H008, H010.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.util.ArrayList;
import java.util.List;

// CapasMapa class: the «Sensores ciudadanos» and «Estaciones oficiales» layers.
public class CapasMapa {

    // Why there is no point on the map although the server sent measurements.
    public enum Hueco { NADA, CAPAS_OCULTAS, SIN_OFICIALES, SIN_CIUDADANOS }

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

    // -----------------------------------------------------------------------
    // mediciones: Lista<MedicionMapa> --> hueco() --x
    // Hueco <--
    // What it does: NADA if a point is seen (or there are no measurements at
    //               all). Otherwise, CAPAS_OCULTAS if both layers are hidden;
    //               SIN_OFICIALES if only the stations are shown and none has
    //               data; SIN_CIUDADANOS the other way round.
    // -----------------------------------------------------------------------
    // -----------------------------------------------------------------------
    // capaVisible: B --> interpoladaSeVe() --x
    // B <--
    // What it does: the interpolated layer is made only with the citizen
    //               sensors, so it is seen when its button is on AND the
    //               «Sensores ciudadanos» layer is shown.
    // -----------------------------------------------------------------------
    public boolean interpoladaSeVe(boolean capaVisible) {
        return capaVisible && ciudadanos;
    }

    // -----------------------------------------------------------------------
    // oficial: B, hayCeldas: B --> llevaMancha() --x
    // B <--
    // What it does: like the web, every point has a soft blob of its colour,
    //               but a citizen sensor loses it while the interpolated
    //               cells are seen (they already show its colour). A
    //               station always keeps it.
    // -----------------------------------------------------------------------
    public static boolean llevaMancha(boolean oficial, boolean hayCeldas) {
        return oficial || !hayCeldas;
    }

    public Hueco hueco(List<MedicionMapa> mediciones) {
        if (mediciones.isEmpty() || !filtrar(mediciones).isEmpty()) {
            return Hueco.NADA;
        }
        if (!ciudadanos && !oficiales) {
            return Hueco.CAPAS_OCULTAS;
        }
        return oficiales ? Hueco.SIN_OFICIALES : Hueco.SIN_CIUDADANOS;
    }
}
