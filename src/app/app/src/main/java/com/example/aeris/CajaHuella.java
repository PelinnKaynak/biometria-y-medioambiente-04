// ---------------------------------------------------------------------------
// Fichero:     CajaHuella.java
// Descripción: «Caja fuerte» de la huella en el móvil (T023 · H002). La
//              clave aleatoria (ClaveHuella) se guarda cifrada con una
//              clave AES del Android Keystore que solo se puede usar
//              después de poner una huella válida (BiometricPrompt). Si se
//              añade una huella nueva al móvil, Android anula esa clave y
//              hay que volver a entrar con la contraseña.
//              También recuerda de quién es (correo y nombre) y el idHuella
//              que dio el servidor, para poder quitarla sin la huella.
//              Se guarda aparte de Sesion: cerrar sesión no la borra, así
//              la próxima vez se puede entrar con la huella.
//              Añadir una huella al móvil lo hace siempre Android (ninguna
//              app puede guardar huellas): intentAnadirHuella() abre su
//              pantalla de registro.
//              Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.provider.Settings;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyPermanentlyInvalidatedException;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import androidx.biometric.BiometricManager;

import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

// CajaHuella class: keeps the fingerprint key of this phone, ciphered with a
// Keystore key that only works after a valid fingerprint.
public class CajaHuella {

    private static final String FICHERO = "huella_aeris";
    private static final String CLAVE_CIFRADA = "claveCifrada";
    private static final String CLAVE_IV = "iv";
    private static final String CLAVE_CORREO = "correo";
    private static final String CLAVE_NOMBRE = "nombre";
    private static final String CLAVE_ID_HUELLA = "idHuella";
    private static final String CLAVE_PREGUNTADOS = "preguntados";   // correos a los que ya se ofreció

    private static final String ALMACEN = "AndroidKeyStore";
    private static final String ALIAS = "aeris_huella";
    private static final String TRANSFORMACION = "AES/GCM/NoPadding";
    private static final int BITS_ETIQUETA_GCM = 128;

    static final int AUTENTICADORES = BiometricManager.Authenticators.BIOMETRIC_STRONG;

    // Cómo está el lector de huellas del móvil
    public enum Lector {
        LISTO,          // tiene lector y al menos un dedo guardado
        SIN_HUELLAS,    // tiene lector pero ningún dedo: se puede añadir uno
        NO_HAY          // no tiene lector (o no es de clase fuerte)
    }

    // La clave de Android ya no vale (se añadió o quitó una huella del móvil)
    public static class HuellaAnulada extends Exception {
        HuellaAnulada(Throwable causa) {
            super(causa);
        }
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> hayLector() --x
    // B <--
    // What it does: true if the phone has a fingerprint reader of the strong
    //               class with at least one finger saved. Without it, the
    //               option is not shown.
    // -----------------------------------------------------------------------
    public static boolean hayLector(Context contexto) {
        return lector(contexto) == Lector.LISTO;
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> lector() --x
    // Lector <--
    // What it does: LISTO, SIN_HUELLAS (reader without fingers: Perfil
    //               offers to add one) or NO_HAY.
    // -----------------------------------------------------------------------
    public static Lector lector(Context contexto) {
        int estado = BiometricManager.from(contexto).canAuthenticate(AUTENTICADORES);
        if (estado == BiometricManager.BIOMETRIC_SUCCESS) {
            return Lector.LISTO;
        }
        return estado == BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED ? Lector.SIN_HUELLAS : Lector.NO_HAY;
    }

    // -----------------------------------------------------------------------
    // intentAnadirHuella() --x
    // Intent <--
    // What it does: Android's own screen to add a fingerprint to the phone
    //               («pon el dedo, levántalo, muévelo un poco…»). From
    //               Android 11, the biometric enrolment; on Android 10, the
    //               fingerprint enrolment.
    // -----------------------------------------------------------------------
    @SuppressWarnings("deprecation")
    public static Intent intentAnadirHuella() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            return new Intent(Settings.ACTION_BIOMETRIC_ENROLL)
                    .putExtra(Settings.EXTRA_BIOMETRIC_AUTHENTICATORS_ALLOWED, AUTENTICADORES);
        }
        return new Intent(Settings.ACTION_FINGERPRINT_ENROLL);
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> sigueValida() --x
    // B <--
    // What it does: whether the saved key can still be used. Adding a
    //               fingerprint to the phone makes Android cancel it; then
    //               the local data is deleted (cifradorParaAbrir) and false.
    // -----------------------------------------------------------------------
    public static boolean sigueValida(Context contexto) {
        try {
            cifradorParaAbrir(contexto);
            return true;
        } catch (Exception anulada) {
            return false;
        }
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> activada() --x
    // B <--
    // What it does: true if this phone has a saved fingerprint key.
    // -----------------------------------------------------------------------
    public static boolean activada(Context contexto) {
        return preferencias(contexto).getString(CLAVE_CIFRADA, null) != null;
    }

    // -----------------------------------------------------------------------
    // contexto: Context, correo: Text --> activadaPara() --x
    // B <--
    // What it does: true if it is activated for that account.
    // -----------------------------------------------------------------------
    public static boolean activadaPara(Context contexto, String correo) {
        return activada(contexto) && correo != null && correo.equals(correo(contexto));
    }

    public static String correo(Context contexto) {
        return preferencias(contexto).getString(CLAVE_CORREO, null);
    }

    public static String nombre(Context contexto) {
        return preferencias(contexto).getString(CLAVE_NOMBRE, null);
    }

    public static int idHuella(Context contexto) {
        return preferencias(contexto).getInt(CLAVE_ID_HUELLA, 0);
    }

    // -----------------------------------------------------------------------
    // cifradorParaGuardar() --x
    // Cipher <--
    // What it does: makes a new Keystore key (the old one is replaced) and a
    //               cipher to encrypt with it. The cipher only works after
    //               BiometricPrompt says the finger is right.
    // -----------------------------------------------------------------------
    public static Cipher cifradorParaGuardar() throws Exception {
        KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(ALIAS,
                KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .setUserAuthenticationRequired(true)
                .setInvalidatedByBiometricEnrollment(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            // Una huella para cada uso de la clave
            spec.setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG);
        }
        KeyGenerator generador = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ALMACEN);
        generador.init(spec.build());
        SecretKey clave = generador.generateKey();
        Cipher cifrador = Cipher.getInstance(TRANSFORMACION);
        cifrador.init(Cipher.ENCRYPT_MODE, clave);
        return cifrador;
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> cifradorParaAbrir() --x
    // Cipher <--
    // What it does: the cipher to decrypt the saved key (after the finger).
    //               Throws HuellaAnulada if Android cancelled the key because
    //               the phone's fingerprints changed; then the local data is
    //               deleted.
    // -----------------------------------------------------------------------
    public static Cipher cifradorParaAbrir(Context contexto) throws Exception {
        String iv = preferencias(contexto).getString(CLAVE_IV, null);
        KeyStore almacen = KeyStore.getInstance(ALMACEN);
        almacen.load(null);
        SecretKey clave = (SecretKey) almacen.getKey(ALIAS, null);
        if (clave == null || iv == null) {
            // Por ejemplo, datos restaurados de una copia de otro móvil
            borrar(contexto);
            throw new HuellaAnulada(null);
        }
        Cipher cifrador = Cipher.getInstance(TRANSFORMACION);
        try {
            cifrador.init(Cipher.DECRYPT_MODE, clave,
                    new GCMParameterSpec(BITS_ETIQUETA_GCM, Base64.decode(iv, Base64.NO_WRAP)));
        } catch (KeyPermanentlyInvalidatedException anulada) {
            borrar(contexto);
            throw new HuellaAnulada(anulada);
        }
        return cifrador;
    }

    // -----------------------------------------------------------------------
    // cifrador: Cipher, clave: Text --> cifrar() --x
    // ( cifrada: Text, iv: Text ) <--
    // What it does: encrypts the key with the cipher that the fingerprint has
    //               just opened. It is done at once (the opened cipher is for
    //               one use); it is saved with guardar() when the server
    //               confirms.
    // -----------------------------------------------------------------------
    public static String[] cifrar(Cipher cifrador, String clave) throws Exception {
        byte[] cifrada = cifrador.doFinal(ClaveHuella.aBytes(clave));
        return new String[] {
                Base64.encodeToString(cifrada, Base64.NO_WRAP),
                Base64.encodeToString(cifrador.getIV(), Base64.NO_WRAP)
        };
    }

    // -----------------------------------------------------------------------
    // contexto: Context, cifrado: ( cifrada: Text, iv: Text ), correo: Text,
    // nombre: Text, idHuella: N --> guardar() --x
    // What it does: saves the ciphered key with the account data.
    // -----------------------------------------------------------------------
    public static void guardar(Context contexto, String[] cifrado, String correo, String nombre, int idHuella) {
        preferencias(contexto).edit()
                .putString(CLAVE_CIFRADA, cifrado[0])
                .putString(CLAVE_IV, cifrado[1])
                .putString(CLAVE_CORREO, correo)
                .putString(CLAVE_NOMBRE, nombre)
                .putInt(CLAVE_ID_HUELLA, idHuella)
                .apply();
    }

    // -----------------------------------------------------------------------
    // contexto: Context, cifrador: Cipher --> abrir() --x
    // Text <--
    // What it does: decrypts the saved key with the cipher that the
    //               fingerprint has just opened.
    // -----------------------------------------------------------------------
    public static String abrir(Context contexto, Cipher cifrador) throws Exception {
        String cifrada = preferencias(contexto).getString(CLAVE_CIFRADA, null);
        if (cifrada == null) {
            throw new HuellaAnulada(null);
        }
        return ClaveHuella.deBytes(cifrador.doFinal(Base64.decode(cifrada, Base64.NO_WRAP)));
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> borrar() --x
    // What it does: forgets the fingerprint of this phone: the ciphered key,
    //               the account and the Keystore key.
    // -----------------------------------------------------------------------
    public static void borrar(Context contexto) {
        preferencias(contexto).edit()
                .remove(CLAVE_CIFRADA).remove(CLAVE_IV).remove(CLAVE_CORREO)
                .remove(CLAVE_NOMBRE).remove(CLAVE_ID_HUELLA)
                .apply();
        try {
            KeyStore almacen = KeyStore.getInstance(ALMACEN);
            almacen.load(null);
            almacen.deleteEntry(ALIAS);
        } catch (Exception sinClave) {
            // No había clave: nada que borrar
        }
    }

    // -----------------------------------------------------------------------
    // contexto: Context, correoAnterior: Text, correoNuevo: Text, nombre: Text
    //     --> cambiarCuenta() --x
    // What it does: if the fingerprint is of the account whose email has just
    //               changed («Editar mis datos»), it keeps it with the new
    //               email and name. Otherwise nothing.
    // -----------------------------------------------------------------------
    public static void cambiarCuenta(Context contexto, String correoAnterior, String correoNuevo, String nombre) {
        if (correoAnterior != null && activadaPara(contexto, correoAnterior)) {
            preferencias(contexto).edit()
                    .putString(CLAVE_CORREO, correoNuevo)
                    .putString(CLAVE_NOMBRE, nombre)
                    .apply();
        }
    }

    // -----------------------------------------------------------------------
    // contexto: Context, correo: Text --> yaPreguntado() --x
    // B <--
    // contexto: Context, correo: Text --> marcarPreguntado() --x
    // What it does: remembers to which accounts «¿Entrar con huella la
    //               próxima vez?» was already offered, so it is asked only
    //               once (it can be turned on later in Perfil).
    // -----------------------------------------------------------------------
    public static boolean yaPreguntado(Context contexto, String correo) {
        return preferencias(contexto).getStringSet(CLAVE_PREGUNTADOS, new java.util.HashSet<>()).contains(correo);
    }

    public static void marcarPreguntado(Context contexto, String correo) {
        java.util.Set<String> correos = new java.util.HashSet<>(
                preferencias(contexto).getStringSet(CLAVE_PREGUNTADOS, new java.util.HashSet<>()));
        correos.add(correo);
        preferencias(contexto).edit().putStringSet(CLAVE_PREGUNTADOS, correos).apply();
    }

    // -----------------------------------------------------------------------
    // dispositivo() --x
    // Text <--
    // What it does: the phone's name for the server («Google Pixel 7»).
    // -----------------------------------------------------------------------
    public static String dispositivo() {
        String marca = Build.MANUFACTURER == null ? "" : Build.MANUFACTURER;
        String modelo = Build.MODEL == null ? "" : Build.MODEL;
        if (!marca.isEmpty()) {
            marca = Character.toUpperCase(marca.charAt(0)) + marca.substring(1);
        }
        return modelo.toLowerCase().startsWith(marca.toLowerCase()) ? modelo : (marca + " " + modelo).trim();
    }

    private static SharedPreferences preferencias(Context contexto) {
        return contexto.getSharedPreferences(FICHERO, Context.MODE_PRIVATE);
    }
}
