// ---------------------------------------------------------------------------
// Fichero:     ValidadorRegistro.java
// Descripción: Comprueba los datos del formulario de registro antes de
//              enviarlos al servidor (campos vacíos, nombre y apellidos
//              solo con letras, formato del correo, contraseña segura y
//              confirmación). No usa clases de Android,
//              así se puede probar con JUnit sin teléfono.
//              Diseño en doc/app_design.md. Tarea T002 · historia H001.
//              Sprint 3 (T002): normas nuevas de la contraseña (NormasContrasena).
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.util.LinkedHashMap;
import java.util.Map;
import java.util.regex.Pattern;

// ValidadorRegistro class: checks the registration form and returns one error
// message per wrong field (an empty map means that everything is correct).
public class ValidadorRegistro {

    // Nombres de los campos del formulario (claves del mapa de errores)
    public static final String CAMPO_NOMBRE = "nombre";
    public static final String CAMPO_APELLIDOS = "apellidos";
    public static final String CAMPO_CORREO = "correo";
    public static final String CAMPO_CONTRASENA = "contrasena";
    public static final String CAMPO_CONFIRMACION = "confirmacion";
    public static final String CAMPO_PRIVACIDAD = "privacidad";
    public static final String CAMPO_EDAD = "edad";

    public static final int LONGITUD_MINIMA_CONTRASENA = NormasContrasena.LONGITUD_MINIMA;

    public static final int LONGITUD_MAXIMA_NOMBRE = 50;
    public static final int LONGITUD_MAXIMA_APELLIDOS = 100;

    // Letras (también con tilde, ñ, ç…) separadas por un espacio, guion o apóstrofo:
    // "María José", "García-López", "O'Connor". Sin números ni otros símbolos.
    private static final Pattern FORMATO_NOMBRE =
            Pattern.compile("^\\p{L}+([ '’-]\\p{L}+)*$");
    private static final Pattern FORMATO_CORREO =
            Pattern.compile("^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$");

    // -----------------------------------------------------------------------
    // nombre: Text, apellidos: Text, correo: Text,
    // contrasena: Text, confirmacion: Text, privacidadAceptada: B, mayorDe14: B --> validar() --x
    // Lista<( campo: Text, mensaje: Text )> <--
    //
    // What it does: checks every field and returns the errors, in the order of
    //               the form. An empty result means the data can be sent.
    // -----------------------------------------------------------------------
    public static Map<String, String> validar(String nombre, String apellidos, String correo,
                                              String contrasena, String confirmacion,
                                              boolean privacidadAceptada, boolean mayorDe14) {
        Map<String, String> errores = new LinkedHashMap<>();

        if (estaVacio(nombre)) {
            errores.put(CAMPO_NOMBRE, "Escribe tu nombre.");
        } else if (!esNombreValido(nombre, LONGITUD_MAXIMA_NOMBRE)) {
            errores.put(CAMPO_NOMBRE, "El nombre solo puede tener letras, espacios, guiones o apóstrofos.");
        }
        if (estaVacio(apellidos)) {
            errores.put(CAMPO_APELLIDOS, "Escribe tus apellidos.");
        } else if (!esNombreValido(apellidos, LONGITUD_MAXIMA_APELLIDOS)) {
            errores.put(CAMPO_APELLIDOS, "Los apellidos solo pueden tener letras, espacios, guiones o apóstrofos.");
        }

        if (estaVacio(correo)) {
            errores.put(CAMPO_CORREO, "Escribe tu correo electrónico.");
        } else if (!esCorreoValido(correo)) {
            errores.put(CAMPO_CORREO, "El correo no tiene un formato válido.");
        }

        if (estaVacio(contrasena)) {
            errores.put(CAMPO_CONTRASENA, "Escribe una contraseña.");
        } else if (!NormasContrasena.esSegura(contrasena, nombre, apellidos, correo)) {
            errores.put(CAMPO_CONTRASENA, NormasContrasena.MENSAJE);
        }

        if (estaVacio(confirmacion)) {
            errores.put(CAMPO_CONFIRMACION, "Repite la contraseña.");
        } else if (!confirmacion.equals(contrasena)) {
            errores.put(CAMPO_CONFIRMACION, "Las contraseñas no coinciden.");
        }

        if (!privacidadAceptada) {
            errores.put(CAMPO_PRIVACIDAD, "Debes aceptar la política de privacidad.");
        }
        if (!mayorDe14) {
            errores.put(CAMPO_EDAD, "Confirma que tienes 14 años o más.");
        }

        return errores;
    }

    public static Map<String, String> validar(String nombre, String apellidos, String correo,
                                              String contrasena, String confirmacion) {
        return validar(nombre, apellidos, correo, contrasena, confirmacion, true, true);
    }

    public static Map<String, String> validar(String nombre, String apellidos, String correo,
                                              String contrasena, String confirmacion,
                                              boolean privacidadAceptada) {
        return validar(nombre, apellidos, correo, contrasena, confirmacion, privacidadAceptada, true);
    }

    // -----------------------------------------------------------------------
    // texto: Text --> estaVacio() --x
    // B <--
    // What it does: true if the text is null or only has spaces.
    // -----------------------------------------------------------------------
    static boolean estaVacio(String texto) {
        return texto == null || texto.trim().isEmpty();
    }

    // -----------------------------------------------------------------------
    // texto: Text, longitudMaxima: N --> esNombreValido() --x
    // B <--
    // What it does: true if it only has letters (accents included) separated by
    //               one space, hyphen or apostrophe, and is not too long.
    //               Numbers and symbols such as _ @ . are not allowed.
    // -----------------------------------------------------------------------
    static boolean esNombreValido(String texto, int longitudMaxima) {
        if (texto == null) {
            return false;
        }
        String limpio = texto.trim();
        return limpio.length() <= longitudMaxima && FORMATO_NOMBRE.matcher(limpio).matches();
    }

    // -----------------------------------------------------------------------
    // correo: Text --> esCorreoValido() --x
    // B <--
    // What it does: true if the email looks like nombre@dominio.ext.
    // -----------------------------------------------------------------------
    static boolean esCorreoValido(String correo) {
        return correo != null && FORMATO_CORREO.matcher(correo.trim()).matches();
    }

    // -----------------------------------------------------------------------
    // contrasena: Text --> esContrasenaSegura() --x
    // B <--
    // What it does: true if the password follows the rules of the server
    //               (NormasContrasena), without checking the personal data.
    // -----------------------------------------------------------------------
    static boolean esContrasenaSegura(String contrasena) {
        return NormasContrasena.esSegura(contrasena, null, null, null);
    }
}
