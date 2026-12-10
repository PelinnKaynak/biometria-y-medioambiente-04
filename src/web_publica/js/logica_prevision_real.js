// ------------------------------------------------------------
// logica_prevision_real.js
// Lógica de la página Previsión que habla con el servidor REST.
// Misma interfaz que LogicaPrevisionFake.
//
// Ruta del servidor (T032 · T011), pública, sin sesión:
//   GET /api/prevision/ozono?zona=Gandia
//     200 { zona, simulados, predicciones: [ { fecha_hora, ozono_predicho, nivel, clima } ],
//           hora_pico, valor_pico, explicacion?, desactualizada?, calculada_en?, ... }
//     400 zona sin modelo { zona_disponible }
//     503 / 504 previsión no disponible { error, motivo }
// ------------------------------------------------------------

const ZONA_PREVISION = "Gandia";

class LogicaPrevisionReal {

    // --------------------------------------------------------
    // url_servidor: Text --> LogicaPrevisionReal() -->
    // --------------------------------------------------------
    constructor(url_servidor = "") {
        this.url_servidor = url_servidor;
    }

    // --------------------------------------------------------
    // --> obtenerPrevision() --> r: ResultadoPrevision <--
    //
    // ResultadoPrevision = ( correcto: B, prevision: Objeto | null,
    //                        tipo: "" | "sin_datos" | "zona" | "no_disponible" | "conexion",
    //                        error: Text )
    // --------------------------------------------------------
    async obtenerPrevision() {
        let respuesta;
        try {
            respuesta = await fetch(this.url_servidor + "/api/prevision/ozono?zona=" + encodeURIComponent(ZONA_PREVISION));
        } catch (e) {
            return { correcto: false, prevision: null, tipo: "conexion", error: "No se puede conectar con el servidor" };
        }

        if (respuesta.status === 400) {
            return { correcto: false, prevision: null, tipo: "zona", error: "Solo hay previsión para " + ZONA_PREVISION };
        }
        if (!respuesta.ok) {
            return { correcto: false, prevision: null, tipo: "no_disponible", error: "La previsión no está disponible ahora mismo" };
        }

        let cuerpo;
        try {
            cuerpo = await respuesta.json();
        } catch (e) {
            return { correcto: false, prevision: null, tipo: "no_disponible", error: "La previsión no está disponible ahora mismo" };
        }
        if (!cuerpo || !Array.isArray(cuerpo.predicciones) || cuerpo.predicciones.length === 0) {
            return { correcto: false, prevision: null, tipo: "sin_datos", error: "No hay predicciones disponibles en este momento" };
        }
        return { correcto: true, prevision: cuerpo, tipo: "", error: "" };
    }
}

if (typeof module !== "undefined") {
    module.exports = { LogicaPrevisionReal, ZONA_PREVISION };
}
