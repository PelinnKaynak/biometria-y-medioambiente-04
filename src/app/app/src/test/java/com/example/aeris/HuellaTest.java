// ---------------------------------------------------------------------------
// Fichero:     HuellaTest.java
// Descripción: Tests JUnit de «Entrar con huella» (T023 · H002): la clave
//              aleatoria (ClaveHuella) y LogicaFakeHuella (JSON enviado y
//              respuesta según el código del servidor). La ventana de la
//              huella y el Keystore son de Android y se prueban en el móvil.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/12/2026
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertTrue;

import org.json.JSONObject;
import org.junit.Test;

import java.util.HashSet;
import java.util.Set;

public class HuellaTest {

    private static class ActivarApuntado implements LogicaFakeHuella.RespuestaActivar {
        String llamado = "";
        String mensaje = "";
        int idHuella;
        @Override public void huellaActivada(int idHuella) { llamado = "huellaActivada"; this.idHuella = idHuella; }
        @Override public void sesionCaducada() { llamado = "sesionCaducada"; }
        @Override public void error(String mensaje) { llamado = "error"; this.mensaje = mensaje; }
    }

    private static class EntrarApuntado implements LogicaFakeHuella.RespuestaEntrar {
        String llamado = "";
        String mensaje = "";
        DatosSesion datos;
        @Override public void sesionIniciada(DatosSesion datos) { llamado = "sesionIniciada"; this.datos = datos; }
        @Override public void huellaNoValida(String mensaje) { llamado = "huellaNoValida"; this.mensaje = mensaje; }
        @Override public void error(String mensaje) { llamado = "error"; this.mensaje = mensaje; }
    }

    // ---- ClaveHuella ----

    @Test
    public void generar_daUnaClaveDe43CaracteresQueAceptaElServidor() {
        String clave = ClaveHuella.generar();
        assertEquals(43, clave.length());
        assertTrue(ClaveHuella.esValida(clave));
        assertFalse(clave.contains("="));
    }

    @Test
    public void generar_cadaVezUnaDistinta() {
        Set<String> claves = new HashSet<>();
        for (int i = 0; i < 100; i++) {
            claves.add(ClaveHuella.generar());
        }
        assertEquals(100, claves.size());
    }

    @Test
    public void esValida_rechazaLoQueNoEsUnaClave() {
        assertFalse(ClaveHuella.esValida(null));
        assertFalse(ClaveHuella.esValida("corta"));
        assertFalse(ClaveHuella.esValida(new String(new char[129]).replace('\0', 'a')));
        assertFalse(ClaveHuella.esValida(new String(new char[42]).replace('\0', 'a') + "+"));
    }

    @Test
    public void aBytesYDeBytes_devuelvenLaMismaClave() {
        String clave = ClaveHuella.generar();
        assertEquals(clave, ClaveHuella.deBytes(ClaveHuella.aBytes(clave)));
    }

    // ---- LogicaFakeHuella: activar ----

    @Test
    public void crearJSONActivar_claveYDispositivo() throws Exception {
        JSONObject json = new JSONObject(LogicaFakeHuella.crearJSONActivar("abc", "  Google Pixel 7 "));
        assertEquals("abc", json.getString("clave"));
        assertEquals("Google Pixel 7", json.getString("dispositivo"));
        assertEquals(2, json.length());
    }

    @Test
    public void crearJSONActivar_sinNombreOMuyLargo() throws Exception {
        assertEquals("Android", new JSONObject(LogicaFakeHuella.crearJSONActivar("abc", null)).getString("dispositivo"));
        String largo = new String(new char[150]).replace('\0', 'x');
        assertEquals(100, new JSONObject(LogicaFakeHuella.crearJSONActivar("abc", largo)).getString("dispositivo").length());
    }

    @Test
    public void activar201_huellaActivadaConSuId() {
        ActivarApuntado r = new ActivarApuntado();
        LogicaFakeHuella.notificarActivar(201, "{\"idHuella\":7,\"fechaAlta\":\"2026-12-04T10:00:00.000Z\"}", r);
        assertEquals("huellaActivada", r.llamado);
        assertEquals(7, r.idHuella);
    }

    @Test
    public void activar201SinId_error() {
        ActivarApuntado r = new ActivarApuntado();
        LogicaFakeHuella.notificarActivar(201, "", r);
        assertEquals("error", r.llamado);
    }

    @Test
    public void activar401_sesionCaducada() {
        ActivarApuntado r = new ActivarApuntado();
        LogicaFakeHuella.notificarActivar(401, "{\"error\":\"Sesión no válida\"}", r);
        assertEquals("sesionCaducada", r.llamado);
    }

    @Test
    public void activarSinConexionUOtroCodigo_error() {
        ActivarApuntado r = new ActivarApuntado();
        LogicaFakeHuella.notificarActivar(0, "", r);
        assertEquals("error", r.llamado);
        assertTrue(r.mensaje.contains("conexión"));

        ActivarApuntado r2 = new ActivarApuntado();
        LogicaFakeHuella.notificarActivar(400, "{\"error\":\"x\"}", r2);
        assertEquals("error", r2.llamado);
        assertTrue(r2.mensaje.contains("400"));
    }

    // ---- LogicaFakeHuella: entrar ----

    @Test
    public void entrar200_sesionIniciada() {
        EntrarApuntado r = new EntrarApuntado();
        LogicaFakeHuella.notificarEntrar(200,
                "{\"idUsuario\":3,\"token\":\"abc.123\",\"rol\":\"portador\",\"nombre\":\"Pelin\"}", r);
        assertEquals("sesionIniciada", r.llamado);
        assertEquals("abc.123", r.datos.token);
        assertEquals("Pelin", r.datos.nombre);
    }

    @Test
    public void entrar401_huellaNoValidaConElTextoDelServidor() {
        EntrarApuntado r = new EntrarApuntado();
        LogicaFakeHuella.notificarEntrar(401, "{\"error\":\"La huella ya no sirve. Usa la contraseña.\"}", r);
        assertEquals("huellaNoValida", r.llamado);
        assertEquals("La huella ya no sirve. Usa la contraseña.", r.mensaje);
    }

    @Test
    public void entrar401SinTexto_mensajePorDefecto() {
        EntrarApuntado r = new EntrarApuntado();
        LogicaFakeHuella.notificarEntrar(401, "", r);
        assertEquals("huellaNoValida", r.llamado);
        assertEquals(LogicaFakeHuella.MENSAJE_HUELLA_NO_VALE, r.mensaje);
    }

    @Test
    public void entrarSinConexionUOtroCodigo_errorYNoSeBorraNada() {
        EntrarApuntado r = new EntrarApuntado();
        LogicaFakeHuella.notificarEntrar(0, "", r);
        assertEquals("error", r.llamado);
        assertTrue(r.mensaje.contains("conexión"));

        EntrarApuntado r2 = new EntrarApuntado();
        LogicaFakeHuella.notificarEntrar(500, "", r2);
        assertEquals("error", r2.llamado);
        assertNotEquals(LogicaFakeHuella.MENSAJE_HUELLA_NO_VALE, r2.mensaje);
    }

    @Test
    public void leerIdHuella_ceroSiNoEsta() {
        assertEquals(12, LogicaFakeHuella.leerIdHuella("{\"idHuella\":12}"));
        assertEquals(0, LogicaFakeHuella.leerIdHuella("{}"));
        assertEquals(0, LogicaFakeHuella.leerIdHuella("no es json"));
        assertEquals(0, LogicaFakeHuella.leerIdHuella(null));
    }
}
