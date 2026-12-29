// ---------------------------------------------------------------------------
// Fichero:     test_premium.js
// Descripción: Tests de la lógica de AERIS Premium (T002 del Sprint 4):
//              planes, estado sin y con Premium, activar mensual y anual con
//              el pago simulado, alargar si ya era Premium, meses regalados
//              y datos no válidos. Necesita MariaDB con la BD aeris_test
//              (bdPruebas.js).
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const { Logica } = require('../Logica');
const { sumarMeses, estaActivo, esPlanValido, PLANES } = require('../Premium');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('./bdPruebas');

const AHORA = new Date('2026-12-29T10:00:00Z');

describe('AERIS Premium (T002 · Sprint 4)', function () {

    let logica, pelin;

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS, async () => { },
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
    });

    after(async function () {
        await logica.cerrar();
    });

    describe('funciones sin BD', function () {

        it('sumarMeses() suma meses y, si el mes es más corto, se queda en su último día', function () {
            assert.strictEqual(sumarMeses(new Date('2026-12-29T10:00:00Z'), 1).toISOString(), '2027-01-29T10:00:00.000Z');
            assert.strictEqual(sumarMeses(new Date('2027-01-31T08:00:00Z'), 1).toISOString(), '2027-02-28T08:00:00.000Z');
            assert.strictEqual(sumarMeses(new Date('2026-12-29T10:00:00Z'), 12).toISOString(), '2027-12-29T10:00:00.000Z');
        });

        it('estaActivo() solo con una fecha de fin en el futuro', function () {
            assert.ok(estaActivo(new Date('2027-01-01T00:00:00Z'), AHORA));
            assert.ok(!estaActivo(new Date('2026-12-01T00:00:00Z'), AHORA));
            assert.ok(!estaActivo(null, AHORA));
            assert.ok(!estaActivo('no es una fecha', AHORA));
        });

        it('los planes son mensual (2,99 €) y anual (24,99 €)', function () {
            assert.deepStrictEqual(Object.keys(PLANES), ['mensual', 'anual']);
            assert.strictEqual(PLANES.mensual.precio, 2.99);
            assert.strictEqual(PLANES.anual.precio, 24.99);
            assert.ok(esPlanValido('anual'));
            assert.ok(!esPlanValido('semanal'));
            assert.ok(!esPlanValido(undefined));
        });
    });

    it('una cuenta nueva no es Premium', async function () {
        const estado = await logica.premium.estado(pelin.idUsuario, AHORA);
        assert.deepStrictEqual(estado, { premium: false, plan: 'gratuito', desde: null, hasta: null });
        assert.strictEqual(await logica.premium.esPremium(pelin.idUsuario, AHORA), false);
    });

    it('activar el plan mensual guarda la suscripción y mueve premiumHasta un mes', async function () {
        const estado = await logica.premium.activar(pelin.idUsuario, 'mensual', AHORA);
        assert.strictEqual(estado.premium, true);
        assert.strictEqual(estado.plan, 'mensual');
        assert.strictEqual(new Date(estado.hasta).toISOString(), '2027-01-29T10:00:00.000Z');

        const [[usuario]] = await logica.conexion.execute(
            'SELECT premiumHasta FROM Usuarios WHERE idUsuario = ?', [pelin.idUsuario]);
        assert.strictEqual(new Date(usuario.premiumHasta).toISOString(), '2027-01-29T10:00:00.000Z');

        const historial = await logica.premium.historial(pelin.idUsuario);
        assert.strictEqual(historial.length, 1);
        assert.strictEqual(historial[0].plan, 'mensual');
        assert.strictEqual(historial[0].precio, 2.99);
        assert.strictEqual(historial[0].estado, 'activa');
        assert.ok(await logica.premium.esPremium(pelin.idUsuario, AHORA));
    });

    it('si ya es Premium, el plan anual empieza cuando acaba el mensual', async function () {
        await logica.premium.activar(pelin.idUsuario, 'mensual', AHORA);
        const estado = await logica.premium.activar(pelin.idUsuario, 'anual', AHORA);
        assert.strictEqual(new Date(estado.hasta).toISOString(), '2028-01-29T10:00:00.000Z');
        // Ahora se está usando el mensual; el anual va después
        assert.strictEqual(estado.plan, 'mensual');
        const historial = await logica.premium.historial(pelin.idUsuario);
        assert.strictEqual(historial.length, 2);
        assert.strictEqual(new Date(historial[0].inicio).toISOString(), '2027-01-29T10:00:00.000Z');
    });

    it('cuando se pasa la fecha de fin deja de ser Premium', async function () {
        await logica.premium.activar(pelin.idUsuario, 'mensual', AHORA);
        const despues = new Date('2027-02-01T00:00:00Z');
        assert.strictEqual(await logica.premium.esPremium(pelin.idUsuario, despues), false);
        assert.strictEqual((await logica.premium.estado(pelin.idUsuario, despues)).premium, false);
    });

    it('un plan que no existe da DATOS_NO_VALIDOS con el campo «plan» y no cambia nada', async function () {
        await assert.rejects(logica.premium.activar(pelin.idUsuario, 'semanal', AHORA),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.includes('plan'));
        assert.strictEqual((await logica.premium.historial(pelin.idUsuario)).length, 0);
    });

    it('un usuario que no existe da USUARIO_NO_EXISTE', async function () {
        await assert.rejects(logica.premium.activar(999999, 'mensual', AHORA),
            (e) => e.codigo === 'USUARIO_NO_EXISTE');
        await assert.rejects(logica.premium.estado(999999, AHORA),
            (e) => e.codigo === 'USUARIO_NO_EXISTE');
    });

    it('regalarMeses() da Premium gratis (para el canje de puntos) y valida los meses', async function () {
        const estado = await logica.premium.regalarMeses(pelin.idUsuario, 1, AHORA);
        assert.strictEqual(estado.plan, 'recompensa');
        assert.strictEqual((await logica.premium.historial(pelin.idUsuario))[0].precio, 0);
        await assert.rejects(logica.premium.regalarMeses(pelin.idUsuario, 0, AHORA),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.includes('meses'));
    });

    it('obtenerUsuario() dice si es Premium', async function () {
        assert.strictEqual((await logica.obtenerUsuario(pelin.idUsuario)).premium, false);
        await logica.premium.activar(pelin.idUsuario, 'mensual');
        assert.strictEqual((await logica.obtenerUsuario(pelin.idUsuario)).premium, true);
    });
});
