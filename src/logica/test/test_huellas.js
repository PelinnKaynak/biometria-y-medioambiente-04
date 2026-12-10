// ---------------------------------------------------------------------------
// Fichero:     test_huellas.js
// Descripción: Tests de la lógica de entrar con huella (T023): activar la
//              clave del móvil, entrar con ella, quitarla, caducidad de
//              30 días, cambio de contraseña y aislamiento entre usuarios.
//              Necesita MariaDB con la BD aeris_test (bdPruebas.js).
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/12/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const crypto = require('crypto');
const { Logica } = require('../Logica');
const { hashClave, esClaveValida, MAX_HUELLAS_POR_USUARIO } = require('../Huellas');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('./bdPruebas');

// Una clave como la que genera la app: 32 bytes aleatorios en base64url
function nuevaClave() {
    return crypto.randomBytes(32).toString('base64url');
}

const DIA_MS = 24 * 60 * 60 * 1000;

describe('Huellas (T023)', function () {

    let logica, pelin, ana;

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS, async () => { },
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        ana = await logica.registrarUsuario('Ana', 'García', 'ana@aeris.es', 'Aire2026!', true, true);
    });

    after(async function () {
        await logica.cerrar();
    });

    it('esClaveValida() solo acepta claves base64url de 43 a 128 caracteres', function () {
        assert.ok(esClaveValida(nuevaClave()));
        assert.ok(!esClaveValida('corta'));
        assert.ok(!esClaveValida('a'.repeat(129)));
        assert.ok(!esClaveValida('a'.repeat(42) + '+'));
        assert.ok(!esClaveValida(null));
    });

    it('activar y entrar: la clave identifica al usuario y abre su sesión', async function () {
        const clave = nuevaClave();
        const alta = await logica.huellas.activar(pelin.idUsuario, clave, 'Pixel 7');
        assert.ok(Number.isInteger(alta.idHuella));

        const sesion = await logica.huellas.entrar(clave);
        assert.strictEqual(sesion.idUsuario, pelin.idUsuario);
        assert.strictEqual(sesion.nombre, 'Pelin');
        const comprobada = await logica.comprobarSesion(sesion.token);
        assert.strictEqual(comprobada.idUsuario, pelin.idUsuario);
    });

    it('en la BD solo se guarda el hash, nunca la clave', async function () {
        const clave = nuevaClave();
        await logica.huellas.activar(pelin.idUsuario, clave, 'Pixel 7');
        const [filas] = await logica.conexion.query('SELECT * FROM Huellas');
        assert.strictEqual(filas.length, 1);
        assert.strictEqual(filas[0].claveHash, hashClave(clave));
        assert.ok(!JSON.stringify(filas).includes(clave));
    });

    it('una clave desconocida o mal escrita da HUELLA_NO_VALIDA', async function () {
        await assert.rejects(logica.huellas.entrar(nuevaClave()), { codigo: 'HUELLA_NO_VALIDA' });
        await assert.rejects(logica.huellas.entrar('no-es-una-clave'), { codigo: 'HUELLA_NO_VALIDA' });
        await assert.rejects(logica.huellas.entrar(undefined), { codigo: 'HUELLA_NO_VALIDA' });
    });

    it('activar con datos no válidos da DATOS_NO_VALIDOS con los campos', async function () {
        await assert.rejects(logica.huellas.activar(pelin.idUsuario, 'corta', ''),
            (e) => e.codigo === 'DATOS_NO_VALIDOS'
                && JSON.stringify(e.campos.sort()) === JSON.stringify(['clave', 'dispositivo']));
        await assert.rejects(logica.huellas.activar(pelin.idUsuario, nuevaClave(), 'x'.repeat(101)),
            { codigo: 'DATOS_NO_VALIDOS' });
    });

    it('después de desactivarla ya no sirve para entrar', async function () {
        const clave = nuevaClave();
        const { idHuella } = await logica.huellas.activar(pelin.idUsuario, clave, 'Pixel 7');
        await logica.huellas.desactivar(pelin.idUsuario, idHuella);
        await assert.rejects(logica.huellas.entrar(clave), { codigo: 'HUELLA_NO_VALIDA' });
        // Quitarla otra vez no es un error; un id no válido sí
        await logica.huellas.desactivar(pelin.idUsuario, idHuella);
        await assert.rejects(logica.huellas.desactivar(pelin.idUsuario, 'abc'), { codigo: 'DATOS_NO_VALIDOS' });
    });

    it('un usuario no puede quitar la huella de otro', async function () {
        const clave = nuevaClave();
        const { idHuella } = await logica.huellas.activar(pelin.idUsuario, clave, 'Pixel 7');
        await logica.huellas.desactivar(ana.idUsuario, idHuella);
        const sesion = await logica.huellas.entrar(clave);
        assert.strictEqual(sesion.idUsuario, pelin.idUsuario);
    });

    it('si se cambia la contraseña, la huella deja de valer y se borra', async function () {
        const clave = nuevaClave();
        await logica.huellas.activar(pelin.idUsuario, clave, 'Pixel 7');
        await logica.cambiarContrasenya(pelin.idUsuario, 'Aire2026!', 'Ozono#2027b');
        await assert.rejects(logica.huellas.entrar(clave), { codigo: 'HUELLA_NO_VALIDA' });
        const [filas] = await logica.conexion.query('SELECT * FROM Huellas');
        assert.strictEqual(filas.length, 0);
    });

    it('caduca si no se usa en 30 días; cada uso vuelve a contar desde cero', async function () {
        const clave = nuevaClave();
        const inicio = new Date('2026-12-01T10:00:00Z');
        await logica.huellas.activar(pelin.idUsuario, clave, 'Pixel 7', inicio);

        // A los 29 días entra, y eso alarga el plazo
        await logica.huellas.entrar(clave, new Date(inicio.getTime() + 29 * DIA_MS));
        await logica.huellas.entrar(clave, new Date(inicio.getTime() + 58 * DIA_MS));
        // 31 días sin usarla: ya no vale
        await assert.rejects(logica.huellas.entrar(clave, new Date(inicio.getTime() + 89 * DIA_MS)),
            { codigo: 'HUELLA_NO_VALIDA' });
    });

    it('una cuenta dada de baja no puede entrar con la huella', async function () {
        const clave = nuevaClave();
        await logica.huellas.activar(pelin.idUsuario, clave, 'Pixel 7');
        await logica.conexion.execute("UPDATE Usuarios SET estado = 'inactivo' WHERE idUsuario = ?", [pelin.idUsuario]);
        await assert.rejects(logica.huellas.entrar(clave), { codigo: 'HUELLA_NO_VALIDA' });
    });

    it('como mucho 5 móviles: el sexto quita el que lleva más tiempo sin usarse', async function () {
        const claves = [];
        for (let i = 0; i < MAX_HUELLAS_POR_USUARIO + 1; i++) {
            claves.push(nuevaClave());
            await logica.huellas.activar(pelin.idUsuario, claves[i], `Móvil ${i}`,
                new Date(Date.UTC(2026, 11, 1, 10, i)));
        }
        const lista = await logica.huellas.listar(pelin.idUsuario);
        assert.strictEqual(lista.length, MAX_HUELLAS_POR_USUARIO);
        assert.ok(!lista.some((h) => h.dispositivo === 'Móvil 0'));
        assert.strictEqual(lista[0].dispositivo, 'Móvil 5');
    });

    it('volver a activar la misma clave no la duplica', async function () {
        const clave = nuevaClave();
        await logica.huellas.activar(pelin.idUsuario, clave, 'Pixel 7');
        await logica.huellas.activar(pelin.idUsuario, clave, 'Pixel 7');
        assert.strictEqual((await logica.huellas.listar(pelin.idUsuario)).length, 1);
    });

    it('listar() no devuelve ni la clave ni su hash', async function () {
        await logica.huellas.activar(pelin.idUsuario, nuevaClave(), 'Pixel 7');
        const lista = await logica.huellas.listar(pelin.idUsuario);
        assert.deepStrictEqual(Object.keys(lista[0]).sort(), ['dispositivo', 'fechaAlta', 'idHuella', 'ultimoUso']);
        assert.deepStrictEqual(await logica.huellas.listar(ana.idUsuario), []);
    });
});
