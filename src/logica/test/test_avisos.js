// T012: tests de la lógica del estado de lectura de avisos (BD aeris_test).
'use strict';

const assert = require('node:assert/strict');
const { Logica } = require('../Logica');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('./bdPruebas');

describe('T012 - Logica de avisos leidos', function () {
    let logica, ana, pedro;

    async function insertarAviso(idUsuario) {
        const [resultado] = await logica.conexion.execute(
            `INSERT INTO Avisos
               (idUsuario, tipo, contaminante, valor, unidad, zona, latitud, longitud)
             VALUES (?, 'personal', 'O3', 200, 'µg/m³', 'Gandia', 38.968, -0.179)`,
            [idUsuario]
        );
        return resultado.insertId;
    }

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS, async () => {},
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        ana = await logica.registrarUsuario('Ana', 'Garcia', 'ana@aeris.es', 'Aire2026!', true, true);
        pedro = await logica.registrarUsuario('Pedro', 'Perez', 'pedro@aeris.es', 'Aire2026!', true, true);
    });

    after(async function () {
        await logica.cerrar();
    });

    it('un aviso nuevo nace sin leer y el servidor cuenta todos los pendientes', async function () {
        await insertarAviso(ana.idUsuario);
        await insertarAviso(ana.idUsuario);
        assert.strictEqual(await logica.contarAvisosSinLeer(ana.idUsuario), 2);
        const avisos = await logica.listarAvisos(ana.idUsuario);
        assert.strictEqual(avisos.length, 2);
        assert.deepStrictEqual(avisos.map(a => Number(a.leido)), [0, 0]);
    });

    it('marcar un aviso actualiza la lista y el contador, incluso si se repite', async function () {
        const id = await insertarAviso(ana.idUsuario);
        await insertarAviso(ana.idUsuario);
        await logica.marcarAvisosLeidos(ana.idUsuario, [id, id]);
        await logica.marcarAvisosLeidos(ana.idUsuario, [id]);
        assert.strictEqual(await logica.contarAvisosSinLeer(ana.idUsuario), 1);
        assert.strictEqual(Number((await logica.listarAvisos(ana.idUsuario))[0].leido), 1);
    });

    it('no puede marcar avisos de otro usuario ni verlos', async function () {
        const propio = await insertarAviso(ana.idUsuario);
        const ajeno = await insertarAviso(pedro.idUsuario);
        await logica.marcarAvisosLeidos(ana.idUsuario, [ajeno]);
        assert.strictEqual(await logica.contarAvisosSinLeer(pedro.idUsuario), 1);
        assert.deepStrictEqual((await logica.listarAvisos(ana.idUsuario)).map(a => a.idAviso), [propio]);
        assert.deepStrictEqual((await logica.listarAvisos(pedro.idUsuario)).map(a => a.idAviso), [ajeno]);
    });

    it('rechaza ids incorrectos sin cambiar avisos', async function () {
        await insertarAviso(ana.idUsuario);
        for (const ids of [undefined, null, '1', [0], [-1], [1.5], ['1'], [{}], [Number.MAX_SAFE_INTEGER + 1], Array(1001).fill(1)]) {
            await assert.rejects(logica.marcarAvisosLeidos(ana.idUsuario, ids),
                { codigo: 'DATOS_NO_VALIDOS' });
        }
        await logica.marcarAvisosLeidos(ana.idUsuario, []);
        assert.strictEqual(await logica.contarAvisosSinLeer(ana.idUsuario), 1);
    });
});
