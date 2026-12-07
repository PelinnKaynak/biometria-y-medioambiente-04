// ---------------------------------------------------------------------------
// Fichero:     UmbralAlerta.java
// Descripción: Lógica y persistencia del umbral de alerta de ozono (T022 · H015).
//              Permite elegir entre el valor recomendado (100 µg/m³), el máximo
//              permitido (180 µg/m³) o un valor personalizado, guardado por
//              cuenta en SharedPreferences. Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.content.Context;
import android.content.SharedPreferences;

public class UmbralAlerta {

    public enum Modo {
        RECOMENDADO,
        MAXIMO_PERMITIDO,
        PERSONALIZADO
    }

    public static final double VALOR_RECOMENDADO = 100.0;
    public static final double VALOR_MAXIMO_PERMITIDO = 180.0;
    public static final double MIN_PERSONALIZADO = 1.0;
    public static final double MAX_PERSONALIZADO = 500.0;

    private static final String FICHERO = "umbral_alerta_aeris";
    private static final String PREFIJO_MODO = "modo_";
    private static final String PREFIJO_VALOR = "valor_";

    public static final class Configuracion {
        public final Modo modo;
        public final double valor;

        public Configuracion(Modo modo, double valor) {
            this.modo = modo;
            this.valor = valor;
        }
    }

    // -----------------------------------------------------------------------
    // modo: Modo, valorPersonalizado: R --> valorPara() --x   R <--
    // What it does: returns the effective ozone threshold (µg/m³) for a mode.
    // -----------------------------------------------------------------------
    public static double valorPara(Modo modo, double valorPersonalizado) {
        if (modo == Modo.RECOMENDADO) {
            return VALOR_RECOMENDADO;
        }
        if (modo == Modo.PERSONALIZADO) {
            return valorPersonalizado >= MIN_PERSONALIZADO && valorPersonalizado <= MAX_PERSONALIZADO
                    ? valorPersonalizado
                    : VALOR_MAXIMO_PERMITIDO;
        }
        return VALOR_MAXIMO_PERMITIDO;
    }

    // -----------------------------------------------------------------------
    // texto: Text | null --> modoDesdeTexto() --x   Modo <--
    // -----------------------------------------------------------------------
    public static Modo modoDesdeTexto(String texto) {
        if (texto == null) {
            return Modo.MAXIMO_PERMITIDO;
        }
        try {
            return Modo.valueOf(texto);
        } catch (IllegalArgumentException e) {
            return Modo.MAXIMO_PERMITIDO;
        }
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> leer() --x   Configuracion <--
    // -----------------------------------------------------------------------
    public static Configuracion leer(Context contexto) {
        String sufijo = claveUsuario(contexto);
        SharedPreferences prefs = preferencias(contexto);
        Modo modo = modoDesdeTexto(prefs.getString(PREFIJO_MODO + sufijo, Modo.MAXIMO_PERMITIDO.name()));
        float valorGuardado = prefs.getFloat(PREFIJO_VALOR + sufijo, (float) VALOR_MAXIMO_PERMITIDO);
        return new Configuracion(modo, valorPara(modo, valorGuardado));
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> leerValor() --x   R <--
    // -----------------------------------------------------------------------
    public static double leerValor(Context contexto) {
        return leer(contexto).valor;
    }

    // -----------------------------------------------------------------------
    // contexto: Context, modo: Modo, valorPersonalizado: R --> guardar() -->
    // -----------------------------------------------------------------------
    public static void guardar(Context contexto, Modo modo, double valorPersonalizado) {
        String sufijo = claveUsuario(contexto);
        double valorEfectivo = valorPara(modo, valorPersonalizado);
        preferencias(contexto).edit()
                .putString(PREFIJO_MODO + sufijo, modo.name())
                .putFloat(PREFIJO_VALOR + sufijo, (float) valorEfectivo)
                .apply();
    }

    private static String claveUsuario(Context contexto) {
        String correo = Sesion.correoActual(contexto);
        return correo == null || correo.trim().isEmpty() ? "defecto" : correo.trim().toLowerCase();
    }

    private static SharedPreferences preferencias(Context contexto) {
        return contexto.getSharedPreferences(FICHERO, Context.MODE_PRIVATE);
    }
}
