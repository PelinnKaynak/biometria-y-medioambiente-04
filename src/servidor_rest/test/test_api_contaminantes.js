// ---------------------------------------------------------------------------
// Fichero:     test_api_contaminantes.js
// Descripción: Tests de GET /contaminantes y de GET y POST /umbralAlerta
//              (T010 · H021, H015) con la BD de pruebas.
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const { Logica } = require('../../logica/Logica');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('../../logica/test/bdPruebas');
const { crearServidor } = require('../ServidorREST');

describe('API REST de contaminantes y umbral de alerta', function () {

    let logica, servidor, url, sesion;

    async function pedir(ruta, metodo = 'GET', cuerpo, conToken = true) {
        const headers = conToken ? { Authorization: `Bearer ${sesion.token}` } : {};
        if (cuerpo !== undefined) headers['Content-Type'] = 'application/json';
        const respuesta = await fetch(url + ruta, {
            method: metodo, headers, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
        });
        const texto = await respuesta.text();
        return { codigo: respuesta.status, cuerpo: texto ? JSON.parse(texto) : null };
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
        sesion = await logica.registrarUsuario('Laura', 'Martínez', 'laura@aeris.es', 'Aire2026!', true, true);
    });

    after(async function () {
        servidor.close();
        await logica.cerrar();
    });

    it('GET /contaminantes es público y devuelve los seis con el formato que lee la app', async function () {
        const r = await pedir('/contaminantes', 'GET', undefined, false);
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.length, 6);
        const ozono = r.cuerpo[0];
        assert.deepStrictEqual(Object.keys(ozono).sort(), [
            'codigo', 'descripcion', 'efectosMedioambiente', 'efectosSalud', 'formula', 'fuentes', 'loMideAeris',
            'maximoLegal', 'nombre', 'periodoMaximo', 'periodoRecomendado', 'unidad', 'valorRecomendado']);
        assert.strictEqual(ozono.codigo, 'O3');
        assert.strictEqual(ozono.valorRecomendado, 100);
        assert.strictEqual(ozono.maximoLegal, 180);
    });

    it('GET y POST /umbralAlerta exigen sesión: 401', async function () {
        assert.strictEqual((await pedir('/umbralAlerta', 'GET', undefined, false)).codigo, 401);
        assert.strictEqual((await pedir('/umbralAlerta', 'POST', { modo: 'maximo' }, false)).codigo, 401);
    });

    it('GET /umbralAlerta sin haber elegido devuelve el máximo', async function () {
        const r = await pedir('/umbralAlerta');
        assert.strictEqual(r.codigo, 200);
        assert.deepStrictEqual(r.cuerpo, { modo: 'maximo', valor: 180, recomendado: 100, maximo: 180, unidad: 'µg/m³' });
    });

    it('POST /umbralAlerta guarda el recomendado, el máximo y uno personalizado', async function () {
        const a = await pedir('/umbralAlerta', 'POST', { modo: 'recomendado' });
        assert.strictEqual(a.codigo, 200);
        assert.deepStrictEqual([a.cuerpo.modo, a.cuerpo.valor], ['recomendado', 100]);
        const b = await pedir('/umbralAlerta', 'POST', { modo: 'personalizado', valor: 130 });
        assert.strictEqual(b.codigo, 200);
        assert.deepStrictEqual([b.cuerpo.modo, b.cuerpo.valor], ['personalizado', 130]);
        assert.deepStrictEqual((await pedir('/umbralAlerta')).cuerpo.valor, 130);
        const c = await pedir('/umbralAlerta', 'POST', { modo: 'maximo' });
        assert.deepStrictEqual([c.cuerpo.modo, c.cuerpo.valor], ['maximo', 180]);
    });

    it('POST /umbralAlerta con un valor personalizado no válido: 400 con el error y no se guarda', async function () {
        await pedir('/umbralAlerta', 'POST', { modo: 'personalizado', valor: 130 });
        for (const valor of [undefined, 0, -3, 181, '120', null]) {
            const r = await pedir('/umbralAlerta', 'POST', { modo: 'personalizado', valor });
            assert.strictEqual(r.codigo, 400);
            assert.deepStrictEqual(r.cuerpo.campos, ['valor']);
            assert.ok(r.cuerpo.error.length > 0);
        }
        assert.strictEqual((await pedir('/umbralAlerta')).cuerpo.valor, 130);
    });

    it('POST /umbralAlerta con modo desconocido o sin cuerpo: 400', async function () {
        const a = await pedir('/umbralAlerta', 'POST', { modo: 'alto' });
        assert.strictEqual(a.codigo, 400);
        assert.deepStrictEqual(a.cuerpo.campos, ['modo']);
        assert.strictEqual((await pedir('/umbralAlerta', 'POST', {})).codigo, 400);
    });
});
