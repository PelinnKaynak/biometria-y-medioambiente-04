// ---------------------------------------------------------------------------
// Fichero:     test_contaminantes.js
// Descripción: Tests de la información de contaminantes y del umbral de
//              alerta (T010 · H021, H015) con la BD de pruebas.
// ---------------------------------------------------------------------------
'use strict';

const assert = require('node:assert/strict');
const { Logica } = require('../Logica');
const { debeAvisarPersonal } = require('../Alertas');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('./bdPruebas');

describe('Contaminantes y umbral de alerta (T010)', function () {

    let logica, idUsuario;

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS, async () => {},
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        ({ idUsuario } = await logica.registrarUsuario('Laura', 'Martínez', 'laura@aeris.es', 'Aire2026!', true, true));
    });

    after(async function () {
        await logica.cerrar();
    });

    async function umbralEnBD() {
        const [[f]] = await logica.conexion.query('SELECT umbralAlerta AS u FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
        return f.u;
    }

    it('listar() devuelve los seis contaminantes con efectos, recomendado y máximo, el ozono primero', async function () {
        const lista = await logica.contaminantes.listar();
        assert.deepStrictEqual(lista.map((c) => c.codigo), ['O3', 'NO2', 'SO2', 'CO', 'PM10', 'PM2.5']);
        for (const c of lista) {
            assert.ok(c.nombre && c.descripcion && c.fuentes && c.efectosSalud && c.efectosMedioambiente, c.codigo);
            assert.strictEqual(typeof c.valorRecomendado, 'number');
            assert.strictEqual(typeof c.maximoLegal, 'number');
            assert.ok(c.periodoRecomendado && c.periodoMaximo && c.unidad && c.formula);
        }
        const ozono = lista[0];
        assert.deepStrictEqual([ozono.valorRecomendado, ozono.maximoLegal, ozono.unidad, ozono.loMideAeris],
            [100, 180, 'µg/m³', true]);
        assert.deepStrictEqual(lista.filter((c) => c.loMideAeris).map((c) => c.codigo), ['O3']);
        assert.strictEqual(lista.find((c) => c.codigo === 'CO').unidad, 'mg/m³');
    });

    it('sin elegir umbral, el usuario tiene el máximo (el que usan las alertas)', async function () {
        assert.deepStrictEqual(await logica.contaminantes.obtenerUmbral(idUsuario),
            { modo: 'maximo', valor: 180, recomendado: 100, maximo: 180, unidad: 'µg/m³' });
    });

    it('guardarUmbral() «recomendado» y «maximo» guardan los valores del ozono', async function () {
        const a = await logica.contaminantes.guardarUmbral(idUsuario, 'recomendado');
        assert.deepStrictEqual([a.modo, a.valor], ['recomendado', 100]);
        assert.strictEqual(await umbralEnBD(), 100);
        const b = await logica.contaminantes.guardarUmbral(idUsuario, 'maximo');
        assert.deepStrictEqual([b.modo, b.valor], ['maximo', 180]);
        assert.strictEqual(await umbralEnBD(), 180);
    });

    it('guardarUmbral() «personalizado» guarda el valor, también decimal y el propio máximo', async function () {
        for (const valor of [120, 99.5, 0.5, 180]) {
            const r = await logica.contaminantes.guardarUmbral(idUsuario, 'personalizado', valor);
            assert.strictEqual(r.valor, valor);
            assert.strictEqual(await umbralEnBD(), valor);
        }
        assert.strictEqual((await logica.contaminantes.guardarUmbral(idUsuario, 'personalizado', 120)).modo, 'personalizado');
    });

    it('un personalizado no válido lanza DATOS_NO_VALIDOS con el campo y no cambia el umbral', async function () {
        await logica.contaminantes.guardarUmbral(idUsuario, 'personalizado', 130);
        for (const valor of [undefined, null, 0, -5, 181, 1000, NaN, Infinity, '120', true]) {
            await assert.rejects(logica.contaminantes.guardarUmbral(idUsuario, 'personalizado', valor),
                { codigo: 'DATOS_NO_VALIDOS', campos: ['valor'] }, String(valor));
        }
        assert.strictEqual(await umbralEnBD(), 130);
    });

    it('un modo desconocido lanza DATOS_NO_VALIDOS con el campo «modo»', async function () {
        for (const modo of [undefined, '', 'alto', 'RECOMENDADO', 5]) {
            await assert.rejects(logica.contaminantes.guardarUmbral(idUsuario, modo, 120),
                { codigo: 'DATOS_NO_VALIDOS', campos: ['modo'] });
        }
        assert.strictEqual(await umbralEnBD(), null);
    });

    it('las alertas usan el umbral guardado', async function () {
        const medicion = { contaminante: 'O3', valor: 150 };
        const ahora = new Date('2026-12-06T12:00:00Z');
        const usuario = async () => {
            const [[f]] = await logica.conexion.query('SELECT alertas, umbralAlerta FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
            return { alertas: Boolean(f.alertas), umbralAlerta: f.umbralAlerta };
        };
        assert.strictEqual(debeAvisarPersonal({ usuario: await usuario(), medicion, ultimoEnvio: null, ahora }), false);
        await logica.contaminantes.guardarUmbral(idUsuario, 'recomendado');
        assert.strictEqual(debeAvisarPersonal({ usuario: await usuario(), medicion, ultimoEnvio: null, ahora }), true);
        await logica.contaminantes.guardarUmbral(idUsuario, 'personalizado', 160);
        assert.strictEqual(debeAvisarPersonal({ usuario: await usuario(), medicion, ultimoEnvio: null, ahora }), false);
    });
});
