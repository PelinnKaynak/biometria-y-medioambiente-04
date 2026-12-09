// ---------------------------------------------------------------------------
// Fichero:     EstacionesOficiales.js
// Descripción: Mediciones de las estaciones oficiales de la Red Valenciana de
//              Vigilancia y Control de la Contaminación Atmosférica (GVA).
//              Descarga de dadesobertes.gva.es los dos CSV públicos (las
//              estaciones con sus coordenadas y las últimas 2000 mediciones
//              horarias), se queda con O3, NO2, SO2, CO, PM10, PM2.5 y la
//              temperatura (TEMP) y los guarda en la tabla MedicionesOficiales. El mapa las devuelve
//              junto a las de los sensores ciudadanos (Mapa.js), con
//              tipo "oficial". Se hace en Node y no con el script de Python de
//              la previsión porque Plesk no deja ejecutar Python.
//              Diseño en doc/logica_design.md. Tarea T033 · H007, H008, H010.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const https = require('https');

// Datos abiertos de la Generalitat Valenciana (licencia CC BY 4.0)
const URL_ESTACIONES = 'https://dadesobertes.gva.es/dataset/86e77a12-ef40-4b38-ad9e-fd3084a5c5ad/'
    + 'resource/dcb1317b-b9de-466a-b524-111a7c6864c8/download/'
    + 'estaciones-de-la-red-valenciana-de-vigilancia-y-control-de-la-contaminacion-atmosferica.csv';
const URL_MEDICIONES = 'https://dadesobertes.gva.es/dataset/a6cb2dcf-7c08-42b1-957f-0ec7cdd16ab4/'
    + 'resource/20e3d8ff-ee72-47fe-95c6-c36a134648a5/download/'
    + 'medidas-de-contaminacion-por-horas-ultimos-2000-registros.csv';

// Contaminantes que usa AERIS: identificador del CSV de la GVA -> código del mapa
// (la temperatura no es un contaminante, pero el mapa también la enseña)
const CONTAMINANTES_GVA = {
    'O3': 'O3', 'NO2': 'NO2', 'SO2': 'SO2', 'CO': 'CO', 'PM10': 'PM10', 'PM2.5': 'PM2.5', 'TEMP.': 'TEMP'
};
const UNIDAD_CO = 'mg/m³';
const UNIDAD_TEMP = '°C';
const UNIDAD_RESTO = 'µg/m³';
// Ojo: «Sin datos» en la columna «color» NO quiere decir que falte el valor:
// es que ese parámetro no tiene niveles de color (CO, PM, temperatura…). Una
// hora sin dato viene con el valor vacío.
const ZONA_GVA = 'Europe/Madrid';            // la GVA publica la fecha y la hora en hora de España
const HORAS_OFICIALES = 72;                  // se publican una vez al día: pueden tener más de 24 h
const TIEMPO_DESCARGA_MS = 40000;
const FILAS_POR_INSERT = 300;

// ---------------------------------------------------------------------------
// texto: Texto --> leerCSV() --> [ { columna: Texto } ]
// What it does: reads a CSV separated by «;» with the values between quotes
//               (the format of dadesobertes.gva.es). The column names go in
//               lowercase. Empty lines are skipped.
// ---------------------------------------------------------------------------
function leerCSV(texto) {
    const lineas = String(texto || '').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim() !== '');
    if (lineas.length === 0) return [];
    const columnas = partirLinea(lineas[0]).map((c) => c.trim().toLowerCase());
    return lineas.slice(1).map((linea) => {
        const valores = partirLinea(linea);
        const fila = {};
        columnas.forEach((columna, i) => { fila[columna] = (valores[i] ?? '').trim(); });
        return fila;
    });
}

// linea: Texto --> partirLinea() --> [ Texto ]   (respeta «;» dentro de las comillas)
function partirLinea(linea) {
    const valores = [];
    let actual = '';
    let entreComillas = false;
    for (let i = 0; i < linea.length; i++) {
        const c = linea[i];
        if (c === '"') {
            if (entreComillas && linea[i + 1] === '"') {
                actual += '"';
                i++;
            } else {
                entreComillas = !entreComillas;
            }
        } else if (c === ';' && !entreComillas) {
            valores.push(actual);
            actual = '';
        } else {
            actual += c;
        }
    }
    valores.push(actual);
    return valores;
}

// texto: Texto --> numero() --> R | NaN   (acepta coma o punto decimal)
function numero(texto) {
    const limpio = String(texto ?? '').trim().replace(',', '.');
    return limpio === '' ? NaN : Number(limpio);
}

// ---------------------------------------------------------------------------
// csv: Texto --> leerEstaciones() --> Map( codigo -> { latitud, longitud, activa } )
// What it does: the stations of the GVA with valid coordinates.
// ---------------------------------------------------------------------------
function leerEstaciones(csv) {
    const estaciones = new Map();
    for (const fila of leerCSV(csv)) {
        const codigo = normalizarCodigo(fila.cd_estacion);
        const latitud = numero(fila.latitud);
        const longitud = numero(fila.longitud);
        if (!codigo || !Number.isFinite(latitud) || !Number.isFinite(longitud)
            || Math.abs(latitud) > 90 || Math.abs(longitud) > 180) continue;
        estaciones.set(codigo, { latitud, longitud, activa: fila.activa !== 'N' });
    }
    return estaciones;
}

// codigo: Texto --> normalizarCodigo() --> Texto   (8 cifras, como «46131002»)
function normalizarCodigo(codigo) {
    const limpio = String(codigo ?? '').trim().replace(/\.0$/, '');
    return /^\d{1,8}$/.test(limpio) ? limpio.padStart(8, '0') : '';
}

// ---------------------------------------------------------------------------
// fecha: Texto, hora: Texto --> horaDeEspanaAUTC() --> Date | null
// What it does: «05/12/2026», «23:00» in Spanish time -> the same moment in
//               UTC (winter +1 h, summer +2 h). «24:00» is the next day at
//               00:00. null if it is not a valid date.
// ---------------------------------------------------------------------------
function horaDeEspanaAUTC(fecha, hora) {
    const f = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(fecha ?? '').trim());
    const h = /^(\d{1,2}):(\d{2})/.exec(String(hora ?? '').trim());
    if (!f || !h) return null;
    const [dia, mes, anyo] = [Number(f[1]), Number(f[2]), Number(f[3])];
    const [horas, minutos] = [Number(h[1]), Number(h[2])];
    if (mes < 1 || mes > 12 || dia < 1 || dia > 31 || horas > 24 || minutos > 59) return null;
    // Primero como si fuera UTC; luego se resta la diferencia de España en ese momento
    const comoUTC = Date.UTC(anyo, mes - 1, dia, horas, minutos);
    const comprobada = new Date(Date.UTC(anyo, mes - 1, dia));
    if (comprobada.getUTCDate() !== dia) return null;              // 31/02, etc.
    let instante = comoUTC - diferenciaConUTC(comoUTC);
    instante = comoUTC - diferenciaConUTC(instante);                // ajuste en el cambio de hora
    return new Date(instante);
}

// instante: N (ms) --> diferenciaConUTC() --> N (ms que España va por delante de UTC)
function diferenciaConUTC(instante) {
    const partes = new Intl.DateTimeFormat('en-GB', {
        timeZone: ZONA_GVA, hourCycle: 'h23',
        year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    }).formatToParts(new Date(instante));
    const v = (tipo) => Number(partes.find((p) => p.type === tipo).value);
    return Date.UTC(v('year'), v('month') - 1, v('day'), v('hour'), v('minute')) - Math.floor(instante / 60000) * 60000;
}

// ---------------------------------------------------------------------------
// codigo: Texto, valor: R, unidad: Texto --> valorEnUnidadAERIS() --> { valor, unidad } | null
// What it does: CO in mg/m³ (if it comes in µg/m³ it is divided by 1000),
//               the temperature in °C (it can be below 0) and the rest in
//               µg/m³, the same units as the map. null if the value is not
//               valid.
// ---------------------------------------------------------------------------
function valorEnUnidadAERIS(codigo, valor, unidad) {
    if (!Number.isFinite(valor)) return null;
    if (codigo === 'TEMP') {
        return valor < -60 || valor > 60 ? null : { valor: redondear(valor, 1), unidad: UNIDAD_TEMP };
    }
    if (valor < 0) return null;
    if (codigo === 'CO') {
        const enMicrogramos = /^(u|µ)g/i.test(String(unidad).trim());
        return { valor: redondear(enMicrogramos ? valor / 1000 : valor, 3), unidad: UNIDAD_CO };
    }
    return { valor: redondear(valor, 2), unidad: UNIDAD_RESTO };
}

function redondear(valor, decimales) {
    const f = 10 ** decimales;
    return Math.round(valor * f) / f;
}

// ---------------------------------------------------------------------------
// csv: Texto, estaciones: Map --> leerMediciones() --> [ MedicionOficial ]
// MedicionOficial = { codigoEstacion, nombreEstacion, contaminante, valor, unidad,
//                     latitud, longitud, fecha: Date (UTC) }
// What it does: the rows of the pollutants that AERIS uses (and the
//               temperature), from stations whose coordinates are known,
//               with a valid value (an hour without data has it empty).
// ---------------------------------------------------------------------------
function leerMediciones(csv, estaciones) {
    const mediciones = [];
    for (const fila of leerCSV(csv)) {
        const contaminante = CONTAMINANTES_GVA[String(fila.identificador || '').trim().toUpperCase()];
        if (!contaminante) continue;
        const codigoEstacion = normalizarCodigo(fila.cd_estacion);
        const estacion = estaciones.get(codigoEstacion);
        if (!estacion) continue;
        const fecha = horaDeEspanaAUTC(fila.fecha, fila.hora);
        const convertido = valorEnUnidadAERIS(contaminante, numero(fila.valor), fila.unidad);
        if (!fecha || !convertido) continue;
        mediciones.push({
            codigoEstacion,
            nombreEstacion: (fila.ds_estacion || codigoEstacion).slice(0, 100),
            contaminante,
            valor: convertido.valor,
            unidad: convertido.unidad,
            latitud: estacion.latitud,
            longitud: estacion.longitud,
            fecha
        });
    }
    return mediciones;
}

// ---------------------------------------------------------------------------
// url: Texto --> descargarTexto() --> Promesa<Texto>
// What it does: GET over HTTPS (follows up to 3 redirections), as UTF-8 text.
//               Fails if the answer is not 200 or takes more than 40 s.
// ---------------------------------------------------------------------------
function descargarTexto(url, saltos = 3) {
    return new Promise((resolver, rechazar) => {
        const peticion = https.get(url, { headers: { 'User-Agent': 'AERIS-proyecto-academico/1.0' } }, (respuesta) => {
            const { statusCode, headers } = respuesta;
            if (statusCode >= 300 && statusCode < 400 && headers.location && saltos > 0) {
                respuesta.resume();
                resolver(descargarTexto(new URL(headers.location, url).toString(), saltos - 1));
                return;
            }
            if (statusCode !== 200) {
                respuesta.resume();
                rechazar(new Error(`La GVA ha respondido ${statusCode}`));
                return;
            }
            const trozos = [];
            respuesta.on('data', (t) => trozos.push(t));
            respuesta.on('end', () => resolver(Buffer.concat(trozos).toString('utf8')));
            respuesta.on('error', rechazar);
        });
        peticion.setTimeout(TIEMPO_DESCARGA_MS, () => peticion.destroy(new Error('La GVA no responde')));
        peticion.on('error', rechazar);
    });
}

// ---------------------------------------------------------------------------
// EstacionesOficiales class: the database part (logica.estacionesOficiales).
// ---------------------------------------------------------------------------
class EstacionesOficiales {

    // -----------------------------------------------------------------------
    // logica: Logica, descargar: ( url: Texto ) --> Promesa<Texto>   (opcional, para los tests)
    // -----------------------------------------------------------------------
    constructor(logica, descargar = descargarTexto) {
        this.logica = logica;
        this.descargar = descargar;
        this.estaciones = null;               // se descargan una vez y se guardan aquí
    }

    get conexion() {
        return this.logica.conexion;
    }

    // -----------------------------------------------------------------------
    // --> actualizar() --> { leidas: N, guardadas: N }
    // What it does: downloads the stations (only the first time) and the last
    //               measurements of the GVA and saves them. The ones already
    //               saved are updated (the GVA corrects provisional data), so
    //               it can run every hour without duplicating anything.
    // -----------------------------------------------------------------------
    async actualizar() {
        if (!this.estaciones || this.estaciones.size === 0) {
            this.estaciones = leerEstaciones(await this.descargar(URL_ESTACIONES));
        }
        const mediciones = leerMediciones(await this.descargar(URL_MEDICIONES), this.estaciones);
        const guardadas = await this.guardar(mediciones);
        return { leidas: mediciones.length, guardadas };
    }

    // -----------------------------------------------------------------------
    // mediciones: [ MedicionOficial ] --> guardar() --> N (mediciones guardadas)
    // What it does: INSERT … ON DUPLICATE KEY UPDATE in groups of 300: a
    //               station, pollutant and hour is saved only once.
    // -----------------------------------------------------------------------
    async guardar(mediciones) {
        for (let i = 0; i < mediciones.length; i += FILAS_POR_INSERT) {
            const trozo = mediciones.slice(i, i + FILAS_POR_INSERT);
            const valores = [];
            for (const m of trozo) {
                valores.push(m.codigoEstacion, m.nombreEstacion, m.contaminante, m.valor, m.unidad,
                    m.longitud, m.latitud, m.fecha);
            }
            await this.conexion.query(
                `INSERT INTO MedicionesOficiales
                    (codigoEstacion, nombreEstacion, contaminante, valor, unidad, ubicacion, fechaHora)
                 VALUES ${trozo.map(() => '(?, ?, ?, ?, ?, POINT(?, ?), ?)').join(', ')}
                 ON DUPLICATE KEY UPDATE valor = VALUES(valor), unidad = VALUES(unidad),
                    nombreEstacion = VALUES(nombreEstacion)`,
                valores);
        }
        return mediciones.length;
    }

    // -----------------------------------------------------------------------
    // contaminante: Texto (código del mapa), ahora: Date, horas: N (opcional)
    //     --> ultimas() --> [ MedicionMapa ]
    // MedicionMapa = { id, lat, lon, valor, unidad, tipo: "oficial", fecha: ISO, municipio }
    //
    // What it does: the newest measurement of each station of that pollutant
    //               in the last «horas» hours, but never less than 72 (the
    //               GVA publishes once a day). id
    //               is negative so it never matches the id of a citizen
    //               measurement; municipio is the name of the station.
    // -----------------------------------------------------------------------
    async ultimas(contaminante, ahora = new Date(), horas = 0) {
        const ventana = Math.max(HORAS_OFICIALES, Number(horas) || 0);
        const desde = new Date(ahora.getTime() - ventana * 3600 * 1000);
        const [filas] = await this.conexion.query(
            `SELECT o.idMedicionOficial, o.nombreEstacion, o.valor, o.unidad, o.fechaHora,
                    ST_Y(o.ubicacion) AS latitud, ST_X(o.ubicacion) AS longitud
               FROM MedicionesOficiales o
               JOIN (SELECT codigoEstacion, MAX(fechaHora) AS ultima
                       FROM MedicionesOficiales
                      WHERE contaminante = ? AND fechaHora >= ? AND fechaHora <= ?
                      GROUP BY codigoEstacion) u
                 ON u.codigoEstacion = o.codigoEstacion AND u.ultima = o.fechaHora
              WHERE o.contaminante = ?
              ORDER BY o.fechaHora DESC, o.codigoEstacion`,
            [contaminante, desde, ahora, contaminante]);
        return filas.map((f) => ({
            id: -Number(f.idMedicionOficial),
            lat: Number(f.latitud),
            lon: Number(f.longitud),
            valor: Number(f.valor),
            unidad: f.unidad,
            tipo: 'oficial',
            fecha: new Date(f.fechaHora).toISOString(),
            municipio: f.nombreEstacion
        }));
    }

    // -----------------------------------------------------------------------
    // contaminante: Texto, ahora: Date, horas: N --> medias() --> [ MedicionMapa ]   (con mediciones)
    // What it does: for each station, the mean of its values in the «horas»
    //               hours before its newest one (the GVA publishes with a
    //               delay, so «the last 24 h» are the last 24 h it has
    //               published). The newest one must be in the last max(horas,
    //               72) hours, like ultimas(). fecha is the newest one.
    // -----------------------------------------------------------------------
    async medias(contaminante, ahora = new Date(), horas = 24) {
        const ventana = Math.max(HORAS_OFICIALES, Number(horas) || 0);
        const desde = new Date(ahora.getTime() - ventana * 3600 * 1000);
        const [filas] = await this.conexion.query(
            `SELECT MIN(o.idMedicionOficial) AS idMedicionOficial, o.codigoEstacion,
                    MAX(o.nombreEstacion) AS nombreEstacion, AVG(o.valor) AS media, COUNT(*) AS total,
                    MAX(o.unidad) AS unidad, u.ultima,
                    MAX(ST_Y(o.ubicacion)) AS latitud, MAX(ST_X(o.ubicacion)) AS longitud
               FROM MedicionesOficiales o
               JOIN (SELECT codigoEstacion, MAX(fechaHora) AS ultima
                       FROM MedicionesOficiales
                      WHERE contaminante = ? AND fechaHora >= ? AND fechaHora <= ?
                      GROUP BY codigoEstacion) u
                 ON u.codigoEstacion = o.codigoEstacion
              WHERE o.contaminante = ?
                AND o.fechaHora <= u.ultima
                AND o.fechaHora > DATE_SUB(u.ultima, INTERVAL ? HOUR)
              GROUP BY o.codigoEstacion, u.ultima
              ORDER BY u.ultima DESC, o.codigoEstacion`,
            [contaminante, desde, ahora, contaminante, Number(horas) || 24]);
        return filas.map((f) => ({
            id: -Number(f.idMedicionOficial),
            lat: Number(f.latitud),
            lon: Number(f.longitud),
            valor: redondear(Number(f.media), contaminante === 'CO' ? 3 : 2),
            unidad: f.unidad,
            tipo: 'oficial',
            fecha: new Date(f.ultima).toISOString(),
            municipio: f.nombreEstacion,
            mediciones: Number(f.total)
        }));
    }
}

module.exports = {
    EstacionesOficiales,
    leerCSV, leerEstaciones, leerMediciones, horaDeEspanaAUTC, valorEnUnidadAERIS, normalizarCodigo,
    descargarTexto,
    URL_ESTACIONES, URL_MEDICIONES, HORAS_OFICIALES
};
