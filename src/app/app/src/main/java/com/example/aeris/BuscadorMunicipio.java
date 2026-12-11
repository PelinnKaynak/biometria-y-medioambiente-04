// ---------------------------------------------------------------------------
// Fichero:     BuscadorMunicipio.java
// Descripción: Buscador del mapa de la app, igual que el de la web
//              (web_publica/js/inicio.js: normalizar, buscarMunicipio y
//              listaMunicipios). Busca entre los municipios de las mediciones
//              que tiene el mapa: primero el nombre exacto, después el que
//              empieza por lo escrito y, si no, el que lo contiene. No tiene
//              en cuenta mayúsculas ni tildes («castello» encuentra
//              «Castelló - Penyeta»). Sin Android para probarlo con JUnit.
//              Diseño en doc/app_design.md. Tareas T013, T033 · H007.
// Autores:     Equipo 04 – SenseTech
// Fecha:       11/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.text.Collator;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.TreeSet;

// BuscadorMunicipio class: finds a town among the measurements of the map.
public final class BuscadorMunicipio {

    private BuscadorMunicipio() { }

    // -----------------------------------------------------------------------
    // texto: Texto --> normalizar() --x
    // Texto <--
    // What it does: without capital letters, accents or spaces at the ends.
    // -----------------------------------------------------------------------
    public static String normalizar(String texto) {
        if (texto == null) return "";
        String sinTildes = Normalizer.normalize(texto, Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return sinTildes.toLowerCase(Locale.ROOT).trim();
    }

    // -----------------------------------------------------------------------
    // texto: Texto, mediciones: Lista<MedicionMapa> --> buscar() --x
    // MedicionMapa | null <--
    // What it does: the measurement of the town written: exact name, then
    //               the one that starts with it, then the one that contains
    //               it. null if the text is empty or nothing matches.
    // -----------------------------------------------------------------------
    public static MedicionMapa buscar(String texto, List<MedicionMapa> mediciones) {
        String buscado = normalizar(texto);
        if (buscado.isEmpty() || mediciones == null) return null;
        for (MedicionMapa m : mediciones) {
            if (normalizar(m.municipio).equals(buscado)) return m;
        }
        for (MedicionMapa m : mediciones) {
            if (normalizar(m.municipio).startsWith(buscado)) return m;
        }
        for (MedicionMapa m : mediciones) {
            if (normalizar(m.municipio).contains(buscado)) return m;
        }
        return null;
    }

    // -----------------------------------------------------------------------
    // mediciones: Lista<MedicionMapa> --> municipios() --x
    // Lista<Texto> <--
    // What it does: the towns of the measurements, without repeating them,
    //               in alphabetical order (Spanish), for the suggestions.
    // -----------------------------------------------------------------------
    public static List<String> municipios(List<MedicionMapa> mediciones) {
        Collator espanol = Collator.getInstance(new Locale("es", "ES"));
        espanol.setStrength(Collator.PRIMARY);
        TreeSet<String> nombres = new TreeSet<>(espanol);
        if (mediciones != null) {
            for (MedicionMapa m : mediciones) {
                if (m.municipio != null && !m.municipio.trim().isEmpty()) nombres.add(m.municipio.trim());
            }
        }
        return new ArrayList<>(nombres);
    }
}
