// ---------------------------------------------------------------------------
// Fichero:     MapaTest.java
// Descripción: Tests JUnit de la lógica de la pantalla Mapa (T013): niveles
//              de cada contaminante y de la temperatura (EscalaMapa), lectura
//              de GET /mediciones (MedicionMapa), medición más cercana y
//              respuesta según el código del servidor (LogicaFakeMapa).
//              T015: con cuenta o sin cuenta (ModoMapa).
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertSame;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Arrays;
import java.util.List;

public class MapaTest {

    private static class Apuntado implements LogicaFakeMapa.Respuesta {
        String llamado = "";
        String mensaje = "";
        EscalaMapa escala;
        List<MedicionMapa> mediciones;
        @Override public void medicionesObtenidas(EscalaMapa escala, List<MedicionMapa> mediciones) {
            llamado = "medicionesObtenidas"; this.escala = escala; this.mediciones = mediciones;
        }
        @Override public void error(String mensaje) { llamado = "error"; this.mensaje = mensaje; }
    }

    private static final String DOS_MEDICIONES =
            "[{\"id\":7,\"lat\":38.9966,\"lon\":-0.1663,\"valor\":122,\"unidad\":\"µg/m³\",\"tipo\":\"ciudadano\","
            + "\"fecha\":\"2026-12-05T10:42:00.000Z\",\"municipio\":\"Gandia\"},"
            + "{\"id\":9,\"lat\":39.0050,\"lon\":-0.1600,\"valor\":84,\"unidad\":\"µg/m³\",\"tipo\":\"oficial\","
            + "\"fecha\":\"2026-12-05T10:00:00.000Z\",\"municipio\":\"\"}]";

    // ---- EscalaMapa ----

    @Test
    public void ozono_mismosNivelesQueNivelOzono() {
        double[] valores = {0, 50, 100, 101, 180, 181, 240, 241, 500};
        for (double v : valores) {
            assertEquals("valor " + v, NivelOzono.desdeValor(v).ordinal(), EscalaMapa.OZONO.nivel(v));
        }
    }

    @Test
    public void otrosContaminantes_recomendadoMaximoYAlerta() {
        assertEquals(0, EscalaMapa.NO2.nivel(25));     // hasta el valor de la OMS: Bueno
        assertEquals(1, EscalaMapa.NO2.nivel(200));    // hasta el máximo legal: Moderado
        assertEquals(2, EscalaMapa.NO2.nivel(400));    // hasta el umbral de alerta: Malo
        assertEquals(3, EscalaMapa.NO2.nivel(401));    // por encima: Muy malo
        assertEquals(0, EscalaMapa.CO.nivel(3.9));
        assertEquals(3, EscalaMapa.PM25.nivel(51));
    }

    @Test
    public void temperatura_tieneSuPropiaEscalaYNoEsContaminante() {
        assertEquals(0, EscalaMapa.TEMPERATURA.nivel(8));
        assertEquals(1, EscalaMapa.TEMPERATURA.nivel(20));
        assertEquals(2, EscalaMapa.TEMPERATURA.nivel(30));
        assertEquals(3, EscalaMapa.TEMPERATURA.nivel(38));
        assertFalse(EscalaMapa.TEMPERATURA.esContaminante());
        assertTrue(EscalaMapa.OZONO.esContaminante());
        assertEquals("°C", EscalaMapa.TEMPERATURA.unidad);
    }

    @Test
    public void desdeCodigo_ignoraMayusculasYDaNullSiNoExiste() {
        assertSame(EscalaMapa.PM25, EscalaMapa.desdeCodigo("pm2.5"));
        assertSame(EscalaMapa.OZONO, EscalaMapa.desdeCodigo("O3"));
        assertNull(EscalaMapa.desdeCodigo("XYZ"));
    }

    @Test
    public void enTexto_conSuUnidadYComaDecimal() {
        assertEquals("122 µg/m³", EscalaMapa.OZONO.enTexto(122.4));
        assertEquals("0,4 mg/m³", EscalaMapa.CO.enTexto(0.42));
        assertEquals("4 mg/m³", EscalaMapa.CO.enTexto(4));
        assertEquals("22 °C", EscalaMapa.TEMPERATURA.enTexto(21.5));
        assertEquals("8,5 °C", EscalaMapa.TEMPERATURA.enTexto(8.5));
    }

    // ---- MedicionMapa ----

    @Test
    public void listaDesdeJSON_leeTodosLosCampos() {
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(DOS_MEDICIONES);
        assertNotNull(lista);
        assertEquals(2, lista.size());
        MedicionMapa m = lista.get(0);
        assertEquals(7, m.id);
        assertEquals(38.9966, m.latitud, 1e-9);
        assertEquals(-0.1663, m.longitud, 1e-9);
        assertEquals(122, m.valor, 1e-9);
        assertEquals("µg/m³", m.unidad);
        assertEquals("Gandia", m.municipio);
        assertEquals(1796467320000L, m.fechaMs);
        assertFalse(m.esOficial());
        assertTrue(lista.get(1).esOficial());
    }

    @Test
    public void listaDesdeJSON_saltaPuntosSinPosicionOValor() {
        String json = "[{\"id\":1,\"lat\":95,\"lon\":0,\"valor\":10},"
                + "{\"id\":2,\"lat\":39,\"lon\":-0.2},"
                + "{\"id\":3,\"lat\":39,\"lon\":-0.2,\"valor\":50}]";
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(json);
        assertEquals(1, lista.size());
        assertEquals(3, lista.get(0).id);
        assertEquals(0, lista.get(0).fechaMs);              // sin fecha: 0
    }

    @Test
    public void listaDesdeJSON_vaciaONoValida() {
        assertEquals(0, MedicionMapa.listaDesdeJSON("[]").size());
        assertNull(MedicionMapa.listaDesdeJSON("{\"error\":\"x\"}"));
        assertNull(MedicionMapa.listaDesdeJSON(null));
    }

    @Test
    public void fechas_enLaZonaDelMovil() {
        java.time.ZoneId madrid = java.time.ZoneId.of("Europe/Madrid");
        MedicionMapa m = MedicionMapa.listaDesdeJSON(DOS_MEDICIONES).get(0);   // 10:42 UTC = 11:42 en Madrid
        assertEquals("05/12/2026 · 11:42", m.fechaEnTexto(madrid));
        assertEquals("hoy a las 11:42", m.actualizadaEnTexto(m.fechaMs + 3600000, madrid));
        assertEquals("el 05/12 a las 11:42", m.actualizadaEnTexto(m.fechaMs + 86400000L, madrid));
        MedicionMapa sinFecha = new MedicionMapa(1, 39, -0.17, 50, "µg/m³", "", 0, "");
        assertEquals("—", sinFecha.fechaEnTexto(madrid));
        assertEquals("—", sinFecha.actualizadaEnTexto(0, madrid));
    }

    @Test
    public void distanciaM_comoElServidor() {
        // 0,001° de latitud son unos 111 m
        assertEquals(111.2, MedicionMapa.distanciaM(39.0, -0.17, 39.001, -0.17), 0.5);
        assertEquals(0, MedicionMapa.distanciaM(39, -0.17, 39, -0.17), 1e-9);
    }

    @Test
    public void masCercana_soloDentroDelRadio() {
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(DOS_MEDICIONES);
        MedicionMapa cerca = MedicionMapa.masCercana(lista, 38.9970, -0.1660, 2000);
        assertEquals(7, cerca.id);
        assertNull(MedicionMapa.masCercana(lista, 39.4699, -0.3763, 2000));   // Valencia: lejos
        assertNull(MedicionMapa.masCercana(Arrays.asList(), 39, -0.17, 2000));
        assertNull(MedicionMapa.masCercana(lista, Double.NaN, -0.17, 2000));
    }

    // ---- LogicaFakeMapa ----

    @Test
    public void url_codificaElCodigoYLasHoras() {
        assertTrue(LogicaFakeMapa.url(EscalaMapa.PM25, 24).endsWith("/mediciones?contaminante=PM2.5&horas=24"));
        assertTrue(LogicaFakeMapa.url(EscalaMapa.OZONO, 24).endsWith("/mediciones?contaminante=O3&horas=24"));
    }

    @Test
    public void codigo200_medicionesObtenidas() {
        Apuntado r = new Apuntado();
        LogicaFakeMapa.notificar(EscalaMapa.OZONO, 200, DOS_MEDICIONES, r);
        assertEquals("medicionesObtenidas", r.llamado);
        assertSame(EscalaMapa.OZONO, r.escala);
        assertEquals(2, r.mediciones.size());
    }

    @Test
    public void codigo200SinMediciones_listaVaciaNoError() {
        Apuntado r = new Apuntado();
        LogicaFakeMapa.notificar(EscalaMapa.OZONO, 200, "[]", r);
        assertEquals("medicionesObtenidas", r.llamado);
        assertTrue(r.mediciones.isEmpty());
    }

    @Test
    public void codigo200NoValido_error() {
        Apuntado r = new Apuntado();
        LogicaFakeMapa.notificar(EscalaMapa.OZONO, 200, "<html>", r);
        assertEquals("error", r.llamado);
    }

    @Test
    public void temperaturaQueElServidorTodaviaNoAcepta_listaVacia() {
        Apuntado r = new Apuntado();
        LogicaFakeMapa.notificar(EscalaMapa.TEMPERATURA, 400, "{\"error\":\"x\",\"campos\":[\"contaminante\"]}", r);
        assertEquals("medicionesObtenidas", r.llamado);
        assertTrue(r.mediciones.isEmpty());

        Apuntado r2 = new Apuntado();
        LogicaFakeMapa.notificar(EscalaMapa.OZONO, 400, "{\"error\":\"x\"}", r2);
        assertEquals("error", r2.llamado);       // para un contaminante, 400 sí es un error
    }

    @Test
    public void sinConexionUOtroCodigo_error() {
        Apuntado r = new Apuntado();
        LogicaFakeMapa.notificar(EscalaMapa.OZONO, 0, "", r);
        assertEquals("error", r.llamado);
        assertEquals(LogicaFakeMapa.MENSAJE_SIN_CONEXION, r.mensaje);

        Apuntado r2 = new Apuntado();
        LogicaFakeMapa.notificar(EscalaMapa.OZONO, 500, "", r2);
        assertEquals("error", r2.llamado);
        assertTrue(r2.mensaje.contains("500"));
    }
    // ---------------------------------------------------------------------
    // T015 · Mapa sin cuenta (ModoMapa)
    // ---------------------------------------------------------------------

    @Test
    public void desdeLaBienvenida_sinCuenta() {
        assertSame(ModoMapa.SIN_CUENTA, ModoMapa.elegir(true, false));
        assertSame(ModoMapa.SIN_CUENTA, ModoMapa.elegir(true, true));   // lo pide la bienvenida
    }

    @Test
    public void desdeLaBarraConSesion_conCuenta() {
        assertSame(ModoMapa.CON_CUENTA, ModoMapa.elegir(false, true));
    }

    @Test
    public void sinSesionGuardada_siempreSinCuenta() {
        assertSame(ModoMapa.SIN_CUENTA, ModoMapa.elegir(false, false));  // sesión caducada: sin barra
    }

    @Test
    public void sinCuenta_sinBarraConVolverYAccesoACuenta() {
        assertFalse(ModoMapa.SIN_CUENTA.muestraBarra());
        assertTrue(ModoMapa.SIN_CUENTA.muestraVolver());
        assertTrue(ModoMapa.SIN_CUENTA.muestraAccesoCuenta());
    }

    @Test
    public void conCuenta_conBarraSinVolverNiAccesoACuenta() {
        assertTrue(ModoMapa.CON_CUENTA.muestraBarra());
        assertFalse(ModoMapa.CON_CUENTA.muestraVolver());
        assertFalse(ModoMapa.CON_CUENTA.muestraAccesoCuenta());
    }

    @Test
    public void sinCuenta_laPeticionNoLlevaDatosDelPortador() {
        String url = LogicaFakeMapa.url(EscalaMapa.OZONO, 24);
        assertTrue(url.endsWith("/mediciones?contaminante=O3&horas=24"));   // solo contaminante y horas
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(
                "[{\"id\":1,\"lat\":38.99,\"lon\":-0.16,\"valor\":80,\"unidad\":\"µg/m³\",\"tipo\":\"sensor\","
                + "\"fecha\":\"2026-12-06T10:00:00.000Z\",\"idUsuario\":7,\"correo\":\"a@b.es\",\"numeroSerie\":\"092021010920\"}]");
        assertEquals(1, lista.size());
        for (java.lang.reflect.Field campo : MedicionMapa.class.getDeclaredFields()) {
            String nombre = campo.getName().toLowerCase();
            assertFalse(nombre, nombre.contains("usuario") || nombre.contains("correo") || nombre.contains("serie"));
        }
    }
}
