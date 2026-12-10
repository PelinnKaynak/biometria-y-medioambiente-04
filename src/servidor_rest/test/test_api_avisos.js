// T012 - Tests de endpoints de avisos usando servidor real y BD aeris_test.
'use strict';

const assert = require('node:assert/strict');
const { Logica } = require('../../logica/Logica');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('../../logica/test/bdPruebas');
const { crearServidor } = require('../ServidorREST');

describe('T012 - API REST de avisos leidos', function () {
    let logica, servidor, url, ana, pedro;

    async function pedir(metodo, ruta, token, cuerpo) {
        const headers = { 'Content-Type': 'application/json' };
        if (token) headers.Authorization = `Bearer ${token}`;
        const r = await fetch(url + ruta, {
            method: metodo, headers,
            body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
        });
        const texto = await r.text();
        return { codigo: r.status, cuerpo: texto ? JSON.parse(texto) : null };
    }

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
        servidor = crearServidor(logica).listen(0);
        url = `http://127.0.0.1:${servidor.address().port}`;
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        ana = await logica.registrarUsuario('Ana', 'Garcia', 'ana@aeris.es', 'Aire2026!', true, true);
        pedro = await logica.registrarUsuario('Pedro', 'Perez', 'pedro@aeris.es', 'Aire2026!', true, true);
    });

    after(async function () {
        servidor.close();
        await logica.cerrar();
    });

    it('las tres rutas requieren token: 401', async function () {
        assert.strictEqual((await pedir('GET', '/avisos')).codigo, 401);
        assert.strictEqual((await pedir('GET', '/avisos/sinLeer')).codigo, 401);
        assert.strictEqual((await pedir('POST', '/marcarAvisosLeidos', null, { ids: [1] })).codigo, 401);
    });

    it('GET lista y contador; POST marca los ids y sincroniza futuras lecturas', async function () {
        const uno = await insertarAviso(ana.idUsuario);
        const dos = await insertarAviso(ana.idUsuario);
        const inicial = await pedir('GET', '/avisos', ana.token);
        assert.strictEqual(inicial.codigo, 200);
        assert.deepStrictEqual(inicial.cuerpo.map(a => a.idAviso), [uno, dos]);
        assert.deepStrictEqual(inicial.cuerpo.map(a => Number(a.leido)), [0, 0]);
        assert.deepStrictEqual((await pedir('GET', '/avisos/sinLeer', ana.token)).cuerpo, { sinLeer: 2 });
        assert.strictEqual((await pedir('POST', '/marcarAvisosLeidos', ana.token, { ids: [uno] })).codigo, 204);
        assert.strictEqual((await pedir('GET', '/avisos/sinLeer', ana.token)).cuerpo.sinLeer, 1);
        assert.deepStrictEqual((await pedir('GET', '/avisos', ana.token)).cuerpo.map(a => Number(a.leido)), [1, 0]);
        assert.strictEqual((await pedir('POST', '/marcarAvisosLeidos', ana.token, { ids: [dos] })).codigo, 204);
        assert.strictEqual((await pedir('GET', '/avisos/sinLeer', ana.token)).cuerpo.sinLeer, 0);
    });

    it('un usuario no ve ni marca avisos ajenos', async function () {
        const uno = await insertarAviso(ana.idUsuario);
        const ajeno = await insertarAviso(pedro.idUsuario);
        assert.deepStrictEqual((await pedir('GET', '/avisos', ana.token)).cuerpo.map(a => a.idAviso), [uno]);
        assert.strictEqual((await pedir('POST', '/marcarAvisosLeidos', ana.token, { ids: [ajeno] })).codigo, 204);
        assert.strictEqual((await pedir('GET', '/avisos/sinLeer', pedro.token)).cuerpo.sinLeer, 1);
        assert.strictEqual(Number((await pedir('GET', '/avisos', pedro.token)).cuerpo[0].leido), 0);
        assert.strictEqual((await pedir('GET', '/avisos/sinLeer', ana.token)).cuerpo.sinLeer, 1);
    });

    it('body invalido da 400 y no modifica los avisos', async function () {
        await insertarAviso(ana.idUsuario);
        for (const body of [{ ids: '1' }, { ids: [0] }, { ids: ['1'] }, { ids: [1.2] }, {}]) {
            const r = await pedir('POST', '/marcarAvisosLeidos', ana.token, body);
            assert.strictEqual(r.codigo, 400);
            assert.deepStrictEqual(r.cuerpo.campos, ['ids']);
        }
        assert.strictEqual((await pedir('GET', '/avisos/sinLeer', ana.token)).cuerpo.sinLeer, 1);
    });

    it('el contador no se limita a las primeras 100 notificaciones', async function () {
        for (let i = 0; i < 105; i++) await insertarAviso(ana.idUsuario);
        assert.strictEqual((await pedir('GET', '/avisos', ana.token)).cuerpo.length, 100);
        assert.strictEqual((await pedir('GET', '/avisos/sinLeer', ana.token)).cuerpo.sinLeer, 105);
    });
});
