// ---------------------------------------------------------------------------
// Fichero:     PasosTutorialTest.java
// Descripción: Tests JUnit de la lógica del tutorial de bienvenida (T001 del
//              Sprint 4): orden de los 10 pasos y sus pantallas, avanzar y
//              retroceder, el texto «Paso X de 10 · …» y cuándo empieza solo.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class PasosTutorialTest {

    @Test
    public void tieneDiezPasosEnLasPantallasDeFigma() {
        assertEquals(10, PasosTutorial.TOTAL);
        assertEquals(PasosTutorial.Pantalla.INICIO, PasosTutorial.pantallaDe(0));
        assertEquals(PasosTutorial.Pantalla.INICIO, PasosTutorial.pantallaDe(2));
        assertEquals(PasosTutorial.Pantalla.MAPA, PasosTutorial.pantallaDe(3));
        assertEquals(PasosTutorial.Pantalla.MAPA, PasosTutorial.pantallaDe(4));
        assertEquals(PasosTutorial.Pantalla.MIS_DATOS, PasosTutorial.pantallaDe(5));
        assertEquals(PasosTutorial.Pantalla.INFO, PasosTutorial.pantallaDe(6));
        assertEquals(PasosTutorial.Pantalla.PERFIL, PasosTutorial.pantallaDe(7));
        assertEquals(PasosTutorial.Pantalla.PERFIL, PasosTutorial.pantallaDe(9));
    }

    @Test
    public void pantallaDe_pasoQueNoExisteEsNull() {
        assertNull(PasosTutorial.pantallaDe(-1));
        assertNull(PasosTutorial.pantallaDe(10));
    }

    @Test
    public void siguiente_avanzaYDespuesDelUltimoTermina() {
        assertEquals(1, PasosTutorial.siguiente(0));
        assertEquals(9, PasosTutorial.siguiente(8));
        assertEquals(PasosTutorial.NINGUNO, PasosTutorial.siguiente(9));
        assertEquals(PasosTutorial.NINGUNO, PasosTutorial.siguiente(PasosTutorial.NINGUNO));
    }

    @Test
    public void anterior_retrocedeYEnElPrimeroSeQueda() {
        assertEquals(4, PasosTutorial.anterior(5));
        assertEquals(0, PasosTutorial.anterior(1));
        assertEquals(0, PasosTutorial.anterior(0));
        assertEquals(PasosTutorial.NINGUNO, PasosTutorial.anterior(15));
    }

    @Test
    public void primeroSinAtras_ultimoConEmpezar() {
        assertTrue(PasosTutorial.esPrimero(0));
        assertFalse(PasosTutorial.esPrimero(1));
        assertTrue(PasosTutorial.esUltimo(9));
        assertFalse(PasosTutorial.esUltimo(8));
    }

    @Test
    public void textoPaso_comoEnFigma() {
        assertEquals("Paso 1 de 10 · Inicio", PasosTutorial.textoPaso(0));
        assertEquals("Paso 4 de 10 · Mapa", PasosTutorial.textoPaso(3));
        assertEquals("Paso 6 de 10 · Mis datos", PasosTutorial.textoPaso(5));
        assertEquals("Paso 7 de 10 · Información", PasosTutorial.textoPaso(6));
        assertEquals("Paso 10 de 10 · Perfil", PasosTutorial.textoPaso(9));
        assertEquals("", PasosTutorial.textoPaso(10));
    }

    @Test
    public void debeEmpezar_soloPendienteSinPasoYEnInicio() {
        assertTrue(PasosTutorial.debeEmpezar(true, PasosTutorial.NINGUNO, PasosTutorial.Pantalla.INICIO));
        // Ya terminado o saltado: no vuelve a salir solo
        assertFalse(PasosTutorial.debeEmpezar(false, PasosTutorial.NINGUNO, PasosTutorial.Pantalla.INICIO));
        // Ya en curso: sigue en su paso, no empieza de nuevo
        assertFalse(PasosTutorial.debeEmpezar(true, 3, PasosTutorial.Pantalla.INICIO));
        // El paso 1 está en Inicio, no empieza en otra pantalla
        assertFalse(PasosTutorial.debeEmpezar(true, PasosTutorial.NINGUNO, PasosTutorial.Pantalla.MAPA));
    }

    @Test
    public void tocaEn_soloEnLaPantallaDelPaso() {
        assertTrue(PasosTutorial.tocaEn(3, PasosTutorial.Pantalla.MAPA));
        assertFalse(PasosTutorial.tocaEn(3, PasosTutorial.Pantalla.INICIO));
        assertFalse(PasosTutorial.tocaEn(PasosTutorial.NINGUNO, PasosTutorial.Pantalla.INICIO));
    }
}
