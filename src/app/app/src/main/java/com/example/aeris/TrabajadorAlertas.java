// ---------------------------------------------------------------------------
// Fichero:     TrabajadorAlertas.java
// Descripción: Trabajo en segundo plano (WorkManager) que busca alertas nuevas
//              aunque la app esté cerrada: cada 15 minutos (el mínimo de
//              Android) y además al abrir Inicio, tras enviar una medición y al
//              encender el móvil. La decisión la toma RevisionAlertas. Diseño
//              en doc/app_design.md. Tarea T021 (H015).
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.util.Set;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;

// TrabajadorAlertas class: runs one check of alerts in the background.
public class TrabajadorAlertas extends Worker {

    private static final String TRABAJO_PERIODICO = "alertas";
    private static final String TRABAJO_AHORA = "alertas-ahora";
    private static final String PREFERENCIAS = "alertas_movil";
    private static final String CLAVE_ULTIMO = "ultimo:";       // + correo de la cuenta
    private static final long MINUTOS_ENTRE_REVISIONES = 15;
    private static final long SEGUNDOS_MAXIMOS = 90;
    private static final Object UNA_A_LA_VEZ = new Object();

    public TrabajadorAlertas(@NonNull Context contexto, @NonNull WorkerParameters parametros) {
        super(contexto, parametros);
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> programar() -->
    // What it does: leaves the periodic check scheduled (if it already is,
    //               nothing changes) and asks for one now. WorkManager keeps
    //               them after closing the app and after restarting the phone.
    // -----------------------------------------------------------------------
    static void programar(Context contexto) {
        PeriodicWorkRequest periodico = new PeriodicWorkRequest.Builder(
                TrabajadorAlertas.class, MINUTOS_ENTRE_REVISIONES, TimeUnit.MINUTES)
                .setConstraints(conRed())
                .build();
        WorkManager.getInstance(contexto).enqueueUniquePeriodicWork(
                TRABAJO_PERIODICO, ExistingPeriodicWorkPolicy.KEEP, periodico);
        comprobarYa(contexto);
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> comprobarYa() -->
    // What it does: one check as soon as there is connection.
    // -----------------------------------------------------------------------
    static void comprobarYa(Context contexto) {
        OneTimeWorkRequest ahora = new OneTimeWorkRequest.Builder(TrabajadorAlertas.class)
                .setConstraints(conRed())
                .build();
        WorkManager.getInstance(contexto).enqueueUniqueWork(TRABAJO_AHORA, ExistingWorkPolicy.REPLACE, ahora);
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> cancelar() -->
    // What it does: stops checking, removes the notifications and forgets how
    //               far it had got (log out).
    // -----------------------------------------------------------------------
    static void cancelar(Context contexto) {
        WorkManager gestor = WorkManager.getInstance(contexto);
        gestor.cancelUniqueWork(TRABAJO_PERIODICO);
        gestor.cancelUniqueWork(TRABAJO_AHORA);
        NotificacionesAlertas.quitarTodas(contexto);
        preferencias(contexto).edit().clear().apply();
    }

    private static Constraints conRed() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    // -----------------------------------------------------------------------
    // --> doWork() --> Result       (lo llama WorkManager en un hilo de fondo)
    // What it does: runs RevisionAlertas and waits for it. Without session it
    //               does nothing; with the session expired it stops checking
    //               until the user enters again.
    // -----------------------------------------------------------------------
    @NonNull
    @Override
    public Result doWork() {
        synchronized (UNA_A_LA_VEZ) {
            Context contexto = getApplicationContext();
            String token = Sesion.token(contexto);
            if (token == null) {
                return Result.success();
            }
            CountDownLatch espera = new CountDownLatch(1);
            AtomicReference<RevisionAlertas.Resultado> resultado =
                    new AtomicReference<>(RevisionAlertas.Resultado.REINTENTAR);
            // en el hilo principal, donde PeticionarioREST entrega las respuestas
            new Handler(Looper.getMainLooper()).post(() -> RevisionAlertas.revisar(
                    servidor(token), memoria(contexto, token), notificador(contexto, token), fin -> {
                        resultado.set(fin);
                        espera.countDown();
                    }));
            try {
                if (!espera.await(SEGUNDOS_MAXIMOS, TimeUnit.SECONDS)) {
                    return Result.retry();
                }
            } catch (InterruptedException parado) {
                Thread.currentThread().interrupt();
                return Result.retry();
            }
            switch (resultado.get()) {
                case HECHO:
                    return Result.success();
                case SIN_SESION:
                    if (sigueLaSesion(contexto, token)) {
                        cancelar(contexto);
                    }
                    return Result.success();
                default:
                    return Result.retry();
            }
        }
    }

    // si mientras se pedía se ha cerrado sesión (o entrado otro), la respuesta ya no vale
    private static boolean sigueLaSesion(Context contexto, String token) {
        return token.equals(Sesion.token(contexto));
    }

    private static RevisionAlertas.Servidor servidor(String token) {
        return new RevisionAlertas.Servidor() {
            @Override
            public void pedirUsuario(LogicaFakePerfil.RespuestaUsuario respuesta) {
                new LogicaFakePerfil().obtenerUsuario(token, respuesta);
            }

            @Override
            public void pedirAvisos(long desdeId, LogicaFakeAvisos.RespuestaAvisos respuesta) {
                new LogicaFakeAvisos().obtenerAvisos(token, desdeId, respuesta);
            }
        };
    }

    private static RevisionAlertas.Memoria memoria(Context contexto, String token) {
        String clave = CLAVE_ULTIMO + Sesion.correoActual(contexto);
        return new RevisionAlertas.Memoria() {
            @Override
            public long ultimoAviso() {
                return preferencias(contexto).getLong(clave, RevisionAlertas.SIN_REVISAR);
            }

            @Override
            public void guardarUltimoAviso(long idAviso) {
                if (sigueLaSesion(contexto, token)) {
                    preferencias(contexto).edit().putLong(clave, idAviso).apply();
                }
            }

            @Override
            public Set<String> leidos() {
                return AvisosLeidos.leer(contexto);
            }

            @Override
            public void guardarAlertas(boolean activadas) {
                if (sigueLaSesion(contexto, token)) {
                    Sesion.guardarAlertas(contexto, activadas);
                }
            }
        };
    }

    private static RevisionAlertas.Notificador notificador(Context contexto, String token) {
        return new RevisionAlertas.Notificador() {
            @Override
            public void mostrar(Aviso aviso) {
                if (sigueLaSesion(contexto, token)) {
                    NotificacionesAlertas.mostrar(contexto, aviso);
                }
            }

            @Override
            public void quitarTodas() {
                NotificacionesAlertas.quitarTodas(contexto);
            }
        };
    }

    private static SharedPreferences preferencias(Context contexto) {
        return contexto.getSharedPreferences(PREFERENCIAS, Context.MODE_PRIVATE);
    }
}
