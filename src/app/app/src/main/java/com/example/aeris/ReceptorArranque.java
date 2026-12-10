// ---------------------------------------------------------------------------
// Fichero:     ReceptorArranque.java
// Descripción: Al encender el móvil (o actualizar la app) vuelve a buscar
//              alertas y a recibir las mediciones sin que el usuario abra la
//              app. Diseño en doc/app_design.md. Tarea T021 (H015).
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

// ReceptorArranque class: restarts the background work after a reboot.
public class ReceptorArranque extends BroadcastReceiver {

    // -----------------------------------------------------------------------
    // contexto: Context, intent: Intent --> onReceive() -->   (lo llama Android)
    // What it does: starts what PlanArranque says.
    // -----------------------------------------------------------------------
    @Override
    public void onReceive(Context contexto, Intent intent) {
        String accion = intent.getAction();
        if (!Intent.ACTION_BOOT_COMPLETED.equals(accion) && !Intent.ACTION_MY_PACKAGE_REPLACED.equals(accion)) {
            return;
        }
        PlanArranque plan = PlanArranque.para(Sesion.haySesion(contexto), Sesion.numeroSerie(contexto) != null,
                PermisosMedicion.concedidos(contexto), PermisosMedicion.ubicacionSiempre(contexto));
        if (plan.alertas) {
            TrabajadorAlertas.programar(contexto);
        }
        if (plan.mediciones) {
            ServicioMediciones.iniciar(contexto);
        }
    }
}
