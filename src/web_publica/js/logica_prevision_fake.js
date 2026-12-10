// ------------------------------------------------------------
// logica_prevision_fake.js
// Previsión de ozono de prueba para la página Previsión
// (prevision.html, T026). Misma interfaz que LogicaPrevisionReal
// (logica_prevision_real.js): obtenerPrevision().
//
// Devuelve el mismo JSON que GET /api/prevision/ozono del
// servidor (T032 · T011): 48 horas con el ozono, su clima y el
// pico, con las fechas sin zona horaria.
// ------------------------------------------------------------

const MS_HORA_PREVISION = 60 * 60 * 1000;

// --------------------------------------------------------
// n: N --> dos() --> Text        (5 → "05")
// --------------------------------------------------------
function dosCifrasPrevision(n) {
    return String(n).padStart(2, "0");
}

// --------------------------------------------------------
// fecha: Date --> fechaSinZonaPrevision() --> Text
// "2026-12-10T16:00:00", en la hora local como el servidor.
// --------------------------------------------------------
function fechaSinZonaPrevision(fecha) {
    return fecha.getFullYear() + "-" + dosCifrasPrevision(fecha.getMonth() + 1) + "-" + dosCifrasPrevision(fecha.getDate())
        + "T" + dosCifrasPrevision(fecha.getHours()) + ":00:00";
}

// --------------------------------------------------------
// ahora: Date --> crearPrevisionDePrueba() --> Objeto
//
// 48 horas desde la hora siguiente a «ahora»: ozono bajo de
// noche y con un pico a media tarde, que es mayor el segundo
// día; el clima sigue la misma curva.
// --------------------------------------------------------
function crearPrevisionDePrueba(ahora = new Date()) {
    const inicio = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), ahora.getHours() + 1);
    const predicciones = [];
    for (let i = 0; i < 48; i++) {
        const fecha = new Date(inicio.getTime() + i * MS_HORA_PREVISION);
        const hora = fecha.getHours();
        const sol = Math.max(0, Math.sin(((hora - 6) / 12) * Math.PI));
        const ozono = Math.round(48 + sol * (i < 24 ? 120 : 150));
        const nivel = ozono <= 100 ? "bueno" : ozono <= 180 ? "moderado" : ozono <= 240 ? "malo" : "muy_malo";
        predicciones.push({
            fecha_hora: fechaSinZonaPrevision(fecha),
            ozono_predicho: ozono,
            nivel,
            clima: {
                temperatura: Math.round((14 + sol * 14) * 10) / 10,
                humedad: Math.round(80 - sol * 40),
                viento: Math.round((7 + sol * 6) * 10) / 10,
                codigo: sol > 0.6 ? 0 : sol > 0.1 ? 1 : 3,
                nubes: Math.round(40 - sol * 35),
                sol: Math.round(sol * 780)
            }
        });
    }
    let pico = predicciones[0];
    for (const p of predicciones) if (p.ozono_predicho > pico.ozono_predicho) pico = p;
    return {
        zona: "Gandia",
        simulados: true,
        estado: "demostracion",
        modelo: "hist_gradient_boosting_ozono_48h.joblib",
        ultima_observacion_utilizada: fechaSinZonaPrevision(new Date(inicio.getTime() - MS_HORA_PREVISION)),
        numero_predicciones: 48,
        predicciones,
        hora_pico: pico.fecha_hora,
        valor_pico: pico.ozono_predicho,
        nivel_pico: pico.nivel,
        clima_fuente: "Open-Meteo",
        explicacion: "El ozono sube hasta las " + pico.fecha_hora.slice(11, 16)
            + " porque a esa hora se espera mucho sol (700 W/m²), calor (28 °C) y poco viento (8 km/h): "
            + "el sol y el calor favorecen que se forme ozono y el poco viento impide que se disperse.",
        advertencia: "Datos históricos desplazados temporalmente para pruebas. No es una previsión basada en mediciones actuales.",
        desactualizada: false
    };
}

class LogicaPrevisionFake {

    // --------------------------------------------------------
    // --> obtenerPrevision() --> r: ResultadoPrevision <--
    //
    // ResultadoPrevision = ( correcto: B, prevision: Objeto | null,
    //                        tipo: "" | "sin_datos" | "zona" | "no_disponible" | "conexion",
    //                        error: Text )
    // --------------------------------------------------------
    async obtenerPrevision() {
        return { correcto: true, prevision: crearPrevisionDePrueba(), tipo: "", error: "" };
    }
}

if (typeof module !== "undefined") {
    module.exports = { LogicaPrevisionFake, crearPrevisionDePrueba, fechaSinZonaPrevision };
}
