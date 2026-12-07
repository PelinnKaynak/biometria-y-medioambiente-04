// ---------------------------------------------------------------------------
// Fichero:     ValidadorUmbral.java
// Descripción: Valida el valor personalizado introducido en la pantalla
//              «Umbral de alerta» (T022 · H015). Sin dependencias de Android
//              para poder probarlo con JUnit directamente.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

public class ValidadorUmbral {

    // -----------------------------------------------------------------------
    // texto: Text --> validar() --x   Text | null <--
    // What it does: returns null if the custom threshold is a valid number in
    //               [1, 500] µg/m³, or an error message otherwise.
    // -----------------------------------------------------------------------
    public static String validar(String texto) {
        if (texto == null || texto.trim().isEmpty()) {
            return "Escribe un valor de ozono en µg/m³.";
        }
        Double valor = parsear(texto);
        if (valor == null) {
            return "Introduce un número válido (ej. 120).";
        }
        if (valor < UmbralAlerta.MIN_PERSONALIZADO || valor > UmbralAlerta.MAX_PERSONALIZADO) {
            return "El umbral debe estar entre 1 y 500 µg/m³.";
        }
        return null;
    }

    // -----------------------------------------------------------------------
    // texto: Text --> parsear() --x   R | null <--
    // What it does: parses a numeric string accepting comma or dot as decimal
    //               separator; returns null if invalid or infinite/NaN.
    // -----------------------------------------------------------------------
    public static Double parsear(String texto) {
        if (texto == null) {
            return null;
        }
        String limpio = texto.trim().replace(',', '.');
        if (limpio.isEmpty()) {
            return null;
        }
        try {
            double valor = Double.parseDouble(limpio);
            if (Double.isNaN(valor) || Double.isInfinite(valor)) {
                return null;
            }
            return valor;
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
