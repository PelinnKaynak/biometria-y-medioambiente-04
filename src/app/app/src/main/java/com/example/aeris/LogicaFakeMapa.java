// ---------------------------------------------------------------------------
// Fichero:     LogicaFakeMapa.java
// Descripción: Lógica fake del teléfono para la pantalla Mapa: pide al
//              servidor REST la última medición de cada sensor con
//              GET /mediciones?contaminante=…&horas=… (T009) y la capa
//              interpolada de la zona que se ve con GET /mapa/interpolado
//              (T014). Son rutas públicas: no hace falta sesión y no
//              devuelven datos del portador.
//              Diseño en doc/app_design.md. Tarea T013, T014 · H007, H014, H022.
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.io.UnsupportedEncodingException;
import java.net.URLEncoder;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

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
    // Callback de obtenerInterpolado() (se omite en la notación)
    // -----------------------------------------------------------------------
    public interface RespuestaInterpolado {
        // escala: EscalaMapa, mapa: MapaInterpolado --> interpoladoObtenido() -->
        //     (puede no tener celdas: no hay mediciones en la zona)
        void interpoladoObtenido(EscalaMapa escala, MapaInterpolado mapa);
        // mensaje: Text --> error() -->
        void error(String mensaje);
    }

    // -----------------------------------------------------------------------
    // escala: EscalaMapa --> obtenerMediciones() -->
    // What it does: GET /mediciones of that pollutant (or the temperature)
    //               in the last 24 hours.
    // -----------------------------------------------------------------------
    public void obtenerMediciones(final EscalaMapa escala, final Respuesta respuesta) {
        obtenerMediciones(escala, PeriodoMapa.porDefecto(), respuesta);
    }

    // -----------------------------------------------------------------------
    // escala: EscalaMapa, periodo: PeriodoMapa --> obtenerMediciones() -->
    // What it does: the same for the chosen period: the newest measurement
    //               («Ahora») or the mean of 24 h, 3 días, 7 días or 1 mes.
    // -----------------------------------------------------------------------
    public void obtenerMediciones(final EscalaMapa escala, PeriodoMapa periodo, final Respuesta respuesta) {
        new PeticionarioREST().hacerPeticionREST("GET", url(escala, periodo), null,
                (codigo, cuerpo) -> notificar(escala, codigo, cuerpo, respuesta));
    }

    // -----------------------------------------------------------------------
    // escala: EscalaMapa, zona: MapaInterpolado.Zona --> obtenerInterpolado() -->
    // What it does: GET /mapa/interpolado of that pollutant in the zone, with
    //               the measurements of the last 24 hours.
    // -----------------------------------------------------------------------
    public void obtenerInterpolado(final EscalaMapa escala, MapaInterpolado.Zona zona,
                                   final RespuestaInterpolado respuesta) {
        obtenerInterpolado(escala, zona, PeriodoMapa.porDefecto(), respuesta);
    }

    // escala: EscalaMapa, zona: MapaInterpolado.Zona, periodo: PeriodoMapa --> obtenerInterpolado() -->
    public void obtenerInterpolado(final EscalaMapa escala, MapaInterpolado.Zona zona, PeriodoMapa periodo,
                                   final RespuestaInterpolado respuesta) {
        new PeticionarioREST().hacerPeticionREST("GET", urlInterpolado(escala, zona, periodo), null,
                (codigo, cuerpo) -> notificarInterpolado(escala, codigo, cuerpo, respuesta));
    }

    // -----------------------------------------------------------------------
    // escala: EscalaMapa, horas: N --> url() --x
    // Text <--
    // What it does: <servidor>/mediciones?contaminante=<codigo>&horas=<horas>,
    //               with the code encoded («PM2.5» has a dot).
    // -----------------------------------------------------------------------
    static String url(EscalaMapa escala, int horas) {
        return LogicaFakeRegistro.URL_SERVIDOR + "/mediciones?contaminante=" + codigoEnURL(escala) + "&horas=" + horas;
    }

    // escala: EscalaMapa, periodo: PeriodoMapa --> url() --x   (añade &calculo=media si es una media)
    static String url(EscalaMapa escala, PeriodoMapa periodo) {
        return url(escala, periodo.horas) + (periodo.media ? "&calculo=media" : "");
    }

    // -----------------------------------------------------------------------
    // escala: EscalaMapa, zona: MapaInterpolado.Zona, horas: N --> urlInterpolado() --x
    // Text <--
    // What it does: <servidor>/mapa/interpolado?contaminante=…&latMin=…&latMax=…
    //               &lngMin=…&lngMax=…&horas=…, with a dot as the decimal
    //               separator whatever the language of the phone.
    // -----------------------------------------------------------------------
    static String urlInterpolado(EscalaMapa escala, MapaInterpolado.Zona zona, int horas) {
        return LogicaFakeRegistro.URL_SERVIDOR + "/mapa/interpolado?contaminante=" + codigoEnURL(escala)
                + "&latMin=" + grados(zona.latMin) + "&latMax=" + grados(zona.latMax)
                + "&lngMin=" + grados(zona.lngMin) + "&lngMax=" + grados(zona.lngMax)
                + "&horas=" + horas;
    }

    // escala: EscalaMapa, zona, periodo: PeriodoMapa --> urlInterpolado() --x   (con &calculo=media si es una media)
    static String urlInterpolado(EscalaMapa escala, MapaInterpolado.Zona zona, PeriodoMapa periodo) {
        return urlInterpolado(escala, zona, periodo.horas) + (periodo.media ? "&calculo=media" : "");
    }

    private static String grados(double valor) {
        return String.format(Locale.ROOT, "%.6f", valor);
    }

    private static String codigoEnURL(EscalaMapa escala) {
        try {
            return URLEncoder.encode(escala.codigo, "UTF-8");
        } catch (UnsupportedEncodingException imposible) {
            return escala.codigo;
        }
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

    // -----------------------------------------------------------------------
    // escala: EscalaMapa, codigo: Z, cuerpo: Text --> notificarInterpolado() --x
    // What it does: 200 -> interpoladoObtenido() with the cells (none if
    //               there are no measurements near). 400 for the temperature
    //               -> no cells (T018); 0 -> no connection; anything else ->
    //               error().
    // -----------------------------------------------------------------------
    static void notificarInterpolado(EscalaMapa escala, int codigo, String cuerpo, RespuestaInterpolado respuesta) {
        if (codigo == CODIGO_OK) {
            MapaInterpolado mapa = MapaInterpolado.desdeJSON(cuerpo);
            if (mapa == null) {
                respuesta.error("Respuesta del servidor no válida.");
            } else {
                respuesta.interpoladoObtenido(escala, mapa);
            }
        } else if (codigo == CODIGO_DATOS_NO_VALIDOS && !escala.esContaminante()) {
            respuesta.interpoladoObtenido(escala, MapaInterpolado.vacio());
        } else if (codigo == CODIGO_SIN_CONEXION) {
            respuesta.error(MENSAJE_SIN_CONEXION);
        } else {
            respuesta.error("No se ha podido cargar la capa interpolada (error " + codigo + ").");
        }
    }
}
