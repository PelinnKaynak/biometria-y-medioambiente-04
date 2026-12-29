// ---------------------------------------------------------------------------
// Fichero:     EstadoPremium.java
// Descripción: Plan de AERIS Premium del usuario, tal como lo devuelve el
//              servidor (GET /premium y POST /activarPremium, T002 del
//              Sprint 4): si es Premium, qué plan tiene y hasta cuándo. Sabe
//              escribir la fecha como en Figma («29 de enero de 2027»).
//              No usa Android: se prueba con JUnit (EstadoPremiumTest).
//              Pantalla AERIS Premium, T003 del Sprint 4. Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;

// EstadoPremium class: whether the user is Premium, the plan and the end date.
public class EstadoPremium {

    public static final String PLAN_GRATUITO = "gratuito";
    public static final String PLAN_MENSUAL = "mensual";
    public static final String PLAN_ANUAL = "anual";

    private static final ZoneId ESPANA = ZoneId.of("Europe/Madrid");
    private static final String[] MESES = { "enero", "febrero", "marzo", "abril", "mayo", "junio",
            "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre" };

    public final boolean premium;
    public final String plan;      // gratuito, mensual, anual o recompensa
    public final String hasta;     // fecha ISO del final («2027-01-29T10:00:00.000Z»), o "" sin Premium

    // -----------------------------------------------------------------------
    // premium: B, plan: Text, hasta: Text --> constructor()
    // -----------------------------------------------------------------------
    public EstadoPremium(boolean premium, String plan, String hasta) {
        this.premium = premium;
        this.plan = plan == null ? PLAN_GRATUITO : plan;
        this.hasta = hasta == null ? "" : hasta;
    }

    // -----------------------------------------------------------------------
    // --> gratuito() --x   EstadoPremium <--
    // -----------------------------------------------------------------------
    public static EstadoPremium gratuito() {
        return new EstadoPremium(false, PLAN_GRATUITO, "");
    }

    // -----------------------------------------------------------------------
    // cuerpo: Text --> desdeJSON() --x
    // EstadoPremium | null <--
    // What it does: reads {"premium", "plan", "hasta"} from the answer of the
    //               server. Returns null if it is not valid JSON or has no
    //               "premium". "hasta" null or missing is "".
    // -----------------------------------------------------------------------
    static EstadoPremium desdeJSON(String cuerpo) {
        if (cuerpo == null || cuerpo.isEmpty()) {
            return null;
        }
        try {
            JSONObject json = new JSONObject(cuerpo);
            if (!json.has("premium")) {
                return null;
            }
            String hasta = json.isNull("hasta") ? "" : json.optString("hasta", "");
            return new EstadoPremium(json.optBoolean("premium", false),
                    json.optString("plan", PLAN_GRATUITO), hasta);
        } catch (JSONException error) {
            return null;
        }
    }

    // -----------------------------------------------------------------------
    // fechaISO: Text --> fechaEnTexto() --x
    // Text <--
    // What it does: «29 de enero de 2027» (the day in Spain). "" if the date
    //               is empty or not valid.
    // -----------------------------------------------------------------------
    static String fechaEnTexto(String fechaISO) {
        if (fechaISO == null || fechaISO.isEmpty()) {
            return "";
        }
        try {
            LocalDate dia = Instant.parse(fechaISO).atZone(ESPANA).toLocalDate();
            return dia.getDayOfMonth() + " de " + MESES[dia.getMonthValue() - 1] + " de " + dia.getYear();
        } catch (DateTimeParseException error) {
            return "";
        }
    }

    // -----------------------------------------------------------------------
    // --> textoHasta() --x   Text <--
    // What it does: the end date of the Premium in words, or "".
    // -----------------------------------------------------------------------
    public String textoHasta() {
        return premium ? fechaEnTexto(hasta) : "";
    }

    // -----------------------------------------------------------------------
    // --> nombrePlan() --x   Text <--
    // What it does: «Mensual», «Anual», «Recompensa» or «Gratuito».
    // -----------------------------------------------------------------------
    public String nombrePlan() {
        if (plan.isEmpty()) {
            return "Gratuito";
        }
        return Character.toUpperCase(plan.charAt(0)) + plan.substring(1);
    }
}
