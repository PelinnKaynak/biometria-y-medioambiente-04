// ---------------------------------------------------------------------------
// Fichero:     test_prevision_almacen.js
// Descripción: Tests de la T011: la última previsión guardada (se devuelve,
//              indicándolo, cuando no se puede calcular o no hay Python), la
//              recepción de la que envía generar_prevision.py, la explicación
//              del pico y que un fallo del clima no quite el ozono.
//              No usan la red, MySQL ni Python.
// Autores:     Equipo 04 – SenseTech
// Fecha:       10/12/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const express = require('express');
const { AlmacenPrevision, validarPrevision, estaAntigua } = require('../AlmacenPrevision');
const { ServicioClima, explicarPico } = require('../ClimaPrevision');
const { cargarRutasPrevision } = require('../RutasPrevision');
const { ErrorPrevision, MOTIVO_NO_DISPONIBLE } = require('../ServicioPrediccion');

const SIN_LOG = { warn() {}, error() {} };
const TOKEN = 'token-de-prueba';
const HORA = 60 * 60 * 1000;

// 48 horas desde 2026-12-10T10:00, con el pico a las 16:00
function crearPrevision(marca = 1) {
    const predicciones = [];
    for (let i = 0; i < 48; i++) {
        const fecha = new Date(Date.UTC(2026, 11, 10, 10 + i));
        predicciones.push({
            fecha_hora: fecha.toISOString().slice(0, 19),
            ozono_predicho: i === 6 ? 150 : 60 + marca,
            nivel: i === 6 ? 'moderado' : 'bueno'
        });
    }
    return {
        zona: 'Gandia', simulados: true, predicciones,
        hora_pico: predicciones[6].fecha_hora, valor_pico: 150, nivel_pico: 'moderado'
    };
}

async function iniciar(opciones) {
    const app = express();
    cargarRutasPrevision(app, opciones);
    const conexion = await new Promise((resolve) => { const c = app.listen(0, () => resolve(c)); });
    return { url: `http://127.0.0.1:${conexion.address().port}/api/prevision/ozono`, cerrar: () => conexion.close() };
}

describe('Última previsión guardada y recepción del script (T011)', function () {
    this.timeout(10000);

    let carpeta;
    let ahora;
    let almacen;
    let abiertos;

    beforeEach(() => {
        carpeta = fs.mkdtempSync(path.join(os.tmpdir(), 'aeris-prevision-'));
        ahora = Date.parse('2026-12-10T10:30:00Z');
        almacen = new AlmacenPrevision({ archivo: path.join(carpeta, 'sub', 'ultima.json'), ahora: () => ahora, log: SIN_LOG });
        abiertos = [];
    });
    afterEach(() => {
        abiertos.forEach((cerrar) => cerrar());
        fs.rmSync(carpeta, { recursive: true, force: true });
    });

    async function servidor(opciones) {
        const s = await iniciar({ almacen, ahora: () => ahora, ...opciones });
        abiertos.push(s.cerrar);
        return s.url;
    }

    // ----- AlmacenPrevision -----

    it('guarda y lee la previsión con su fecha de cálculo (crea la carpeta si falta)', function () {
        const registro = almacen.guardar(crearPrevision());
        assert.strictEqual(registro.calculada_en, '2026-12-10T10:30:00.000Z');
        const leida = almacen.leer();
        assert.strictEqual(leida.predicciones.length, 48);
        assert.strictEqual(leida.calculada_en, '2026-12-10T10:30:00.000Z');
    });

    it('si no hay fichero, leer() da null; si está corrupto o no es válido, también', function () {
        assert.strictEqual(almacen.leer(), null);
        fs.mkdirSync(path.dirname(almacen.archivo), { recursive: true });
        fs.writeFileSync(almacen.archivo, '{ no es json');
        assert.strictEqual(almacen.leer(), null);
        fs.writeFileSync(almacen.archivo, JSON.stringify({ predicciones: [] }));
        assert.strictEqual(almacen.leer(), null);
    });

    it('un fallo del disco no lanza error: devuelve la previsión igualmente', function () {
        const malo = new AlmacenPrevision({ archivo: path.join(carpeta, 'sub', 'x.json'), ahora: () => ahora, log: SIN_LOG });
        fs.writeFileSync(path.join(carpeta, 'sub'), 'esto es un fichero, no una carpeta');
        const registro = malo.guardar(crearPrevision());
        assert.strictEqual(registro.predicciones.length, 48);
        assert.strictEqual(malo.leer(), null);
    });

    it('la fecha de cálculo no puede estar en el futuro', function () {
        const registro = almacen.guardar(crearPrevision(), '2030-01-01T00:00:00Z');
        assert.strictEqual(registro.calculada_en, '2026-12-10T10:30:00.000Z');
    });

    it('validarPrevision detecta lo que falta; estaAntigua pasa de 2 horas', function () {
        assert.deepStrictEqual(validarPrevision(crearPrevision()), []);
        assert.ok(validarPrevision({}).includes('predicciones'));
        assert.ok(validarPrevision({ ...crearPrevision(), valor_pico: 'alto' }).includes('valor_pico'));
        assert.ok(validarPrevision(null).length > 0);
        assert.strictEqual(estaAntigua('2026-12-10T08:31:00Z', ahora), false);
        assert.strictEqual(estaAntigua('2026-12-10T08:29:00Z', ahora), true);
        assert.strictEqual(estaAntigua('basura', ahora), true);
    });

    // ----- GET: calcular o devolver la última -----

    it('si se puede calcular, devuelve las 48 horas, la guarda y no la marca como desactualizada', async function () {
        const url = await servidor({ servicio: { predecir: async () => crearPrevision() } });
        const cuerpo = await (await fetch(url)).json();
        assert.strictEqual(cuerpo.predicciones.length, 48);
        assert.strictEqual(cuerpo.desactualizada, false);
        assert.strictEqual(cuerpo.calculada_en, '2026-12-10T10:30:00.000Z');
        assert.strictEqual(almacen.leer().predicciones.length, 48);
    });

    it('si no se puede calcular, devuelve la última calculada e indica que lo es', async function () {
        almacen.guardar(crearPrevision(7));
        ahora += 20 * 60 * 1000;
        const url = await servidor({
            servicio: { predecir: async () => { throw new ErrorPrevision(MOTIVO_NO_DISPONIBLE, 'caído'); } }
        });
        const respuesta = await fetch(url);
        const cuerpo = await respuesta.json();
        assert.strictEqual(respuesta.status, 200);
        assert.strictEqual(cuerpo.desactualizada, true);
        assert.strictEqual(cuerpo.motivo_desactualizada, 'no_se_pudo_calcular');
        assert.strictEqual(cuerpo.calculada_en, '2026-12-10T10:30:00.000Z');
        assert.strictEqual(cuerpo.predicciones[0].ozono_predicho, 67);
    });

    it('si no se puede calcular y no hay ninguna guardada, responde 503 como antes', async function () {
        const url = await servidor({
            servicio: { predecir: async () => { throw new ErrorPrevision(MOTIVO_NO_DISPONIBLE, 'caído'); } }
        });
        const respuesta = await fetch(url);
        assert.strictEqual(respuesta.status, 503);
        assert.strictEqual((await respuesta.json()).motivo, 'no_disponible');
    });

    it('sin Python (UPV): sirve la guardada sin lanzar nada; pasadas 2 h avisa de que es antigua', async function () {
        let llamadas = 0;
        almacen.guardar(crearPrevision());
        const url = await servidor({ python: false, servicio: { predecir: async () => { llamadas++; return crearPrevision(); } } });

        let cuerpo = await (await fetch(url)).json();
        assert.strictEqual(cuerpo.desactualizada, false);

        ahora += 3 * HORA;
        cuerpo = await (await fetch(url)).json();
        assert.strictEqual(cuerpo.desactualizada, true);
        assert.strictEqual(cuerpo.motivo_desactualizada, 'antigua');
        assert.strictEqual(llamadas, 0, 'con python = false no se calcula nunca');
    });

    it('sin Python y sin ninguna guardada: 503', async function () {
        const url = await servidor({ python: false });
        assert.strictEqual((await fetch(url)).status, 503);
    });

    // ----- POST: lo que envía generar_prevision.py -----

    it('POST con el token guarda la previsión y el GET siguiente la sirve', async function () {
        const url = await servidor({ python: false, token: TOKEN });
        const enviada = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
            body: JSON.stringify({ ...crearPrevision(3), calculada_en: '2026-12-10T10:00:00Z' })
        });
        assert.strictEqual(enviada.status, 200);
        assert.deepStrictEqual(await enviada.json(), { guardada: true, calculada_en: '2026-12-10T10:00:00.000Z' });

        const cuerpo = await (await fetch(url)).json();
        assert.strictEqual(cuerpo.predicciones[0].ozono_predicho, 63);
        assert.strictEqual(cuerpo.calculada_en, '2026-12-10T10:00:00.000Z');
    });

    it('POST sin token o con token equivocado: 401 y no se guarda nada', async function () {
        const url = await servidor({ python: false, token: TOKEN });
        for (const cabeceras of [{}, { Authorization: 'Bearer otro' }, { Authorization: TOKEN }]) {
            const r = await fetch(url, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...cabeceras },
                body: JSON.stringify(crearPrevision())
            });
            assert.strictEqual(r.status, 401);
        }
        assert.strictEqual(almacen.leer(), null);
    });

    it('POST con una previsión no válida: 400 con los campos, y no se guarda', async function () {
        const url = await servidor({ python: false, token: TOKEN });
        const r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${TOKEN}` },
            body: JSON.stringify({ zona: 'Gandia', predicciones: 'muchas' })
        });
        const cuerpo = await r.json();
        assert.strictEqual(r.status, 400);
        assert.ok(cuerpo.campos.includes('predicciones'));
        assert.strictEqual(almacen.leer(), null);
    });

    it('POST sin PREVISION_TOKEN configurado: 503 «recepcion_no_configurada»', async function () {
        const url = await servidor({ python: false, token: '' });
        const r = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' },
            body: JSON.stringify(crearPrevision())
        });
        assert.strictEqual(r.status, 503);
        assert.strictEqual((await r.json()).motivo, 'recepcion_no_configurada');
    });

    // ----- Clima y explicación -----

    it('si el servicio del clima no responde, se devuelve igualmente la previsión del ozono', async function () {
        const url = await servidor({
            servicio: { predecir: async () => crearPrevision() },
            clima: new ServicioClima({ log: SIN_LOG, pedir: async () => { throw new Error('sin red'); } })
        });
        const respuesta = await fetch(url);
        const cuerpo = await respuesta.json();
        assert.strictEqual(respuesta.status, 200);
        assert.strictEqual(cuerpo.predicciones.length, 48);
        assert.strictEqual(cuerpo.predicciones[0].clima, null);
        assert.strictEqual(cuerpo.explicacion, undefined);
    });

    it('la previsión guardada también lleva el clima y la explicación del pico', async function () {
        almacen.guardar(crearPrevision());
        const pico = Date.parse(crearPrevision().hora_pico);
        const url = await servidor({
            python: false,
            clima: new ServicioClima({
                pedir: async () => ({
                    ok: true,
                    json: async () => ({
                        hourly: {
                            time: [pico / 1000], temperature_2m: [30], relative_humidity_2m: [40],
                            wind_speed_10m: [6], weather_code: [0], cloud_cover: [5], shortwave_radiation: [700]
                        }
                    })
                })
            })
        });
        const cuerpo = await (await fetch(url)).json();
        assert.strictEqual(cuerpo.predicciones[6].clima.sol, 700);
        assert.ok(/16:00/.test(cuerpo.explicacion));
    });

    it('explicarPico nombra solo lo que se cumple', function () {
        const todo = explicarPico('2026-12-10T16:00:00', { temperatura: 31.2, viento: 7, nubes: 0, sol: 720 });
        assert.ok(todo.includes('mucho sol (720 W/m²), calor (31 °C) y poco viento (7 km/h)'), todo);

        const soloCalor = explicarPico('2026-12-10T16:00:00', { temperatura: 27, viento: 25, nubes: 80, sol: 100 });
        assert.ok(soloCalor.includes('calor (27 °C)') && !soloCalor.includes('poco viento (') && !soloCalor.includes('mucho sol'), soloCalor);

        const despejado = explicarPico('2026-12-10T16:00:00', { temperatura: 12, viento: 30, nubes: 10, sol: null });
        assert.ok(despejado.includes('el cielo despejado'), despejado);

        const nada = explicarPico('2026-12-10T16:00:00', { temperatura: 12, viento: 30, nubes: 90, sol: 50 });
        assert.ok(nada.includes('no hay sol, calor ni calma'), nada);
    });
});
