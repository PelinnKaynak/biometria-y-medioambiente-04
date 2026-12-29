// ---------------------------------------------------------------------------
// Fichero:     EstadoTutorial.java
// Descripción: Guarda en el móvil (SharedPreferences, por cuenta) si el
//              tutorial de bienvenida está pendiente y en qué paso va (T001
//              del Sprint 4). Queda pendiente al registrarse y deja de estarlo
//              al terminarlo o al pulsar «Saltar tutorial», aunque se cierre
//              la app. Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.content.Context;
import android.content.SharedPreferences;

// EstadoTutorial class: whether the tutorial is pending and its current step.
public class EstadoTutorial {

    private static final String FICHERO = "tutorial_aeris";
    private static final String PREFIJO_PENDIENTE = "pendiente_";
    private static final String PREFIJO_PASO = "paso_";

    // -----------------------------------------------------------------------
    // contexto: Context --> marcarPendiente() -->
    // What it does: after signing up, the tutorial has to start the first
    //               time the user arrives at Inicio.
    // -----------------------------------------------------------------------
    public static void marcarPendiente(Context contexto) {
        String cuenta = cuenta(contexto);
        preferencias(contexto).edit()
                .putBoolean(PREFIJO_PENDIENTE + cuenta, true)
                .putInt(PREFIJO_PASO + cuenta, PasosTutorial.NINGUNO)
                .apply();
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> pendiente() --x
    // B <--
    // -----------------------------------------------------------------------
    public static boolean pendiente(Context contexto) {
        return preferencias(contexto).getBoolean(PREFIJO_PENDIENTE + cuenta(contexto), false);
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> empezar() -->
    // What it does: puts the tutorial on step 1 (on its own after signing
    //               up, or from Perfil with «Ver el tutorial»).
    // -----------------------------------------------------------------------
    public static void empezar(Context contexto) {
        irA(contexto, 0);
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> pasoActual() --x
    // Z <--
    // What it does: the step in progress, or PasosTutorial.NINGUNO.
    // -----------------------------------------------------------------------
    public static int pasoActual(Context contexto) {
        return preferencias(contexto).getInt(PREFIJO_PASO + cuenta(contexto), PasosTutorial.NINGUNO);
    }

    // -----------------------------------------------------------------------
    // contexto: Context, paso: Z --> irA() -->
    // -----------------------------------------------------------------------
    public static void irA(Context contexto, int paso) {
        preferencias(contexto).edit()
                .putInt(PREFIJO_PASO + cuenta(contexto), paso)
                .apply();
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> terminar() -->
    // What it does: «Empezar» on the last step or «Saltar tutorial»: the
    //               tutorial is no longer pending and does not come back on
    //               its own (only from Perfil).
    // -----------------------------------------------------------------------
    public static void terminar(Context contexto) {
        String cuenta = cuenta(contexto);
        preferencias(contexto).edit()
                .putBoolean(PREFIJO_PENDIENTE + cuenta, false)
                .putInt(PREFIJO_PASO + cuenta, PasosTutorial.NINGUNO)
                .apply();
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> cuenta() --x                               (privado)
    // Text <--
    // What it does: the key of the account (its e-mail), so each account in
    //               the same phone has its own tutorial.
    // -----------------------------------------------------------------------
    private static String cuenta(Context contexto) {
        String correo = Sesion.correoActual(contexto);
        return correo == null ? "" : correo.trim().toLowerCase();
    }

    private static SharedPreferences preferencias(Context contexto) {
        return contexto.getApplicationContext().getSharedPreferences(FICHERO, Context.MODE_PRIVATE);
    }
}
