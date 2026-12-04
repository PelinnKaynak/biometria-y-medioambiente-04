// ---------------------------------------------------------------------------
// Fichero:     LogicaFakeHuella.java
// Descripción: Lógica fake del teléfono para «Entrar con huella». Envía al
//              servidor REST POST /activarHuella, POST /entrarConHuella y
//              POST /desactivarHuella y avisa a la pantalla con el
//              resultado. La huella no se envía nunca: solo la clave
//              aleatoria que CajaHuella abre con ella.
//              Diseño en doc/app_design.md. Tarea T023 · H002.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import org.json.JSONException;
import org.json.JSONObject;

// LogicaFakeHuella class: the phone's fake logic for the fingerprint log-in.
public class LogicaFakeHuella {

    static final int CODIGO_OK = 200;
    static final int CODIGO_CREADO = 201;
    static final int CODIGO_GUARDADO = 204;
    static final int CODIGO_NO_VALE = 401;
    static final int CODIGO_SIN_CONEXION = 0;

    static final String MENSAJE_HUELLA_NO_VALE =
            "La huella ya no sirve para entrar. Inicia sesión con tu contraseña.";

    // -----------------------------------------------------------------------
    // Callback de activar() (se omite en la notación)
    // -----------------------------------------------------------------------
    public interface RespuestaActivar {
        // idHuella: N --> huellaActivada() -->            (201)
        void huellaActivada(int idHuella);
        // sesionCaducada() -->                            (401)
        void sesionCaducada();
        // mensaje: Text --> error() -->
        void error(String mensaje);
    }

    // -----------------------------------------------------------------------
    // Callback de entrar() (se omite en la notación)
    // -----------------------------------------------------------------------
    public interface RespuestaEntrar {
        // datos: DatosSesion --> sesionIniciada() -->     (200)
        void sesionIniciada(DatosSesion datos);
        // mensaje: Text --> huellaNoValida() -->          (401: hay que entrar con la contraseña)
        void huellaNoValida(String mensaje);
        // mensaje: Text --> error() -->                   (sin conexión u otro código)
        void error(String mensaje);
    }

    // -----------------------------------------------------------------------
    // token: Text, clave: Text, dispositivo: Text --> activar() -->
    // (misma firma que activar() de la lógica del servidor, con el token en
    //  lugar de idUsuario)
    // What it does: sends POST /activarHuella {"clave", "dispositivo"} with
    //               the session token.
    // -----------------------------------------------------------------------
    public void activar(String token, String clave, String dispositivo, final RespuestaActivar respuesta) {
        String cuerpo;
        try {
            cuerpo = crearJSONActivar(clave, dispositivo);
        } catch (JSONException error) {
            respuesta.error("No se pudo preparar la petición.");
            return;
        }
        new PeticionarioREST().hacerPeticionREST("POST",
                LogicaFakeRegistro.URL_SERVIDOR + "/activarHuella", cuerpo, token,
                (codigo, cuerpoRespuesta) -> notificarActivar(codigo, cuerpoRespuesta, respuesta));
    }

    // -----------------------------------------------------------------------
    // clave: Text --> entrar() -->
    // What it does: sends POST /entrarConHuella {"clave"} (no session yet).
    // -----------------------------------------------------------------------
    public void entrar(String clave, final RespuestaEntrar respuesta) {
        String cuerpo;
        try {
            cuerpo = new JSONObject().put("clave", clave).toString();
        } catch (JSONException error) {
            respuesta.error("No se pudo preparar la petición.");
            return;
        }
        new PeticionarioREST().hacerPeticionREST("POST",
                LogicaFakeRegistro.URL_SERVIDOR + "/entrarConHuella", cuerpo,
                (codigo, cuerpoRespuesta) -> notificarEntrar(codigo, cuerpoRespuesta, respuesta));
    }

    // -----------------------------------------------------------------------
    // token: Text, idHuella: N --> desactivar() -->
    // What it does: sends POST /desactivarHuella {"idHuella"}. It goes by
    //               idHuella, so turning it off does not ask for the finger.
    // -----------------------------------------------------------------------
    public void desactivar(String token, int idHuella, final LogicaFakePerfil.RespuestaCambio respuesta) {
        String cuerpo;
        try {
            cuerpo = new JSONObject().put("idHuella", idHuella).toString();
        } catch (JSONException error) {
            respuesta.error("No se pudo preparar la petición.");
            return;
        }
        new PeticionarioREST().hacerPeticionREST("POST",
                LogicaFakeRegistro.URL_SERVIDOR + "/desactivarHuella", cuerpo, token,
                (codigo, cuerpoRespuesta) -> LogicaFakePerfil.notificarCambio(codigo, respuesta));
    }

    // -----------------------------------------------------------------------
    // clave: Text, dispositivo: Text --> crearJSONActivar() --x
    // Text <--
    // What it does: builds {"clave", "dispositivo"}; the name of the phone is
    //               cut to 100 characters (the server's maximum).
    // -----------------------------------------------------------------------
    static String crearJSONActivar(String clave, String dispositivo) throws JSONException {
        String nombre = dispositivo == null || dispositivo.trim().isEmpty() ? "Android" : dispositivo.trim();
        if (nombre.length() > 100) {
            nombre = nombre.substring(0, 100);
        }
        return new JSONObject().put("clave", clave).put("dispositivo", nombre).toString();
    }

    // -----------------------------------------------------------------------
    // codigo: Z, cuerpo: Text --> notificarActivar() --x
    // What it does: 201 with idHuella -> huellaActivada(); 401 ->
    //               sesionCaducada(); anything else -> error().
    // -----------------------------------------------------------------------
    static void notificarActivar(int codigo, String cuerpo, RespuestaActivar respuesta) {
        if (codigo == CODIGO_CREADO) {
            int idHuella = leerIdHuella(cuerpo);
            if (idHuella > 0) {
                respuesta.huellaActivada(idHuella);
            } else {
                respuesta.error("Respuesta del servidor no válida.");
            }
        } else if (codigo == CODIGO_NO_VALE) {
            respuesta.sesionCaducada();
        } else if (codigo == CODIGO_SIN_CONEXION) {
            respuesta.error(LogicaFakeSesion.MENSAJE_SIN_CONEXION);
        } else {
            respuesta.error("No se ha podido activar la huella (error " + codigo + ").");
        }
    }

    // -----------------------------------------------------------------------
    // codigo: Z, cuerpo: Text --> notificarEntrar() --x
    // What it does: 200 with a token -> sesionIniciada(); 401 ->
    //               huellaNoValida() with the server's text; anything else
    //               -> error().
    // -----------------------------------------------------------------------
    static void notificarEntrar(int codigo, String cuerpo, RespuestaEntrar respuesta) {
        if (codigo == CODIGO_OK) {
            DatosSesion datos = DatosSesion.desdeJSON(cuerpo);
            if (datos != null) {
                respuesta.sesionIniciada(datos);
            } else {
                respuesta.error("Respuesta del servidor no válida.");
            }
        } else if (codigo == CODIGO_NO_VALE) {
            String mensaje = LectorJSON.textoDelCuerpo(cuerpo, "error");
            respuesta.huellaNoValida(mensaje.isEmpty() ? MENSAJE_HUELLA_NO_VALE : mensaje);
        } else if (codigo == CODIGO_SIN_CONEXION) {
            respuesta.error(LogicaFakeSesion.MENSAJE_SIN_CONEXION);
        } else {
            respuesta.error("No se ha podido entrar con la huella (error " + codigo + ").");
        }
    }

    // -----------------------------------------------------------------------
    // cuerpo: Text --> leerIdHuella() --x
    // N <--
    // What it does: idHuella of {"idHuella": 7, …}, or 0 if it is not there.
    // -----------------------------------------------------------------------
    static int leerIdHuella(String cuerpo) {
        try {
            return new JSONObject(cuerpo).optInt("idHuella", 0);
        } catch (JSONException | NullPointerException error) {
            return 0;
        }
    }
}
