// ---------------------------------------------------------------------------
// Fichero:     PasosTutorial.java
// Descripción: Lógica del tutorial de bienvenida (T001 del Sprint 4): los 10
//              pasos de Figma («tutorial · 1» a «tutorial · 10»), en qué
//              pantalla sale cada uno y cómo se avanza y se retrocede. No usa
//              Android, así que se prueba con JUnit (PasosTutorialTest).
//              Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

// PasosTutorial class: the order of the tutorial steps.
public class PasosTutorial {

    // Pantallas por las que pasa el tutorial, con el nombre que sale en «Paso X de 10 · …»
    public enum Pantalla {
        INICIO("Inicio"),
        MAPA("Mapa"),
        MIS_DATOS("Mis datos"),
        INFO("Información"),
        PERFIL("Perfil");

        public final String nombre;

        Pantalla(String nombre) {
            this.nombre = nombre;
        }
    }

    // Pantalla de cada paso, en el orden de Figma
    private static final Pantalla[] PANTALLAS = {
            Pantalla.INICIO,     // 1 · Calidad del aire ahora
            Pantalla.INICIO,     // 2 · Notificaciones
            Pantalla.INICIO,     // 3 · Tu sensor
            Pantalla.MAPA,       // 4 · Buscar y filtrar
            Pantalla.MAPA,       // 5 · Colores del mapa
            Pantalla.MIS_DATOS,  // 6 · Tu día
            Pantalla.INFO,       // 7 · Consejo de hoy
            Pantalla.PERFIL,     // 8 · Tu sensor y tus sensores
            Pantalla.PERFIL,     // 9 · Ver el tutorial
            Pantalla.PERFIL      // 10 · ¿Necesitas ayuda?
    };

    public static final int TOTAL = PANTALLAS.length;

    // Valor de «no hay paso»: el tutorial no está en curso o se ha terminado
    public static final int NINGUNO = -1;

    // -----------------------------------------------------------------------
    // paso: Z --> esValido() --x
    // B <--
    // What it does: true if paso is one of the steps (0 to TOTAL - 1).
    // -----------------------------------------------------------------------
    public static boolean esValido(int paso) {
        return paso >= 0 && paso < TOTAL;
    }

    // -----------------------------------------------------------------------
    // paso: Z --> pantallaDe() --x
    // Pantalla | null <--
    // What it does: the screen where the step is shown, or null if the step
    //               does not exist.
    // -----------------------------------------------------------------------
    public static Pantalla pantallaDe(int paso) {
        return esValido(paso) ? PANTALLAS[paso] : null;
    }

    // -----------------------------------------------------------------------
    // paso: Z --> siguiente() --x
    // Z <--
    // What it does: the next step, or NINGUNO after the last one (the
    //               tutorial ends).
    // -----------------------------------------------------------------------
    public static int siguiente(int paso) {
        if (!esValido(paso) || paso == TOTAL - 1) {
            return NINGUNO;
        }
        return paso + 1;
    }

    // -----------------------------------------------------------------------
    // paso: Z --> anterior() --x
    // Z <--
    // What it does: the previous step. From the first one it stays on the
    //               first one (there is no «Atrás» there).
    // -----------------------------------------------------------------------
    public static int anterior(int paso) {
        if (!esValido(paso)) {
            return NINGUNO;
        }
        return Math.max(0, paso - 1);
    }

    // -----------------------------------------------------------------------
    // paso: Z --> esPrimero() --x   B <--
    // paso: Z --> esUltimo() --x    B <--
    // What it does: the first step has no «Atrás»; in the last one the main
    //               button says «Empezar» instead of «Siguiente».
    // -----------------------------------------------------------------------
    public static boolean esPrimero(int paso) {
        return paso == 0;
    }

    public static boolean esUltimo(int paso) {
        return paso == TOTAL - 1;
    }

    // -----------------------------------------------------------------------
    // paso: Z --> textoPaso() --x
    // Text <--
    // What it does: the small text on top of the card, like in Figma:
    //               «Paso 4 de 10 · Mapa». Empty if the step does not exist.
    // -----------------------------------------------------------------------
    public static String textoPaso(int paso) {
        if (!esValido(paso)) {
            return "";
        }
        return "Paso " + (paso + 1) + " de " + TOTAL + " · " + PANTALLAS[paso].nombre;
    }

    // -----------------------------------------------------------------------
    // pendiente: B, pasoGuardado: Z, pantalla: Pantalla --> debeEmpezar() --x
    // B <--
    // What it does: true if the tutorial has to start by itself now: the
    //               user has just signed up (pendiente), it is not already
    //               running, and the user is on Inicio, where step 1 is.
    // -----------------------------------------------------------------------
    public static boolean debeEmpezar(boolean pendiente, int pasoGuardado, Pantalla pantalla) {
        return pendiente && !esValido(pasoGuardado) && pantalla == Pantalla.INICIO;
    }

    // -----------------------------------------------------------------------
    // paso: Z, pantalla: Pantalla --> tocaEn() --x
    // B <--
    // What it does: true if the step paso has to be shown on this screen.
    // -----------------------------------------------------------------------
    public static boolean tocaEn(int paso, Pantalla pantalla) {
        return esValido(paso) && PANTALLAS[paso] == pantalla;
    }
}
