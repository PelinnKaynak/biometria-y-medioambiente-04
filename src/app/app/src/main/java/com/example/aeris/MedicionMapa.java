// ---------------------------------------------------------------------------
// Fichero:     MedicionMapa.java
// Descripción: Un punto del mapa: la última medición de un sensor, tal como
//              la da GET /mediciones (T009): valor, unidad, posición, fecha,
//              tipo (sensor ciudadano o estación oficial) y municipio. No
//              lleva ningún dato del portador. También busca la medición más
//              cercana a un punto («Tu zona ahora»). Sin Android: se prueba
//              con JUnit. Diseño en doc/app_design.md. Tarea T013 · H007,
//              H008, H010.
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

// MedicionMapa class: one point of the map (it does not change).
public class MedicionMapa {

    static final double RADIO_TIERRA_M = 6371000;

    public final long id;               // id de la medición, no del sensor
    public final double latitud;
    public final double longitud;
    public final double valor;
    public final String unidad;
    public final String tipo;           // "ciudadano" (o "oficial", T033)
    public final long fechaMs;          // 0 si no se pudo leer
    public final String municipio;      // "" si no hay ninguno cerca
    public final int mediciones;        // con la media del periodo: cuántas mediciones; si no, 0

    public MedicionMapa(long id, double latitud, double longitud, double valor, String unidad,
                        String tipo, long fechaMs, String municipio) {
        this(id, latitud, longitud, valor, unidad, tipo, fechaMs, municipio, 0);
    }

    public MedicionMapa(long id, double latitud, double longitud, double valor, String unidad,
                        String tipo, long fechaMs, String municipio, int mediciones) {
        this.id = id;
        this.latitud = latitud;
        this.longitud = longitud;
        this.valor = valor;
        this.unidad = unidad == null ? "" : unidad;
        this.tipo = tipo == null || tipo.isEmpty() ? "ciudadano" : tipo;
        this.fechaMs = fechaMs;
        this.municipio = municipio == null ? "" : municipio;
        this.mediciones = Math.max(0, mediciones);
    }

    // -----------------------------------------------------------------------
    // esOficial() --x
    // B <--
    // What it does: true if it comes from an official station (T033).
    // -----------------------------------------------------------------------
    public boolean esOficial() {
        return "oficial".equalsIgnoreCase(tipo);
    }

    // -----------------------------------------------------------------------
    // zona: ZoneId --> fechaEnTexto() --x
    // Text <--
    // What it does: «05/12/2026 · 11:42» in the phone's time zone, or «—»
    //               without a date.
    // -----------------------------------------------------------------------
    public String fechaEnTexto(ZoneId zona) {
        if (fechaMs <= 0) {
            return "—";
        }
        return Instant.ofEpochMilli(fechaMs).atZone(zona).format(DateTimeFormatter.ofPattern("dd/MM/yyyy · HH:mm"));
    }

    // -----------------------------------------------------------------------
    // ahoraMs: N, zona: ZoneId --> actualizadaEnTexto() --x
    // Text <--
    // What it does: «hoy a las 11:42» if it is from today, «el 04/12 a las
    //               11:42» if not, «—» without a date.
    // -----------------------------------------------------------------------
    public String actualizadaEnTexto(long ahoraMs, ZoneId zona) {
        if (fechaMs <= 0) {
            return "—";
        }
        ZonedDateTime fecha = Instant.ofEpochMilli(fechaMs).atZone(zona);
        String hora = fecha.format(DateTimeFormatter.ofPattern("HH:mm"));
        if (fecha.toLocalDate().equals(Instant.ofEpochMilli(ahoraMs).atZone(zona).toLocalDate())) {
            return "hoy a las " + hora;
        }
        return "el " + fecha.format(DateTimeFormatter.ofPattern("dd/MM")) + " a las " + hora;
    }

    // -----------------------------------------------------------------------
    // json: Text --> listaDesdeJSON() --x
    // Lista<MedicionMapa> | null <--
    // What it does: reads [ { id, lat, lon, valor, unidad, tipo, fecha,
    //               municipio } ]. Skips the elements without a valid
    //               position or value. If the text is not a JSON list, it
    //               gives null (invalid answer).
    // -----------------------------------------------------------------------
    public static List<MedicionMapa> listaDesdeJSON(String json) {
        if (json == null) {
            return null;
        }
        JSONArray elementos;
        try {
            elementos = new JSONArray(json);
        } catch (JSONException error) {
            return null;
        }
        List<MedicionMapa> lista = new ArrayList<>();
        for (int i = 0; i < elementos.length(); i++) {
            JSONObject e = elementos.optJSONObject(i);
            if (e == null) {
                continue;
            }
            double lat = e.optDouble("lat", Double.NaN);
            double lon = e.optDouble("lon", Double.NaN);
            double valor = e.optDouble("valor", Double.NaN);
            if (!coordenadasValidas(lat, lon) || Double.isNaN(valor) || Double.isInfinite(valor)) {
                continue;
            }
            lista.add(new MedicionMapa(e.optLong("id", 0), lat, lon, valor, e.optString("unidad", ""),
                    e.optString("tipo", "ciudadano"), leerFecha(e.optString("fecha", "")),
                    e.optString("municipio", ""), e.optInt("mediciones", 0)));
        }
        return Collections.unmodifiableList(lista);
    }

    // -----------------------------------------------------------------------
    // iso: Text --> leerFecha() --x
    // N <--
    // What it does: milliseconds of an ISO date in UTC ("2026-12-05T10:00:00.000Z"),
    //               or 0 if it can't be read.
    // -----------------------------------------------------------------------
    static long leerFecha(String iso) {
        try {
            return Instant.parse(iso).toEpochMilli();
        } catch (DateTimeParseException | NullPointerException error) {
            return 0;
        }
    }

    static boolean coordenadasValidas(double lat, double lon) {
        return !Double.isNaN(lat) && !Double.isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
    }

    // -----------------------------------------------------------------------
    // lat1: R, lon1: R, lat2: R, lon2: R --> distanciaM() --x
    // R <--
    // What it does: distance in metres between two points (haversine), the
    //               same formula as the server (Mapa.js).
    // -----------------------------------------------------------------------
    static double distanciaM(double lat1, double lon1, double lat2, double lon2) {
        double dLat = Math.toRadians(lat2 - lat1);
        double dLon = Math.toRadians(lon2 - lon1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
                + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2))
                * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * RADIO_TIERRA_M * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    // -----------------------------------------------------------------------
    // mediciones: Lista<MedicionMapa>, lat: R, lon: R, maximoM: R
    //     --> masCercana() --x
    // MedicionMapa | null <--
    // What it does: the measurement closest to the point, if it is at most
    //               maximoM metres away. null if there is none that close.
    // -----------------------------------------------------------------------
    public static MedicionMapa masCercana(List<MedicionMapa> mediciones, double lat, double lon, double maximoM) {
        MedicionMapa mejor = null;
        double mejorDistancia = Double.POSITIVE_INFINITY;
        if (mediciones == null || !coordenadasValidas(lat, lon)) {
            return null;
        }
        for (MedicionMapa m : mediciones) {
            double d = distanciaM(lat, lon, m.latitud, m.longitud);
            if (d <= maximoM && d < mejorDistancia) {
                mejor = m;
                mejorDistancia = d;
            }
        }
        return mejor;
    }
}
