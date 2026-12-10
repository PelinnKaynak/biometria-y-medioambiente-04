// ---------------------------------------------------------------------------
// Fichero:     Mapa.js
// Descripción: Lógica del mapa ambiental (T009). Da la última medición de
//              cada sensor (mapa de puntos) y el mapa interpolado de una
//              zona. Antes de interpolar, las mediciones se postprocesan:
//                1. Se suavizan las mediciones seguidas de un mismo sensor
//                   (mediana de las últimas, tomadas cerca en tiempo y lugar).
//                2. Se combinan los sensores que están muy cerca.
//                3. Se interpola por inverso de la distancia, pero solo hasta
//                   50 m de alguna medición: más lejos no hay valor.
//              Los lugares guardados y sus alertas usan la misma
//              interpolación (Lugares.js, Alertas.js).
//              Las respuestas son públicas: nunca llevan el usuario, el
//              correo ni el número de serie del sensor.
//              El mapa de puntos lleva también la última medición de cada
//              estación oficial de la GVA (tipo "oficial", T033,
//              EstacionesOficiales.js). La interpolación solo usa los
//              sensores ciudadanos.
//              Usa las tablas Mediciones, Contaminantes y MedicionesOficiales.
//              Diseño en doc/logica_design.md.
//              Tarea T009, T033 · H007, H008, H010, H014, H022.
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

// Hasta dónde llega la interpolación (el profesor pide entre 20 y 50 m)
const RADIO_INTERPOLACION_M = radioDesdeEntorno(process.env.MAPA_RADIO_M);
const RADIO_COMBINAR_M = 10;                     // sensores a menos de 10 m = un solo punto
const VENTANA_SUAVIZADO_S = 10 * 60;             // lecturas de los 10 min anteriores a la última
const MAX_LECTURAS_SUAVIZADO = 5;
const MIN_LECTURAS_SUAVIZADO = 3;               // con menos, la mediana no quita ningún pico
const DISTANCIA_SUAVIZADO_M = 50;                // si el sensor se ha movido más, no se mezclan
const TAMANO_CELDA_M = 10;
const HORAS_POR_DEFECTO = 24;
const HORAS_MAXIMAS = 720;                       // un mes (30 días)
const CALCULOS = ['ultima', 'media'];            // la última medición o la media del periodo
const LADO_MAXIMO_GRADOS = 0.5;                  // zona de unos 50 km como mucho
const METROS_POR_GRADO = 111320;
const RADIO_TIERRA_M = 6371008.8;
const DISTANCIA_MUNICIPIO_M = 20000;

// Código que se pide en la URL -> nombres posibles en la tabla Contaminantes
const CONTAMINANTES = {
    'O3': ['O3', 'OZONO'],
    'NO2': ['NO2'],
    'SO2': ['SO2'],
    'CO': ['CO'],
    'PM10': ['PM10'],
    'PM2.5': ['PM2.5', 'PM25'],
    'TEMP': ['TEMP', 'TEMPERATURA']            // la de los sensores va en Mediciones.temperatura (T018)
};

// Unidad cuando todavía no hay ese contaminante en la tabla Contaminantes
function unidadPorDefecto(codigo) {
    if (codigo === 'CO') return 'mg/m³';
    if (codigo === 'TEMP') return '°C';
    return 'µg/m³';
}

// Municipios para poner nombre a cada punto (el buscador de la web los usa).
// Coordenadas aproximadas del centro de cada municipio.
const MUNICIPIOS = [
    ['Gandia', 38.9677, -0.1812], ['Oliva', 38.9197, -0.1206], ['Tavernes de la Valldigna', 39.0717, -0.2667],
    ['Xeraco', 39.0333, -0.2167], ['Daimús', 38.9667, -0.1500], ['Bellreguard', 38.9458, -0.1631],
    ['Piles', 38.9417, -0.1333], ['Cullera', 39.1636, -0.2525], ['Sueca', 39.2026, -0.3112],
    ['Alzira', 39.1514, -0.4350], ['Xàtiva', 38.9900, -0.5183], ['Ontinyent', 38.8219, -0.6061],
    ['Dénia', 38.8408, 0.1057], ['Xàbia', 38.7895, 0.1662], ['Alcoi', 38.6987, -0.4734],
    ['Valencia', 39.4699, -0.3763], ['Torrent', 39.4371, -0.4655], ['Paterna', 39.5027, -0.4406],
    ['Sagunt', 39.6766, -0.2768], ['Benidorm', 38.5411, -0.1225], ['Alicante', 38.3452, -0.4810],
    ['Elche', 38.2699, -0.6983], ['Castelló de la Plana', 39.9864, -0.0513], ['Vila-real', 39.9381, -0.1009],
    ['Murcia', 37.9922, -1.1307], ['Madrid', 40.4168, -3.7038], ['Barcelona', 41.3874, 2.1686]
];

// ---------------------------------------------------------------------------
// texto: Texto | undefined --> radioDesdeEntorno() --> R
// What it does: the interpolation radius from MAPA_RADIO_M (.env), kept
//               between 20 and 50 m. 50 if it is missing or not a number.
// ---------------------------------------------------------------------------
function radioDesdeEntorno(texto) {
    const valor = Number(texto);
    if (texto === undefined || texto === '' || !Number.isFinite(valor)) return 50;
    return Math.min(50, Math.max(20, valor));
}

function esNumero(valor) {
    return typeof valor === 'number' && Number.isFinite(valor);
}

function redondear(valor, decimales) {
    const factor = 10 ** decimales;
    return Math.round(valor * factor) / factor;
}

// ---------------------------------------------------------------------------
// lat1: R, lon1: R, lat2: R, lon2: R --> distanciaM() --> R
// What it does: distance in metres between two points (haversine).
// ---------------------------------------------------------------------------
function distanciaM(lat1, lon1, lat2, lon2) {
    const rad = (grados) => grados * Math.PI / 180;
    const dLat = rad(lat2 - lat1);
    const dLon = rad(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * RADIO_TIERRA_M * Math.asin(Math.sqrt(Math.min(1, a)));
}

function mediana(valores) {
    const ordenados = [...valores].sort((a, b) => a - b);
    const mitad = Math.floor(ordenados.length / 2);
    return ordenados.length % 2 === 1 ? ordenados[mitad] : (ordenados[mitad - 1] + ordenados[mitad]) / 2;
}

// ---------------------------------------------------------------------------
// lecturas: [ Lectura ] --> suavizarSensor() --> Punto | null
// Lectura = { valor: R, latitud: R, longitud: R, fecha: Date }   (de un mismo sensor)
// Punto   = { valor, latitud, longitud, fecha, lecturas: N }
//
// What it does: takes the newest reading and the ones just before it (up to
//               5, in the 10 minutes before it and less than 50 m away) and
//               gives their median, in the place of the newest one. The
//               median removes a single strange value of the sensor. With
//               fewer than 3 such readings there is nothing to smooth and
//               the newest value is used.
// ---------------------------------------------------------------------------
function suavizarSensor(lecturas) {
    if (!lecturas || lecturas.length === 0) return null;
    const ordenadas = [...lecturas].sort((a, b) => b.fecha - a.fecha);
    const ultima = ordenadas[0];
    const cercanas = ordenadas
        .filter((l) => ultima.fecha - l.fecha <= VENTANA_SUAVIZADO_S * 1000
            && distanciaM(ultima.latitud, ultima.longitud, l.latitud, l.longitud) <= DISTANCIA_SUAVIZADO_M)
        .slice(0, MAX_LECTURAS_SUAVIZADO);
    const valor = cercanas.length >= MIN_LECTURAS_SUAVIZADO ? mediana(cercanas.map((l) => l.valor)) : ultima.valor;
    return {
        valor: redondear(valor, 2),
        latitud: ultima.latitud,
        longitud: ultima.longitud,
        fecha: ultima.fecha,
        lecturas: cercanas.length
    };
}

// ---------------------------------------------------------------------------
// puntos: [ Punto ], radioM: R --> combinarCercanos() --> [ Punto ]
// What it does: the points less than radioM apart (10 m by default) become
//               one: the mean of their values in the middle of them, with
//               the newest date. Each result says how many sensors it joins.
// ---------------------------------------------------------------------------
function combinarCercanos(puntos, radioM = RADIO_COMBINAR_M) {
    const pendientes = [...puntos].sort((a, b) => b.fecha - a.fecha);
    const usados = new Set();
    const resultado = [];
    for (let i = 0; i < pendientes.length; i++) {
        if (usados.has(i)) continue;
        const base = pendientes[i];
        const grupo = [base];
        usados.add(i);
        for (let j = i + 1; j < pendientes.length; j++) {
            if (!usados.has(j) && distanciaM(base.latitud, base.longitud,
                pendientes[j].latitud, pendientes[j].longitud) <= radioM) {
                grupo.push(pendientes[j]);
                usados.add(j);
            }
        }
        const media = (campo) => grupo.reduce((suma, p) => suma + p[campo], 0) / grupo.length;
        resultado.push({
            valor: redondear(media('valor'), 2),
            latitud: media('latitud'),
            longitud: media('longitud'),
            fecha: base.fecha,
            sensores: grupo.length
        });
    }
    return resultado;
}

// ---------------------------------------------------------------------------
// latitud: R, longitud: R, puntos: [ Punto ], radioM: R --> interpolar() --> R | null
// What it does: inverse distance weighting (power 2) with only the points
//               less than radioM away (50 m by default). If a point is at
//               less than 1 m, its value. null if there is none near.
// ---------------------------------------------------------------------------
function interpolar(latitud, longitud, puntos, radioM = RADIO_INTERPOLACION_M) {
    const cercanos = [];
    for (const punto of puntos || []) {
        const distancia = distanciaM(latitud, longitud, punto.latitud, punto.longitud);
        if (distancia <= radioM) cercanos.push({ valor: punto.valor, distancia });
    }
    if (cercanos.length === 0) return null;

    const encima = cercanos.filter((p) => p.distancia < 1);
    if (encima.length > 0) {
        return redondear(encima.reduce((suma, p) => suma + p.valor, 0) / encima.length, 2);
    }
    let sumaPonderada = 0;
    let sumaPesos = 0;
    for (const p of cercanos) {
        const peso = 1 / (p.distancia * p.distancia);
        sumaPonderada += p.valor * peso;
        sumaPesos += peso;
    }
    return redondear(sumaPonderada / sumaPesos, 2);
}

// ---------------------------------------------------------------------------
// puntos: [ Punto ], zona: Zona, tamanoM: R, radioM: R --> celdasInterpoladas() --> [ Celda ]
// Zona  = { latMin, latMax, lngMin, lngMax }
// Celda = { lat: R, lon: R, valor: R }   (centro de la celda)
//
// What it does: a grid of cells of about 10 m (always the same grid, so
//               the cells do not move when the map moves). Only the cells
//               inside the zone whose centre is less than radioM from some
//               point are calculated; the rest of the map has no value.
// ---------------------------------------------------------------------------
function celdasInterpoladas(puntos, zona, tamanoM = TAMANO_CELDA_M, radioM = RADIO_INTERPOLACION_M) {
    // Las filas tienen siempre la misma altura; el ancho en grados de cada fila
    // depende solo de su latitud. Así la rejilla no cambia con la zona pedida.
    const dLat = tamanoM / METROS_POR_GRADO;
    const centroFila = (i) => (i + 0.5) * dLat;
    const dLonFila = (i) => tamanoM / (METROS_POR_GRADO * Math.cos(centroFila(i) * Math.PI / 180));
    const margenLat = radioM / METROS_POR_GRADO;

    const centros = new Map();
    for (const p of puntos) {
        for (let i = Math.floor((p.latitud - margenLat) / dLat); i <= Math.floor((p.latitud + margenLat) / dLat); i++) {
            const lat = centroFila(i);
            if (lat < zona.latMin || lat > zona.latMax) continue;
            const dLon = dLonFila(i);
            const margenLon = radioM / (METROS_POR_GRADO * Math.cos(lat * Math.PI / 180));
            for (let j = Math.floor((p.longitud - margenLon) / dLon); j <= Math.floor((p.longitud + margenLon) / dLon); j++) {
                const lon = (j + 0.5) * dLon;
                if (lon < zona.lngMin || lon > zona.lngMax) continue;
                if (distanciaM(lat, lon, p.latitud, p.longitud) <= radioM) centros.set(i + ',' + j, [lat, lon]);
            }
        }
    }

    const celdas = [];
    for (const [lat, lon] of centros.values()) {
        const valor = interpolar(lat, lon, puntos, radioM);
        if (valor !== null) celdas.push({ lat: redondear(lat, 6), lon: redondear(lon, 6), valor });
    }
    return celdas.sort((a, b) => a.lat - b.lat || a.lon - b.lon);
}

// ---------------------------------------------------------------------------
// latitud: R, longitud: R --> municipioCercano() --> Texto
// What it does: the name of the nearest town of the list if it is less than
//               20 km away; "" if not.
// ---------------------------------------------------------------------------
function municipioCercano(latitud, longitud) {
    let mejor = '';
    let mejorDistancia = DISTANCIA_MUNICIPIO_M;
    for (const [nombre, lat, lon] of MUNICIPIOS) {
        const distancia = distanciaM(latitud, longitud, lat, lon);
        if (distancia <= mejorDistancia) {
            mejor = nombre;
            mejorDistancia = distancia;
        }
    }
    return mejor;
}

// Mapa class: the database part (logica.mapa).
class Mapa {
    constructor(logica) {
        this.logica = logica;
    }

    get conexion() {
        return this.logica.conexion;
    }

    error(codigo, mensaje, campos = []) {
        const { ErrorLogica } = require('./Logica');
        return new ErrorLogica(codigo, mensaje, campos);
    }

    // -----------------------------------------------------------------------
    // contaminante: Texto, horas: N | undefined, calculo: Texto | undefined
    //     --> validarConsulta() --> { codigo, horas, calculo }
    // What it does: checks the pollutant code (O3, NO2, SO2, CO, PM10, PM2.5
    //               or TEMP; O3 if missing), the hours (1..720; 24 if missing) and the
    //               calculation («ultima» if missing, or «media»).
    //               Throws DATOS_NO_VALIDOS with the wrong fields.
    // -----------------------------------------------------------------------
    validarConsulta(contaminante, horas, calculo) {
        const campos = [];
        const codigo = contaminante === undefined ? 'O3' : String(contaminante).trim().toUpperCase();
        if (!CONTAMINANTES[codigo]) campos.push('contaminante');
        const horasValidas = horas === undefined ? HORAS_POR_DEFECTO : Number(horas);
        if (!Number.isInteger(horasValidas) || horasValidas < 1 || horasValidas > HORAS_MAXIMAS) campos.push('horas');
        const calculoValido = calculo === undefined ? 'ultima' : String(calculo).trim().toLowerCase();
        if (!CALCULOS.includes(calculoValido)) campos.push('calculo');
        if (campos.length > 0) throw this.error('DATOS_NO_VALIDOS', 'Consulta del mapa no válida', campos);
        return { codigo, horas: horasValidas, calculo: calculoValido };
    }

    // -----------------------------------------------------------------------
    // codigo: Texto, horas: N, ahora: Date --> mediasPorSensor() --> { unidad, medias: [ Media ] }
    // Media = { idMedicion, valor, latitud, longitud, fecha: Date, mediciones: N }
    //
    // What it does: for every sensor with measurements of that pollutant in
    //               the last hours, the mean of all of them, how many there
    //               are and the place and date of the newest one (a sensor is
    //               carried around; it is drawn where it measured last).
    //               Newest first.
    // -----------------------------------------------------------------------
    async mediasPorSensor(codigo, horas, ahora) {
        const f = await this.fuente(codigo);
        if (!f) return { unidad: unidadPorDefecto(codigo), medias: [] };

        const desde = new Date(ahora.getTime() - horas * 3600 * 1000);
        const [filas] = await this.conexion.query(
            `SELECT a.idSensor, a.media, a.total, MAX(m.idMedicion) AS idMedicion, m.fechaHora,
                    ST_Y(m.ubicacion) AS latitud, ST_X(m.ubicacion) AS longitud
               FROM (SELECT idSensor, AVG(${f.columna}) AS media, COUNT(*) AS total, MAX(fechaHora) AS ultima
                       FROM Mediciones
                      WHERE ${f.donde('')} AND fechaHora >= ? AND fechaHora <= ?
                      GROUP BY idSensor) a
               JOIN Mediciones m
                 ON m.idSensor = a.idSensor AND m.fechaHora = a.ultima AND ${f.donde('m.')}
              GROUP BY a.idSensor, a.media, a.total, m.fechaHora, latitud, longitud
              ORDER BY m.fechaHora DESC, a.idSensor`,
            [...f.parametros, desde, ahora, ...f.parametros]);

        const vistos = new Set();
        const medias = [];
        for (const f of filas) {
            const idSensor = Number(f.idSensor);
            if (vistos.has(idSensor)) continue;       // dos mediciones a la misma hora: una sola
            vistos.add(idSensor);
            medias.push({
                idMedicion: Number(f.idMedicion),
                valor: redondear(Number(f.media), 2),
                latitud: Number(f.latitud),
                longitud: Number(f.longitud),
                fecha: new Date(f.fechaHora),
                mediciones: Number(f.total)
            });
        }
        return { unidad: f.unidad, medias };
    }

    // -----------------------------------------------------------------------
    // codigo: Texto --> fuente() --> Fuente | null
    // Fuente = { unidad, columna: Texto, donde: (alias: Texto) --> Texto, parametros: [ ] }
    //
    // What it does: where the values of the sensors are in Mediciones. A
    //               pollutant: the rows of that pollutant (valorMedicion);
    //               null if it is not in Contaminantes. TEMP: the
    //               temperature that the node sends with each ozone
    //               measurement (column temperatura, T018), in °C.
    // -----------------------------------------------------------------------
    async fuente(codigo) {
        if (codigo === 'TEMP') {
            return {
                unidad: '°C',
                columna: 'temperatura',
                donde: (alias) => `${alias}temperatura IS NOT NULL`,
                parametros: []
            };
        }
        const [contaminantes] = await this.conexion.query(
            'SELECT idContaminante, unidad FROM Contaminantes WHERE UPPER(nombre) IN (?)', [CONTAMINANTES[codigo]]);
        if (contaminantes.length === 0) return null;
        return {
            unidad: contaminantes[0].unidad,
            columna: 'valorMedicion',
            donde: (alias) => `${alias}idContaminante IN (?)`,
            parametros: [contaminantes.map((c) => c.idContaminante)]
        };
    }

    // -----------------------------------------------------------------------
    // codigo: Texto, horas: N, ahora: Date --> lecturasRecientes() --> { unidad, porSensor: Map }
    // What it does: for every sensor with measurements of that pollutant in
    //               the last hours, its newest reading and the ones of the 10
    //               minutes before it (to smooth them). Newest first.
    // -----------------------------------------------------------------------
    async lecturasRecientes(codigo, horas, ahora) {
        const porSensor = new Map();
        const f = await this.fuente(codigo);
        if (!f) return { unidad: unidadPorDefecto(codigo), porSensor };

        const desde = new Date(ahora.getTime() - horas * 3600 * 1000);
        const [filas] = await this.conexion.query(
            `SELECT m.idMedicion, m.idSensor, m.${f.columna} AS valor,
                    ST_Y(m.ubicacion) AS latitud, ST_X(m.ubicacion) AS longitud, m.fechaHora
               FROM Mediciones m
               JOIN (SELECT idSensor, MAX(fechaHora) AS ultima
                       FROM Mediciones
                      WHERE ${f.donde('')} AND fechaHora >= ? AND fechaHora <= ?
                      GROUP BY idSensor) u
                 ON u.idSensor = m.idSensor
                AND m.fechaHora <= u.ultima
                AND m.fechaHora >= DATE_SUB(u.ultima, INTERVAL ? SECOND)
              WHERE ${f.donde('m.')}
              ORDER BY m.idSensor, m.fechaHora DESC, m.idMedicion DESC`,
            [...f.parametros, desde, ahora, VENTANA_SUAVIZADO_S, ...f.parametros]);

        for (const fila of filas) {
            const idSensor = Number(fila.idSensor);
            if (!porSensor.has(idSensor)) porSensor.set(idSensor, []);
            porSensor.get(idSensor).push({
                idMedicion: Number(fila.idMedicion),
                valor: Number(fila.valor),
                latitud: Number(fila.latitud),
                longitud: Number(fila.longitud),
                fecha: new Date(fila.fechaHora)
            });
        }
        return { unidad: f.unidad, porSensor };
    }

    // -----------------------------------------------------------------------
    // contaminante: Texto, horas: N, ahora: Date, calculo: Texto
    //     --> ultimasMediciones() --> [ MedicionMapa ]
    // MedicionMapa = { id, lat, lon, valor, unidad, tipo: "ciudadano", fecha: ISO, municipio,
    //                  mediciones?: N }
    //
    // With calculo = "media" (selector of the period of the app, T013):
    //               valor is the mean of each sensor (and of each station) in
    //               the period, fecha its newest measurement and mediciones
    //               how many there are.
    //
    // What it does: the newest measurement of each sensor (GET /mediciones).
    //               id is the measurement's, never the sensor's or the user's.
    //               After them, the newest one of each official station of
    //               the GVA (tipo "oficial", T033), which are published once
    //               a day, so they look back at least 72 hours (or «horas» if
    //               it is more).
    // -----------------------------------------------------------------------
    async ultimasMediciones(contaminante, horas, ahora = new Date(), calculo = undefined) {
        const consulta = this.validarConsulta(contaminante, horas, calculo);
        if (consulta.calculo === 'media') return this.medias(consulta, ahora);
        const { unidad, porSensor } = await this.lecturasRecientes(consulta.codigo, consulta.horas, ahora);
        const oficiales = await this.logica.estacionesOficiales.ultimas(consulta.codigo, ahora, consulta.horas);
        const ciudadanas = [...porSensor.values()]
            .map((lecturas) => lecturas[0])
            .sort((a, b) => b.fecha - a.fecha)
            .map((l) => ({
                id: l.idMedicion,
                lat: l.latitud,
                lon: l.longitud,
                valor: l.valor,
                unidad,
                tipo: 'ciudadano',
                fecha: l.fecha.toISOString(),
                municipio: municipioCercano(l.latitud, l.longitud)
            }));
        return ciudadanas.concat(oficiales);
    }

    // consulta: { codigo, horas }, ahora: Date --> medias() --> [ MedicionMapa ]   (con mediciones)
    async medias(consulta, ahora) {
        const { unidad, medias } = await this.mediasPorSensor(consulta.codigo, consulta.horas, ahora);
        const oficiales = await this.logica.estacionesOficiales.medias(consulta.codigo, ahora, consulta.horas);
        const ciudadanas = medias.map((m) => ({
            id: m.idMedicion,
            lat: m.latitud,
            lon: m.longitud,
            valor: m.valor,
            unidad,
            tipo: 'ciudadano',
            fecha: m.fecha.toISOString(),
            municipio: municipioCercano(m.latitud, m.longitud),
            mediciones: m.mediciones
        }));
        return ciudadanas.concat(oficiales);
    }

    // -----------------------------------------------------------------------
    // contaminante: Texto, horas: N, ahora: Date, calculo: Texto
    //     --> puntosProcesados() --> { unidad, puntos: [ Punto ] }
    // What it does: the measurements ready to interpolate: smoothed by sensor
    //               and with the sensors that are very close combined. With
    //               calculo = "media", the mean of each sensor in the period
    //               instead of the smoothed newest value.
    // -----------------------------------------------------------------------
    async puntosProcesados(contaminante, horas, ahora = new Date(), calculo = undefined) {
        const consulta = this.validarConsulta(contaminante, horas, calculo);
        if (consulta.calculo === 'media') {
            const { unidad, medias } = await this.mediasPorSensor(consulta.codigo, consulta.horas, ahora);
            return { unidad, puntos: combinarCercanos(medias) };
        }
        const { unidad, porSensor } = await this.lecturasRecientes(consulta.codigo, consulta.horas, ahora);
        const suavizados = [...porSensor.values()].map(suavizarSensor).filter(Boolean);
        return { unidad, puntos: combinarCercanos(suavizados) };
    }

    // -----------------------------------------------------------------------
    // consulta: { contaminante?, horas?, calculo?, latMin, latMax, lngMin, lngMax }, ahora: Date
    //     --> interpolado() --> MapaInterpolado
    // MapaInterpolado = { contaminante, unidad, radioM, tamanoCeldaM, celdas: [ Celda ] }
    //
    // What it does: the interpolated map of the zone (GET /mapa/interpolado).
    //               The zone must be at most 0,5° per side. Cells more than
    //               50 m from every measurement are not in the answer.
    // -----------------------------------------------------------------------
    async interpolado(consulta = {}, ahora = new Date()) {
        const { codigo, horas, calculo } = this.validarConsulta(consulta.contaminante, consulta.horas, consulta.calculo);
        const zona = this.validarZona(consulta);
        const { unidad, puntos } = await this.puntosProcesados(codigo, horas, ahora, calculo);
        return {
            contaminante: codigo,
            unidad,
            radioM: RADIO_INTERPOLACION_M,
            tamanoCeldaM: TAMANO_CELDA_M,
            celdas: celdasInterpoladas(puntos, zona)
        };
    }

    // -----------------------------------------------------------------------
    // consulta: { latMin, latMax, lngMin, lngMax } --> validarZona() --> Zona
    // What it does: they must be numbers (also as text from the URL), inside
    //               the world, min < max and at most 0,5° per side.
    // -----------------------------------------------------------------------
    validarZona(consulta) {
        const leer = (valor) => (valor === undefined || valor === '' ? NaN : Number(valor));
        const zona = {
            latMin: leer(consulta.latMin), latMax: leer(consulta.latMax),
            lngMin: leer(consulta.lngMin), lngMax: leer(consulta.lngMax)
        };
        const campos = [];
        for (const campo of ['latMin', 'latMax']) {
            if (!esNumero(zona[campo]) || zona[campo] < -90 || zona[campo] > 90) campos.push(campo);
        }
        for (const campo of ['lngMin', 'lngMax']) {
            if (!esNumero(zona[campo]) || zona[campo] < -180 || zona[campo] > 180) campos.push(campo);
        }
        if (campos.length === 0) {
            if (zona.latMin >= zona.latMax || zona.latMax - zona.latMin > LADO_MAXIMO_GRADOS) campos.push('latMin', 'latMax');
            if (zona.lngMin >= zona.lngMax || zona.lngMax - zona.lngMin > LADO_MAXIMO_GRADOS) campos.push('lngMin', 'lngMax');
        }
        if (campos.length > 0) throw this.error('DATOS_NO_VALIDOS', 'Zona del mapa no válida', campos);
        return zona;
    }
}

module.exports = {
    Mapa, suavizarSensor, combinarCercanos, interpolar, celdasInterpoladas, municipioCercano,
    distanciaM, radioDesdeEntorno, RADIO_INTERPOLACION_M, TAMANO_CELDA_M
};
