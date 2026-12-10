// ---------------------------------------------------------------------------
// Fichero:     ClimaPrevision.js
// Descripción: Añade a la previsión de ozono el clima previsto de cada hora
//              (temperatura, humedad, viento y estado del cielo) pidiéndolo a
//              Open-Meteo para Gandia. Guarda la respuesta 30 minutos y nunca
//              lanza errores: si Open-Meteo falla, la previsión sale igual con
//              "clima": null. Diseño en doc/servidor_rest_design.md. Tarea T020.
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const LATITUD = 38.910366;                  // el mismo punto que el histórico del modelo
const LONGITUD = -0.12313843;
const URL_OPEN_METEO = 'https://api.open-meteo.com/v1/forecast'
    + `?latitude=${LATITUD}&longitude=${LONGITUD}`
    + '&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code,cloud_cover,shortwave_radiation'
    + '&wind_speed_unit=kmh&timeformat=unixtime&past_days=1&forecast_days=4';
const FUENTE = 'Open-Meteo';

const TTL_CACHE_MS = 30 * 60 * 1000;
const TIEMPO_ESPERA_MS = 4000;
const ESPERA_TRAS_FALLO_MS = 60 * 1000;     // tras un fallo no se insiste antes de este tiempo
const MS_HORA = 60 * 60 * 1000;

// valor: cualquiera --> numero() --> R | null
function numero(valor) {
    return typeof valor === 'number' && Number.isFinite(valor) ? valor : null;
}

// ---------------------------------------------------------------------------
// datos: Object --> leerHoras() --> Map<Z, Clima>
// What it does: convierte la respuesta de Open-Meteo (horas en segundos desde
//               1970) en un mapa instante (ms) -> { temperatura, humedad,
//               viento, codigo, nubes (%), sol (W/m²) }. Las horas sin temperatura se saltan. Lanza un
//               error si no queda ninguna.
// ---------------------------------------------------------------------------
function leerHoras(datos) {
    const horario = datos && datos.hourly;
    if (!horario || !Array.isArray(horario.time)) {
        throw new Error('respuesta sin datos horarios');
    }
    const columna = (nombre) => (Array.isArray(horario[nombre]) ? horario[nombre] : []);
    const horas = new Map();
    horario.time.forEach((segundos, i) => {
        const temperatura = numero(columna('temperature_2m')[i]);
        if (numero(segundos) === null || temperatura === null) {
            return;
        }
        horas.set(segundos * 1000, {
            temperatura,
            humedad: numero(columna('relative_humidity_2m')[i]),
            viento: numero(columna('wind_speed_10m')[i]),
            codigo: numero(columna('weather_code')[i]),
            nubes: numero(columna('cloud_cover')[i]),
            sol: numero(columna('shortwave_radiation')[i])
        });
    });
    if (horas.size === 0) {
        throw new Error('respuesta sin ninguna hora válida');
    }
    return horas;
}

// ---------------------------------------------------------------------------
// horaPico: Text, clima: Object --> explicarPico() --> Text
// What it does: explica en una frase por qué sube el ozono a la hora del pico,
//               según el clima de esa hora: el ozono se forma con sol y calor y
//               se dispersa mal con poco viento. Solo nombra lo que se cumple.
// ---------------------------------------------------------------------------
function explicarPico(horaPico, clima) {
    const hora = String(horaPico).slice(11, 16);
    const causas = [];
    if (clima.sol !== null && clima.sol >= 400) {
        causas.push(`mucho sol (${Math.round(clima.sol)} W/m²)`);
    } else if (clima.nubes !== null && clima.nubes <= 30) {
        causas.push('el cielo despejado');
    }
    if (clima.temperatura >= 25) {
        causas.push(`calor (${Math.round(clima.temperatura)} °C)`);
    }
    if (clima.viento !== null && clima.viento <= 10) {
        causas.push(`poco viento (${Math.round(clima.viento)} km/h)`);
    }
    if (causas.length === 0) {
        return `El ozono llega a su máximo a las ${hora}. Con el clima previsto a esa hora no hay `
            + 'sol, calor ni calma que lo favorezcan; la subida viene de la evolución reciente del ozono.';
    }
    const lista = causas.length === 1
        ? causas[0]
        : `${causas.slice(0, -1).join(', ')} y ${causas[causas.length - 1]}`;
    return `El ozono sube hasta las ${hora} porque a esa hora se espera ${lista}: `
        + 'el sol y el calor favorecen que se forme ozono y el poco viento impide que se disperse.';
}

// ServicioClima class: the weather forecast of Open-Meteo, cached.
class ServicioClima {

    // opciones (todas opcionales; las usan los tests):
    //   pedir(url, { signal }) --> Promise<Response>     (por defecto, fetch)
    //   ahora() --> ms
    //   ttlCacheMs, tiempoEsperaMs, esperaTrasFalloMs
    //   log: { warn() }
    constructor(opciones = {}) {
        this.pedir = opciones.pedir || ((url, ajustes) => fetch(url, ajustes));
        this.ahora = opciones.ahora || Date.now;
        this.ttlCacheMs = opciones.ttlCacheMs ?? TTL_CACHE_MS;
        this.tiempoEsperaMs = opciones.tiempoEsperaMs ?? TIEMPO_ESPERA_MS;
        this.esperaTrasFalloMs = opciones.esperaTrasFalloMs ?? ESPERA_TRAS_FALLO_MS;
        this.log = opciones.log || console;

        this.cache = null;          // { horas, momento }
        this.enCurso = null;        // promesa compartida por las peticiones simultáneas
        this.noPedirHasta = 0;
    }

    // -----------------------------------------------------------------------
    // resultado: Object --> anadirClima() --> Promise<Object>
    // What it does: devuelve una copia de la previsión en la que cada hora lleva
    //               "clima" ({ temperatura, humedad, viento, codigo } | null) y,
    //               si alguna lo tiene, "clima_fuente". No modifica el original
    //               (es el de la caché de ServicioPrediccion). La "fecha_hora"
    //               sin zona se entiende en la hora local del servidor, que es
    //               la del worker que la ha generado.
    // -----------------------------------------------------------------------
    async anadirClima(resultado) {
        if (!resultado || !Array.isArray(resultado.predicciones)) {
            return resultado;
        }
        const horas = await this._obtenerHoras();
        let alguna = false;
        const predicciones = resultado.predicciones.map((prediccion) => {
            const instante = Date.parse(prediccion.fecha_hora);
            const clima = (horas && horas.get(Math.floor(instante / MS_HORA) * MS_HORA)) || null;
            alguna = alguna || clima !== null;
            return { ...prediccion, clima };
        });
        if (!alguna) {
            return { ...resultado, predicciones };
        }
        const pico = predicciones.find((p) => p.fecha_hora === resultado.hora_pico);
        const explicacion = pico && pico.clima ? explicarPico(resultado.hora_pico, pico.clima) : null;
        return explicacion
            ? { ...resultado, predicciones, clima_fuente: FUENTE, explicacion }
            : { ...resultado, predicciones, clima_fuente: FUENTE };
    }

    // Las horas guardadas si valen; si no, se piden. Si falla, las anteriores (o null)
    _obtenerHoras() {
        const anteriores = this.cache ? this.cache.horas : null;
        if (this.cache && this.ahora() - this.cache.momento < this.ttlCacheMs) {
            return Promise.resolve(anteriores);
        }
        if (this.enCurso) {
            return this.enCurso;
        }
        if (this.ahora() < this.noPedirHasta) {
            return Promise.resolve(anteriores);
        }
        this.enCurso = this._descargar()
            .then((horas) => {
                this.cache = { horas, momento: this.ahora() };
                return horas;
            })
            .catch((error) => {
                this.noPedirHasta = this.ahora() + this.esperaTrasFalloMs;
                this.log.warn(`[clima] Open-Meteo no disponible: ${error.message}`);
                return anteriores;
            })
            .finally(() => {
                this.enCurso = null;
            });
        return this.enCurso;
    }

    async _descargar() {
        const respuesta = await this.pedir(URL_OPEN_METEO,
            { signal: AbortSignal.timeout(this.tiempoEsperaMs) });
        if (!respuesta.ok) {
            throw new Error(`código ${respuesta.status}`);
        }
        return leerHoras(await respuesta.json());
    }
}

module.exports = { ServicioClima, leerHoras, explicarPico, URL_OPEN_METEO };
