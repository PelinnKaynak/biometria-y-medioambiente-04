// ---------------------------------------------------------------------------
// Fichero:     ContaminantesLocales.java
// Descripción: Copia local de la información de los seis contaminantes de la
//              pantalla «Información» (ozono, NO2, SO2, CO, PM10 y PM2.5). Se
//              usa mientras no hay conexión o si GET /contaminantes (T010) no
//              responde. Los valores son los de la guía de la OMS (2021) y los
//              valores límite de la Directiva 2008/50/CE y el Real Decreto
//              102/2011. Tarea T016 · H021.
// Autores:     Equipo 04 – SenseTech
// Fecha:       02/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

// ContaminantesLocales class: the six pollutants, in the order of the screen.
public final class ContaminantesLocales {

    private ContaminantesLocales() {
    }

    private static final List<Contaminante> TODOS = Collections.unmodifiableList(Arrays.asList(
            new Contaminante("O3", "Ozono", "O₃",
                    "Un gas que no sale de ningún tubo de escape: se forma en el aire cuando "
                            + "la luz del sol reacciona con los gases del tráfico y de la industria. "
                            + "Es el contaminante que mide tu sensor AERIS.",
                    "Se forma con el sol a partir de los óxidos de nitrógeno y los compuestos "
                            + "orgánicos volátiles. Sube en primavera y verano y en las horas centrales del día.",
                    "Irrita los ojos y la garganta, provoca tos y reduce la capacidad de los "
                            + "pulmones, sobre todo al hacer ejercicio. Empeora el asma.",
                    "Daña las hojas de las plantas y reduce las cosechas y el crecimiento de los bosques.",
                    100, "8 horas", 180, "1 hora (umbral de información)", "µg/m³", true),
            new Contaminante("NO2", "Dióxido de nitrógeno", "NO₂",
                    "Un gas marrón rojizo que sale de la combustión a alta temperatura.",
                    "El tráfico, sobre todo los motores diésel, las calefacciones y las centrales térmicas.",
                    "Inflama las vías respiratorias, empeora el asma y aumenta las infecciones "
                            + "respiratorias, sobre todo en niños.",
                    "Ayuda a formar ozono y lluvia ácida y aporta un exceso de nitrógeno a ríos y suelos.",
                    25, "24 horas", 200, "1 hora", "µg/m³", false),
            new Contaminante("SO2", "Dióxido de azufre", "SO₂",
                    "Un gas incoloro de olor fuerte que aparece al quemar combustibles con azufre.",
                    "Las centrales térmicas, la industria, los barcos y las calefacciones de carbón o gasóleo.",
                    "Irrita los ojos, la nariz y la garganta y provoca tos y dificultad para "
                            + "respirar, sobre todo en personas con asma.",
                    "Provoca lluvia ácida, que daña bosques, lagos y edificios.",
                    40, "24 horas", 350, "1 hora", "µg/m³", false),
            new Contaminante("CO", "Monóxido de carbono", "CO",
                    "Un gas sin color ni olor que se forma cuando algo se quema sin suficiente oxígeno.",
                    "El tráfico, las calderas y estufas en mal estado y los incendios.",
                    "Reduce el oxígeno que lleva la sangre: causa dolor de cabeza, mareos y "
                            + "cansancio, y en concentraciones altas puede ser mortal.",
                    "Ayuda a que se forme ozono en el aire y contribuye al efecto invernadero.",
                    4, "24 horas", 10, "8 horas", "mg/m³", false),
            new Contaminante("PM10", "Partículas PM10", "PM10",
                    "Partículas sólidas o líquidas de menos de 10 micras (unas siete veces más "
                            + "finas que un pelo) que flotan en el aire.",
                    "El tráfico (motores, frenos y ruedas), las obras, la industria y el polvo del Sáhara.",
                    "Entran en la nariz y los pulmones y provocan tos, irritación y crisis de asma.",
                    "Ensucian edificios y plantas y reducen la visibilidad.",
                    45, "24 horas", 50, "24 horas", "µg/m³", false),
            new Contaminante("PM2.5", "Partículas PM2,5", "PM2,5",
                    "Partículas de menos de 2,5 micras, tan finas que llegan al fondo de los "
                            + "pulmones y a la sangre.",
                    "El tráfico, sobre todo diésel, las calefacciones, la industria y la quema de leña.",
                    "Son las más dañinas: aumentan las enfermedades del corazón y de los pulmones.",
                    "Reducen la visibilidad (neblina) y, al depositarse, ensucian suelos y aguas.",
                    15, "24 horas", 25, "1 año (media anual)", "µg/m³", false)
    ));

    // -----------------------------------------------------------------------
    // todos() --> [ Contaminante ]
    // What it does: the six pollutants, the ozone first.
    // -----------------------------------------------------------------------
    public static List<Contaminante> todos() {
        return TODOS;
    }

    // -----------------------------------------------------------------------
    // codigo: Text --> buscar() --> Contaminante | null
    // What it does: the pollutant with that code (without caring about
    //               upper or lower case), or null if there is none.
    // -----------------------------------------------------------------------
    public static Contaminante buscar(String codigo) {
        if (codigo == null) {
            return null;
        }
        for (Contaminante c : TODOS) {
            if (c.codigo.equalsIgnoreCase(codigo.trim())) {
                return c;
            }
        }
        return null;
    }
}
