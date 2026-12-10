// ---------------------------------------------------------------------------
// Fichero:     test_api_huellas.js
// Descripción: Tests de las rutas de entrar con huella (T023):
//              POST /activarHuella, POST /entrarConHuella,
//              POST /desactivarHuella y GET /huellas, con el servidor en
//              marcha en un puerto libre y la BD aeris_test.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/12/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const crypto = require('crypto');
const { Logica } = require('../../logica/Logica');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('../../logica/test/bdPruebas');
const { crearServidor } = require('../ServidorREST');

describe('API REST de entrar con huella (T023)', function () {

    let logica, conexion, url, pelin, ana;

    async function peticion(metodo, ruta, token, cuerpo) {
        const cabeceras = { 'Content-Type': 'application/json' };
        if (token) cabeceras.Authorization = `Bearer ${token}`;
        const r = await fetch(url + ruta, {
            method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
        });
        const texto = await r.text();
        return { codigo: r.status, cuerpo: texto ? JSON.parse(texto) : null };
    }

    const nuevaClave = () => crypto.randomBytes(32).toString('base64url');

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS, async () => { },
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
        conexion = crearServidor(logica).listen(0);
        url = `http://127.0.0.1:${conexion.address().port}`;
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        ana = await logica.registrarUsuario('Ana', 'García', 'ana@aeris.es', 'Aire2026!', true, true);
    });

    after(async function () {
        conexion.close();
        await logica.cerrar();
    });

    it('activar necesita sesión', async function () {
        const r = await peticion('POST', '/activarHuella', null, { clave: nuevaClave(), dispositivo: 'Pixel 7' });
        assert.strictEqual(r.codigo, 401);
    });

    it('activar, entrar con la clave y ver la misma sesión que con la contraseña', async function () {
        const clave = nuevaClave();
        const alta = await peticion('POST', '/activarHuella', pelin.token, { clave, dispositivo: 'Pixel 7' });
        assert.strictEqual(alta.codigo, 201);
        assert.ok(Number.isInteger(alta.cuerpo.idHuella));

        const r = await peticion('POST', '/entrarConHuella', null, { clave });
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.idUsuario, pelin.idUsuario);
        assert.strictEqual(r.cuerpo.nombre, 'Pelin');
        assert.ok(typeof r.cuerpo.token === 'string');

        const yo = await peticion('GET', '/usuarioActual', r.cuerpo.token);
        assert.strictEqual(yo.codigo, 200);
        assert.strictEqual(yo.cuerpo.correo, 'pelin@aeris.es');
    });

    it('activar con datos no válidos responde 400 con los campos', async function () {
        const r = await peticion('POST', '/activarHuella', pelin.token, { clave: 'corta' });
        assert.strictEqual(r.codigo, 400);
        assert.deepStrictEqual(r.cuerpo.campos.sort(), ['clave', 'dispositivo']);
    });

    it('entrar con una clave desconocida responde 401 con un mensaje para pedir la contraseña', async function () {
        const r = await peticion('POST', '/entrarConHuella', null, { clave: nuevaClave() });
        assert.strictEqual(r.codigo, 401);
        assert.match(r.cuerpo.error, /contraseña/);
        assert.strictEqual((await peticion('POST', '/entrarConHuella', null, {})).codigo, 401);
    });

    it('desactivar quita la huella: después entrar responde 401', async function () {
        const clave = nuevaClave();
        const alta = await peticion('POST', '/activarHuella', pelin.token, { clave, dispositivo: 'Pixel 7' });
        const quitar = await peticion('POST', '/desactivarHuella', pelin.token, { idHuella: alta.cuerpo.idHuella });
        assert.strictEqual(quitar.codigo, 204);
        assert.strictEqual((await peticion('POST', '/entrarConHuella', null, { clave })).codigo, 401);
    });

    it('desactivar necesita sesión y un idHuella válido', async function () {
        assert.strictEqual((await peticion('POST', '/desactivarHuella', null, { idHuella: 1 })).codigo, 401);
        const r = await peticion('POST', '/desactivarHuella', pelin.token, { idHuella: 'x' });
        assert.strictEqual(r.codigo, 400);
        assert.deepStrictEqual(r.cuerpo.campos, ['idHuella']);
    });

    it('otro usuario no puede quitar mi huella', async function () {
        const clave = nuevaClave();
        const alta = await peticion('POST', '/activarHuella', pelin.token, { clave, dispositivo: 'Pixel 7' });
        assert.strictEqual((await peticion('POST', '/desactivarHuella', ana.token, { idHuella: alta.cuerpo.idHuella })).codigo, 204);
        assert.strictEqual((await peticion('POST', '/entrarConHuella', null, { clave })).codigo, 200);
    });

    it('GET /huellas da solo mis móviles y nunca la clave', async function () {
        const clave = nuevaClave();
        await peticion('POST', '/activarHuella', pelin.token, { clave, dispositivo: 'Pixel 7' });
        const mias = await peticion('GET', '/huellas', pelin.token);
        assert.strictEqual(mias.codigo, 200);
        assert.strictEqual(mias.cuerpo.length, 1);
        assert.strictEqual(mias.cuerpo[0].dispositivo, 'Pixel 7');
        assert.ok(!JSON.stringify(mias.cuerpo).includes(clave));
        assert.deepStrictEqual((await peticion('GET', '/huellas', ana.token)).cuerpo, []);
        assert.strictEqual((await peticion('GET', '/huellas')).codigo, 401);
    });

    it('después de cambiar la contraseña la huella responde 401', async function () {
        const clave = nuevaClave();
        await peticion('POST', '/activarHuella', pelin.token, { clave, dispositivo: 'Pixel 7' });
        const cambio = await peticion('POST', '/cambiarContrasenya', pelin.token,
            { contrasenaActual: 'Aire2026!', contrasenaNueva: 'Ozono#2027b' });
        assert.strictEqual(cambio.codigo, 200);
        assert.strictEqual((await peticion('POST', '/entrarConHuella', null, { clave })).codigo, 401);
    });
});
