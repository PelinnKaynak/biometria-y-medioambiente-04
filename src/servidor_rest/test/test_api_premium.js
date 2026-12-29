// ---------------------------------------------------------------------------
// Fichero:     test_api_premium.js
// Descripción: Tests de las rutas de AERIS Premium (T002 del Sprint 4):
//              GET /premium, POST /activarPremium, el middleware
//              requierePremium() (403 sin Premium) y que la previsión de
//              48 h es para todos (no es de Premium, H025). Con el servidor
//              en marcha en un puerto libre y la BD aeris_test.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const { Logica } = require('../../logica/Logica');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('../../logica/test/bdPruebas');
const { crearServidor } = require('../ServidorREST');
const { requiereSesion, requierePremium } = require('../Autorizacion');

// 48 horas de previsión desde las 00:00 de un día, en hora local de Gandia
function previsionDe48Horas(dia) {
    const predicciones = [];
    for (let h = 0; h < 48; h++) {
        const fecha = new Date(`${dia}T00:00:00Z`);
        fecha.setUTCHours(h);
        predicciones.push({
            fecha_hora: fecha.toISOString().slice(0, 19),
            ozono_predicho: h === 14 ? 130 : (h === 38 ? 190 : 60),
            nivel: h === 38 ? 'malo' : 'bueno'
        });
    }
    return { zona: 'Gandia', numero_predicciones: 48, predicciones,
        hora_pico: predicciones[38].fecha_hora, valor_pico: 190, nivel_pico: 'malo' };
}

describe('API REST de AERIS Premium (T002 · Sprint 4)', function () {

    let logica, conexion, url, pelin;

    async function peticion(metodo, ruta, token, cuerpo) {
        const cabeceras = { 'Content-Type': 'application/json' };
        if (token) cabeceras.Authorization = `Bearer ${token}`;
        const r = await fetch(url + ruta, {
            method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
        });
        const texto = await r.text();
        return { codigo: r.status, cuerpo: texto ? JSON.parse(texto) : null };
    }

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS, async () => { },
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
        const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Madrid' }).format(new Date());
        const servicioFalso = { predecir: async () => previsionDe48Horas(hoy), cerrar: () => { } };
        conexion = crearServidor(logica, (servidor) => {
            // Una ruta de ejemplo solo para Premium, como las de rutas limpias o análisis
            servidor.get('/soloPremium', requiereSesion(logica), requierePremium(logica),
                (peticion, respuesta) => respuesta.json({ ok: true }));
        }, { prevision: true, servicioPrevision: servicioFalso, almacenPrevision: null, servicioClima: null,
            pythonPrevision: true }).listen(0);
        url = `http://127.0.0.1:${conexion.address().port}`;
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
    });

    after(async function () {
        conexion.close();
        await logica.cerrar();
    });

    it('GET /premium necesita sesión', async function () {
        assert.strictEqual((await peticion('GET', '/premium')).codigo, 401);
    });

    it('GET /premium de una cuenta nueva: gratuito, con los dos planes', async function () {
        const r = await peticion('GET', '/premium', pelin.token);
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.premium, false);
        assert.strictEqual(r.cuerpo.plan, 'gratuito');
        assert.deepStrictEqual(r.cuerpo.planes.map((p) => [p.plan, p.precio]), [['mensual', 2.99], ['anual', 24.99]]);
    });

    it('POST /activarPremium con el plan anual: 201 y a partir de ahí es Premium', async function () {
        const r = await peticion('POST', '/activarPremium', pelin.token, { plan: 'anual' });
        assert.strictEqual(r.codigo, 201);
        assert.strictEqual(r.cuerpo.premium, true);
        assert.strictEqual(r.cuerpo.plan, 'anual');
        assert.ok(new Date(r.cuerpo.hasta) > new Date(Date.now() + 360 * 24 * 3600 * 1000));

        const usuario = await peticion('GET', '/usuarioActual', pelin.token);
        assert.strictEqual(usuario.cuerpo.premium, true);
    });

    it('POST /activarPremium con un plan que no existe: 400 con el campo plan', async function () {
        const r = await peticion('POST', '/activarPremium', pelin.token, { plan: 'gratis' });
        assert.strictEqual(r.codigo, 400);
        assert.deepStrictEqual(r.cuerpo.campos, ['plan']);
        assert.strictEqual((await peticion('POST', '/activarPremium', null, { plan: 'mensual' })).codigo, 401);
    });

    it('una ruta Premium responde 403 sin Premium y 200 con Premium', async function () {
        const sin = await peticion('GET', '/soloPremium', pelin.token);
        assert.strictEqual(sin.codigo, 403);
        assert.strictEqual(sin.cuerpo.premium, false);
        await peticion('POST', '/activarPremium', pelin.token, { plan: 'mensual' });
        assert.strictEqual((await peticion('GET', '/soloPremium', pelin.token)).codigo, 200);
    });

    it('la previsión de 48 horas es para todos, con o sin Premium (H025)', async function () {
        const sinSesion = await peticion('GET', '/api/prevision/ozono?zona=Gandia');
        assert.strictEqual(sinSesion.codigo, 200);
        assert.strictEqual(sinSesion.cuerpo.predicciones.length, 48);

        const gratuito = await peticion('GET', '/api/prevision/ozono?zona=Gandia', pelin.token);
        assert.strictEqual(gratuito.cuerpo.predicciones.length, 48);
    });
});
