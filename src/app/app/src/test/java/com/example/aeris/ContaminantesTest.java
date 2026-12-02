// ---------------------------------------------------------------------------
// Fichero:     ContaminantesTest.java
// Descripción: Pruebas de los contaminantes de la pantalla «Información»: la
//              copia local (ContaminantesLocales), los textos de los valores
//              recomendado y máximo y la lectura del JSON de GET /contaminantes
//              (Contaminante.listaDesdeJSON). Tarea T016 · H021.
// Autores:     Equipo 04 – SenseTech
// Fecha:       02/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.List;

public class ContaminantesTest {

    @Test
    public void copiaLocal_tieneLosSeisContaminantes_conElOzonoPrimero() {
        List<String> codigos = new ArrayList<>();
        for (Contaminante c : ContaminantesLocales.todos()) {
            codigos.add(c.codigo);
        }
        assertEquals(List.of("O3", "NO2", "SO2", "CO", "PM10", "PM2.5"), codigos);
    }

    @Test
    public void copiaLocal_cadaContaminanteTieneTodaLaInformacion() {
        for (Contaminante c : ContaminantesLocales.todos()) {
            assertFalse(c.codigo + " sin nombre", c.nombre.isEmpty());
            assertFalse(c.codigo + " sin descripción", c.descripcion.isEmpty());
            assertFalse(c.codigo + " sin fuentes", c.fuentes.isEmpty());
            assertFalse(c.codigo + " sin efectos en la salud", c.efectosSalud.isEmpty());
            assertFalse(c.codigo + " sin efectos en el medioambiente", c.efectosMedioambiente.isEmpty());
            assertTrue(c.codigo + " sin valor recomendado", c.valorRecomendado > 0);
            assertTrue(c.codigo + " sin máximo legal", c.maximoLegal > 0);
            // El valor recomendado por la OMS es más estricto que el máximo legal
            assertTrue(c.codigo, c.valorRecomendado <= c.maximoLegal);
        }
    }

    @Test
    public void copiaLocal_soloElOzonoLoMideElSensor() {
        for (Contaminante c : ContaminantesLocales.todos()) {
            assertEquals(c.codigo, "O3".equals(c.codigo), c.loMideAeris);
        }
    }

    @Test
    public void copiaLocal_valoresDeLaOmsYDeLaNormativa() {
        Contaminante ozono = ContaminantesLocales.buscar("O3");
        assertEquals(100, ozono.valorRecomendado, 0);      // mismo límite que «Bueno» (NivelOzono)
        assertEquals(NivelOzono.BUENO.limiteSuperior, ozono.valorRecomendado, 0);
        assertEquals(180, ozono.maximoLegal, 0);
        assertEquals(25, ContaminantesLocales.buscar("NO2").valorRecomendado, 0);
        assertEquals(200, ContaminantesLocales.buscar("NO2").maximoLegal, 0);
        assertEquals(350, ContaminantesLocales.buscar("SO2").maximoLegal, 0);
        assertEquals("mg/m³", ContaminantesLocales.buscar("CO").unidad);
        assertEquals(50, ContaminantesLocales.buscar("PM10").maximoLegal, 0);
        assertEquals(15, ContaminantesLocales.buscar("PM2.5").valorRecomendado, 0);
    }

    @Test
    public void buscar_ignoraMayusculasYDevuelveNullSiNoExiste() {
        assertNotNull(ContaminantesLocales.buscar("no2"));
        assertNotNull(ContaminantesLocales.buscar(" pm2.5 "));
        assertNull(ContaminantesLocales.buscar("H2S"));
        assertNull(ContaminantesLocales.buscar(null));
    }

    @Test
    public void textos_deLosValores() {
        assertEquals("100 µg/m³ en 8 horas", ContaminantesLocales.buscar("O3").textoRecomendado());
        assertEquals("10 mg/m³ en 8 horas", ContaminantesLocales.buscar("CO").textoMaximo());
        Contaminante conDecimales = new Contaminante("X", "Prueba", "", "", "", "", "",
                2.5, "", Double.NaN, "1 hora", "", false);
        assertEquals("2,5 µg/m³", conDecimales.textoRecomendado());
        assertEquals("—", conDecimales.textoMaximo());
        assertEquals("X", conDecimales.formula);           // sin fórmula se usa el código
    }

    @Test
    public void posicionEnBarra_elMaximoLegalQuedaAl80PorCientoYNuncaSePasa() {
        Contaminante no2 = ContaminantesLocales.buscar("NO2");
        assertEquals(0.8, no2.posicionEnBarra(no2.maximoLegal), 1e-9);       // 200 / (200 · 1,25)
        assertEquals(0.1, no2.posicionEnBarra(no2.valorRecomendado), 1e-9);  // 25 / 250
        assertEquals(1, no2.posicionEnBarra(1000), 0);
        assertEquals(0, no2.posicionEnBarra(Double.NaN), 0);
        assertEquals(0, no2.posicionEnBarra(-5), 0);
        // La marca de la OMS siempre queda a la izquierda de la del máximo legal
        for (Contaminante c : ContaminantesLocales.todos()) {
            assertTrue(c.codigo, c.posicionEnBarra(c.valorRecomendado) <= c.posicionEnBarra(c.maximoLegal));
        }
    }

    @Test
    public void listaDesdeJSON_leeLaRespuestaDelServidor() {
        String json = "[{\"codigo\":\"NO2\",\"nombre\":\"Dióxido de nitrógeno\",\"formula\":\"NO₂\","
                + "\"descripcion\":\"Gas\",\"fuentes\":\"Tráfico\",\"efectosSalud\":\"Asma\","
                + "\"efectosMedioambiente\":\"Lluvia ácida\",\"valorRecomendado\":25,"
                + "\"periodoRecomendado\":\"24 horas\",\"maximoLegal\":200,\"periodoMaximo\":\"1 hora\","
                + "\"unidad\":\"µg/m³\",\"loMideAeris\":false},"
                + "{\"codigo\":\"O3\",\"nombre\":\"Ozono\",\"valorRecomendado\":100,\"maximoLegal\":null}]";
        List<Contaminante> lista = Contaminante.listaDesdeJSON(json);
        assertEquals(2, lista.size());
        assertEquals("NO₂", lista.get(0).formula);
        assertEquals("200 µg/m³ en 1 hora", lista.get(0).textoMaximo());
        assertFalse(lista.get(0).loMideAeris);
        // Sin «loMideAeris», se supone que el sensor solo mide el ozono
        assertTrue(lista.get(1).loMideAeris);
        assertEquals("—", lista.get(1).textoMaximo());
        assertEquals("", lista.get(1).fuentes);            // nunca el texto «null»
    }

    @Test
    public void listaDesdeJSON_saltaLosMalosYNoFallaConTextoQueNoEsJSON() {
        String json = "[{\"codigo\":\"CO\"},{\"nombre\":\"Sin código\"},3,"
                + "{\"codigo\":\"SO2\",\"nombre\":\"Dióxido de azufre\"}]";
        List<Contaminante> lista = Contaminante.listaDesdeJSON(json);
        assertEquals(1, lista.size());
        assertEquals("SO2", lista.get(0).codigo);
        assertTrue(Contaminante.listaDesdeJSON("<html>error</html>").isEmpty());
        assertTrue(Contaminante.listaDesdeJSON(null).isEmpty());
    }
}
