// ---------------------------------------------------------------------------
// Fichero:     Contaminante.java
// Descripción: Un contaminante del aire para la pantalla «Información»: qué es,
//              de dónde sale, sus efectos en la salud y en el medioambiente, el
//              valor recomendado por la OMS y el máximo legal. Se lee del JSON
//              de GET /contaminantes (T010) o de la copia local
//              (ContaminantesLocales) si no hay conexión. Tarea T016 · H021.
// Autores:     Equipo 04 – SenseTech
// Fecha:       02/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

// Contaminante class: the information of one pollutant (it does not change).
public class Contaminante {

    public final String codigo;                 // "O3", "NO2"... (Contaminantes.codigo en la BD)
    public final String nombre;                 // "Dióxido de nitrógeno"
    public final String formula;                // "NO₂" (para mostrar)
    public final String descripcion;            // qué es
    public final String fuentes;                // de dónde sale
    public final String efectosSalud;
    public final String efectosMedioambiente;
    public final double valorRecomendado;       // guía de la OMS (2021)
    public final String periodoRecomendado;     // "8 horas", "24 horas"...
    public final double maximoLegal;            // valor límite (Directiva 2008/50/CE, RD 102/2011)
    public final String periodoMaximo;
    public final String unidad;                 // "µg/m³" o "mg/m³"
    public final boolean loMideAeris;           // solo el ozono

    // -----------------------------------------------------------------------
    // Constructor: all the fields; the texts can't be null (an empty text
    // is used instead).
    // -----------------------------------------------------------------------
    public Contaminante(String codigo, String nombre, String formula, String descripcion,
                        String fuentes, String efectosSalud, String efectosMedioambiente,
                        double valorRecomendado, String periodoRecomendado,
                        double maximoLegal, String periodoMaximo, String unidad, boolean loMideAeris) {
        this.codigo = texto(codigo);
        this.nombre = texto(nombre);
        this.formula = texto(formula).isEmpty() ? this.codigo : formula;
        this.descripcion = texto(descripcion);
        this.fuentes = texto(fuentes);
        this.efectosSalud = texto(efectosSalud);
        this.efectosMedioambiente = texto(efectosMedioambiente);
        this.valorRecomendado = valorRecomendado;
        this.periodoRecomendado = texto(periodoRecomendado);
        this.maximoLegal = maximoLegal;
        this.periodoMaximo = texto(periodoMaximo);
        this.unidad = texto(unidad).isEmpty() ? "µg/m³" : unidad;
        this.loMideAeris = loMideAeris;
    }

    // -----------------------------------------------------------------------
    // valor: R, periodo: Text --> enTexto() --> Text
    // What it does: «100 µg/m³ en 8 horas». Without decimals if it is a
    //               whole number (4 mg/m³), with a comma if not (2,5).
    //               Without a value (NaN or negative) it gives «—».
    // -----------------------------------------------------------------------
    String enTexto(double valor, String periodo) {
        if (Double.isNaN(valor) || valor < 0) {
            return "—";
        }
        String numero = valor == Math.rint(valor)
                ? String.valueOf((long) valor)
                : String.format(Locale.forLanguageTag("es-ES"), "%.1f", valor);
        return periodo.isEmpty() ? numero + " " + unidad : numero + " " + unidad + " en " + periodo;
    }

    // -----------------------------------------------------------------------
    // valor: R --> posicionEnBarra() --> R (0..1)
    // What it does: where the value goes on the limits bar of the screen,
    //               from 0 (left) to 1 (right). The bar goes from 0 to a 25 %
    //               more than the legal maximum, so the red end means «above
    //               the law». Without a valid value or maximum it gives 0.
    // -----------------------------------------------------------------------
    public double posicionEnBarra(double valor) {
        if (Double.isNaN(valor) || valor <= 0 || Double.isNaN(maximoLegal) || maximoLegal <= 0) {
            return 0;
        }
        return Math.min(1, valor / (maximoLegal * FONDO_BARRA));
    }

    // La barra llega hasta el máximo legal más un 25 %
    static final double FONDO_BARRA = 1.25;

    public String textoRecomendado() {
        return enTexto(valorRecomendado, periodoRecomendado);
    }

    public String textoMaximo() {
        return enTexto(maximoLegal, periodoMaximo);
    }

    // -----------------------------------------------------------------------
    // json: Text --> listaDesdeJSON() --> [ Contaminante ]
    // What it does: reads the answer of GET /contaminantes:
    //               [ { codigo, nombre, formula, descripcion, fuentes,
    //                   efectosSalud, efectosMedioambiente, valorRecomendado,
    //                   periodoRecomendado, maximoLegal, periodoMaximo,
    //                   unidad, loMideAeris }, ... ]
    //               Skips the elements without codigo or nombre. If the text
    //               is not a JSON list, it gives an empty list.
    // -----------------------------------------------------------------------
    public static List<Contaminante> listaDesdeJSON(String json) {
        List<Contaminante> lista = new ArrayList<>();
        if (json == null) {
            return lista;
        }
        try {
            JSONArray elementos = new JSONArray(json);
            for (int i = 0; i < elementos.length(); i++) {
                JSONObject o = elementos.optJSONObject(i);
                if (o == null) {
                    continue;
                }
                String codigo = LectorJSON.texto(o, "codigo");
                String nombre = LectorJSON.texto(o, "nombre");
                if (codigo.isEmpty() || nombre.isEmpty()) {
                    continue;
                }
                lista.add(new Contaminante(codigo, nombre, LectorJSON.texto(o, "formula"),
                        LectorJSON.texto(o, "descripcion"), LectorJSON.texto(o, "fuentes"),
                        LectorJSON.texto(o, "efectosSalud"), LectorJSON.texto(o, "efectosMedioambiente"),
                        o.optDouble("valorRecomendado", Double.NaN), LectorJSON.texto(o, "periodoRecomendado"),
                        o.optDouble("maximoLegal", Double.NaN), LectorJSON.texto(o, "periodoMaximo"),
                        LectorJSON.texto(o, "unidad"), o.optBoolean("loMideAeris", "O3".equals(codigo))));
            }
        } catch (JSONException e) {
            lista.clear();
        }
        return lista;
    }

    private static String texto(String valor) {
        return valor == null ? "" : valor.trim();
    }
}
