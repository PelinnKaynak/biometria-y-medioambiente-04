// ---------------------------------------------------------------------------
// Fichero:     DialogoHuella.java
// Descripción: Muestra la ventana de Android para poner el dedo
//              (BiometricPrompt). Android comprueba la huella él mismo y, si
//              es correcta, deja usar el cifrador de CajaHuella. La app
//              nunca ve la huella. Tarea T023 · H002.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import androidx.annotation.NonNull;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import androidx.fragment.app.FragmentActivity;

import javax.crypto.Cipher;

// DialogoHuella class: asks for the finger with the system window.
public class DialogoHuella {

    // -----------------------------------------------------------------------
    // Callback de pedir() (se omite en la notación)
    // -----------------------------------------------------------------------
    public interface Resultado {
        // cifrador: Cipher --> correcta() -->     (huella correcta: el cifrador ya se puede usar)
        void correcta(Cipher cifrador);
        // cancelada() -->                         (el usuario ha pulsado «Usar contraseña» o atrás)
        void cancelada();
        // mensaje: Text --> error() -->           (demasiados intentos, sin lector…)
        void error(String mensaje);
    }

    // -----------------------------------------------------------------------
    // pantalla: FragmentActivity, titulo: Text, subtitulo: Text,
    // cifrador: Cipher --> pedir() -->
    // What it does: shows the system window with the title, the subtitle and
    //               the button «Usar contraseña». A wrong finger only shows a
    //               message in that window (Android lets the user try again).
    // -----------------------------------------------------------------------
    public static void pedir(FragmentActivity pantalla, String titulo, String subtitulo, Cipher cifrador,
                             final Resultado resultado) {
        BiometricPrompt ventana = new BiometricPrompt(pantalla, ContextCompat.getMainExecutor(pantalla),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult r) {
                        BiometricPrompt.CryptoObject objeto = r.getCryptoObject();
                        if (objeto != null && objeto.getCipher() != null) {
                            resultado.correcta(objeto.getCipher());
                        } else {
                            resultado.error(pantalla.getString(R.string.huella_error));
                        }
                    }

                    @Override
                    public void onAuthenticationError(int codigo, @NonNull CharSequence mensaje) {
                        if (codigo == BiometricPrompt.ERROR_NEGATIVE_BUTTON
                                || codigo == BiometricPrompt.ERROR_USER_CANCELED
                                || codigo == BiometricPrompt.ERROR_CANCELED) {
                            resultado.cancelada();
                        } else {
                            resultado.error(mensaje.toString());
                        }
                    }
                });
        BiometricPrompt.PromptInfo datos = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(titulo)
                .setSubtitle(subtitulo)
                .setNegativeButtonText(pantalla.getString(R.string.huella_usar_contrasena))
                .setAllowedAuthenticators(CajaHuella.AUTENTICADORES)
                .setConfirmationRequired(false)
                .build();
        ventana.authenticate(datos, new BiometricPrompt.CryptoObject(cifrador));
    }
}
