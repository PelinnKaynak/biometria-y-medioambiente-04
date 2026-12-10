// ---------------------------------------------------------------------------
// Fichero:     test_api_mapa.js
// Descripción: Tests de las rutas públicas del mapa (T009): GET /mediciones y
//              GET /mapa/interpolado, con el servidor en marcha en un puerto
//              libre y la BD aeris_test. Las mediciones se guardan como lo
//              hace la app (POST /guardarMedicion). T033: las de las
//              estaciones oficiales salen con tipo "oficial".
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/12/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const { Logica } = require('../../logica/Logica');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('../../logica/test/bdPruebas');
const { crearServidor } = require('../ServidorREST');

describe('API REST del mapa (T009)', function () {

    let logica, conexion, url, avisoOriginal, pelin;

    async function peticion(metodo, ruta, token, cuerpo) {
        const cabeceras = { 'Content-Type': 'application/json' };
        if (token) cabeceras.Authorization = `Bearer ${token}`;
        const r = await fetch(url + ruta, {
            method: metodo, headers: cabeceras, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
        });
        const texto = await r.text();
        return { codigo: r.status, cuerpo: texto ? JSON.parse(texto) : null };
    }

    function haceMinutos(n) {
        return new Date(Math.floor((Date.now() - n * 60000) / 1000) * 1000).toISOString();
    }

    async function guardar(valor, latitud, longitud, minutos) {
        const r = await peticion('POST', '/guardarMedicion', pelin,
            { numeroSerie: '092021011003', valor, latitud, longitud, fecha: haceMinutos(minutos) });
        assert.ok(r.codigo === 201, JSON.stringify(r));
    }

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS, async () => { },
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
        conexion = crearServidor(logica).listen(0);
        url = `http://127.0.0.1:${conexion.address().port}`;
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        logica.notificarAlerta = async () => { };
        await logica.conexion.execute(
            "INSERT INTO Contaminantes (nombre, unidad, umbralModerado, umbralMalo, umbralMuyMalo) VALUES ('O3', 'µg/m³', 100, 180, 240)");
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        pelin = sesion.token;
        await logica.conexion.execute(
            'INSERT INTO Sensores (numeroSerie, sensibilidad, correoCompra, idUsuario) VALUES (?, ?, ?, ?)',
            ['092021011003', -38.11, 'pkaynak@upv.edu.es', sesion.idUsuario]);
        avisoOriginal = console.warn;
        console.warn = () => { };
    });

    afterEach(function () {
        console.warn = avisoOriginal;
    });

    after(async function () {
        conexion.close();
        await logica.cerrar();
    });

    it('GET /mediciones es pública y da la última medición del sensor sin datos del portador', async function () {
        await guardar(84, 38.9965, -0.1663, 10);
        await guardar(91, 38.9966, -0.1663, 2);
        const r = await peticion('GET', '/mediciones?contaminante=O3');

        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.length, 1);
        const m = r.cuerpo[0];
        assert.strictEqual(m.valor, 91);
        assert.strictEqual(m.lat, 38.9966);
        assert.strictEqual(m.lon, -0.1663);
        assert.strictEqual(m.fecha, haceMinutos(2));
        assert.strictEqual(m.tipo, 'ciudadano');
        assert.strictEqual(m.municipio, 'Gandia');
        const texto = JSON.stringify(r.cuerpo);
        assert.ok(!/idUsuario|idSensor|correo|numeroSerie|092021011003|Pelin/.test(texto), texto);
    });

    it('GET /mediciones da también las estaciones oficiales, con su origen (T033)', async function () {
        await guardar(91, 38.9966, -0.1663, 2);
        await logica.estacionesOficiales.guardar([
            { codigoEstacion: '46131002', nombreEstacion: 'Gandia', contaminante: 'O3', valor: 22, unidad: 'µg/m³',
                latitud: 38.96797739, longitud: -0.19109882, fecha: new Date(Date.now() - 26 * 3600 * 1000) },
            { codigoEstacion: '46131002', nombreEstacion: 'Gandia', contaminante: 'NO2', valor: 13, unidad: 'µg/m³',
                latitud: 38.96797739, longitud: -0.19109882, fecha: new Date(Date.now() - 26 * 3600 * 1000) }
        ]);
        const ozono = await peticion('GET', '/mediciones?contaminante=O3');
        assert.strictEqual(ozono.codigo, 200);
        assert.deepStrictEqual(ozono.cuerpo.map((m) => m.tipo), ['ciudadano', 'oficial']);
        assert.strictEqual(ozono.cuerpo[1].municipio, 'Gandia');
        assert.strictEqual(ozono.cuerpo[1].valor, 22);

        const no2 = await peticion('GET', '/mediciones?contaminante=NO2');
        assert.deepStrictEqual(no2.cuerpo.map((m) => [m.tipo, m.valor]), [['oficial', 13]]);
    });

    it('GET /mediciones con calculo=media da la media de cada sensor y cuántas mediciones son', async function () {
        await guardar(100, 38.9966, -0.1663, 2 * 24 * 60);
        await guardar(140, 38.9966, -0.1663, 5);
        const r = await peticion('GET', '/mediciones?contaminante=O3&horas=168&calculo=media');
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.length, 1);
        assert.strictEqual(r.cuerpo[0].valor, 120);
        assert.strictEqual(r.cuerpo[0].mediciones, 2);
        const mal = await peticion('GET', '/mediciones?calculo=suma');
        assert.strictEqual(mal.codigo, 400);
        assert.deepStrictEqual(mal.cuerpo.campos, ['calculo']);
    });

    it('GET /mediciones sin mediciones responde [] con 200 (no 404)', async function () {
        const r = await peticion('GET', '/mediciones');
        assert.deepStrictEqual(r, { codigo: 200, cuerpo: [] });
    });

    it('GET /mediciones con un contaminante o unas horas no válidos responde 400', async function () {
        const r = await peticion('GET', '/mediciones?contaminante=XYZ&horas=1000');
        assert.strictEqual(r.codigo, 400);
        assert.deepStrictEqual(r.cuerpo.campos.sort(), ['contaminante', 'horas']);
    });

    it('GET /mapa/interpolado es pública y solo da celdas a menos de 50 m de la medición', async function () {
        await guardar(120, 38.9965, -0.1663, 1);
        const r = await peticion('GET', '/mapa/interpolado?contaminante=O3&latMin=38.99&latMax=39.0&lngMin=-0.17&lngMax=-0.16');

        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.radioM, 50);
        assert.strictEqual(r.cuerpo.tamanoCeldaM, 10);
        assert.ok(r.cuerpo.celdas.length > 0);
        const { distanciaM } = require('../../logica/Mapa');
        for (const c of r.cuerpo.celdas) {
            assert.ok(distanciaM(c.lat, c.lon, 38.9965, -0.1663) <= 50);
            assert.strictEqual(c.valor, 120);
        }
    });

    it('GET /mapa/interpolado sin zona o con una zona enorme responde 400', async function () {
        const sinZona = await peticion('GET', '/mapa/interpolado');
        assert.strictEqual(sinZona.codigo, 400);
        assert.deepStrictEqual(sinZona.cuerpo.campos.sort(), ['latMax', 'latMin', 'lngMax', 'lngMin']);
        const enorme = await peticion('GET', '/mapa/interpolado?latMin=36&latMax=40&lngMin=-1&lngMax=0');
        assert.strictEqual(enorme.codigo, 400);
    });

    it('GET /mediciones responde en menos de 1 s con 10.000 mediciones', async function () {
        this.timeout(60000);
        // 200 sensores con 50 mediciones cada uno, insertados directamente en la BD
        const [[usuario]] = await logica.conexion.execute('SELECT idUsuario FROM Usuarios LIMIT 1');
        const [[ozono]] = await logica.conexion.execute("SELECT idContaminante FROM Contaminantes WHERE nombre = 'O3'");
        const sensores = [];
        for (let s = 0; s < 200; s++) sensores.push([`P${String(s).padStart(11, '0')}`, -40, 'p@aeris.es', usuario.idUsuario]);
        await logica.conexion.query('INSERT INTO Sensores (numeroSerie, sensibilidad, correoCompra, idUsuario) VALUES ?', [sensores]);
        const [ids] = await logica.conexion.query("SELECT idSensor FROM Sensores WHERE numeroSerie LIKE 'P%'");
        const filas = [];
        const ahora = Date.now();
        // La misma forma en que mysql2 envía las fechas (UTC, sin milisegundos)
        const fechaBD = (ms) => new Date(Math.floor(ms / 1000) * 1000).toISOString().slice(0, 19).replace('T', ' ');
        for (const { idSensor } of ids) {
            for (let k = 0; k < 50; k++) {
                const lat = 38.9 + (idSensor % 100) * 0.001;
                const lon = -0.2 + Math.floor(idSensor / 100) * 0.001;
                filas.push(`(${idSensor}, ${usuario.idUsuario}, ${ozono.idContaminante}, ${60 + (k % 40)}, ` +
                    `ST_GeomFromText('POINT(${lon} ${lat})'), '${fechaBD(ahora - k * 60000)}')`);
            }
        }
        await logica.conexion.query(
            `INSERT INTO Mediciones (idSensor, idUsuario, idContaminante, valorMedicion, ubicacion, fechaHora) VALUES ${filas.join(',')}`);

        const inicio = Date.now();
        const r = await peticion('GET', '/mediciones?contaminante=O3');
        const duracion = Date.now() - inicio;
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.length, 200);
        assert.ok(duracion < 1000, `tardó ${duracion} ms`);

        const inicio2 = Date.now();
        const m = await peticion('GET', '/mapa/interpolado?latMin=38.85&latMax=39.05&lngMin=-0.25&lngMax=-0.15');
        assert.strictEqual(m.codigo, 200);
        assert.ok(Date.now() - inicio2 < 1000, `el interpolado tardó ${Date.now() - inicio2} ms`);
    });
});
