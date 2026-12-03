// ---------------------------------------------------------------------------
// Fichero:     NormasContrasena.java
// Descripción: Las normas de la contraseña, iguales que las del servidor
//              (ValidadorUsuario.js) y la web (validacion.js): al menos 8
//              caracteres, una mayúscula, una minúscula, un número y un
//              símbolo, y sin el nombre, los apellidos ni el correo del
//              usuario. Así la app avisa antes de enviar, con el mismo texto
//              que el servidor. No usa clases de Android (se prueba con
//              JUnit). Tarea T002 (Sprint 3).
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

// NormasContrasena class: checks a new password with the same rules as the server.
public final class NormasContrasena {

    private NormasContrasena() {
    }

    public static final int LONGITUD_MINIMA = 8;
    // Las partes del nombre o del correo de menos de 3 letras no cuentan ("Li", "de")
    static final int LONGITUD_MINIMA_PARTE = 3;

    // Mismo texto que MENSAJE_CONTRASENA del servidor
    public static final String MENSAJE = "La contraseña debe tener al menos 8 caracteres, "
            + "con una mayúscula, una minúscula, un número y un símbolo, "
            + "y no puede contener tu nombre ni tu correo.";

    private static final Pattern MAYUSCULA = Pattern.compile("\\p{Lu}");
    private static final Pattern MINUSCULA = Pattern.compile("\\p{Ll}");
    private static final Pattern NUMERO = Pattern.compile("[0-9]");
    private static final Pattern SIMBOLO = Pattern.compile("[^\\p{L}0-9\\s]");
    private static final Pattern SEPARADORES = Pattern.compile("[\\s'’-]+");
    private static final Pattern TILDES = Pattern.compile("\\p{M}+");

    // -----------------------------------------------------------------------
    // contrasena: Text, nombre: Text, apellidos: Text, correo: Text --> esSegura() --x
    // B <--
    // What it does: true if the password follows every rule. The personal
    //               data can be null (then it is not checked).
    // -----------------------------------------------------------------------
    public static boolean esSegura(String contrasena, String nombre, String apellidos, String correo) {
        return contrasena != null
                && contrasena.length() >= LONGITUD_MINIMA
                && MAYUSCULA.matcher(contrasena).find()
                && MINUSCULA.matcher(contrasena).find()
                && NUMERO.matcher(contrasena).find()
                && SIMBOLO.matcher(contrasena).find()
                && !contieneDatosPersonales(contrasena, nombre, apellidos, correo);
    }

    // -----------------------------------------------------------------------
    // contrasena: Text, nombre: Text, apellidos: Text, correo: Text --> contieneDatosPersonales() --x
    // B <--
    // What it does: true if the password has a word of the name or surnames,
    //               or the part of the email before the @ (3 letters or more),
    //               without caring about accents or upper/lower case.
    // -----------------------------------------------------------------------
    static boolean contieneDatosPersonales(String contrasena, String nombre, String apellidos, String correo) {
        String texto = sinTildes(contrasena);
        List<String> partes = new ArrayList<>();
        for (String valor : new String[] {nombre, apellidos}) {
            if (valor != null) {
                for (String parte : SEPARADORES.split(valor)) {
                    partes.add(parte);
                }
            }
        }
        if (correo != null && correo.contains("@")) {
            partes.add(correo.trim().split("@", -1)[0]);
        }
        for (String parte : partes) {
            String limpia = sinTildes(parte);
            if (limpia.length() >= LONGITUD_MINIMA_PARTE && texto.contains(limpia)) {
                return true;
            }
        }
        return false;
    }

    // Textos de la lista que se ve mientras se escribe, en el orden de estado()
    public static final String[] TEXTOS_NORMAS = {
            "8 caracteres", "Mayúscula", "Minúscula", "Número", "Símbolo", "Sin tu nombre ni correo"
    };

    // -----------------------------------------------------------------------
    // contrasena: Text, nombre: Text, apellidos: Text, correo: Text --> estado() --x
    // [ B ] <--
    // What it does: whether each rule is already met, in the order of
    //               TEXTOS_NORMAS: length, upper case, lower case, number,
    //               symbol and «without your name or email» (this last one
    //               only counts when something is written).
    // -----------------------------------------------------------------------
    public static boolean[] estado(String contrasena, String nombre, String apellidos, String correo) {
        String texto = contrasena == null ? "" : contrasena;
        return new boolean[] {
                texto.length() >= LONGITUD_MINIMA,
                MAYUSCULA.matcher(texto).find(),
                MINUSCULA.matcher(texto).find(),
                NUMERO.matcher(texto).find(),
                SIMBOLO.matcher(texto).find(),
                !texto.isEmpty() && !contieneDatosPersonales(texto, nombre, apellidos, correo)
        };
    }

    static String sinTildes(String texto) {
        String descompuesto = Normalizer.normalize(texto == null ? "" : texto, Normalizer.Form.NFD);
        return TILDES.matcher(descompuesto).replaceAll("").toLowerCase(Locale.ROOT);
    }
}
