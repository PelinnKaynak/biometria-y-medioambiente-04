// ---------------------------------------------------------------------------
// Fichero:     CapaTutorial.java
// Descripción: Capa del tutorial de bienvenida (T001 del Sprint 4), como en
//              Figma («tutorial · 1» a «tutorial · 10»): oscurece la pantalla,
//              deja a la vista la parte que se explica con un borde blanco y
//              pone encima o debajo la tarjeta con el paso, el texto, los
//              puntos y los botones «Atrás», «Siguiente» y «Saltar tutorial».
//              Se pone por encima de la pantalla sin tocar su layout.
//              Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.GradientDrawable;
import android.view.LayoutInflater;
import android.view.View;
import android.view.ViewTreeObserver;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.content.ContextCompat;

import java.util.List;

// CapaTutorial class: the dark layer with the highlighted area and the card.
public class CapaTutorial extends FrameLayout {

    // Lo que hace la capa cuando se pulsa un botón de la tarjeta
    public interface Acciones {
        void atras();
        void siguiente();
        void saltar();
    }

    private static final int COLOR_FONDO = Color.argb(158, 0x1A, 0x12, 0x28);   // #1A1228 al 62 %
    private static final int COLOR_PUNTO = 0xFFDED6EC;

    private final float densidad;
    private final Paint pinturaFondo = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint pinturaBorde = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint pinturaFlecha = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path camino = new Path();

    private final View tarjeta;
    private final TextView textoPaso, titulo, texto, botonAtras, botonSiguiente;
    private final LinearLayout puntos;

    private List<View> objetivos;            // lo que se resalta (puede estar vacío)
    private boolean circulo;                 // la campana se resalta con un círculo
    private final RectF hueco = new RectF();
    private boolean hayHueco;
    private boolean flechaArriba;            // la flecha sale arriba de la tarjeta (tarjeta debajo)
    private float flechaX;

    private final ViewTreeObserver.OnGlobalLayoutListener alCambiar = this::recolocar;

    // -----------------------------------------------------------------------
    // contexto: Context --> constructor
    // What it does: builds the layer with the card of tarjeta_tutorial.xml.
    //               The layer catches every touch, so the screen below cannot
    //               be used while the tutorial is open.
    // -----------------------------------------------------------------------
    public CapaTutorial(Context contexto) {
        super(contexto);
        densidad = getResources().getDisplayMetrics().density;
        setWillNotDraw(false);
        setClickable(true);
        setFocusable(true);
        setElevation(30 * densidad);

        pinturaFondo.setColor(COLOR_FONDO);
        pinturaBorde.setColor(Color.WHITE);
        pinturaBorde.setStyle(Paint.Style.STROKE);
        pinturaBorde.setStrokeWidth(2 * densidad);
        pinturaFlecha.setColor(Color.WHITE);

        tarjeta = LayoutInflater.from(contexto).inflate(R.layout.tarjeta_tutorial, this, false);
        int margen = Math.round(28 * densidad);
        LayoutParams parametros = new LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT);
        parametros.leftMargin = margen;
        parametros.rightMargin = margen;
        addView(tarjeta, parametros);
        tarjeta.setVisibility(INVISIBLE);       // se ve cuando ya está colocada

        textoPaso = tarjeta.findViewById(R.id.textoPasoTutorial);
        titulo = tarjeta.findViewById(R.id.tituloTutorial);
        texto = tarjeta.findViewById(R.id.textoTutorial);
        puntos = tarjeta.findViewById(R.id.puntosTutorial);
        botonAtras = tarjeta.findViewById(R.id.botonAtrasTutorial);
        botonSiguiente = tarjeta.findViewById(R.id.botonSiguienteTutorial);
        TextView saltar = tarjeta.findViewById(R.id.textoSaltarTutorial);
        saltar.setPaintFlags(saltar.getPaintFlags() | Paint.UNDERLINE_TEXT_FLAG);   // subrayado, como en Figma
    }

    // -----------------------------------------------------------------------
    // paso: Z, tituloPaso: Text, textoPaso: Text, objetivos: [View],
    // circulo: B, acciones: Acciones --> mostrar() -->
    // What it does: fills the card for the step and highlights the views of
    //               objetivos (all together in one area). If none of them is
    //               on the screen, the card is shown in the middle.
    // -----------------------------------------------------------------------
    public void mostrar(int paso, String tituloPaso, String textoDelPaso, List<View> objetivos,
                        boolean circulo, Acciones acciones) {
        this.objetivos = objetivos;
        this.circulo = circulo;

        textoPaso.setText(PasosTutorial.textoPaso(paso));
        titulo.setText(tituloPaso);
        texto.setText(textoDelPaso);
        pintarPuntos(paso);

        botonAtras.setVisibility(PasosTutorial.esPrimero(paso) ? GONE : VISIBLE);
        botonSiguiente.setText(PasosTutorial.esUltimo(paso)
                ? R.string.tutorial_empezar : R.string.tutorial_siguiente);
        botonAtras.setOnClickListener(vista -> acciones.atras());
        botonSiguiente.setOnClickListener(vista -> acciones.siguiente());
        tarjeta.findViewById(R.id.textoSaltarTutorial).setOnClickListener(vista -> acciones.saltar());

        tarjeta.setVisibility(INVISIBLE);
        acercarObjetivo();
        // Se coloca cuando la pantalla ha hecho scroll y se ha vuelto a medir
        postDelayed(this::recolocar, 250);
        postDelayed(this::recolocar, 700);      // por si la pantalla aún animaba su entrada
    }

    @Override
    protected void onAttachedToWindow() {
        super.onAttachedToWindow();
        getViewTreeObserver().addOnGlobalLayoutListener(alCambiar);
    }

    @Override
    protected void onDetachedFromWindow() {
        getViewTreeObserver().removeOnGlobalLayoutListener(alCambiar);
        super.onDetachedFromWindow();
    }

    // -----------------------------------------------------------------------
    // paso: Z --> pintarPuntos() -->                                  (privado)
    // What it does: the 10 dots of Figma: the steps already seen as a short
    //               light bar, the current one violet and the rest light.
    // -----------------------------------------------------------------------
    private void pintarPuntos(int paso) {
        puntos.removeAllViews();
        int alto = Math.round(8 * densidad);
        for (int i = 0; i < PasosTutorial.TOTAL; i++) {
            View punto = new View(getContext());
            GradientDrawable forma = new GradientDrawable();
            forma.setCornerRadius(alto / 2f);
            forma.setColor(i == paso ? ContextCompat.getColor(getContext(), R.color.violeta) : COLOR_PUNTO);
            punto.setBackground(forma);
            int ancho = i < paso ? Math.round(18 * densidad) : alto;
            LinearLayout.LayoutParams parametros = new LinearLayout.LayoutParams(ancho, alto);
            if (i > 0) {
                parametros.leftMargin = Math.round(6 * densidad);
            }
            puntos.addView(punto, parametros);
        }
    }

    // -----------------------------------------------------------------------
    // acercarObjetivo() -->                                           (privado)
    // What it does: asks the screen to scroll until the highlighted part is
    //               visible (for example «Ayuda», at the bottom of Perfil).
    // -----------------------------------------------------------------------
    private void acercarObjetivo() {
        View primero = primerVisible();
        if (primero != null) {
            primero.requestRectangleOnScreen(new Rect(0, 0, primero.getWidth(), primero.getHeight()), true);
        }
    }

    private View primerVisible() {
        if (objetivos == null) {
            return null;
        }
        for (View vista : objetivos) {
            if (vista != null && vista.isShown() && vista.getWidth() > 0 && vista.getHeight() > 0) {
                return vista;
            }
        }
        return null;
    }

    // -----------------------------------------------------------------------
    // recolocar() -->                                                 (privado)
    // What it does: works out the highlighted area from the real position of
    //               the views (they can move when the data arrives) and puts
    //               the card under it if it fits, if not above it.
    // -----------------------------------------------------------------------
    private void recolocar() {
        if (getWidth() == 0 || tarjeta.getHeight() == 0) {
            return;
        }
        RectF nuevo = calcularHueco();
        hayHueco = nuevo != null;
        if (hayHueco) {
            hueco.set(nuevo);
        }

        float separacion = 14 * densidad;
        float altoTarjeta = tarjeta.getHeight();
        float y;
        if (!hayHueco) {
            y = (getHeight() - altoTarjeta) / 2f;
        } else if (hueco.bottom + separacion + altoTarjeta <= getHeight() - 8 * densidad) {
            y = hueco.bottom + separacion;
            flechaArriba = true;
        } else {
            y = Math.max(8 * densidad, hueco.top - separacion - altoTarjeta);
            flechaArriba = false;
        }
        if (hayHueco) {
            float izquierda = tarjeta.getLeft() + 24 * densidad;
            float derecha = tarjeta.getRight() - 24 * densidad;
            flechaX = Math.max(izquierda, Math.min(derecha, hueco.centerX()));
        }
        if (tarjeta.getTranslationY() != y) {
            tarjeta.setTranslationY(y);
        }
        tarjeta.setVisibility(VISIBLE);
        invalidate();
    }

    // -----------------------------------------------------------------------
    // --> calcularHueco() --x                                         (privado)
    // RectF | null <--
    // What it does: the area that covers all the visible views of objetivos,
    //               in coordinates of this layer, with a small margin.
    // -----------------------------------------------------------------------
    private RectF calcularHueco() {
        if (objetivos == null) {
            return null;
        }
        int[] origen = new int[2];
        getLocationInWindow(origen);
        RectF union = null;
        int[] posicion = new int[2];
        for (View vista : objetivos) {
            if (vista == null || !vista.isShown() || vista.getWidth() == 0 || vista.getHeight() == 0) {
                continue;
            }
            vista.getLocationInWindow(posicion);
            RectF caja = new RectF(posicion[0] - origen[0], posicion[1] - origen[1],
                    posicion[0] - origen[0] + vista.getWidth(), posicion[1] - origen[1] + vista.getHeight());
            if (union == null) {
                union = caja;
            } else {
                union.union(caja);
            }
        }
        if (union == null) {
            return null;
        }
        float margen = 6 * densidad;
        union.inset(-margen, -margen);
        if (circulo) {
            float radio = Math.max(union.width(), union.height()) / 2f;
            float cx = union.centerX();
            float cy = union.centerY();
            union.set(cx - radio, cy - radio, cx + radio, cy + radio);
        }
        return union;
    }

    // -----------------------------------------------------------------------
    // lienzo: Canvas --> dispatchDraw()
    // What it does: paints the dark background with the hole and its white
    //               border, the little arrow that points at it, and then the
    //               card.
    // -----------------------------------------------------------------------
    @Override
    protected void dispatchDraw(Canvas lienzo) {
        camino.reset();
        camino.setFillType(Path.FillType.EVEN_ODD);
        camino.addRect(0, 0, getWidth(), getHeight(), Path.Direction.CW);
        float radio = 16 * densidad;
        if (hayHueco) {
            if (circulo) {
                camino.addOval(hueco, Path.Direction.CW);
            } else {
                camino.addRoundRect(hueco, radio, radio, Path.Direction.CW);
            }
        }
        lienzo.drawPath(camino, pinturaFondo);
        if (hayHueco) {
            if (circulo) {
                lienzo.drawOval(hueco, pinturaBorde);
            } else {
                lienzo.drawRoundRect(hueco, radio, radio, pinturaBorde);
            }
        }
        super.dispatchDraw(lienzo);
        if (hayHueco && tarjeta.getVisibility() == VISIBLE) {
            pintarFlecha(lienzo);
        }
    }

    // lienzo: Canvas --> pintarFlecha() -->                           (privado)
    private void pintarFlecha(Canvas lienzo) {
        float medio = 10 * densidad;
        float alto = 12 * densidad;
        float arriba = tarjeta.getTop() + tarjeta.getTranslationY();
        float abajo = arriba + tarjeta.getHeight();
        Path flecha = new Path();
        if (flechaArriba) {
            flecha.moveTo(flechaX - medio, arriba + 1);
            flecha.lineTo(flechaX, arriba - alto);
            flecha.lineTo(flechaX + medio, arriba + 1);
        } else {
            flecha.moveTo(flechaX - medio, abajo - 1);
            flecha.lineTo(flechaX, abajo + alto);
            flecha.lineTo(flechaX + medio, abajo - 1);
        }
        flecha.close();
        lienzo.drawPath(flecha, pinturaFlecha);
    }
}
