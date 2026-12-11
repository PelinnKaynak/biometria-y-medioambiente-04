// ---------------------------------------------------------------------------
// Fichero:     MapaTest.java
// Descripción: Tests JUnit de la lógica de la pantalla Mapa (T013): niveles
//              de cada contaminante y de la temperatura (EscalaMapa), lectura
//              de GET /mediciones (MedicionMapa), medición más cercana y
//              respuesta según el código del servidor (LogicaFakeMapa).
//              T015: con cuenta o sin cuenta (ModoMapa).
//              T014: capa interpolada (MapaInterpolado y
//              LogicaFakeMapa.notificarInterpolado()).
//              T033: capas de sensores ciudadanos y estaciones oficiales
//              (CapasMapa). Periodo del mapa (PeriodoMapa).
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
    // ---------------------------------------------------------------------
    // T014 · Capa interpolada (MapaInterpolado)
    // ---------------------------------------------------------------------

    private static final String INTERPOLADO =
            "{\"contaminante\":\"O3\",\"unidad\":\"µg/m³\",\"radioM\":50,\"tamanoCeldaM\":10,\"celdas\":["
            + "{\"lat\":38.99695,\"lon\":-0.16645,\"valor\":95.5},"
            + "{\"lat\":38.99704,\"lon\":-0.16645,\"valor\":190},"
            + "{\"lat\":\"x\",\"lon\":-0.16645,\"valor\":80},"
            + "{\"lat\":38.99704,\"lon\":-0.16645}]}";

    private static class ApuntadoCapa implements LogicaFakeMapa.RespuestaInterpolado {
        String llamado = "";
        String mensaje = "";
        MapaInterpolado mapa;
        @Override public void interpoladoObtenido(EscalaMapa escala, MapaInterpolado mapa) {
            llamado = "interpoladoObtenido"; this.mapa = mapa;
        }
        @Override public void error(String mensaje) { llamado = "error"; this.mensaje = mensaje; }
    }

    @Test
    public void interpolado_leeLasCeldasYSaltaLasNoValidas() {
        MapaInterpolado m = MapaInterpolado.desdeJSON(INTERPOLADO);
        assertNotNull(m);
        assertEquals(2, m.celdas.size());
        assertEquals(50, m.radioM, 1e-9);
        assertEquals(10, m.tamanoCeldaM, 1e-9);
        assertEquals("µg/m³", m.unidad);
        assertEquals(95.5, m.celdas.get(0).valor, 1e-9);
        assertNull(MapaInterpolado.desdeJSON("[]"));
        assertNull(MapaInterpolado.desdeJSON("no es json"));
    }

    @Test
    public void interpolado_sinCeldas_mapaVacio() {
        MapaInterpolado m = MapaInterpolado.desdeJSON(
                "{\"contaminante\":\"O3\",\"unidad\":\"µg/m³\",\"radioM\":50,\"tamanoCeldaM\":10,\"celdas\":[]}");
        assertNotNull(m);
        assertTrue(m.celdas.isEmpty());
        assertTrue(MapaInterpolado.vacio().celdas.isEmpty());
    }

    @Test
    public void celdaEn_dentroDeUnaCelda_suValor() {
        MapaInterpolado m = MapaInterpolado.desdeJSON(INTERPOLADO);
        MapaInterpolado.Celda c = m.celdaEn(38.99697, -0.16643);     // a unos 2 m del centro
        assertNotNull(c);
        assertEquals(95.5, c.valor, 1e-9);
        assertEquals(190, m.celdaEn(38.99706, -0.16646).valor, 1e-9);
    }

    @Test
    public void celdaEn_fueraDeLaZonaColoreada_null() {
        MapaInterpolado m = MapaInterpolado.desdeJSON(INTERPOLADO);
        assertNull(m.celdaEn(38.99800, -0.16645));                   // unos 100 m más al norte
        assertNull(m.celdaEn(38.99695, -0.16500));                   // unos 125 m más al este
        assertNull(MapaInterpolado.vacio().celdaEn(38.99695, -0.16645));
    }

    @Test
    public void celdas_sonCuadradosDe10Metros() {
        MapaInterpolado m = MapaInterpolado.vacio();
        double metrosAlto = m.altoGrados() * MapaInterpolado.METROS_POR_GRADO;
        double metrosAncho = m.anchoGrados(39) * MapaInterpolado.METROS_POR_GRADO * Math.cos(Math.toRadians(39));
        assertEquals(10, metrosAlto, 1e-6);
        assertEquals(10, metrosAncho, 1e-6);
        assertTrue(m.anchoGrados(39) > m.altoGrados());               // en Gandia un grado de longitud es más corto
    }

    @Test
    public void zonaParaPedir_laZonaVisibleOrdenada() {
        MapaInterpolado.Zona z = MapaInterpolado.zonaParaPedir(38.99, 39.01, -0.18, -0.15);
        assertNotNull(z);
        assertEquals(38.99, z.latMin, 1e-9);
        assertEquals(39.01, z.latMax, 1e-9);
        assertEquals(-0.18, z.lngMin, 1e-9);
        assertEquals(-0.15, z.lngMax, 1e-9);
        MapaInterpolado.Zona alReves = MapaInterpolado.zonaParaPedir(39.01, 38.99, -0.15, -0.18);
        assertEquals(38.99, alReves.latMin, 1e-9);
        assertEquals(-0.18, alReves.lngMin, 1e-9);
    }

    @Test
    public void zonaParaPedir_demasiadoLejosOVacia_null() {
        assertNull(MapaInterpolado.zonaParaPedir(38.5, 39.2, -0.2, -0.1));   // 0,7° de alto
        assertNull(MapaInterpolado.zonaParaPedir(38.9, 39.0, -0.8, -0.1));   // 0,7° de ancho
        assertNull(MapaInterpolado.zonaParaPedir(39.0, 39.0, -0.2, -0.1));   // sin alto
        assertNotNull(MapaInterpolado.zonaParaPedir(38.8, 39.3, -0.4, 0.1)); // justo 0,5°
    }

    @Test
    public void urlInterpolado_conPuntoDecimalYElCodigoCodificado() {
        MapaInterpolado.Zona z = new MapaInterpolado.Zona(38.99, 39.01, -0.18, -0.15);
        java.util.Locale antes = java.util.Locale.getDefault();
        java.util.Locale.setDefault(new java.util.Locale("es", "ES"));    // en español la coma es decimal
        try {
            String url = LogicaFakeMapa.urlInterpolado(EscalaMapa.PM25, z, 24);
            assertTrue(url, url.endsWith("/mapa/interpolado?contaminante=PM2.5&latMin=38.990000&latMax=39.010000"
                    + "&lngMin=-0.180000&lngMax=-0.150000&horas=24"));
        } finally {
            java.util.Locale.setDefault(antes);
        }
    }

    @Test
    public void notificarInterpolado_200_celdas() {
        ApuntadoCapa r = new ApuntadoCapa();
        LogicaFakeMapa.notificarInterpolado(EscalaMapa.OZONO, 200, INTERPOLADO, r);
        assertEquals("interpoladoObtenido", r.llamado);
        assertEquals(2, r.mapa.celdas.size());

        ApuntadoCapa malo = new ApuntadoCapa();
        LogicaFakeMapa.notificarInterpolado(EscalaMapa.OZONO, 200, "[]", malo);
        assertEquals("error", malo.llamado);
    }

    @Test
    public void notificarInterpolado_temperaturaNoAceptada_sinCeldas() {
        ApuntadoCapa r = new ApuntadoCapa();
        LogicaFakeMapa.notificarInterpolado(EscalaMapa.TEMPERATURA, 400, "{\"error\":\"x\"}", r);
        assertEquals("interpoladoObtenido", r.llamado);
        assertTrue(r.mapa.celdas.isEmpty());

        ApuntadoCapa r2 = new ApuntadoCapa();
        LogicaFakeMapa.notificarInterpolado(EscalaMapa.OZONO, 400, "{\"error\":\"x\"}", r2);
        assertEquals("error", r2.llamado);
    }

    @Test
    public void notificarInterpolado_sinConexionUOtroCodigo_error() {
        ApuntadoCapa r = new ApuntadoCapa();
        LogicaFakeMapa.notificarInterpolado(EscalaMapa.OZONO, 0, "", r);
        assertEquals(LogicaFakeMapa.MENSAJE_SIN_CONEXION, r.mensaje);

        ApuntadoCapa r2 = new ApuntadoCapa();
        LogicaFakeMapa.notificarInterpolado(EscalaMapa.OZONO, 503, "", r2);
        assertEquals("error", r2.llamado);
        assertTrue(r2.mensaje.contains("503"));
    }
    // ---------------------------------------------------------------------
    // T033 · Capas «Sensores ciudadanos» y «Estaciones oficiales» (CapasMapa)
    // ---------------------------------------------------------------------

    @Test
    public void capas_alAbrirSeVenLasDos() {
        CapasMapa capas = new CapasMapa();
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(DOS_MEDICIONES);
        assertTrue(capas.ciudadanos());
        assertTrue(capas.oficiales());
        assertEquals(2, capas.filtrar(lista).size());
    }

    @Test
    public void capas_ocultarLasOficiales_soloCiudadanos() {
        CapasMapa capas = new CapasMapa();
        capas.cambiarOficiales();
        List<MedicionMapa> visibles = capas.filtrar(MedicionMapa.listaDesdeJSON(DOS_MEDICIONES));
        assertEquals(1, visibles.size());
        assertFalse(visibles.get(0).esOficial());
    }

    @Test
    public void capas_ocultarLosCiudadanos_soloOficiales() {
        CapasMapa capas = new CapasMapa();
        capas.cambiarCiudadanos();
        List<MedicionMapa> visibles = capas.filtrar(MedicionMapa.listaDesdeJSON(DOS_MEDICIONES));
        assertEquals(1, visibles.size());
        assertTrue(visibles.get(0).esOficial());
    }

    @Test
    public void capas_lasDosOcultas_nadaYVolverAMostrar() {
        CapasMapa capas = new CapasMapa();
        capas.cambiarCiudadanos();
        capas.cambiarOficiales();
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(DOS_MEDICIONES);
        assertTrue(capas.filtrar(lista).isEmpty());
        capas.cambiarCiudadanos();
        assertEquals(1, capas.filtrar(lista).size());
    }

    // The screenshot case: only «Estaciones oficiales» on, but the server
    // sent only citizen sensors. It must not say both layers are hidden.
    @Test
    public void capas_hueco_soloOficialesSinDatos() {
        String soloCiudadano = "[{\"id\":7,\"lat\":38.9966,\"lon\":-0.1663,\"valor\":122,\"unidad\":\"µg/m³\","
                + "\"tipo\":\"ciudadano\",\"fecha\":\"2026-12-05T10:42:00.000Z\",\"municipio\":\"Gandia\"}]";
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(soloCiudadano);
        CapasMapa capas = new CapasMapa();
        assertEquals(CapasMapa.Hueco.NADA, capas.hueco(lista));
        capas.cambiarCiudadanos();
        assertEquals(CapasMapa.Hueco.SIN_OFICIALES, capas.hueco(lista));
        capas.cambiarOficiales();
        assertEquals(CapasMapa.Hueco.CAPAS_OCULTAS, capas.hueco(lista));
    }

    // Sin «Sensores ciudadanos» la capa interpolada (hecha con ellos) no se ve
    @Test
    public void capas_interpoladaSigueALosCiudadanos() {
        CapasMapa capas = new CapasMapa();
        assertTrue(capas.interpoladaSeVe(true));
        assertFalse(capas.interpoladaSeVe(false));
        capas.cambiarCiudadanos();
        assertFalse(capas.interpoladaSeVe(true));
        capas.cambiarOficiales();                               // las oficiales no cambian nada
        assertFalse(capas.interpoladaSeVe(true));
        capas.cambiarCiudadanos();
        assertTrue(capas.interpoladaSeVe(true));
    }

    // Manchas como en la web: los ciudadanos la pierden mientras se ven las celdas
    @Test
    public void capas_llevaMancha() {
        assertTrue(CapasMapa.llevaMancha(false, false));
        assertFalse(CapasMapa.llevaMancha(false, true));
        assertTrue(CapasMapa.llevaMancha(true, false));
        assertTrue(CapasMapa.llevaMancha(true, true));
    }

    @Test
    public void capas_hueco_soloCiudadanosSinDatos_ySinMediciones() {
        CapasMapa capas = new CapasMapa();
        capas.cambiarOficiales();
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(DOS_MEDICIONES);
        assertEquals(CapasMapa.Hueco.NADA, capas.hueco(lista));
        assertEquals(CapasMapa.Hueco.NADA, capas.hueco(MedicionMapa.listaDesdeJSON("[]")));
        String soloOficial = "[{\"id\":9,\"lat\":39.0050,\"lon\":-0.1600,\"valor\":84,\"unidad\":\"µg/m³\","
                + "\"tipo\":\"oficial\",\"fecha\":\"2026-12-05T10:00:00.000Z\",\"municipio\":\"\"}]";
        assertEquals(CapasMapa.Hueco.SIN_CIUDADANOS, capas.hueco(MedicionMapa.listaDesdeJSON(soloOficial)));
    }

    @Test
    public void estacionOficial_leidaDelServidor() {
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(
                "[{\"id\":-12,\"lat\":38.96797739,\"lon\":-0.19109882,\"valor\":22,\"unidad\":\"µg/m³\","
                + "\"tipo\":\"oficial\",\"fecha\":\"2026-12-05T22:00:00.000Z\",\"municipio\":\"Gandia\"}]");
        assertEquals(1, lista.size());
        MedicionMapa m = lista.get(0);
        assertTrue(m.esOficial());
        assertEquals(-12, m.id);
        assertEquals("Gandia", m.municipio);
    }
    // ---------------------------------------------------------------------
    // Periodo del mapa: Ahora (última) y medias de 24 h, 3 días, 7 días, 1 mes (PeriodoMapa)
    // ---------------------------------------------------------------------

    @Test
    public void periodo_porDefectoAhoraConLaUltimaMedicion() {
        assertSame(PeriodoMapa.AHORA, PeriodoMapa.porDefecto());
        assertEquals(24, PeriodoMapa.AHORA.horas);
        assertFalse(PeriodoMapa.AHORA.media);
        assertEquals("ultima", PeriodoMapa.AHORA.calculo());
    }

    @Test
    public void periodo_losDemasSonMediasDentroDeLoQueAceptaElServidor() {
        assertEquals(5, PeriodoMapa.values().length);
        assertEquals(720, PeriodoMapa.MES.horas);
        for (PeriodoMapa p : PeriodoMapa.values()) {
            assertTrue(p.name(), p.horas >= 1 && p.horas <= 720);
            assertFalse(p.nombre.isEmpty());
            assertFalse(p.enFrase.isEmpty());
            if (p != PeriodoMapa.AHORA) {
                assertTrue(p.name(), p.media);
                assertEquals("media", p.calculo());
                assertFalse(p.enFicha.isEmpty());
            }
        }
        assertEquals(24, PeriodoMapa.HORAS_24.horas);
        assertEquals("el último mes", PeriodoMapa.MES.enFrase);
    }

    @Test
    public void periodo_seEnviaEnLasPeticiones() {
        assertTrue(LogicaFakeMapa.url(EscalaMapa.OZONO, PeriodoMapa.AHORA).endsWith("/mediciones?contaminante=O3&horas=24"));
        assertTrue(LogicaFakeMapa.url(EscalaMapa.OZONO, PeriodoMapa.DIAS_7).endsWith("&horas=168&calculo=media"));
        MapaInterpolado.Zona z = new MapaInterpolado.Zona(38.99, 39.01, -0.18, -0.15);
        assertTrue(LogicaFakeMapa.urlInterpolado(EscalaMapa.OZONO, z, PeriodoMapa.MES).endsWith("&horas=720&calculo=media"));
        assertTrue(LogicaFakeMapa.urlInterpolado(EscalaMapa.OZONO, z, PeriodoMapa.AHORA).endsWith("&horas=24"));
    }

    @Test
    public void media_leeCuantasMedicionesSon() {
        List<MedicionMapa> lista = MedicionMapa.listaDesdeJSON(
                "[{\"id\":5,\"lat\":38.99,\"lon\":-0.16,\"valor\":100,\"unidad\":\"µg/m³\",\"tipo\":\"ciudadano\","
                + "\"fecha\":\"2026-12-08T10:00:00.000Z\",\"municipio\":\"Gandia\",\"mediciones\":128},"
                + "{\"id\":6,\"lat\":38.99,\"lon\":-0.16,\"valor\":90,\"unidad\":\"µg/m³\",\"tipo\":\"ciudadano\","
                + "\"fecha\":\"2026-12-08T10:00:00.000Z\",\"municipio\":\"Gandia\"}]");
        assertEquals(128, lista.get(0).mediciones);
        assertEquals(0, lista.get(1).mediciones);                       // la última medición no la trae
    }

    // ---------------------------------------------------------------- Buscador (como la web)
    private static List<MedicionMapa> conMunicipios() {
        String json = "[{\"id\":1,\"lat\":38.99,\"lon\":-0.16,\"valor\":80,\"unidad\":\"µg/m³\",\"tipo\":\"ciudadano\",\"fecha\":\"2026-12-10T10:00:00.000Z\",\"municipio\":\"Gandia\"},"
                + "{\"id\":-2,\"lat\":40.01,\"lon\":-0.05,\"valor\":62,\"unidad\":\"µg/m³\",\"tipo\":\"oficial\",\"fecha\":\"2026-12-10T10:00:00.000Z\",\"municipio\":\"Castelló - Penyeta\"},"
                + "{\"id\":-3,\"lat\":38.94,\"lon\":-0.35,\"valor\":10,\"unidad\":\"µg/m³\",\"tipo\":\"oficial\",\"fecha\":\"2026-12-10T10:00:00.000Z\",\"municipio\":\"UM LLutxent\"},"
                + "{\"id\":4,\"lat\":38.98,\"lon\":-0.17,\"valor\":90,\"unidad\":\"µg/m³\",\"tipo\":\"ciudadano\",\"fecha\":\"2026-12-10T10:00:00.000Z\",\"municipio\":\"Gandia\"},"
                + "{\"id\":-5,\"lat\":39.47,\"lon\":-0.37,\"valor\":4,\"unidad\":\"µg/m³\",\"tipo\":\"oficial\",\"fecha\":\"2026-12-10T10:00:00.000Z\",\"municipio\":\"Alzira\"}]";
        return MedicionMapa.listaDesdeJSON(json);
    }

    @Test
    public void buscador_sinMayusculasNiTildes() {
        assertEquals("castello - penyeta", BuscadorMunicipio.normalizar("  Castelló - Penyeta "));
        assertEquals("", BuscadorMunicipio.normalizar(null));
    }

    @Test
    public void buscador_exactoLuegoEmpiezaLuegoContiene() {
        List<MedicionMapa> lista = conMunicipios();
        assertEquals(1, BuscadorMunicipio.buscar("gandia", lista).id);
        assertEquals(-2, BuscadorMunicipio.buscar("castello", lista).id);     // empieza por
        assertEquals(-3, BuscadorMunicipio.buscar("llutx", lista).id);        // contiene
        assertNull(BuscadorMunicipio.buscar("Madrid", lista));
        assertNull(BuscadorMunicipio.buscar("   ", lista));
    }

    @Test
    public void buscador_municipiosSinRepetirYOrdenados() {
        assertEquals(java.util.Arrays.asList("Alzira", "Castelló - Penyeta", "Gandia", "UM LLutxent"),
                BuscadorMunicipio.municipios(conMunicipios()));
    }
}
