// ---------------------------------------------------------------------------
// Fichero:     UmbralAlertaTest.java
// Descripción: Tests JUnit de la lógica de Umbral de alerta (T022 · H015):
//              valores por modo, validación de umbral personalizado y cálculo
//              de avisos con umbral elegido.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Collections;
import java.util.List;

public class UmbralAlertaTest {

    @Test
    public void valorPara_devuelve100EnRecomendadoY180EnMaximo() {
        assertEquals(100.0, UmbralAlerta.valorPara(UmbralAlerta.Modo.RECOMENDADO, 250.0), 0.001);
        assertEquals(180.0, UmbralAlerta.valorPara(UmbralAlerta.Modo.MAXIMO_PERMITIDO, 50.0), 0.001);
    }

    @Test
    public void valorPara_personalizadoUsaElValorSiEsValido_ySiNoElMaximo() {
        assertEquals(135.5, UmbralAlerta.valorPara(UmbralAlerta.Modo.PERSONALIZADO, 135.5), 0.001);
        assertEquals(180.0, UmbralAlerta.valorPara(UmbralAlerta.Modo.PERSONALIZADO, 0.0), 0.001);
        assertEquals(180.0, UmbralAlerta.valorPara(UmbralAlerta.Modo.PERSONALIZADO, 600.0), 0.001);
    }

    @Test
    public void modoDesdeTexto_resuelveModosConocidosYDesconocidos() {
        assertEquals(UmbralAlerta.Modo.RECOMENDADO, UmbralAlerta.modoDesdeTexto("RECOMENDADO"));
        assertEquals(UmbralAlerta.Modo.PERSONALIZADO, UmbralAlerta.modoDesdeTexto("PERSONALIZADO"));
        assertEquals(UmbralAlerta.Modo.MAXIMO_PERMITIDO, UmbralAlerta.modoDesdeTexto("MAXIMO_PERMITIDO"));
        assertEquals(UmbralAlerta.Modo.MAXIMO_PERMITIDO, UmbralAlerta.modoDesdeTexto(null));
        assertEquals(UmbralAlerta.Modo.MAXIMO_PERMITIDO, UmbralAlerta.modoDesdeTexto("OTRO"));
    }

    @Test
    public void validador_rechazaVacioNoNumericoYFueraDeRango() {
        assertNotNull(ValidadorUmbral.validar(null));
        assertNotNull(ValidadorUmbral.validar(""));
        assertNotNull(ValidadorUmbral.validar("   "));
        assertNotNull(ValidadorUmbral.validar("abc"));
        assertNotNull(ValidadorUmbral.validar("0"));
        assertNotNull(ValidadorUmbral.validar("-10"));
        assertNotNull(ValidadorUmbral.validar("500.1"));
        assertNotNull(ValidadorUmbral.validar("NaN"));
    }

    @Test
    public void validador_aceptaValoresValidosConPuntoYComa() {
        assertNull(ValidadorUmbral.validar("1"));
        assertNull(ValidadorUmbral.validar("100"));
        assertNull(ValidadorUmbral.validar("180"));
        assertNull(ValidadorUmbral.validar("500"));
        assertNull(ValidadorUmbral.validar(" 125,5 "));
        assertEquals(125.5, ValidadorUmbral.parsear(" 125,5 "), 0.001);
    }

    @Test
    public void aviso_superaUmbralPersonalizado_generaAvisoSoloSiSupera() {
        long ahora = 1_700_000_000_000L;
        Medicion medicion110 = new Medicion(110.0, ahora - 60_000L);

        // Con el máximo permitido (180) no salta
        List<Aviso> sinAviso = Aviso.calcular(Collections.singletonList(medicion110), true, ahora, 180.0);
        assertTrue(sinAviso.isEmpty());

        // Con el recomendado (100) sí salta el aviso de contaminación
        List<Aviso> conAviso = Aviso.calcular(Collections.singletonList(medicion110), true, ahora, 100.0);
        assertEquals(1, conAviso.size());
        assertEquals(Aviso.Tipo.CONTAMINACION, conAviso.get(0).tipo);
    }
}
