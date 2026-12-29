// ---------------------------------------------------------------------------
// Fichero:     LogicaFakePremiumTest.java
// Descripción: Tests JUnit de la pantalla AERIS Premium (T003 del Sprint 4):
//              EstadoPremium (lectura del JSON de GET /premium y la fecha en
//              texto), LogicaFakePremium (JSON del plan y respuesta según el
//              código del servidor) y DatosUsuario (campos premium).
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

public class LogicaFakePremiumTest {

    static final String CUERPO_PREMIUM = "{\"premium\":true,\"plan\":\"anual\","
            + "\"desde\":\"2026-12-29T10:00:00.000Z\",\"hasta\":\"2027-12-29T10:00:00.000Z\"}";
    static final String CUERPO_GRATUITO = "{\"premium\":false,\"plan\":\"gratuito\",\"desde\":null,\"hasta\":null}";

    private static class Apuntado implements LogicaFakePremium.RespuestaPremium {
        String llamado = "";
        String mensaje = "";
        EstadoPremium estado;
        @Override public void estadoObtenido(EstadoPremium estado) { llamado = "estadoObtenido"; this.estado = estado; }
        @Override public void sesionCaducada() { llamado = "sesionCaducada"; }
        @Override public void error(String mensaje) { llamado = "error"; this.mensaje = mensaje; }
    }

    @Test
    public void leeElEstadoPremium() {
        EstadoPremium estado = EstadoPremium.desdeJSON(CUERPO_PREMIUM);
        assertTrue(estado.premium);
        assertEquals("anual", estado.plan);
        assertEquals("Anual", estado.nombrePlan());
        assertEquals("29 de diciembre de 2027", estado.textoHasta());
    }

    @Test
    public void sinPremiumNoHayFecha() {
        EstadoPremium estado = EstadoPremium.desdeJSON(CUERPO_GRATUITO);
        assertFalse(estado.premium);
        assertEquals("", estado.hasta);
        assertEquals("", estado.textoHasta());
    }

    @Test
    public void respuestaNoValidaEsNull() {
        assertNull(EstadoPremium.desdeJSON(""));
        assertNull(EstadoPremium.desdeJSON("no es json"));
        assertNull(EstadoPremium.desdeJSON("{\"plan\":\"anual\"}"));
    }

    @Test
    public void laFechaEsElDiaEnEspana() {
        // 23:30 en UTC del 31 de enero ya es 1 de febrero en España
        assertEquals("1 de febrero de 2027", EstadoPremium.fechaEnTexto("2027-01-31T23:30:00.000Z"));
        assertEquals("", EstadoPremium.fechaEnTexto("mañana"));
    }

    @Test
    public void elJSONDelPlan() throws Exception {
        assertEquals("mensual", new JSONObject(LogicaFakePremium.crearJSONPlan("mensual")).getString("plan"));
    }

    @Test
    public void activadoCon201() {
        Apuntado r = new Apuntado();
        LogicaFakePremium.notificar(201, CUERPO_PREMIUM, LogicaFakePremium.CODIGO_ACTIVADO, r);
        assertEquals("estadoObtenido", r.llamado);
        assertTrue(r.estado.premium);
    }

    @Test
    public void codigosDeError() {
        Apuntado r = new Apuntado();
        LogicaFakePremium.notificar(401, "", LogicaFakePremium.CODIGO_OK, r);
        assertEquals("sesionCaducada", r.llamado);

        r = new Apuntado();
        LogicaFakePremium.notificar(400, "{}", LogicaFakePremium.CODIGO_ACTIVADO, r);
        assertEquals(LogicaFakePremium.MENSAJE_PLAN_NO_VALIDO, r.mensaje);

        r = new Apuntado();
        LogicaFakePremium.notificar(0, "(timeout)", LogicaFakePremium.CODIGO_OK, r);
        assertEquals(LogicaFakePremium.MENSAJE_SIN_CONEXION, r.mensaje);

        r = new Apuntado();
        LogicaFakePremium.notificar(200, "roto", LogicaFakePremium.CODIGO_OK, r);
        assertEquals(LogicaFakePremium.MENSAJE_RESPUESTA_NO_VALIDA, r.mensaje);
    }

    @Test
    public void datosUsuarioLeePremium() {
        DatosUsuario datos = DatosUsuario.desdeJSON("{\"correo\":\"pelin@aeris.es\",\"premium\":true,"
                + "\"premiumHasta\":\"2027-01-29T10:00:00.000Z\"}");
        assertTrue(datos.premium);
        assertEquals("2027-01-29T10:00:00.000Z", datos.premiumHasta);

        DatosUsuario sinPremium = DatosUsuario.desdeJSON(LogicaFakePerfilTest.CUERPO_USUARIO);
        assertFalse(sinPremium.premium);
        assertEquals("", sinPremium.premiumHasta);
    }
}
