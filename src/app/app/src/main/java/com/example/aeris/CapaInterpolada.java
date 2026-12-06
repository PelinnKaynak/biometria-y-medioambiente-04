// ---------------------------------------------------------------------------
// Fichero:     CapaInterpolada.java
// Descripción: Capa de osmdroid que pinta las celdas de GET /mapa/interpolado
//              (MapaInterpolado) como cuadrados semitransparentes del color
//              de su nivel, debajo de los puntos de las mediciones. Fuera de
//              las celdas (más de 50 m de una medición) no pinta nada.
//              Diseño en doc/app_design.md. Tarea T014 · H014, H022.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Point;

import org.osmdroid.util.GeoPoint;
import org.osmdroid.views.MapView;
import org.osmdroid.views.Projection;
import org.osmdroid.views.overlay.Overlay;

// CapaInterpolada class: the coloured zone around the measurements.
public class CapaInterpolada extends Overlay {

    static final int OPACIDAD = 0x8C;                 // 55 %: el mapa se sigue leyendo debajo

    // Color de cada valor (lo da la pantalla según la escala elegida)
    public interface Colores {
        // valor: R --> color() --> Z
        int color(double valor);
    }

    private final Colores colores;
    private final Paint pincel = new Paint();
    private final GeoPoint esquina = new GeoPoint(0.0, 0.0);
    private final Point arribaIzquierda = new Point();
    private final Point abajoDerecha = new Point();
    private MapaInterpolado mapa = MapaInterpolado.vacio();

    public CapaInterpolada(Colores colores) {
        this.colores = colores;
        pincel.setStyle(Paint.Style.FILL);
        pincel.setAntiAlias(false);                   // sin bordes suaves: las celdas se tocan sin rayas
    }

    // -----------------------------------------------------------------------
    // nuevo: MapaInterpolado --> cambiar() -->
    // -----------------------------------------------------------------------
    public void cambiar(MapaInterpolado nuevo) {
        mapa = nuevo == null ? MapaInterpolado.vacio() : nuevo;
    }

    public MapaInterpolado mapa() {
        return mapa;
    }

    // -----------------------------------------------------------------------
    // lienzo: Canvas, vista: MapView, sombra: B --> draw() -->
    // What it does: one rectangle per cell, of the colour of its level with
    //               55 % opacity. At least 1 px so it is seen when the map is
    //               far away.
    // -----------------------------------------------------------------------
    @Override
    public void draw(Canvas lienzo, MapView vista, boolean sombra) {
        if (sombra || !isEnabled() || mapa.celdas.isEmpty()) {
            return;
        }
        Projection proyeccion = vista.getProjection();
        double mitadAlto = mapa.altoGrados() / 2;
        for (MapaInterpolado.Celda c : mapa.celdas) {
            double mitadAncho = mapa.anchoGrados(c.latitud) / 2;
            esquina.setCoords(c.latitud + mitadAlto, c.longitud - mitadAncho);
            proyeccion.toPixels(esquina, arribaIzquierda);
            esquina.setCoords(c.latitud - mitadAlto, c.longitud + mitadAncho);
            proyeccion.toPixels(esquina, abajoDerecha);
            int derecha = Math.max(abajoDerecha.x, arribaIzquierda.x + 1);
            int abajo = Math.max(abajoDerecha.y, arribaIzquierda.y + 1);
            int color = colores.color(c.valor);
            pincel.setColor((color & 0x00FFFFFF) | (OPACIDAD << 24));
            lienzo.drawRect(arribaIzquierda.x, arribaIzquierda.y, derecha, abajo, pincel);
        }
    }
}
