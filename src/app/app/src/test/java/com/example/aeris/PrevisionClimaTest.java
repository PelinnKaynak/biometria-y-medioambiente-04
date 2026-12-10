// ---------------------------------------------------------------------------
// Fichero:     PrevisionClimaTest.java
// Descripción: Pruebas de lo que añade T020 a la previsión: el clima de cada
//              hora, el estado del cielo y la recomendación de limitar el tiempo
//              al aire libre.
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class PrevisionClimaTest {

    private static String hora(int h, double ozono, String clima) {
        return "{\"fecha_hora\":\"2026-12-05T" + (h < 10 ? "0" : "") + h + ":00:00\",\"ozono_predicho\":" + ozono
                + (clima == null ? "" : ",\"clima\":" + clima) + "}";
    }

    private static PrevisionOzono prevision(String... horas) {
        PrevisionOzono p = PrevisionOzono.desdeJSON("{\"predicciones\":[" + String.join(",", horas) + "]}");
        assertNotNull(p);
        return p;
    }

    private static PrevisionOzono conOzono(double... valores) {
        String[] horas = new String[valores.length];
        for (int i = 0; i < valores.length; i++) {
            horas[i] = hora(i, valores[i], null);
        }
        return prevision(horas);
    }

    @Test
    public void clima_seLeeEnCadaHora() {
        PrevisionOzono p = prevision(
                hora(10, 50, "{\"temperatura\":17.4,\"humedad\":70,\"viento\":11.2,\"codigo\":3}"));
        PrevisionOzono.Clima clima = p.horas.get(0).clima;
        assertEquals(17.4, clima.temperatura, 0.001);
        assertEquals(70, clima.humedad, 0.001);
        assertEquals(11.2, clima.viento, 0.001);
        assertEquals(EstadoCielo.NUBLADO, clima.cielo);
        assertTrue(p.hayClima());
    }

    @Test
    public void clima_ausenteONulo_noQuitaLaHora() {
        PrevisionOzono p = prevision(hora(10, 50, null), hora(11, 60, "null"),
                hora(12, 70, "{\"temperatura\":null}"));
        assertEquals(3, p.horas.size());
        assertNull(p.horas.get(0).clima);
        assertNull(p.horas.get(1).clima);
        assertNull(p.horas.get(2).clima);
        assertFalse(p.hayClima());
    }

    @Test
    public void clima_soloConTemperatura_dejaElRestoSinDato() {
        PrevisionOzono.Clima clima = prevision(
                hora(10, 50, "{\"temperatura\":8,\"viento\":null,\"codigo\":\"x\"}")).horas.get(0).clima;
        assertEquals(8, clima.temperatura, 0.001);
        assertTrue(Double.isNaN(clima.humedad));
        assertTrue(Double.isNaN(clima.viento));
        assertNull(clima.cielo);
    }

    @Test
    public void estadoCielo_segunElCodigo() {
        assertEquals(EstadoCielo.DESPEJADO, EstadoCielo.desdeCodigo(0));
        assertEquals(EstadoCielo.POCO_NUBOSO, EstadoCielo.desdeCodigo(2));
        assertEquals(EstadoCielo.NIEBLA, EstadoCielo.desdeCodigo(45));
        assertEquals(EstadoCielo.LLOVIZNA, EstadoCielo.desdeCodigo(53));
        assertEquals(EstadoCielo.LLUVIA, EstadoCielo.desdeCodigo(63));
        assertEquals(EstadoCielo.LLUVIA, EstadoCielo.desdeCodigo(81));
        assertEquals(EstadoCielo.NIEVE, EstadoCielo.desdeCodigo(86));
        assertEquals(EstadoCielo.TORMENTA, EstadoCielo.desdeCodigo(95));
        assertNull(EstadoCielo.desdeCodigo(30));
    }

    @Test
    public void limitar_siTodasLasHorasSonMaloOMuyMalo() {
        assertTrue(conOzono(181, 200, 300).convieneLimitarAireLibre());
    }

    @Test
    public void noLimitar_siAlgunaHoraEsModeradaOBuena() {
        assertFalse(conOzono(200, 180, 300).convieneLimitarAireLibre());
        assertFalse(conOzono(300, 300, 40).convieneLimitarAireLibre());
    }

    // ---- T011: explicación del pico y aviso de previsión no actualizada ----

    private static PrevisionOzono conCampos(String campos) {
        PrevisionOzono p = PrevisionOzono.desdeJSON("{" + campos + "\"predicciones\":[" + hora(10, 50, null) + "]}");
        assertNotNull(p);
        return p;
    }

    @Test
    public void explicacion_seLeeSiElServidorLaManda() {
        PrevisionOzono p = conCampos("\"explicacion\":\"El ozono sube hasta las 16:00 porque hace calor.\",");
        assertEquals("El ozono sube hasta las 16:00 porque hace calor.", p.explicacion);
    }

    @Test
    public void sinExplicacionNiAvisos_valoresPorDefecto() {
        PrevisionOzono p = conCampos("");
        assertEquals("", p.explicacion);
        assertFalse(p.desactualizada);
        assertEquals("", p.calculadaEn);
        assertNull(p.calculadaEnLocal());
    }

    @Test
    public void desactualizada_seLeeConSuFechaDeCalculo() {
        PrevisionOzono p = conCampos("\"desactualizada\":true,\"calculada_en\":\"2026-12-10T10:30:00.000Z\",");
        assertTrue(p.desactualizada);
        assertNotNull(p.calculadaEnLocal());
    }

    @Test
    public void camposNullOFechaRara_noRompenNada() {
        PrevisionOzono p = conCampos("\"explicacion\":null,\"desactualizada\":null,\"calculada_en\":\"ayer\",");
        assertEquals("", p.explicacion);
        assertFalse(p.desactualizada);
        assertNull(p.calculadaEnLocal());
    }

    @Test
    public void climaConNubesYSol_siguePudiendoLeerseComoAntes() {
        PrevisionOzono p = prevision(hora(10, 50,
                "{\"temperatura\":30,\"humedad\":40,\"viento\":6,\"codigo\":0,\"nubes\":5,\"sol\":700}"));
        assertEquals(30, p.horas.get(0).clima.temperatura, 0.001);
    }
}
