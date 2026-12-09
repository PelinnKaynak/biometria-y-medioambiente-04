// ---------------------------------------------------------------------------
// Fichero:     CapaManchas.java
// Descripción: Capa de osmdroid con una mancha difuminada del color del nivel
//              alrededor de cada medición, como en el mapa de la web
//              (web_publica/js/inicio.js: círculo de 55 px al 60 % con
//              blur(20px)). Mide lo mismo en pantalla con cualquier zoom.
//              Cuando se ven las celdas de la capa interpolada, los sensores
//              ciudadanos no llevan mancha para no taparlas; las estaciones
//              oficiales sí (no entran en la interpolación).
//              Diseño en doc/app_design.md. Tareas T013, T014, T033.
// Autores:     Equipo 04 – SenseTech
// Fecha:       09/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Point;
import android.graphics.RadialGradient;
import android.graphics.Shader;

import org.osmdroid.util.GeoPoint;
import org.osmdroid.views.MapView;
import org.osmdroid.views.overlay.Overlay;

import java.util.ArrayList;
import java.util.List;

// CapaManchas class: the soft coloured blobs under the points.
public class CapaManchas extends Overlay {

    static final float RADIO_DP = 75f;                 // 55 px del círculo + el difuminado de la web
    static final int OPACIDAD_CENTRO = 0x82;           // 0,6 × 0,85 de la web ≈ 51 %

    // Si ahora se ven las celdas de la capa interpolada (lo sabe la pantalla)
    public interface HayCeldas {
        // --> hayCeldas() --> B
        boolean hayCeldas();
    }

    // Mancha = ( latitud: R, longitud: R, color: Z, oficial: B )
    static final class Mancha {
        final GeoPoint posicion;
        final int color;
        final boolean oficial;

        Mancha(double latitud, double longitud, int color, boolean oficial) {
            this.posicion = new GeoPoint(latitud, longitud);
            this.color = color;
            this.oficial = oficial;
        }
    }

    private final float radio;
    private final HayCeldas celdas;
    private final Paint pincel = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Point centro = new Point();
    private List<Mancha> manchas = new ArrayList<>();

    public CapaManchas(float densidad, HayCeldas celdas) {
        this.radio = RADIO_DP * densidad;
        this.celdas = celdas;
        pincel.setStyle(Paint.Style.FILL);
    }

    // -----------------------------------------------------------------------
    // nuevas: Lista<Mancha> --> cambiar() -->
    // -----------------------------------------------------------------------
    public void cambiar(List<Mancha> nuevas) {
        manchas = nuevas == null ? new ArrayList<>() : nuevas;
    }

    // -----------------------------------------------------------------------
    // lienzo: Canvas, vista: MapView, sombra: B --> draw() -->
    // What it does: a radial gradient of the colour of the level, solid in
    //               the middle and fading to nothing at the edge.
    // -----------------------------------------------------------------------
    @Override
    public void draw(Canvas lienzo, MapView vista, boolean sombra) {
        if (sombra || !isEnabled() || manchas.isEmpty()) {
            return;
        }
        boolean hayCeldas = celdas.hayCeldas();
        for (Mancha m : manchas) {
            if (!CapasMapa.llevaMancha(m.oficial, hayCeldas)) {
                continue;
            }
            vista.getProjection().toPixels(m.posicion, centro);
            int rgb = m.color & 0x00FFFFFF;
            pincel.setShader(new RadialGradient(centro.x, centro.y, radio,
                    new int[] { rgb | (OPACIDAD_CENTRO << 24), rgb | ((OPACIDAD_CENTRO * 3 / 4) << 24), rgb },
                    new float[] { 0f, 0.45f, 1f }, Shader.TileMode.CLAMP));
            lienzo.drawCircle(centro.x, centro.y, radio, pincel);
        }
    }
}
