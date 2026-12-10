// ---------------------------------------------------------------------------
// Fichero:     Sesion.java
// Descripción: Guarda en el teléfono la sesión (correo, token, rol y nombre)
//              iniciada, para que la sesión siga abierta al cerrar y volver
//              a abrir la app (H001, H002). Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.content.Context;
import android.content.SharedPreferences;

// Sesion class: remembers who is logged in (email, token, rol and name),
// using SharedPreferences, so the session stays open after closing the app.
public class Sesion {

    private static final String FICHERO = "sesion_aeris";
    private static final String CLAVE_CORREO = "correo";
    private static final String CLAVE_TOKEN = "token";
    private static final String CLAVE_ROL = "rol";
    private static final String CLAVE_NOMBRE = "nombre";
    private static final String CLAVE_ALERTAS = "alertas";
    private static final String CLAVE_NUMERO_SERIE = "numeroSerie";

    // -----------------------------------------------------------------------
    // contexto: Context, correo: Text, datos: DatosSesion --> iniciar() --x
    // What it does: saves the session the server has just opened.
    // -----------------------------------------------------------------------
    public static void iniciar(Context contexto, String correo, DatosSesion datos) {
        preferencias(contexto).edit()
                .putString(CLAVE_CORREO, correo)
                .putString(CLAVE_TOKEN, datos.token)
                .putString(CLAVE_ROL, datos.rol)
                .putString(CLAVE_NOMBRE, datos.nombre)
                .apply();
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> haySesion() --x
    // B <--
    // What it does: true if there is a saved session token.
    // -----------------------------------------------------------------------
    public static boolean haySesion(Context contexto) {
        return token(contexto) != null;
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> token() --x                 Text | null <--
    // contexto: Context --> rol() --x                   Text | null <--
    // contexto: Context --> nombre() --x                Text | null <--
    // contexto: Context --> correoActual() --x          Text | null <--
    // What it does: return the saved data, or null if nobody is logged in.
    //               The token goes in "Authorization: Bearer <token>".
    // -----------------------------------------------------------------------
    public static String token(Context contexto) {
        return preferencias(contexto).getString(CLAVE_TOKEN, null);
    }

    public static String rol(Context contexto) {
        return preferencias(contexto).getString(CLAVE_ROL, null);
    }

    public static String nombre(Context contexto) {
        return preferencias(contexto).getString(CLAVE_NOMBRE, null);
    }

    public static String correoActual(Context contexto) {
        return preferencias(contexto).getString(CLAVE_CORREO, null);
    }

    // -----------------------------------------------------------------------
    // contexto: Context, nombre: Text, correo: Text --> cambiarDatos() --x
    // What it does: updates the saved name and email after «Editar mis datos»
    //               (T010). The token does not change. If this phone has the
    //               fingerprint of this account, it follows the new email (T023).
    // -----------------------------------------------------------------------
    public static void cambiarDatos(Context contexto, String nombre, String correo) {
        CajaHuella.cambiarCuenta(contexto, correoActual(contexto), correo, nombre);
        preferencias(contexto).edit()
                .putString(CLAVE_NOMBRE, nombre)
                .putString(CLAVE_CORREO, correo)
                .apply();
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> alertas() --x
    // B <--
    // contexto: Context, activadas: B --> guardarAlertas() --x
    // What it does: remembers the last known value of «Notificaciones», so the
    //               Perfil screen shows the switch in its place at once,
    //               without moving it when the server answers (T010).
    // -----------------------------------------------------------------------
    public static boolean alertas(Context contexto) {
        return preferencias(contexto).getBoolean(CLAVE_ALERTAS, true);
    }

    public static void guardarAlertas(Context contexto, boolean activadas) {
        preferencias(contexto).edit().putBoolean(CLAVE_ALERTAS, activadas).apply();
    }

    // -----------------------------------------------------------------------
    // contexto: Context, numeroSerie: Text --> guardarNumeroSerie() --x
    // contexto: Context --> numeroSerie() --x
    // Text | null <--
    // What it does: remembers the serial number of the linked sensor ("" or
    //               null: none). ServicioMediciones only keeps the packets of
    //               that sensor (T023).
    // -----------------------------------------------------------------------
    public static void guardarNumeroSerie(Context contexto, String numeroSerie) {
        preferencias(contexto).edit().putString(CLAVE_NUMERO_SERIE, numeroSerie).apply();
    }

    public static String numeroSerie(Context contexto) {
        String serie = preferencias(contexto).getString(CLAVE_NUMERO_SERIE, null);
        return serie == null || serie.isEmpty() ? null : serie;
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> cerrar() --x
    // What it does: forgets the session (log out) and stops receiving the
    //               sensor's measurements. The server keeps nothing, so
    //               deleting the token is enough. The fingerprint of this
    //               phone (CajaHuella) is kept, to enter with it next time.
    // -----------------------------------------------------------------------
    public static void cerrar(Context contexto) {
        ServicioMediciones.parar(contexto);
        TrabajadorAlertas.cancelar(contexto);
        preferencias(contexto).edit().clear().apply();
    }

    private static SharedPreferences preferencias(Context contexto) {
        return contexto.getSharedPreferences(FICHERO, Context.MODE_PRIVATE);
    }
}
