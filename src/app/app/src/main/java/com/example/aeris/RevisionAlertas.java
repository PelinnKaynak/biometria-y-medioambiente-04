// ---------------------------------------------------------------------------
// Fichero:     RevisionAlertas.java
// Descripción: Decide qué avisos del servidor se enseñan como notificación en
//              el móvil: mira si el usuario tiene las alertas activadas (GET
//              /usuarioActual), pide los avisos nuevos (GET /avisos?desdeId=) y
//              recuerda hasta cuál ha llegado. No usa Android: lo prueban los
//              tests. Diseño en doc/app_design.md. Tarea T021 (H015).
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

// RevisionAlertas class: one check for new alerts.
public final class RevisionAlertas {

    // Como mucho estas notificaciones de una vez: las más recientes
    static final int MAX_NOTIFICACIONES = 5;
    // Valor del último aviso cuando todavía no se ha mirado nunca
    static final long SIN_REVISAR = -1;

    public enum Resultado {
        HECHO,
        REINTENTAR,     // sin conexión o fallo del servidor
        SIN_SESION      // 401
    }

    // Las dos llamadas al servidor (se cambian en los tests)
    interface Servidor {
        void pedirUsuario(LogicaFakePerfil.RespuestaUsuario respuesta);
        void pedirAvisos(long desdeId, LogicaFakeAvisos.RespuestaAvisos respuesta);
    }

    // Lo que se recuerda en el teléfono
    interface Memoria {
        long ultimoAviso();                         // SIN_REVISAR la primera vez
        void guardarUltimoAviso(long idAviso);
        Set<String> leidos();
        void guardarAlertas(boolean activadas);
    }

    // Las notificaciones del teléfono
    interface Notificador {
        void mostrar(Aviso aviso);
        void quitarTodas();
    }

    interface Fin {
        void terminado(Resultado resultado);
    }

    private RevisionAlertas() {
    }

    // -----------------------------------------------------------------------
    // servidor: Servidor, memoria: Memoria, notificador: Notificador, fin: Fin
    //     --> revisar() -->
    // What it does: asks the user (to know if alerts are on) and the avisos
    //               after the last one seen. With alerts off it shows nothing
    //               and removes the ones shown. The first time it only
    //               remembers where it is (old avisos are not notified). If
    //               not, it shows the new unread ones.
    // -----------------------------------------------------------------------
    static void revisar(Servidor servidor, Memoria memoria, Notificador notificador, Fin fin) {
        servidor.pedirUsuario(new LogicaFakePerfil.RespuestaUsuario() {
            @Override
            public void usuarioObtenido(DatosUsuario datos) {
                memoria.guardarAlertas(datos.alertas);
                if (!datos.alertas) {
                    notificador.quitarTodas();
                }
                revisarAvisos(datos.alertas, servidor, memoria, notificador, fin);
            }

            @Override
            public void sesionCaducada() {
                fin.terminado(Resultado.SIN_SESION);
            }

            @Override
            public void error(String mensaje) {
                fin.terminado(Resultado.REINTENTAR);
            }
        });
    }

    private static void revisarAvisos(boolean activadas, Servidor servidor, Memoria memoria,
                                      Notificador notificador, Fin fin) {
        long anterior = memoria.ultimoAviso();
        servidor.pedirAvisos(Math.max(0, anterior), new LogicaFakeAvisos.RespuestaAvisos() {
            @Override
            public void avisosObtenidos(List<Aviso> avisos) {
                if (activadas && anterior != SIN_REVISAR) {
                    for (Aviso aviso : paraNotificar(avisos, anterior, memoria.leidos())) {
                        notificador.mostrar(aviso);
                    }
                }
                // también con las alertas apagadas: al activarlas no llegan de golpe los atrasados
                memoria.guardarUltimoAviso(mayorId(avisos, Math.max(0, anterior)));
                fin.terminado(Resultado.HECHO);
            }

            @Override
            public void sesionCaducada() {
                fin.terminado(Resultado.SIN_SESION);
            }

            @Override
            public void error(String mensaje) {
                fin.terminado(Resultado.REINTENTAR);
            }
        });
    }

    // -----------------------------------------------------------------------
    // avisos: [Aviso], ultimo: Z, leidos: {Text} --> paraNotificar() --x
    // [Aviso] <--
    // What it does: the avisos after «ultimo» that are not read, at most
    //               MAX_NOTIFICACIONES (the newest), from the oldest to the
    //               newest so the newest ends on top.
    // -----------------------------------------------------------------------
    static List<Aviso> paraNotificar(List<Aviso> avisos, long ultimo, Set<String> leidos) {
        List<Aviso> nuevos = new ArrayList<>();
        for (Aviso aviso : avisos) {
            if (aviso.idServidor() > ultimo && !leidos.contains(aviso.clave)) {
                nuevos.add(aviso);
            }
        }
        Collections.sort(nuevos, (a, b) -> Long.compare(b.idServidor(), a.idServidor()));
        if (nuevos.size() > MAX_NOTIFICACIONES) {
            nuevos = new ArrayList<>(nuevos.subList(0, MAX_NOTIFICACIONES));
        }
        Collections.reverse(nuevos);
        return nuevos;
    }

    private static long mayorId(List<Aviso> avisos, long minimo) {
        long mayor = minimo;
        for (Aviso aviso : avisos) {
            mayor = Math.max(mayor, aviso.idServidor());
        }
        return mayor;
    }
}
