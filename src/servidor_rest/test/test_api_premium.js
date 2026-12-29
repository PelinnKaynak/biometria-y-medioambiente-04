// ---------------------------------------------------------------------------
// Fichero:     test_api_premium.js
// Descripción: Tests de las rutas de AERIS Premium (T002 del Sprint 4):
//              GET /premium, POST /activarPremium, el middleware
//              requierePremium() (403 sin Premium) y la previsión de 48 h,
//              que sin Premium solo trae las horas de hoy. Con el servidor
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
const { recortarAHoy, diaDeLaHora } = require('../RutasPrevision');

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

describe('Previsión sin Premium: solo hoy (T002 · Sprint 4)', function () {

    it('diaDeLaHora() usa la fecha local o la pasa a España si trae zona', function () {
        assert.strictEqual(diaDeLaHora('2026-12-29T23:00:00'), '2026-12-29');
        assert.strictEqual(diaDeLaHora('2026-12-29T23:30:00Z'), '2026-12-30');   // 00:30 en España
        assert.strictEqual(diaDeLaHora('2026-12-29T23:30:00+01:00'), '2026-12-29');
    });

    it('recortarAHoy() deja las 24 horas de hoy y su pico, y lo indica', function () {
        const ahora = Date.parse('2026-12-29T09:00:00Z');
        const r = recortarAHoy(previsionDe48Horas('2026-12-29'), ahora);
        assert.strictEqual(r.predicciones.length, 24);
        assert.strictEqual(r.numero_predicciones, 24);
        assert.ok(r.predicciones.every((p) => p.fecha_hora.startsWith('2026-12-29')));
        assert.strictEqual(r.valor_pico, 130);                // el de mañana (190) ya no sale
        assert.strictEqual(r.hora_pico, '2026-12-29T14:00:00');
        assert.strictEqual(r.premium, false);
        assert.strictEqual(r.solo_hoy, true);
    });

    it('recortarAHoy() sin horas de hoy deja la lista vacía y el pico a null', function () {
        const r = recortarAHoy(previsionDe48Horas('2026-12-20'), Date.parse('2026-12-29T09:00:00Z'));
        assert.deepStrictEqual(r.predicciones, []);
        assert.strictEqual(r.valor_pico, null);
    });
});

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

    it('la previsión sin Premium trae solo hoy y con Premium las 48 horas', async function () {
        const sinSesion = await peticion('GET', '/api/prevision/ozono?zona=Gandia');
        assert.strictEqual(sinSesion.codigo, 200);
        assert.strictEqual(sinSesion.cuerpo.solo_hoy, true);
        assert.ok(sinSesion.cuerpo.predicciones.length <= 24);

        const gratuito = await peticion('GET', '/api/prevision/ozono?zona=Gandia', pelin.token);
        assert.strictEqual(gratuito.cuerpo.solo_hoy, true);

        await peticion('POST', '/activarPremium', pelin.token, { plan: 'mensual' });
        const premium = await peticion('GET', '/api/prevision/ozono?zona=Gandia', pelin.token);
        assert.strictEqual(premium.cuerpo.premium, true);
        assert.strictEqual(premium.cuerpo.solo_hoy, false);
        assert.strictEqual(premium.cuerpo.predicciones.length, 48);
    });
});
