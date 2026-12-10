// ---------------------------------------------------------------------------
// Fichero:     AlertasMovilTest.java
// Descripción: Pruebas de las alertas en el móvil (T021): qué avisos se
//              notifican, nada con las alertas desactivadas, errores del
//              servidor y qué se arranca al encender el móvil.
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

public class AlertasMovilTest {

    private static Aviso aviso(long id) {
        return new Aviso(Aviso.Tipo.CONTAMINACION, "Contaminación alta", "texto", 1000 * id, "AVISO:" + id,
                "Casa", 38.99, -0.16);
    }

    // Servidor, memoria y notificaciones de mentira
    private static class Falso implements RevisionAlertas.Servidor, RevisionAlertas.Memoria,
            RevisionAlertas.Notificador {
        boolean activadas = true;
        boolean sesionCaducada = false;
        boolean falloUsuario = false;
        boolean falloAvisos = false;
        List<Aviso> enServidor = new ArrayList<>();
        long ultimo = RevisionAlertas.SIN_REVISAR;
        Long pedidoDesde = null;
        Boolean alertasGuardadas = null;
        final Set<String> leidos = new HashSet<>();
        final List<Long> mostrados = new ArrayList<>();
        int quitadas = 0;
        RevisionAlertas.Resultado resultado;

        RevisionAlertas.Resultado revisar() {
            mostrados.clear();
            RevisionAlertas.revisar(this, this, this, r -> resultado = r);
            return resultado;
        }

        @Override
        public void pedirUsuario(LogicaFakePerfil.RespuestaUsuario respuesta) {
            if (sesionCaducada) {
                respuesta.sesionCaducada();
            } else if (falloUsuario) {
                respuesta.error("sin conexión");
            } else {
                respuesta.usuarioObtenido(new DatosUsuario("Ana", "P", "ana@x.es", "usuario", activadas,
                        "", "", ""));
            }
        }

        @Override
        public void pedirAvisos(long desdeId, LogicaFakeAvisos.RespuestaAvisos respuesta) {
            pedidoDesde = desdeId;
            if (falloAvisos) {
                respuesta.error("sin conexión");
                return;
            }
            List<Aviso> nuevos = new ArrayList<>();
            for (Aviso a : enServidor) {
                if (a.idServidor() > desdeId) {
                    nuevos.add(a);
                }
            }
            respuesta.avisosObtenidos(nuevos);
        }

        @Override
        public long ultimoAviso() {
            return ultimo;
        }

        @Override
        public void guardarUltimoAviso(long idAviso) {
            ultimo = idAviso;
        }

        @Override
        public Set<String> leidos() {
            return leidos;
        }

        @Override
        public void guardarAlertas(boolean valor) {
            alertasGuardadas = valor;
        }

        @Override
        public void mostrar(Aviso a) {
            mostrados.add(a.idServidor());
        }

        @Override
        public void quitarTodas() {
            quitadas++;
        }
    }

    @Test
    public void laPrimeraVez_noNotificaLosAtrasados() {
        Falso f = new Falso();
        f.enServidor.add(aviso(7));
        assertEquals(RevisionAlertas.Resultado.HECHO, f.revisar());
        assertTrue(f.mostrados.isEmpty());
        assertEquals(7, f.ultimo);
    }

    @Test
    public void unAvisoNuevo_seNotificaUnaSolaVez() {
        Falso f = new Falso();
        f.revisar();                       // sin avisos: empieza en 0
        f.enServidor.add(aviso(3));
        f.revisar();
        assertEquals(Arrays.asList(3L), f.mostrados);
        f.revisar();
        assertTrue(f.mostrados.isEmpty());
        assertEquals(Long.valueOf(3), f.pedidoDesde);
    }

    @Test
    public void conLasAlertasDesactivadas_noNotificaYQuitaLasQueHay() {
        Falso f = new Falso();
        f.ultimo = 1;
        f.activadas = false;
        f.enServidor.add(aviso(2));
        assertEquals(RevisionAlertas.Resultado.HECHO, f.revisar());
        assertTrue(f.mostrados.isEmpty());
        assertEquals(1, f.quitadas);
        assertEquals(Boolean.FALSE, f.alertasGuardadas);
        f.activadas = true;                // al activarlas no llega el atrasado
        f.revisar();
        assertTrue(f.mostrados.isEmpty());
    }

    @Test
    public void losLeidosNoSeNotifican() {
        Falso f = new Falso();
        f.ultimo = 0;
        f.enServidor.add(aviso(1));
        f.enServidor.add(aviso(2));
        f.leidos.add("AVISO:1");
        f.revisar();
        assertEquals(Arrays.asList(2L), f.mostrados);
    }

    @Test
    public void conMuchos_soloLosMasRecientesYElUltimoAlFinal() {
        List<Aviso> avisos = new ArrayList<>();
        for (long id = 1; id <= 8; id++) {
            avisos.add(aviso(id));
        }
        List<Long> ids = new ArrayList<>();
        for (Aviso a : RevisionAlertas.paraNotificar(avisos, 0, new HashSet<>())) {
            ids.add(a.idServidor());
        }
        assertEquals(Arrays.asList(4L, 5L, 6L, 7L, 8L), ids);
    }

    @Test
    public void sinConexion_reintentaYNoAvanza() {
        Falso f = new Falso();
        f.ultimo = 4;
        f.falloUsuario = true;
        assertEquals(RevisionAlertas.Resultado.REINTENTAR, f.revisar());
        f.falloUsuario = false;
        f.falloAvisos = true;
        assertEquals(RevisionAlertas.Resultado.REINTENTAR, f.revisar());
        assertEquals(4, f.ultimo);
    }

    @Test
    public void sesionCaducada_loDice() {
        Falso f = new Falso();
        f.sesionCaducada = true;
        assertEquals(RevisionAlertas.Resultado.SIN_SESION, f.revisar());
    }

    @Test
    public void pedirDesdeUnAviso_usaEseCursor() {
        List<Long> pedidos = new ArrayList<>();
        LogicaFakeAvisos.obtenerAvisos((desdeId, respuesta) -> {
            pedidos.add(desdeId);
            respuesta.callback(200, "[]");
        }, 42, new LogicaFakeAvisos.RespuestaAvisos() {
            @Override
            public void avisosObtenidos(List<Aviso> avisos) {
            }

            @Override
            public void sesionCaducada() {
            }

            @Override
            public void error(String mensaje) {
            }
        });
        assertEquals(Arrays.asList(42L), pedidos);
    }

    @Test
    public void idServidor_soloEnLosDelServidor() {
        assertEquals(12, aviso(12).idServidor());
        assertEquals(0, new Aviso(Aviso.Tipo.DESCONECTADO, "t", "x", 5).idServidor());
    }

    @Test
    public void arranque_sinSesionNada() {
        PlanArranque plan = PlanArranque.para(false, true, true, true);
        assertFalse(plan.alertas);
        assertFalse(plan.mediciones);
    }

    @Test
    public void arranque_conSensorYPermisos_alertasYMediciones() {
        PlanArranque plan = PlanArranque.para(true, true, true, true);
        assertTrue(plan.alertas);
        assertTrue(plan.mediciones);
    }

    @Test
    public void arranque_sinSensorOSinPermisos_soloAlertas() {
        assertFalse(PlanArranque.para(true, false, true, true).mediciones);
        assertFalse(PlanArranque.para(true, true, false, true).mediciones);
        assertFalse(PlanArranque.para(true, true, true, false).mediciones);
        assertTrue(PlanArranque.para(true, true, true, false).alertas);
    }
}
