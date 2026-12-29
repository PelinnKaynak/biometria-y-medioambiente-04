// ---------------------------------------------------------------------------
// Fichero:     GuiaTutorial.java
// Descripción: Lleva el tutorial de bienvenida por las pantallas (T001 del
//              Sprint 4). Inicio, Mapa, Mis datos, Información y Perfil lo
//              llaman en onResume(): si el paso en curso es de esa pantalla,
//              pone encima la CapaTutorial con su texto y la parte que se
//              explica. «Siguiente» y «Atrás» cambian de pantalla cuando el
//              paso es de otra, como la barra de navegación. Empieza solo la
//              primera vez que se entra después de registrarse y se puede ver
//              otra vez desde Perfil. Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.app.Activity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewParent;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;

import java.util.ArrayList;
import java.util.List;

// GuiaTutorial class: shows the tutorial step that belongs to each screen.
public class GuiaTutorial {

    // Título y texto de cada paso, en el orden de PasosTutorial (Figma)
    private static final int[] TITULOS = {
            R.string.tutorial_1_titulo, R.string.tutorial_2_titulo, R.string.tutorial_3_titulo,
            R.string.tutorial_4_titulo, R.string.tutorial_5_titulo, R.string.tutorial_6_titulo,
            R.string.tutorial_7_titulo, R.string.tutorial_8_titulo, R.string.tutorial_9_titulo,
            R.string.tutorial_10_titulo
    };
    private static final int[] TEXTOS = {
            R.string.tutorial_1_texto, R.string.tutorial_2_texto, R.string.tutorial_3_texto,
            R.string.tutorial_4_texto, R.string.tutorial_5_texto, R.string.tutorial_6_texto,
            R.string.tutorial_7_texto, R.string.tutorial_8_texto, R.string.tutorial_9_texto,
            R.string.tutorial_10_texto
    };

    // -----------------------------------------------------------------------
    // actividad: Activity, pantalla: Pantalla --> mostrarSiToca() -->
    // What it does: called from onResume(). Starts the tutorial if the user
    //               has just signed up and is on Inicio, and shows the step
    //               in progress if it belongs to this screen.
    // -----------------------------------------------------------------------
    public static void mostrarSiToca(Activity actividad, PasosTutorial.Pantalla pantalla) {
        quitar(actividad);
        if (PasosTutorial.debeEmpezar(EstadoTutorial.pendiente(actividad),
                EstadoTutorial.pasoActual(actividad), pantalla)) {
            EstadoTutorial.empezar(actividad);
        }
        int paso = EstadoTutorial.pasoActual(actividad);
        if (PasosTutorial.tocaEn(paso, pantalla)) {
            mostrarPaso(actividad, pantalla, paso);
        }
    }

    // -----------------------------------------------------------------------
    // actividad: Activity --> verDeNuevo() -->
    // What it does: «Ver el tutorial» in Perfil: starts again from step 1,
    //               which is on Inicio.
    // -----------------------------------------------------------------------
    public static void verDeNuevo(Activity actividad) {
        EstadoTutorial.empezar(actividad);
        BarraNavegacion.abrir(actividad, BarraNavegacion.Pestanya.PERFIL, BarraNavegacion.Pestanya.INICIO);
    }

    // -----------------------------------------------------------------------
    // actividad: Activity --> quitar() -->
    // What it does: removes the layer of this screen, if there is one (in
    //               onPause(), so it is not repeated when coming back).
    // -----------------------------------------------------------------------
    public static void quitar(Activity actividad) {
        ViewGroup raiz = actividad.findViewById(android.R.id.content);
        if (raiz == null) {
            return;
        }
        View capa = raiz.findViewWithTag(CapaTutorial.class);
        if (capa != null) {
            Object vuelta = capa.getTag(R.id.textoPasoTutorial);
            if (vuelta instanceof OnBackPressedCallback) {
                ((OnBackPressedCallback) vuelta).remove();
            }
            raiz.removeView(capa);
        }
    }

    // -----------------------------------------------------------------------
    // actividad: Activity, pantalla: Pantalla, paso: Z --> mostrarPaso() --> (privado)
    // What it does: puts the layer of the step over the screen. The «back»
    //               button of the phone works like «Atrás».
    // -----------------------------------------------------------------------
    private static void mostrarPaso(Activity actividad, PasosTutorial.Pantalla pantalla, int paso) {
        ViewGroup raiz = actividad.findViewById(android.R.id.content);
        CapaTutorial capa = new CapaTutorial(actividad);
        capa.setTag(CapaTutorial.class);
        raiz.addView(capa, new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        CapaTutorial.Acciones acciones = new CapaTutorial.Acciones() {
            @Override
            public void atras() {
                if (!PasosTutorial.esPrimero(paso)) {
                    irAlPaso(actividad, pantalla, PasosTutorial.anterior(paso));
                }
            }

            @Override
            public void siguiente() {
                int siguiente = PasosTutorial.siguiente(paso);
                if (siguiente == PasosTutorial.NINGUNO) {
                    terminar(actividad, pantalla);
                } else {
                    irAlPaso(actividad, pantalla, siguiente);
                }
            }

            @Override
            public void saltar() {
                EstadoTutorial.terminar(actividad);
                quitar(actividad);
            }
        };

        if (actividad instanceof ComponentActivity) {
            OnBackPressedCallback vuelta = new OnBackPressedCallback(true) {
                @Override
                public void handleOnBackPressed() {
                    acciones.atras();
                }
            };
            ((ComponentActivity) actividad).getOnBackPressedDispatcher().addCallback(vuelta);
            capa.setTag(R.id.textoPasoTutorial, vuelta);
        }

        capa.mostrar(paso, actividad.getString(TITULOS[paso]), actividad.getString(TEXTOS[paso]),
                objetivosDe(actividad, paso), paso == 1, acciones);
    }

    // -----------------------------------------------------------------------
    // actividad: Activity, actual: Pantalla, paso: Z --> irAlPaso() -->   (privado)
    // What it does: saves the new step and shows it here, or opens its screen
    //               (that screen shows it in its onResume()).
    // -----------------------------------------------------------------------
    private static void irAlPaso(Activity actividad, PasosTutorial.Pantalla actual, int paso) {
        EstadoTutorial.irA(actividad, paso);
        PasosTutorial.Pantalla destino = PasosTutorial.pantallaDe(paso);
        if (destino == actual) {
            mostrarSiToca(actividad, actual);
        } else {
            quitar(actividad);
            BarraNavegacion.abrir(actividad, pestanyaDe(actual), pestanyaDe(destino));
        }
    }

    // -----------------------------------------------------------------------
    // actividad: Activity, actual: Pantalla --> terminar() -->            (privado)
    // What it does: «Empezar» on the last step: the tutorial ends and the
    //               user goes to Inicio to start using the app.
    // -----------------------------------------------------------------------
    private static void terminar(Activity actividad, PasosTutorial.Pantalla actual) {
        EstadoTutorial.terminar(actividad);
        quitar(actividad);
        BarraNavegacion.abrir(actividad, pestanyaDe(actual), BarraNavegacion.Pestanya.INICIO);
    }

    // pantalla: Pantalla --> pestanyaDe() --x   Pestanya <--            (privado)
    private static BarraNavegacion.Pestanya pestanyaDe(PasosTutorial.Pantalla pantalla) {
        switch (pantalla) {
            case MAPA:
                return BarraNavegacion.Pestanya.MAPA;
            case MIS_DATOS:
                return BarraNavegacion.Pestanya.MIS_DATOS;
            case INFO:
                return BarraNavegacion.Pestanya.INFO;
            case PERFIL:
                return BarraNavegacion.Pestanya.PERFIL;
            default:
                return BarraNavegacion.Pestanya.INICIO;
        }
    }

    // -----------------------------------------------------------------------
    // actividad: Activity, paso: Z --> objetivosDe() --x
    // [View] <--
    // What it does: the parts of the screen that each step highlights, like
    //               the «resalte» of Figma. If a view is not on the screen
    //               (for example the card of the sensor when there is no
    //               sensor) it is skipped.
    // -----------------------------------------------------------------------
    static List<View> objetivosDe(Activity actividad, int paso) {
        List<View> lista = new ArrayList<>();
        switch (paso) {
            case 0:      // Calidad del aire ahora
                lista.add(actividad.findViewById(R.id.tarjetaCalidad));
                break;
            case 1:      // Notificaciones
                lista.add(actividad.findViewById(R.id.botonCampana));
                break;
            case 2:      // Tu sensor (o la tarjeta para vincularlo si aún no tiene)
                lista.add(actividad.findViewById(R.id.tarjetaMiSensor));
                lista.add(actividad.findViewById(R.id.tarjetaVincular));
                break;
            case 3:      // Buscar y filtrar: el buscador y la fila de chips
                lista.add(actividad.findViewById(R.id.campoBuscarMapa));
                lista.add(padre(actividad.findViewById(R.id.chipContaminante), 1));
                break;
            case 4:      // Colores del mapa: la leyenda
                lista.add(padre(actividad.findViewById(R.id.leyendaPunto0), 2));
                break;
            case 5:      // Tu día: la tarjeta de la gráfica
                lista.add(padre(actividad.findViewById(R.id.graficaMisDatos), 1));
                break;
            case 6:      // Consejo de hoy
                lista.add(actividad.findViewById(R.id.tarjetaConsejo));
                break;
            case 7:      // Tu sensor y tus sensores (Mis sensores, cuando exista)
                lista.add(actividad.findViewById(R.id.opcionMiSensor));
                lista.add(porNombre(actividad, "opcionMisSensores"));
                break;
            case 8:      // Ver el tutorial
                lista.add(actividad.findViewById(R.id.opcionVerTutorial));
                break;
            case 9:      // ¿Necesitas ayuda?
                lista.add(actividad.findViewById(R.id.opcionAyuda));
                break;
            default:
                break;
        }
        return lista;
    }

    // vista: View | null, niveles: N --> padre() --x   View | null <--  (privado)
    private static View padre(View vista, int niveles) {
        View actual = vista;
        for (int i = 0; i < niveles && actual != null; i++) {
            ViewParent padre = actual.getParent();
            actual = padre instanceof View ? (View) padre : null;
        }
        return actual;
    }

    // actividad: Activity, nombre: Text --> porNombre() --x   View | null <--  (privado)
    // Busca una vista por el nombre de su id sin que tenga que existir todavía.
    private static View porNombre(Activity actividad, String nombre) {
        int id = actividad.getResources().getIdentifier(nombre, "id", actividad.getPackageName());
        return id == 0 ? null : actividad.findViewById(id);
    }
}
