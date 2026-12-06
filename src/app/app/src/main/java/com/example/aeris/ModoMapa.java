// ---------------------------------------------------------------------------
// Fichero:     ModoMapa.java
// Descripción: Las dos formas de abrir la pantalla Mapa: con cuenta (pestaña
//              «Mapa» de la barra) o sin cuenta (enlace «Ver el mapa sin
//              cuenta» de la bienvenida). Decide qué partes de la pantalla
//              se ven en cada caso. Los puntos y la leyenda son los mismos en
//              los dos: GET /mediciones es pública y no lleva datos del
//              portador. Diseño en doc/app_design.md. Tarea T015 · H007.
// Autores:     Equipo 04 – SenseTech
// Fecha:       06/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

// ModoMapa enum: with an account (bottom bar) or without one (welcome link).
public enum ModoMapa {
    CON_CUENTA,
    SIN_CUENTA;

    // Extra del Intent con el que la bienvenida pide el mapa sin cuenta
    public static final String EXTRA_SIN_CUENTA = "mapaSinCuenta";

    // -----------------------------------------------------------------------
    // pedidoSinCuenta: B, haySesion: B --> elegir() --x
    // ModoMapa <--
    // What it does: SIN_CUENTA if the welcome screen asked for it or if there
    //               is no saved session (an expired session must not see the
    //               bar, whose tabs need an account). Otherwise CON_CUENTA.
    // -----------------------------------------------------------------------
    public static ModoMapa elegir(boolean pedidoSinCuenta, boolean haySesion) {
        return pedidoSinCuenta || !haySesion ? SIN_CUENTA : CON_CUENTA;
    }

    // -----------------------------------------------------------------------
    // muestraBarra() --x
    // B <--
    // What it does: the bottom bar (Inicio, Mis datos, Perfil…) only with an
    //               account.
    // -----------------------------------------------------------------------
    public boolean muestraBarra() {
        return this == CON_CUENTA;
    }

    // -----------------------------------------------------------------------
    // muestraVolver() --x
    // B <--
    // What it does: without an account there is no bar, so the screen has a
    //               «volver» button to the welcome screen, like Login.
    // -----------------------------------------------------------------------
    public boolean muestraVolver() {
        return this == SIN_CUENTA;
    }

    // -----------------------------------------------------------------------
    // muestraAccesoCuenta() --x
    // B <--
    // What it does: the card with «Registrarte» and «Iniciar sesión», only
    //               without an account.
    // -----------------------------------------------------------------------
    public boolean muestraAccesoCuenta() {
        return this == SIN_CUENTA;
    }
}
