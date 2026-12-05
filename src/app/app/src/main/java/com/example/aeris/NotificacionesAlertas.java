// ---------------------------------------------------------------------------
// Fichero:     NotificacionesAlertas.java
// Descripción: Las notificaciones de alerta del móvil (canal «Alertas de
//              contaminación»). Al tocar una se abre el mapa de su zona, con
//              Inicio detrás, y el aviso queda leído. Diseño en
//              doc/app_design.md. Tarea T021 (H015).
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.TaskStackBuilder;
import android.content.Context;
import android.content.Intent;
import android.service.notification.StatusBarNotification;
import android.util.Log;

import androidx.core.app.NotificationCompat;

// NotificacionesAlertas class: shows and removes the alert notifications.
final class NotificacionesAlertas {

    private static final String CANAL = "alertas";
    private static final String MARCA = "alerta";       // para distinguirlas de la de medir

    private NotificacionesAlertas() {
    }

    // -----------------------------------------------------------------------
    // contexto: Context, aviso: Aviso --> mostrar() -->
    // What it does: shows the notification of one aviso of the server (the
    //               same aviso always uses the same one, so it is not repeated).
    // -----------------------------------------------------------------------
    static void mostrar(Context contexto, Aviso aviso) {
        NotificationManager gestor = contexto.getSystemService(NotificationManager.class);
        NotificationChannel canal = new NotificationChannel(CANAL,
                contexto.getString(R.string.alertas_canal), NotificationManager.IMPORTANCE_HIGH);
        canal.setDescription(contexto.getString(R.string.alertas_canal_descripcion));
        gestor.createNotificationChannel(canal);

        int id = (int) aviso.idServidor();
        NotificationCompat.Builder notificacion = new NotificationCompat.Builder(contexto, CANAL)
                .setSmallIcon(R.drawable.ic_alerta)
                .setContentTitle(aviso.titulo)
                .setContentText(aviso.texto)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(aviso.texto))
                .setWhen(aviso.momento)
                .setShowWhen(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_STATUS)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true)
                .setContentIntent(alTocar(contexto, aviso, id));
        try {
            gestor.notify(MARCA, id, notificacion.build());
        } catch (SecurityException sinPermiso) {
            Log.w("NotificacionesAlertas", "sin permiso de notificaciones");
        }
    }

    // Inicio y, encima, el mapa de la zona (sin coordenadas, solo Inicio)
    private static PendingIntent alTocar(Context contexto, Aviso aviso, int id) {
        TaskStackBuilder pila = TaskStackBuilder.create(contexto)
                .addNextIntent(new Intent(contexto, InicioActivity.class));
        if (aviso.tieneZona()) {
            pila.addNextIntent(MapaAvisoActivity.intentPara(contexto, aviso)
                    .putExtra(MapaAvisoActivity.EXTRA_CLAVE_LEIDO, aviso.clave));
        }
        return pila.getPendingIntent(id, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    // -----------------------------------------------------------------------
    // contexto: Context --> quitarTodas() -->
    // What it does: removes the alert notifications that are on screen.
    // -----------------------------------------------------------------------
    static void quitarTodas(Context contexto) {
        NotificationManager gestor = contexto.getSystemService(NotificationManager.class);
        for (StatusBarNotification activa : gestor.getActiveNotifications()) {
            if (MARCA.equals(activa.getTag())) {
                gestor.cancel(MARCA, activa.getId());
            }
        }
    }
}
