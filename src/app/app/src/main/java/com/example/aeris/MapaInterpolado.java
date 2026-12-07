// ---------------------------------------------------------------------------
// Fichero:     MapaInterpolado.java
// Descripción: Respuesta de GET /mapa/interpolado (T009): las celdas de unos
//              10 m que el servidor ha calculado alrededor de las mediciones,
//              solo hasta 50 m de alguna de ellas. Lee el JSON, dice qué celda
//              hay en un punto del mapa y qué zona se puede pedir. Sin Android
//              para poder probarla con JUnit.
//              Diseño en doc/app_design.md. Tarea T014 · H014, H022.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

// MapaInterpolado class: the interpolated cells of a zone of the map.
public class MapaInterpolado {

    static final double METROS_POR_GRADO = 111320;   // el mismo valor que Mapa.js
    static final double LADO_MAXIMO_GRADOS = 0.5;     // el servidor no acepta zonas mayores
    static final double TAMANO_CELDA_POR_DEFECTO_M = 10;
    static final double RADIO_POR_DEFECTO_M = 50;

    // Una celda: su centro y el valor estimado
    public static class Celda {
        public final double latitud;
        public final double longitud;
        public final double valor;

        public Celda(double latitud, double longitud, double valor) {
            this.latitud = latitud;
            this.longitud = longitud;
            this.valor = valor;
        }
    }

    // Zona del mapa que se pide al servidor
    public static class Zona {
        public final double latMin, latMax, lngMin, lngMax;

        public Zona(double latMin, double latMax, double lngMin, double lngMax) {
            this.latMin = latMin;
            this.latMax = latMax;
            this.lngMin = lngMin;
            this.lngMax = lngMax;
        }
    }

    public final String unidad;
    public final double radioM;
    public final double tamanoCeldaM;
    public final List<Celda> celdas;

    public MapaInterpolado(String unidad, double radioM, double tamanoCeldaM, List<Celda> celdas) {
        this.unidad = unidad;
        this.radioM = radioM;
        this.tamanoCeldaM = tamanoCeldaM;
        this.celdas = Collections.unmodifiableList(new ArrayList<>(celdas));
    }

    // -----------------------------------------------------------------------
    // --> vacio() --x
    // MapaInterpolado <--
    // What it does: a map without cells (no measurements, or the temperature
    //               that the server does not accept yet).
    // -----------------------------------------------------------------------
    public static MapaInterpolado vacio() {
        return new MapaInterpolado("", RADIO_POR_DEFECTO_M, TAMANO_CELDA_POR_DEFECTO_M, new ArrayList<>());
    }

    // -----------------------------------------------------------------------
    // json: Text --> desdeJSON() --x
    // MapaInterpolado | null <--
    // What it does: reads { contaminante, unidad, radioM, tamanoCeldaM,
    //               celdas: [ { lat, lon, valor } ] }. Cells without a valid
    //               position or value are skipped. null if it is not that
    //               object.
    // -----------------------------------------------------------------------
    public static MapaInterpolado desdeJSON(String json) {
        try {
            JSONObject objeto = new JSONObject(json);
            JSONArray lista = objeto.getJSONArray("celdas");
            List<Celda> celdas = new ArrayList<>();
            for (int i = 0; i < lista.length(); i++) {
                JSONObject c = lista.optJSONObject(i);
                if (c == null) {
                    continue;
                }
                double lat = c.optDouble("lat", Double.NaN);
                double lon = c.optDouble("lon", Double.NaN);
                double valor = c.optDouble("valor", Double.NaN);
                if (esCoordenada(lat, 90) && esCoordenada(lon, 180) && !Double.isNaN(valor) && !Double.isInfinite(valor)) {
                    celdas.add(new Celda(lat, lon, valor));
                }
            }
            double tamano = objeto.optDouble("tamanoCeldaM", TAMANO_CELDA_POR_DEFECTO_M);
            double radio = objeto.optDouble("radioM", RADIO_POR_DEFECTO_M);
            return new MapaInterpolado(objeto.optString("unidad", ""),
                    radio > 0 ? radio : RADIO_POR_DEFECTO_M,
                    tamano > 0 ? tamano : TAMANO_CELDA_POR_DEFECTO_M, celdas);
        } catch (JSONException | NullPointerException e) {
            return null;
        }
    }

    private static boolean esCoordenada(double valor, double limite) {
        return !Double.isNaN(valor) && valor >= -limite && valor <= limite;
    }

    // -----------------------------------------------------------------------
    // latitud: R --> altoGrados() / anchoGrados() --x
    // R <--
    // What it does: the height and width in degrees of a cell at that
    //               latitude (the server's grid: the width depends on the
    //               latitude so the cells are squares of tamanoCeldaM).
    // -----------------------------------------------------------------------
    public double altoGrados() {
        return tamanoCeldaM / METROS_POR_GRADO;
    }

    public double anchoGrados(double latitud) {
        return tamanoCeldaM / (METROS_POR_GRADO * Math.cos(Math.toRadians(latitud)));
    }

    // -----------------------------------------------------------------------
    // latitud: R, longitud: R --> celdaEn() --x
    // Celda | null <--
    // What it does: the cell that contains the point, or null if the point is
    //               outside the coloured zone (more than 50 m from every
    //               measurement).
    // -----------------------------------------------------------------------
    public Celda celdaEn(double latitud, double longitud) {
        double mitadAlto = altoGrados() / 2;
        for (Celda c : celdas) {
            if (Math.abs(latitud - c.latitud) <= mitadAlto
                    && Math.abs(longitud - c.longitud) <= anchoGrados(c.latitud) / 2) {
                return c;
            }
        }
        return null;
    }

    // -----------------------------------------------------------------------
    // sur: R, norte: R, oeste: R, este: R --> zonaParaPedir() --x
    // Zona | null <--
    // What it does: the visible part of the map, as the server wants it
    //               (min < max, inside the world). null if a side is bigger
    //               than 0,5°: with the map that far away the cells of 10 m
    //               would not be seen and the server would answer 400.
    // -----------------------------------------------------------------------
    public static Zona zonaParaPedir(double sur, double norte, double oeste, double este) {
        double latMin = Math.max(-90, Math.min(sur, norte));
        double latMax = Math.min(90, Math.max(sur, norte));
        double lngMin = Math.max(-180, Math.min(oeste, este));
        double lngMax = Math.min(180, Math.max(oeste, este));
        if (!(latMax > latMin) || !(lngMax > lngMin)
                || latMax - latMin > LADO_MAXIMO_GRADOS || lngMax - lngMin > LADO_MAXIMO_GRADOS) {
            return null;
        }
        return new Zona(latMin, latMax, lngMin, lngMax);
    }
}
