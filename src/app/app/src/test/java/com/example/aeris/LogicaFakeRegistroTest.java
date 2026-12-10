// ---------------------------------------------------------------------------
// Fichero:     LogicaFakeRegistroTest.java
// Descripción: Tests JUnit de LogicaFakeRegistro: JSON enviado y respuesta
//              según el código del servidor (201, 409, otros, sin conexión).
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

public class LogicaFakeRegistroTest {

    // Respuesta del servidor a POST /registrarUsuario (201)
    static final String CUERPO_SESION =
            "{\"idUsuario\":1,\"token\":\"abc.123\",\"rol\":\"portador\",\"nombre\":\"Pelin\"}";

    // Callback de prueba que apunta qué método se ha llamado
    private static class RespuestaApuntada implements LogicaFakeRegistro.RespuestaRegistro {
        String llamado = "";
        String mensaje = "";
        DatosSesion datos;
        @Override public void registrado(DatosSesion datos) { llamado = "registrado"; this.datos = datos; }
        @Override public void correoYaRegistrado() { llamado = "correoYaRegistrado"; }
        @Override public void error(String mensaje) { llamado = "error"; this.mensaje = mensaje; }
    }

    @Test
    public void crearJSON_tieneLosCamposYNormalizaElCorreo() throws Exception {
        JSONObject json = new JSONObject(
                LogicaFakeRegistro.crearJSON(" Pelin ", "Kaynak", "  Pelin@AERIS.es ", "aire2026", true));
        assertEquals("Pelin", json.getString("nombre"));
        assertEquals("Kaynak", json.getString("apellidos"));
        assertEquals("pelin@aeris.es", json.getString("correo"));
        assertEquals("aire2026", json.getString("contrasena"));
        assertTrue(json.getBoolean("privacidadAceptada"));
        assertTrue(json.getBoolean("mayorDe14"));
        assertEquals(6, json.length());
        assertFalse(json.has("confirmacion"));
    }

    @Test
    public void crearJSON_sinAceptarPrivacidad_enviaFalse() throws Exception {
        JSONObject json = new JSONObject(
                LogicaFakeRegistro.crearJSON("Pelin", "Kaynak", "pelin@aeris.es", "aire2026", false));
        assertFalse(json.getBoolean("privacidadAceptada"));
    }

    @Test
    public void crearJSON_sinConfirmarLaEdad_enviaFalse() throws Exception {
        JSONObject json = new JSONObject(
                LogicaFakeRegistro.crearJSON("Pelin", "Kaynak", "pelin@aeris.es", "aire2026", true, false));
        assertTrue(json.getBoolean("privacidadAceptada"));
        assertFalse(json.getBoolean("mayorDe14"));
    }

    @Test
    public void interpretarCodigo() {
        assertEquals(LogicaFakeRegistro.ResultadoRegistro.REGISTRADO, LogicaFakeRegistro.interpretarCodigo(201));
        assertEquals(LogicaFakeRegistro.ResultadoRegistro.CORREO_YA_REGISTRADO, LogicaFakeRegistro.interpretarCodigo(409));
        assertEquals(LogicaFakeRegistro.ResultadoRegistro.ERROR, LogicaFakeRegistro.interpretarCodigo(400));
        assertEquals(LogicaFakeRegistro.ResultadoRegistro.ERROR, LogicaFakeRegistro.interpretarCodigo(500));
        assertEquals(LogicaFakeRegistro.ResultadoRegistro.ERROR, LogicaFakeRegistro.interpretarCodigo(0));
    }

    @Test
    public void codigo201_llamaARegistrado() {
        RespuestaApuntada respuesta = new RespuestaApuntada();
        LogicaFakeRegistro.notificarResultado(201, CUERPO_SESION, respuesta);
        assertEquals("registrado", respuesta.llamado);
        assertEquals("abc.123", respuesta.datos.token);
        assertEquals("portador", respuesta.datos.rol);
        assertEquals("Pelin", respuesta.datos.nombre);
    }

    @Test
    public void codigo201SinToken_llamaAError() {
        RespuestaApuntada respuesta = new RespuestaApuntada();
        LogicaFakeRegistro.notificarResultado(201, "", respuesta);
        assertEquals("error", respuesta.llamado);
    }

    @Test
    public void codigo409_llamaACorreoYaRegistrado() {
        RespuestaApuntada respuesta = new RespuestaApuntada();
        LogicaFakeRegistro.notificarResultado(409, "", respuesta);
        assertEquals("correoYaRegistrado", respuesta.llamado);
    }

    @Test
    public void codigo500_llamaAErrorConElCodigo() {
        RespuestaApuntada respuesta = new RespuestaApuntada();
        LogicaFakeRegistro.notificarResultado(500, "", respuesta);
        assertEquals("error", respuesta.llamado);
        assertTrue(respuesta.mensaje.contains("500"));
    }

    @Test
    public void codigo400_muestraElMensajeDeLaContrasenaDelServidor() {
        RespuestaApuntada respuesta = new RespuestaApuntada();
        LogicaFakeRegistro.notificarResultado(400,
                "{\"error\":\"Datos no válidos\",\"campos\":[\"contrasena\"],"
                        + "\"mensajeContrasena\":\"" + NormasContrasena.MENSAJE + "\"}", respuesta);
        assertEquals("error", respuesta.llamado);
        assertEquals(NormasContrasena.MENSAJE, respuesta.mensaje);

        RespuestaApuntada sinCuerpo = new RespuestaApuntada();
        LogicaFakeRegistro.notificarResultado(400, "", sinCuerpo);
        assertTrue(sinCuerpo.mensaje.contains("400"));
    }

    @Test
    public void sinConexion_llamaAErrorDeConexion() {
        RespuestaApuntada respuesta = new RespuestaApuntada();
        LogicaFakeRegistro.notificarResultado(0, "", respuesta);
        assertEquals("error", respuesta.llamado);
        assertTrue(respuesta.mensaje.contains("conexión"));
    }
}
