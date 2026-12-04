// ---------------------------------------------------------------------------
// Fichero:     ClaveHuella.java
// Descripción: La clave aleatoria de «Entrar con huella» (la «TextoHuella»
//              del esquema del profesor). Se genera una vez al activar la
//              huella, se guarda cifrada en el móvil (CajaHuella) y el
//              servidor guarda solo su SHA-256. La huella nunca sale del
//              móvil. Sin Android: se prueba con JUnit.
//              Diseño en doc/app_design.md. Tarea T023 · H002.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.Base64;
import java.util.regex.Pattern;

// ClaveHuella class: makes and checks the random key of the fingerprint log-in.
public class ClaveHuella {

    static final int BYTES_CLAVE = 32;                       // 256 bits
    // El mismo formato que acepta el servidor (Huellas.js)
    private static final Pattern FORMATO = Pattern.compile("^[A-Za-z0-9_-]{43,128}$");
    private static final SecureRandom AZAR = new SecureRandom();

    // -----------------------------------------------------------------------
    // generar() --x
    // Text <--
    // What it does: 32 random bytes in base64url without "=" (43 characters).
    // -----------------------------------------------------------------------
    public static String generar() {
        byte[] bytes = new byte[BYTES_CLAVE];
        AZAR.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    // -----------------------------------------------------------------------
    // clave: Text --> esValida() --x
    // B <--
    // -----------------------------------------------------------------------
    public static boolean esValida(String clave) {
        return clave != null && FORMATO.matcher(clave).matches();
    }

    // -----------------------------------------------------------------------
    // clave: Text --> aBytes() --x            bytes: Lista<byte> --> deBytes() --x
    // Lista<byte> <--                         Text <--
    // What it does: the key as bytes to cipher it, and back.
    // -----------------------------------------------------------------------
    static byte[] aBytes(String clave) {
        return clave.getBytes(StandardCharsets.UTF_8);
    }

    static String deBytes(byte[] bytes) {
        return new String(bytes, StandardCharsets.UTF_8);
    }
}
