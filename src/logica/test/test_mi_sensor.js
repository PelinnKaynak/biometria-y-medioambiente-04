// ---------------------------------------------------------------------------
// Fichero:     test_mi_sensor.js
// Descripción: Tests de los datos y la desvinculación del sensor de un
//              usuario (T011) contra la BD de pruebas.
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const { Logica } = require('../Logica');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('./bdPruebas');

describe('Logica (Mi sensor)', function () {

    let logica, usuario, idSensor;
    const correos = [];

    async function anadirSensor(numeroSerie, idUsuario) {
        const [resultado] = await logica.conexion.execute(
            'INSERT INTO Sensores (numeroSerie, sensibilidad, correoCompra, idUsuario) VALUES (?, ?, ?, ?)',
            [numeroSerie, -44.75, 'laura@aeris.es', idUsuario]);
        return resultado.insertId;
    }

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS,
            async (destinatario, asunto, texto, extra) => { correos.push({ destinatario, asunto, texto, extra }); },
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
    });

    beforeEach(async function () {
        correos.length = 0;
        await vaciarTablas(logica.conexion);
        usuario = await logica.registrarUsuario('Laura', 'Martínez', 'laura@aeris.es', 'Aire2026!', true, true);
        idSensor = await anadirSensor('092021010920', usuario.idUsuario);
    });

    after(async function () {
        await logica.cerrar();
    });

    it('obtenerMiSensor devuelve serie, batería nullable y última conexión', async function () {
        const sinBateria = await logica.obtenerMiSensor(usuario.idUsuario);
        assert.strictEqual(sinBateria.numeroSerie, '092021010920');
        assert.strictEqual(sinBateria.bateria, null);
        assert.strictEqual(sinBateria.ultimaConexion, null);

        const ultimaConexion = new Date('2026-11-18T12:00:00Z');
        await logica.conexion.execute(
            'UPDATE Sensores SET bateria = ?, ultimaConexion = ? WHERE idSensor = ?',
            [73, ultimaConexion, idSensor]);
        const actualizado = await logica.obtenerMiSensor(usuario.idUsuario);
        assert.strictEqual(actualizado.bateria, 73);
        assert.strictEqual(actualizado.ultimaConexion.toISOString(), ultimaConexion.toISOString());
    });

    it('desvincularMiSensor elimina la asociación y deja de ser portador si era el único sensor', async function () {
        await logica.conexion.execute(
            'UPDATE Usuarios SET esPortador = TRUE WHERE idUsuario = ?',
            [usuario.idUsuario]);

        const resultado = await logica.desvincularMiSensor(usuario.idUsuario);
        assert.strictEqual(resultado.numeroSerie, '092021010920');

        const [[sensor]] = await logica.conexion.execute(
            'SELECT idUsuario, idSolicitante, estadoSolicitud, luzActiva FROM Sensores WHERE idSensor = ?',
            [idSensor]
        );
        assert.strictEqual(sensor.idUsuario, null);
        assert.strictEqual(sensor.idSolicitante, null);
        assert.strictEqual(sensor.estadoSolicitud, null);
        assert.strictEqual(Boolean(sensor.luzActiva), false);

        const [[actualizado]] = await logica.conexion.execute(
            'SELECT esPortador FROM Usuarios WHERE idUsuario = ?', [usuario.idUsuario]);
        assert.strictEqual(Boolean(actualizado.esPortador), false);
        assert.strictEqual((await logica.comprobarSesion(usuario.token)).rol, 'ciudadano');
        await assert.rejects(logica.obtenerMiSensor(usuario.idUsuario), { codigo: 'SIN_SENSOR' });
        await assert.rejects(logica.desvincularMiSensor(usuario.idUsuario), { codigo: 'SIN_SENSOR' });
    });

    it('sigue siendo portador si conserva otro sensor', async function () {
        await anadirSensor('092021010921', usuario.idUsuario);
        await logica.conexion.execute(
            'UPDATE Usuarios SET esPortador = TRUE WHERE idUsuario = ?',
            [usuario.idUsuario]);

        await logica.desvincularMiSensor(usuario.idUsuario);

        const [[actualizado]] = await logica.conexion.execute(
            'SELECT esPortador FROM Usuarios WHERE idUsuario = ?', [usuario.idUsuario]);
        assert.strictEqual(Boolean(actualizado.esPortador), true);
        assert.strictEqual((await logica.comprobarSesion(usuario.token)).rol, 'portador');
    });

    // ---- T017: aviso al comprador y sensor de nuevo sin asignar ----

    it('desvincularMiSensor() deja el sensor sin asignar, con su comprador, y le avisa por correo (T017)', async function () {
        correos.length = 0;
        await logica.desvincularMiSensor(usuario.idUsuario);

        const [[sensor]] = await logica.conexion.execute(
            'SELECT idUsuario, correoCompra FROM Sensores WHERE idSensor = ?', [idSensor]);
        assert.strictEqual(sensor.idUsuario, null);
        assert.strictEqual(sensor.correoCompra, 'laura@aeris.es');

        const aviso = correos.filter((c) => c.asunto.includes('desvinculado'));
        assert.strictEqual(aviso.length, 1);
        assert.strictEqual(aviso[0].destinatario, 'laura@aeris.es');
        assert.ok(aviso[0].asunto.includes('Laura Martínez'));
        assert.ok(aviso[0].asunto.includes('092021010920'));
        assert.ok(aviso[0].texto.includes('sin asignar'));
        assert.ok(aviso[0].extra.html.includes('092021010920'));
        assert.strictEqual(aviso[0].extra.adjuntos.length, 2);
    });

    it('desvincularMiSensor() avisa al comprador aunque no sea quien lo tenía vinculado (T017)', async function () {
        await logica.conexion.execute("UPDATE Sensores SET correoCompra = 'regalo@aeris.es' WHERE idSensor = ?", [idSensor]);
        correos.length = 0;
        await logica.desvincularMiSensor(usuario.idUsuario);
        assert.deepStrictEqual(correos.map((c) => c.destinatario), ['regalo@aeris.es']);
        assert.ok(correos[0].texto.includes('laura@aeris.es'));
    });

    it('si falla el correo, la desvinculación se hace igualmente (T017)', async function () {
        const original = logica.enviarCorreo;
        logica.enviarCorreo = async () => { throw new Error('sin red'); };
        const consola = console.error;
        console.error = () => {};
        try {
            const r = await logica.desvincularMiSensor(usuario.idUsuario);
            assert.strictEqual(r.numeroSerie, '092021010920');
        } finally {
            logica.enviarCorreo = original;
            console.error = consola;
        }
        await assert.rejects(logica.obtenerMiSensor(usuario.idUsuario), { codigo: 'SIN_SENSOR' });
    });

    it('si no hay sensor, no se manda ningún correo (T017)', async function () {
        await logica.desvincularMiSensor(usuario.idUsuario);
        correos.length = 0;
        await assert.rejects(logica.desvincularMiSensor(usuario.idUsuario), { codigo: 'SIN_SENSOR' });
        assert.strictEqual(correos.length, 0);
    });

    it('desvincularSensor() del administrador también avisa al comprador, con otro texto (T017)', async function () {
        correos.length = 0;
        await logica.desvincularSensor('092021010920');
        const aviso = correos.filter((c) => c.asunto.includes('desvinculado'));
        assert.strictEqual(aviso.length, 1);
        assert.strictEqual(aviso[0].destinatario, 'laura@aeris.es');
        assert.ok(aviso[0].asunto.includes('Un administrador'));
        assert.ok(aviso[0].texto.includes('Un administrador de AERIS'));
        correos.length = 0;
        await assert.rejects(logica.desvincularSensor('092021010920'), { codigo: 'SIN_SENSOR' });
        assert.strictEqual(correos.length, 0);
    });

    it('el correo escapa el nombre del usuario (T017)', async function () {
        const { crearCorreoDesvinculacion } = require('../CorreoDesvinculacion');
        const c = crearCorreoDesvinculacion({ nombreUsuario: '<b>X</b>', correoUsuario: 'a@b.es',
            numeroSerie: '092021010920', fecha: new Date('2026-12-06T10:00:00Z') });
        assert.ok(!c.html.includes('<b>X</b>'));
        assert.ok(c.html.includes('&lt;b&gt;X&lt;/b&gt;'));
    });

    // ---- El administrador desvincula un sensor desde el panel de Nodos ----

    it('desvincularSensor() quita el sensor a su usuario y conserva sus mediciones', async function () {
        await logica.conexion.execute('UPDATE Usuarios SET esPortador = TRUE WHERE idUsuario = ?', [usuario.idUsuario]);
        const [[o]] = await logica.conexion.query("SELECT idContaminante FROM Contaminantes WHERE nombre = 'O3'");
        const idO3 = o ? o.idContaminante
            : (await logica.conexion.execute("INSERT INTO Contaminantes (nombre, unidad) VALUES ('O3', 'µg/m³')"))[0].insertId;
        await logica.conexion.execute(
            `INSERT INTO Mediciones (idSensor, idUsuario, idContaminante, valorMedicion, ubicacion, fechaHora)
             VALUES (?, ?, ?, 80, POINT(-0.181, 38.967), NOW())`, [idSensor, usuario.idUsuario, idO3]);

        const r = await logica.desvincularSensor('092021010920');
        assert.deepStrictEqual(r, { numeroSerie: '092021010920', idUsuario: usuario.idUsuario });
        const [[sensor]] = await logica.conexion.execute(
            'SELECT idUsuario, idSolicitante, estadoSolicitud FROM Sensores WHERE idSensor = ?', [idSensor]);
        assert.deepStrictEqual({ ...sensor }, { idUsuario: null, idSolicitante: null, estadoSolicitud: null });
        const [[mediciones]] = await logica.conexion.execute(
            'SELECT COUNT(*) AS n FROM Mediciones WHERE idSensor = ?', [idSensor]);
        assert.strictEqual(Number(mediciones.n), 1);
        const [[u]] = await logica.conexion.execute('SELECT esPortador FROM Usuarios WHERE idUsuario = ?', [usuario.idUsuario]);
        assert.strictEqual(Boolean(u.esPortador), false);
        await assert.rejects(logica.obtenerMiSensor(usuario.idUsuario), { codigo: 'SIN_SENSOR' });
    });

    it('desvincularSensor() con un sensor sin dueño o que no existe da SIN_SENSOR', async function () {
        await logica.desvincularSensor('092021010920');
        await assert.rejects(logica.desvincularSensor('092021010920'), { codigo: 'SIN_SENSOR' });
        await assert.rejects(logica.desvincularSensor('000000000000'), { codigo: 'SIN_SENSOR' });
        await assert.rejects(logica.desvincularSensor(undefined), { codigo: 'SIN_SENSOR' });
    });

    it('desvincularSensor() deja al usuario como portador si tiene otro sensor', async function () {
        await anadirSensor('092021010921', usuario.idUsuario);
        await logica.conexion.execute('UPDATE Usuarios SET esPortador = TRUE WHERE idUsuario = ?', [usuario.idUsuario]);
        await logica.desvincularSensor('092021010920');
        const [[u]] = await logica.conexion.execute('SELECT esPortador FROM Usuarios WHERE idUsuario = ?', [usuario.idUsuario]);
        assert.strictEqual(Boolean(u.esPortador), true);
        assert.strictEqual((await logica.obtenerMiSensor(usuario.idUsuario)).numeroSerie, '092021010921');
    });
});
