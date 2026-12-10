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
    + '&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code'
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
//               viento, codigo }. Las horas sin temperatura se saltan. Lanza un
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
            codigo: numero(columna('weather_code')[i])
        });
    });
    if (horas.size === 0) {
        throw new Error('respuesta sin ninguna hora válida');
    }
    return horas;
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
        return alguna
            ? { ...resultado, predicciones, clima_fuente: FUENTE }
            : { ...resultado, predicciones };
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

module.exports = { ServicioClima, leerHoras, URL_OPEN_METEO };
