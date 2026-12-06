// ---------------------------------------------------------------------------
// Fichero:     LogicaFakeMapa.java
// Descripción: Lógica fake del teléfono para la pantalla Mapa: pide al
//              servidor REST la última medición de cada sensor con
//              GET /mediciones?contaminante=…&horas=… (T009). Es una ruta
//              pública: no hace falta sesión y no devuelve datos del
//              portador. Diseño en doc/app_design.md. Tarea T013 · H007.
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.util.Collections;
import java.util.List;

// LogicaFakeMapa class: the phone's fake logic for the Map screen.
public class LogicaFakeMapa {

    static final int CODIGO_OK = 200;
    static final int CODIGO_DATOS_NO_VALIDOS = 400;
    static final int CODIGO_SIN_CONEXION = 0;
    static final int HORAS_POR_DEFECTO = 24;      // las mismas que la web

    static final String MENSAJE_SIN_CONEXION =
            "No hay conexión con el servidor. Comprueba tu conexión e inténtalo de nuevo.";

    // -----------------------------------------------------------------------
    // Callback de obtenerMediciones() (se omite en la notación)
    // -----------------------------------------------------------------------
    public interface Respuesta {
        // escala: EscalaMapa, mediciones: Lista<MedicionMapa> --> medicionesObtenidas() -->
        //     (puede ser una lista vacía: no hay mediciones recientes)
        void medicionesObtenidas(EscalaMapa escala, List<MedicionMapa> mediciones);
        // mensaje: Text --> error() -->
        void error(String mensaje);
    }

    // -----------------------------------------------------------------------
    // escala: EscalaMapa --> obtenerMediciones() -->
    // What it does: GET /mediciones of that pollutant (or the temperature)
    //               in the last 24 hours.
    // -----------------------------------------------------------------------
    public void obtenerMediciones(final EscalaMapa escala, final Respuesta respuesta) {
        new PeticionarioREST().hacerPeticionREST("GET", url(escala, HORAS_POR_DEFECTO), null,
                (codigo, cuerpo) -> notificar(escala, codigo, cuerpo, respuesta));
    }

    // -----------------------------------------------------------------------
    // escala: EscalaMapa, horas: N --> url() --x
    // Text <--
    // What it does: <servidor>/mediciones?contaminante=<codigo>&horas=<horas>,
    //               with the code encoded («PM2.5» has a dot).
    // -----------------------------------------------------------------------
    static String url(EscalaMapa escala, int horas) {
        String codigo;
        try {
            codigo = URLEncoder.encode(escala.codigo, "UTF-8");
        } catch (UnsupportedEncodingException imposible) {
            codigo = escala.codigo;
        }
        return LogicaFakeRegistro.URL_SERVIDOR + "/mediciones?contaminante=" + codigo + "&horas=" + horas;
    }

    // -----------------------------------------------------------------------
    // escala: EscalaMapa, codigo: Z, cuerpo: Text --> notificar() --x
    // What it does: 200 -> medicionesObtenidas() with the list (empty if
    //               there are none). 400 for the temperature also means «no
    //               measurements yet»: the server will accept it when the
    //               sensors send it (T018). 0 -> no connection; anything else
    //               -> error().
    // -----------------------------------------------------------------------
    static void notificar(EscalaMapa escala, int codigo, String cuerpo, Respuesta respuesta) {
        if (codigo == CODIGO_OK) {
            List<MedicionMapa> mediciones = MedicionMapa.listaDesdeJSON(cuerpo);
            if (mediciones == null) {
                respuesta.error("Respuesta del servidor no válida.");
            } else {
                respuesta.medicionesObtenidas(escala, mediciones);
            }
        } else if (codigo == CODIGO_DATOS_NO_VALIDOS && !escala.esContaminante()) {
            respuesta.medicionesObtenidas(escala, Collections.emptyList());
        } else if (codigo == CODIGO_SIN_CONEXION) {
            respuesta.error(MENSAJE_SIN_CONEXION);
        } else {
            respuesta.error("No se han podido cargar las mediciones (error " + codigo + ").");
        }
    }
}
