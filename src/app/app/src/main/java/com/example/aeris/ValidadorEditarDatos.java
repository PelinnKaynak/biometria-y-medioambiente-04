// ---------------------------------------------------------------------------
// Fichero:     ValidadorEditarDatos.java
// Descripción: Comprueba los dos formularios de «Editar mis datos»: los datos
//              (nombre, apellidos y correo, con las mismas reglas que el
//              registro) y el cambio de contraseña. Diseño en doc/app_design.md.
//              Tarea T010. Sprint 3 (T002): normas nuevas de la contraseña.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/11/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.util.LinkedHashMap;
import java.util.Map;

// ValidadorEditarDatos class: checks the forms of «Editar mis datos» and
// returns one error message per wrong field.
public class ValidadorEditarDatos {

    public static final String CAMPO_ACTUAL = "contrasenaActual";
    public static final String CAMPO_NUEVA = "contrasenaNueva";
    public static final String CAMPO_REPETIDA = "repetida";

    // Contraseña válida de relleno para reutilizar ValidadorRegistro.validar()
    // (sin letras de ningún nombre, para que nunca dé error de datos personales)
    static final String RELLENO_CONTRASENA = "Xq#2026!z";

    // -----------------------------------------------------------------------
    // nombre: Text, apellidos: Text, correo: Text --> validarDatos() --x
    // Lista<( campo: Text, mensaje: Text )> <--
    // What it does: same rules and messages as the sign-up form for these
    //               three fields (keys of ValidadorRegistro).
    // -----------------------------------------------------------------------
    public static Map<String, String> validarDatos(String nombre, String apellidos, String correo) {
        // Se reutiliza el validador del registro con una contraseña válida de relleno
        Map<String, String> errores = ValidadorRegistro.validar(nombre, apellidos, correo,
                RELLENO_CONTRASENA, RELLENO_CONTRASENA);
        errores.remove(ValidadorRegistro.CAMPO_CONTRASENA);
        errores.remove(ValidadorRegistro.CAMPO_CONFIRMACION);
        return errores;
    }

    // -----------------------------------------------------------------------
    // actual: Text, nueva: Text, repetida: Text --> validarContrasena() --x
    // Lista<( campo: Text, mensaje: Text )> <--
    // What it does: the current password must be written; the new one must
    //               be safe, different from the current one and repeated the
    //               same. Whether the current one is right is checked by the server.
    // -----------------------------------------------------------------------
    public static Map<String, String> validarContrasena(String actual, String nueva, String repetida) {
        return validarContrasena(actual, nueva, repetida, null, null, null);
    }

    // -----------------------------------------------------------------------
    // actual: Text, nueva: Text, repetida: Text,
    // nombre: Text, apellidos: Text, correo: Text --> validarContrasena() --x
    // Lista<( campo: Text, mensaje: Text )> <--
    // What it does: the same, and the new one can't have the name, surnames
    //               or email of the user (T002). The data can be null.
    // -----------------------------------------------------------------------
    public static Map<String, String> validarContrasena(String actual, String nueva, String repetida,
                                                        String nombre, String apellidos, String correo) {
        Map<String, String> errores = new LinkedHashMap<>();

        if (ValidadorRegistro.estaVacio(actual)) {
            errores.put(CAMPO_ACTUAL, "Escribe tu contraseña actual.");
        }

        if (ValidadorRegistro.estaVacio(nueva)) {
            errores.put(CAMPO_NUEVA, "Escribe la contraseña nueva.");
        } else if (!NormasContrasena.esSegura(nueva, nombre, apellidos, correo)) {
            errores.put(CAMPO_NUEVA, NormasContrasena.MENSAJE);
        } else if (nueva.equals(actual)) {
            errores.put(CAMPO_NUEVA, "La contraseña nueva tiene que ser distinta de la actual.");
        }

        if (ValidadorRegistro.estaVacio(repetida)) {
            errores.put(CAMPO_REPETIDA, "Repite la contraseña nueva.");
        } else if (!repetida.equals(nueva)) {
            errores.put(CAMPO_REPETIDA, "Las contraseñas no coinciden.");
        }

        return errores;
    }
}
