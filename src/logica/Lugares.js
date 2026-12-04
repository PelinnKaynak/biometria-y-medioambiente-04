// ---------------------------------------------------------------------------
// Fichero:     Lugares.js
// Descripción: Persistencia y consulta de los lugares habituales (T046).
//              Aísla cada operación por usuario y calcula el ozono actual
//              mediante interpolación inversa a la distancia con mediciones
//              recientes.
//              Usa las tablas Lugares, Mediciones y Contaminantes.
//              Desde T009 el ozono de cada lugar sale de la misma
//              interpolación que el mapa (Mapa.js): mediciones suavizadas,
//              sensores cercanos combinados y solo hasta 50 m; si no hay
//              ninguna medición tan cerca, el lugar no tiene valor.
// ---------------------------------------------------------------------------
'use strict';

const TIPOS_LUGAR = ['casa', 'trabajo', 'colegio', 'otro'];
const MAX_LUGARES = 5;
const MAX_NOMBRE = 80;
const MAX_DIRECCION = 255;
const EDAD_MAXIMA_MEDICION_MS = 24 * 60 * 60 * 1000;
const RADIO_TIERRA_KM = 6371.0088;
const { interpolar } = require('./Mapa');

function esNumero(valor) {
    return typeof valor === 'number' && Number.isFinite(valor);
}

function distanciaKm(lat1, lon1, lat2, lon2) {
    const radianes = grados => grados * Math.PI / 180;
    const dLat = radianes(lat2 - lat1);
    const dLon = radianes(lon2 - lon1);
    const a = Math.sin(dLat / 2) ** 2
        + Math.cos(radianes(lat1)) * Math.cos(radianes(lat2)) * Math.sin(dLon / 2) ** 2;
    return 2 * RADIO_TIERRA_KM * Math.asin(Math.sqrt(Math.min(1, a)));
}

// ---------------------------------------------------------------------------
// latitud: R, longitud: R, mediciones: [ { latitud, longitud, ozono | valor } ]
//     --> interpolarOzono() --> R | null
// What it does: the ozone at that point with the interpolation of the map
//               (Mapa.interpolar): only the measurements less than 50 m away
//               count; null if there is none (T009).
// ---------------------------------------------------------------------------
function interpolarOzono(latitud, longitud, mediciones) {
    const puntos = (mediciones || []).map((m) => ({
        latitud: Number(m.latitud),
        longitud: Number(m.longitud),
        valor: Number(m.valor !== undefined ? m.valor : m.ozono)
    }));
    return interpolar(Number(latitud), Number(longitud), puntos);
}

function aLugar(fila, ozonoActual) {
    const idLugar = Number(fila.idLugar);
    const direccion = fila.direccion;
    return {
        id: idLugar,
        idLugar,
        idUsuario: Number(fila.idUsuario),
        nombre: fila.nombre,
        tipo: fila.tipo,
        direccion,
        zona: direccion,
        latitud: Number(fila.latitud),
        longitud: Number(fila.longitud),
        avisosActivos: Boolean(fila.avisosActivos),
        ozonoActual,
        ozono: ozonoActual
    };
}

class Lugares {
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

    validarId(idLugar) {
        const id = Number(idLugar);
        if (!Number.isInteger(id) || id < 1) {
            throw this.error('DATOS_NO_VALIDOS', 'El identificador del lugar no es válido', ['idLugar']);
        }
        return id;
    }

    validar(datos) {
        const campos = [];
        if (typeof datos.nombre !== 'string' || datos.nombre.trim().length === 0
            || datos.nombre.trim().length > MAX_NOMBRE) {
            campos.push('nombre');
        }
        if (typeof datos.tipo !== 'string' || !TIPOS_LUGAR.includes(datos.tipo.trim().toLowerCase())) {
            campos.push('tipo');
        }
        if (typeof datos.direccion !== 'string' || datos.direccion.trim().length === 0
            || datos.direccion.trim().length > MAX_DIRECCION) {
            campos.push('direccion');
        }
        if (!esNumero(datos.latitud) || datos.latitud < -90 || datos.latitud > 90) {
            campos.push('latitud');
        }
        if (!esNumero(datos.longitud) || datos.longitud < -180 || datos.longitud > 180) {
            campos.push('longitud');
        }
        if (datos.avisosActivos !== undefined && typeof datos.avisosActivos !== 'boolean') {
            campos.push('avisosActivos');
        }
        if (campos.length > 0) {
            throw this.error('DATOS_NO_VALIDOS', 'Datos del lugar no válidos', campos);
        }
        return {
            nombre: datos.nombre.trim(),
            tipo: datos.tipo.trim().toLowerCase(),
            direccion: datos.direccion.trim(),
            latitud: datos.latitud,
            longitud: datos.longitud,
            avisosActivos: datos.avisosActivos === undefined ? true : datos.avisosActivos
        };
    }

    async listar(idUsuario, ahora = new Date()) {
        const [filas] = await this.conexion.execute(
            `SELECT idLugar, idUsuario, nombre, tipo, direccion, avisosActivos,
                    ST_Y(ubicacion) AS latitud, ST_X(ubicacion) AS longitud
               FROM Lugares
              WHERE idUsuario = ?
              ORDER BY idLugar`,
            [idUsuario]);
        if (filas.length === 0) {
            return [];
        }
        const mediciones = await this.medicionesRecientes(ahora);
        return filas.map((fila) => aLugar(fila,
            interpolarOzono(Number(fila.latitud), Number(fila.longitud), mediciones)));
    }

    async paraCuenta(idUsuario, ahora = new Date()) {
        const lugares = await this.listar(idUsuario, ahora);
        return lugares.map((lugar) => ({
            idLugar: lugar.idLugar,
            nombre: lugar.nombre,
            tipo: lugar.tipo,
            zona: lugar.zona,
            ozono: lugar.ozono
        }));
    }

    async crear(idUsuario, datos, ahora = new Date()) {
        const lugar = this.validar(datos || {});
        const conexion = await this.conexion.getConnection();
        let transaccionIniciada = false;
        try {
            await conexion.beginTransaction();
            transaccionIniciada = true;
            const [usuarios] = await conexion.execute(
                'SELECT idUsuario FROM Usuarios WHERE idUsuario = ? FOR UPDATE',
                [idUsuario]);
            if (usuarios.length === 0) {
                throw this.error('DATOS_NO_VALIDOS', 'El usuario no existe', ['idUsuario']);
            }
            const [[cuenta]] = await conexion.execute(
                'SELECT COUNT(*) AS total FROM Lugares WHERE idUsuario = ?',
                [idUsuario]);
            if (Number(cuenta.total) >= MAX_LUGARES) {
                throw this.error('LIMITE_LUGARES', `No se pueden guardar más de ${MAX_LUGARES} lugares`);
            }

            const punto = `POINT(${lugar.longitud} ${lugar.latitud})`;
            const [resultado] = await conexion.execute(
                `INSERT INTO Lugares (idUsuario, nombre, tipo, direccion, ubicacion, avisosActivos)
                 VALUES (?, ?, ?, ?, ST_GeomFromText(?), ?)`,
                [idUsuario, lugar.nombre, lugar.tipo, lugar.direccion, punto, lugar.avisosActivos]);
            await conexion.commit();
            transaccionIniciada = false;
            return this.obtener(idUsuario, resultado.insertId, ahora);
        } catch (error) {
            if (transaccionIniciada) await conexion.rollback();
            throw error;
        } finally {
            conexion.release();
        }
    }

    async actualizar(idUsuario, idLugar, cambios, ahora = new Date()) {
        const id = this.validarId(idLugar);
        if (!cambios || typeof cambios !== 'object' || Array.isArray(cambios)) {
            throw this.error('DATOS_NO_VALIDOS', 'Datos del lugar no válidos', ['lugar']);
        }
        const permitidos = ['nombre', 'tipo', 'direccion', 'latitud', 'longitud', 'avisosActivos'];
        const desconocidos = Object.keys(cambios).filter((campo) => !permitidos.includes(campo));
        if (desconocidos.length > 0 || Object.keys(cambios).length === 0) {
            throw this.error('DATOS_NO_VALIDOS', 'Datos del lugar no válidos',
                desconocidos.length > 0 ? desconocidos : ['lugar']);
        }

        const [filas] = await this.conexion.execute(
            `SELECT idLugar, nombre, tipo, direccion, avisosActivos,
                    ST_Y(ubicacion) AS latitud, ST_X(ubicacion) AS longitud
               FROM Lugares WHERE idLugar = ? AND idUsuario = ?`,
            [id, idUsuario]);
        if (filas.length === 0) {
            throw this.error('LUGAR_NO_EXISTE', 'El lugar no existe');
        }
        const actual = filas[0];
        const lugar = this.validar({
            nombre: cambios.nombre === undefined ? actual.nombre : cambios.nombre,
            tipo: cambios.tipo === undefined ? actual.tipo : cambios.tipo,
            direccion: cambios.direccion === undefined ? actual.direccion : cambios.direccion,
            latitud: cambios.latitud === undefined ? Number(actual.latitud) : cambios.latitud,
            longitud: cambios.longitud === undefined ? Number(actual.longitud) : cambios.longitud,
            avisosActivos: cambios.avisosActivos === undefined
                ? Boolean(actual.avisosActivos) : cambios.avisosActivos
        });
        const punto = `POINT(${lugar.longitud} ${lugar.latitud})`;
        const [resultado] = await this.conexion.execute(
            `UPDATE Lugares
                SET nombre = ?, tipo = ?, direccion = ?, ubicacion = ST_GeomFromText(?), avisosActivos = ?
              WHERE idLugar = ? AND idUsuario = ?`,
            [lugar.nombre, lugar.tipo, lugar.direccion, punto, lugar.avisosActivos, id, idUsuario]);
        if (resultado.affectedRows === 0) {
            throw this.error('LUGAR_NO_EXISTE', 'El lugar no existe');
        }
        return this.obtener(idUsuario, id, ahora);
    }

    async eliminar(idUsuario, idLugar) {
        const id = this.validarId(idLugar);
        const [resultado] = await this.conexion.execute(
            'DELETE FROM Lugares WHERE idLugar = ? AND idUsuario = ?',
            [id, idUsuario]);
        if (resultado.affectedRows === 0) {
            throw this.error('LUGAR_NO_EXISTE', 'El lugar no existe');
        }
        return { idLugar: id };
    }

    async obtener(idUsuario, idLugar, ahora = new Date()) {
        const lugares = await this.listar(idUsuario, ahora);
        const lugar = lugares.find((actual) => actual.idLugar === Number(idLugar));
        if (!lugar) {
            throw this.error('LUGAR_NO_EXISTE', 'El lugar no existe');
        }
        return lugar;
    }

    // -----------------------------------------------------------------------
    // ahora: Date --> medicionesRecientes() --> [ { latitud, longitud, ozono, valor } ]
    // What it does: the ozone measurements of the last 24 hours ready to
    //               interpolate, the same ones the map uses (T009).
    // -----------------------------------------------------------------------
    async medicionesRecientes(ahora = new Date()) {
        const { puntos } = await this.logica.mapa.puntosProcesados('O3', EDAD_MAXIMA_MEDICION_MS / 3600000, ahora);
        return puntos.map((p) => ({ latitud: p.latitud, longitud: p.longitud, valor: p.valor, ozono: p.valor }));
    }
}

module.exports = { Lugares, TIPOS_LUGAR, MAX_LUGARES, interpolarOzono, distanciaKm };
