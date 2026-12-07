// ---------------------------------------------------------------------------
// Fichero:     ActivadorHuella.java
// Descripción: Pasos para activar «Entrar con huella» con la sesión abierta.
//              Lo usan el login (después de entrar con la contraseña) y el
//              interruptor de Perfil:
//                1. Crea una clave del Keystore que solo se abre con huella.
//                2. Pide el dedo (DialogoHuella).
//                3. Genera la clave aleatoria (ClaveHuella) y la cifra.
//                4. POST /activarHuella: el servidor la une al usuario.
//                5. Guarda la clave cifrada y el idHuella (CajaHuella).
//              Diseño en doc/app_design.md. Tarea T023 · H002.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import androidx.fragment.app.FragmentActivity;

import javax.crypto.Cipher;

// ActivadorHuella class: turns on the fingerprint log-in for the open session.
public class ActivadorHuella {

    // -----------------------------------------------------------------------
    // Callback de activar() (se omite en la notación)
    // -----------------------------------------------------------------------
    public interface Fin {
        // huellaActivada() -->
        void huellaActivada();
        // mensaje: Text | null --> noActivada() -->   (null: el usuario lo ha cancelado)
        void noActivada(String mensaje);
        // sesionCaducada() -->                        (401: el token ya no vale)
        void sesionCaducada();
    }

    // -----------------------------------------------------------------------
    // pantalla: FragmentActivity, token: Text, correo: Text, nombre: Text
    //     --> activar() -->
    // What it does: the 5 steps above. If anything fails after making the
    //               Keystore key, the fingerprint of this phone is deleted,
    //               so there is never a half-saved key.
    // -----------------------------------------------------------------------
    public static void activar(final FragmentActivity pantalla, final String token, final String correo,
                               final String nombre, final Fin fin) {
        final int idAnterior = CajaHuella.activadaPara(pantalla, correo) ? CajaHuella.idHuella(pantalla) : 0;
        Cipher cifrador;
        try {
            cifrador = CajaHuella.cifradorParaGuardar();
        } catch (Exception error) {
            CajaHuella.borrar(pantalla);
            fin.noActivada(pantalla.getString(R.string.huella_no_se_puede_preparar));
            return;
        }
        DialogoHuella.pedir(pantalla, pantalla.getString(R.string.huella_activar_titulo),
                pantalla.getString(R.string.huella_activar_subtitulo), cifrador, new DialogoHuella.Resultado() {
                    @Override
                    public void correcta(Cipher abierto) {
                        final String clave = ClaveHuella.generar();
                        final String[] cifrado;
                        try {
                            cifrado = CajaHuella.cifrar(abierto, clave);
                        } catch (Exception error) {
                            CajaHuella.borrar(pantalla);
                            fin.noActivada(pantalla.getString(R.string.huella_error));
                            return;
                        }
                        enviar(pantalla, token, clave, cifrado, correo, nombre, idAnterior, fin);
                    }

                    @Override
                    public void cancelada() {
                        CajaHuella.borrar(pantalla);
                        fin.noActivada(null);
                    }

                    @Override
                    public void error(String mensaje) {
                        CajaHuella.borrar(pantalla);
                        fin.noActivada(mensaje);
                    }
                });
    }

    // -----------------------------------------------------------------------
    // Pasos 4 y 5: POST /activarHuella y guardar. Si ya había una huella de
    // la misma cuenta en este móvil, se quita la anterior del servidor.
    // -----------------------------------------------------------------------
    private static void enviar(final FragmentActivity pantalla, final String token, String clave,
                               final String[] cifrado, final String correo, final String nombre,
                               final int idAnterior, final Fin fin) {
        final LogicaFakeHuella logica = new LogicaFakeHuella();
        logica.activar(token, clave, CajaHuella.dispositivo(), new LogicaFakeHuella.RespuestaActivar() {
            @Override
            public void huellaActivada(int idHuella) {
                CajaHuella.guardar(pantalla, cifrado, correo, nombre, idHuella);
                if (idAnterior > 0 && idAnterior != idHuella) {
                    logica.desactivar(token, idAnterior, SIN_RESPUESTA);
                }
                fin.huellaActivada();
            }

            @Override
            public void sesionCaducada() {
                CajaHuella.borrar(pantalla);
                fin.sesionCaducada();
            }

            @Override
            public void error(String mensaje) {
                CajaHuella.borrar(pantalla);
                fin.noActivada(mensaje);
            }
        });
    }

    // Para quitar una huella vieja sin esperar la respuesta (si falla, caduca sola en 30 días)
    static final LogicaFakePerfil.RespuestaCambio SIN_RESPUESTA = new LogicaFakePerfil.RespuestaCambio() {
        @Override public void cambioGuardado() { }
        @Override public void sesionCaducada() { }
        @Override public void error(String mensaje) { }
    };
}
