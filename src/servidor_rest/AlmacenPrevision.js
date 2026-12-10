// ---------------------------------------------------------------------------
// Fichero:     AlmacenPrevision.js
// Descripción: Guarda en un fichero JSON la última previsión de ozono calculada
//              (por el worker Python o enviada por el script generar_prevision.py)
//              para que el servidor pueda seguir respondiendo cuando no puede
//              calcularla, por ejemplo en el servidor de la UPV, donde no se
//              puede ejecutar Python. Nunca lanza errores al guardar o leer:
//              un fallo del disco no debe tumbar la previsión. Tarea T011.
// Autores:     Equipo 04 – SenseTech
// Fecha:       10/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const fs = require('fs');
const path = require('path');

const ARCHIVO_POR_DEFECTO = path.resolve(__dirname, '..', '..', 'data', 'prevision', 'ultima_prevision.json');
const MAX_ANTIGUEDAD_MS = 2 * 60 * 60 * 1000;   // pasadas 2 h sin recalcular, se avisa de que es antigua
const MAX_PREDICCIONES = 200;

// ---------------------------------------------------------------------------
// resultado: Object --> validarPrevision() --> [Text]
// What it does: lista de problemas de una previsión (vacía si es válida): cada
//               hora debe llevar fecha, ozono numérico y nivel.
// ---------------------------------------------------------------------------
function validarPrevision(resultado) {
    const problemas = [];
    if (!resultado || typeof resultado !== 'object' || Array.isArray(resultado)) {
        return ['la previsión debe ser un objeto'];
    }
    const horas = resultado.predicciones;
    if (!Array.isArray(horas) || horas.length === 0 || horas.length > MAX_PREDICCIONES) {
        problemas.push('predicciones');
    } else if (!horas.every((h) => h && typeof h === 'object'
        && Number.isFinite(Date.parse(h.fecha_hora))
        && typeof h.ozono_predicho === 'number' && Number.isFinite(h.ozono_predicho)
        && typeof h.nivel === 'string')) {
        problemas.push('predicciones');
    }
    if (typeof resultado.hora_pico !== 'string' || !Number.isFinite(Date.parse(resultado.hora_pico))) {
        problemas.push('hora_pico');
    }
    if (typeof resultado.valor_pico !== 'number' || !Number.isFinite(resultado.valor_pico)) {
        problemas.push('valor_pico');
    }
    return problemas;
}

// ---------------------------------------------------------------------------
// calculadaEn: Text, ahora: N, maxMs: N --> estaAntigua() --> B
// What it does: V si la previsión se calculó hace más de maxMs (o la fecha no vale).
// ---------------------------------------------------------------------------
function estaAntigua(calculadaEn, ahora, maxMs = MAX_ANTIGUEDAD_MS) {
    const momento = Date.parse(calculadaEn);
    return !Number.isFinite(momento) || ahora - momento > maxMs;
}

// AlmacenPrevision class: the last forecast that was calculated, on disk.
class AlmacenPrevision {

    // opciones (todas opcionales; las usan los tests):
    //   archivo   ruta del JSON (por defecto data/prevision/ultima_prevision.json)
    //   ahora()   --> ms
    //   log: { warn() }
    constructor(opciones = {}) {
        this.archivo = opciones.archivo || process.env.PREVISION_ARCHIVO || ARCHIVO_POR_DEFECTO;
        this.ahora = opciones.ahora || Date.now;
        this.log = opciones.log || console;
    }

    // -----------------------------------------------------------------------
    // resultado: Object, calculadaEn: Text --> guardar() --> Object
    // What it does: guarda la previsión con su «calculada_en» (ahora, si no se
    //               da una fecha válida y no futura) y la devuelve. Si el disco
    //               falla lo anota en el log y devuelve igualmente la previsión.
    // -----------------------------------------------------------------------
    guardar(resultado, calculadaEn) {
        const ahora = this.ahora();
        const momento = Date.parse(calculadaEn);
        const instante = Number.isFinite(momento) && momento <= ahora ? momento : ahora;
        const registro = { ...resultado, calculada_en: new Date(instante).toISOString() };
        try {
            fs.mkdirSync(path.dirname(this.archivo), { recursive: true });
            // Se escribe en un fichero temporal y se renombra: nunca queda un JSON a medias
            const temporal = `${this.archivo}.${process.pid}.tmp`;
            fs.writeFileSync(temporal, JSON.stringify(registro), 'utf8');
            fs.renameSync(temporal, this.archivo);
        } catch (error) {
            this.log.warn(`[previsión] no se pudo guardar la última previsión: ${error.message}`);
        }
        return registro;
    }

    // -----------------------------------------------------------------------
    // --> leer() --> Object | null
    // What it does: la última previsión guardada (con «calculada_en»), o null
    //               si no hay, está corrupta o no es válida.
    // -----------------------------------------------------------------------
    leer() {
        let texto;
        try {
            texto = fs.readFileSync(this.archivo, 'utf8');
        } catch (error) {
            return null;
        }
        try {
            const registro = JSON.parse(texto);
            if (validarPrevision(registro).length > 0 || !Number.isFinite(Date.parse(registro.calculada_en))) {
                throw new Error('contenido no válido');
            }
            return registro;
        } catch (error) {
            this.log.warn(`[previsión] la última previsión guardada no se puede leer: ${error.message}`);
            return null;
        }
    }
}

module.exports = { AlmacenPrevision, validarPrevision, estaAntigua, MAX_ANTIGUEDAD_MS };
