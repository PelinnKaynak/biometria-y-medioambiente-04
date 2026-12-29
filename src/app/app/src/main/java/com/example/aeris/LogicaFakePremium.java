// ---------------------------------------------------------------------------
// Fichero:     LogicaFakePremium.java
// Descripción: Lógica fake del teléfono para la pantalla AERIS Premium (T003
//              del Sprint 4). Pide el plan del usuario (GET /premium) y
//              activa el plan mensual o anual con el pago simulado
//              (POST /activarPremium), enviando el token de la sesión
//              (rutas de T002). Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import org.json.JSONException;
import org.json.JSONObject;

// LogicaFakePremium class: the phone's fake logic for the AERIS Premium screen.
public class LogicaFakePremium {

    static final int CODIGO_OK = 200;
    static final int CODIGO_ACTIVADO = 201;
    static final int CODIGO_PLAN_NO_VALIDO = 400;
    static final int CODIGO_SIN_SESION = 401;
    static final int CODIGO_SIN_CONEXION = 0;

    static final String MENSAJE_SIN_CONEXION = "No hay conexión con el servidor. Inténtalo de nuevo.";
    static final String MENSAJE_PLAN_NO_VALIDO = "Ese plan no existe. Elige el mensual o el anual.";
    static final String MENSAJE_RESPUESTA_NO_VALIDA = "Respuesta del servidor no válida.";

    // -----------------------------------------------------------------------
    // Callback de obtenerEstado() y activar() (se omite en la notación)
    // -----------------------------------------------------------------------
    public interface RespuestaPremium {
        // estado: EstadoPremium --> estadoObtenido() -->   (200 o 201)
        void estadoObtenido(EstadoPremium estado);
        // sesionCaducada() -->                             (401)
        void sesionCaducada();
        // mensaje: Text --> error() -->                    (sin conexión, 400 u otro código)
        void error(String mensaje);
    }

    // -----------------------------------------------------------------------
    // token: Text --> obtenerEstado() -->
    // What it does: sends GET /premium with the session token and calls
    //               estadoObtenido(), sesionCaducada() or error().
    // -----------------------------------------------------------------------
    public void obtenerEstado(String token, final RespuestaPremium respuesta) {
        new PeticionarioREST().hacerPeticionREST("GET",
                LogicaFakeRegistro.URL_SERVIDOR + "/premium", null, token,
                (codigo, cuerpo) -> notificar(codigo, cuerpo, CODIGO_OK, respuesta));
    }

    // -----------------------------------------------------------------------
    // token: Text, plan: Text --> activar() -->
    // What it does: «Hazte Premium»: sends POST /activarPremium {"plan"}
    //               (mensual or anual; the payment is simulated) and calls
    //               estadoObtenido() with the new plan, sesionCaducada() or
    //               error().
    // -----------------------------------------------------------------------
    public void activar(String token, String plan, final RespuestaPremium respuesta) {
        String cuerpo;
        try {
            cuerpo = crearJSONPlan(plan);
        } catch (JSONException error) {
            respuesta.error("No se pudo preparar la petición.");
            return;
        }
        new PeticionarioREST().hacerPeticionREST("POST",
                LogicaFakeRegistro.URL_SERVIDOR + "/activarPremium", cuerpo, token,
                (codigo, cuerpoRespuesta) -> notificar(codigo, cuerpoRespuesta, CODIGO_ACTIVADO, respuesta));
    }

    // -----------------------------------------------------------------------
    // plan: Text --> crearJSONPlan() --x
    // Text <--
    // What it does: builds {"plan": "mensual" | "anual"}.
    // -----------------------------------------------------------------------
    static String crearJSONPlan(String plan) throws JSONException {
        return new JSONObject().put("plan", plan).toString();
    }

    // -----------------------------------------------------------------------
    // codigo: Z, cuerpo: Text, codigoBueno: Z, respuesta: RespuestaPremium --> notificar() --x
    // What it does: codigoBueno (200 or 201) with valid data -> estadoObtenido();
    //               401 -> sesionCaducada(); 400 -> «Ese plan no existe»;
    //               without connection or any other code -> error().
    // -----------------------------------------------------------------------
    static void notificar(int codigo, String cuerpo, int codigoBueno, RespuestaPremium respuesta) {
        if (codigo == codigoBueno) {
            EstadoPremium estado = EstadoPremium.desdeJSON(cuerpo);
            if (estado != null) {
                respuesta.estadoObtenido(estado);
            } else {
                respuesta.error(MENSAJE_RESPUESTA_NO_VALIDA);
            }
        } else if (codigo == CODIGO_SIN_SESION) {
            respuesta.sesionCaducada();
        } else if (codigo == CODIGO_PLAN_NO_VALIDO) {
            respuesta.error(MENSAJE_PLAN_NO_VALIDO);
        } else if (codigo == CODIGO_SIN_CONEXION) {
            respuesta.error(MENSAJE_SIN_CONEXION);
        } else {
            respuesta.error("No se ha podido completar (error " + codigo + ").");
        }
    }
}
