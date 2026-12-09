// ---------------------------------------------------------------------------
// Fichero:     test_estaciones_oficiales.js
// Descripción: Pruebas de las estaciones oficiales de la GVA (T033): lectura
//              de los CSV de dadesobertes.gva.es, hora de España a UTC,
//              unidades, temperatura, «Sin datos» en el color, guardado sin duplicar y
//              mediciones oficiales en el mapa (tipo "oficial"). La descarga
//              se sustituye por textos de ejemplo con el formato real.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const { Logica } = require('../Logica');
const {
    EstacionesOficiales, leerCSV, leerEstaciones, leerMediciones, horaDeEspanaAUTC, valorEnUnidadAERIS,
    normalizarCodigo, URL_ESTACIONES, URL_MEDICIONES
} = require('../EstacionesOficiales');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('./bdPruebas');

// Mismo formato que los CSV de la GVA (cabeceras, «;» y comillas)
const CSV_ESTACIONES = [
    'cd_estacion;ds_estacion;cod_provincia;provincia;cod_municipio;municipio;activa;latitud;longitud',
    '46131002;GANDIA;46;VALENCIA/VALÈNCIA;131;GANDIA;S;38.96797739;-0.19109882',
    '46017002;ALZIRA;46;VALENCIA/VALÈNCIA;017;ALZIRA;S;39.14996506;-0.45786026',
    '03031002;BENIDORM;03;ALICANTE/ALACANT;031;BENIDORM;S;38.57297101;-0.14637164',
    '99999999;SIN COORDENADAS;46;VALENCIA/VALÈNCIA;000;X;S;;'
].join('\r\n');

function fila(codigo, nombre, fecha, hora, id, valor, unidad, color) {
    return [codigo, nombre, '46', 'Valencia/València', fecha, hora, id, 'x', 'x', valor, unidad, color]
        .map((v, i) => (i === 9 ? v : `"${v}"`)).join(';');
}

const CABECERA_MEDICIONES = 'cd_estacion;ds_estacion;cd_provincia;provincia;fecha;hora;identificador;'
    + 'ds_identificador;ds_medición;valor;unidad;color';

const CSV_MEDICIONES = [
    CABECERA_MEDICIONES,
    fila('46131002', 'Gandia', '05/12/2026', '23:00', 'O3', 22, 'ug/m3', 'Azul'),
    fila('46131002', 'Gandia', '05/12/2026', '22:00', 'O3', 18, 'ug/m3', 'Azul'),
    fila('46131002', 'Gandia', '05/12/2026', '23:00', 'NO2', 13, 'ug/m3', 'Azul'),
    fila('46131002', 'Gandia', '05/12/2026', '23:00', 'CO', 0, 'mg/m3', 'Sin datos'),   // vale 0: «Sin datos» es el color
    fila('46131002', 'Gandia', '05/12/2026', '23:00', 'Temp.', -1.5, 'C', 'Sin datos'),  // temperatura bajo 0
    fila('46131002', 'Gandia', '05/12/2026', '23:00', 'SO2', '', 'ug/m3', 'Sin datos'),  // hora sin dato
    fila('46131002', 'Gandia', '05/12/2026', '23:00', 'NOx', 17, 'ug/m3', 'Sin datos'), // no lo usa AERIS
    fila('46017002', 'Alzira', '05/12/2026', '23:00', 'O3', 51, 'µg/m³', 'Verde'),
    fila('46017002', 'Alzira', '05/12/2026', '23:00', 'CO', 300, 'µg/m³', 'Verde'),    // CO en µg/m³
    fila('03031002', 'Benidorm', '05/12/2026', '23:00', 'PM2.5', 9.5, 'ug/m3', 'Verde'),
    fila('12345678', 'Desconocida', '05/12/2026', '23:00', 'O3', 40, 'ug/m3', 'Verde')  // sin coordenadas
].join('\r\n');

describe('Estaciones oficiales de la GVA: lectura de los CSV (T033)', function () {

    it('lee el CSV con «;» y comillas, con las columnas en minúsculas', function () {
        const filas = leerCSV('"A";"B"\r\n"1;2";"tres ""x"""\r\n\r\n');
        assert.deepStrictEqual(filas, [{ a: '1;2', b: 'tres "x"' }]);
        assert.deepStrictEqual(leerCSV(''), []);
    });

    it('lee las estaciones con coordenadas y salta las que no tienen', function () {
        const estaciones = leerEstaciones(CSV_ESTACIONES);
        assert.strictEqual(estaciones.size, 3);
        assert.deepStrictEqual(estaciones.get('46131002'), { latitud: 38.96797739, longitud: -0.19109882, activa: true });
        assert.ok(!estaciones.has('99999999'));
        assert.strictEqual(normalizarCodigo('3031002'), '03031002');
        assert.strictEqual(normalizarCodigo('abc'), '');
    });

    it('pasa la hora de España a UTC: +1 en invierno, +2 en verano y 24:00 es el día siguiente', function () {
        assert.strictEqual(horaDeEspanaAUTC('05/12/2026', '23:00').toISOString(), '2026-12-05T22:00:00.000Z');
        assert.strictEqual(horaDeEspanaAUTC('15/07/2026', '12:00').toISOString(), '2026-07-15T10:00:00.000Z');
        assert.strictEqual(horaDeEspanaAUTC('05/12/2026', '24:00').toISOString(), '2026-12-05T23:00:00.000Z');
        assert.strictEqual(horaDeEspanaAUTC('31/02/2026', '10:00'), null);
        assert.strictEqual(horaDeEspanaAUTC('2026-12-05', '10:00'), null);
    });

    it('deja el CO en mg/m³ y el resto en µg/m³', function () {
        assert.deepStrictEqual(valorEnUnidadAERIS('CO', 300, 'µg/m³'), { valor: 0.3, unidad: 'mg/m³' });
        assert.deepStrictEqual(valorEnUnidadAERIS('CO', 0.4, 'mg/m3'), { valor: 0.4, unidad: 'mg/m³' });
        assert.deepStrictEqual(valorEnUnidadAERIS('O3', 22, 'ug/m3'), { valor: 22, unidad: 'µg/m³' });
        assert.strictEqual(valorEnUnidadAERIS('O3', -1, 'ug/m3'), null);
        assert.strictEqual(valorEnUnidadAERIS('O3', NaN, 'ug/m3'), null);
    });

    it('la temperatura va en °C, también bajo cero, y se descarta si es imposible', function () {
        assert.deepStrictEqual(valorEnUnidadAERIS('TEMP', -1.54, 'C'), { valor: -1.5, unidad: '°C' });
        assert.deepStrictEqual(valorEnUnidadAERIS('TEMP', 12, 'ºC'), { valor: 12, unidad: '°C' });
        assert.strictEqual(valorEnUnidadAERIS('TEMP', 99, 'C'), null);
    });

    it('se queda con los contaminantes de AERIS y la temperatura, con dato y de estaciones conocidas', function () {
        const mediciones = leerMediciones(CSV_MEDICIONES, leerEstaciones(CSV_ESTACIONES));
        assert.strictEqual(mediciones.length, 8);
        assert.deepStrictEqual(mediciones.map((m) => m.contaminante).sort(),
            ['CO', 'CO', 'NO2', 'O3', 'O3', 'O3', 'PM2.5', 'TEMP']);
        const gandia = mediciones[0];
        assert.strictEqual(gandia.codigoEstacion, '46131002');
        assert.strictEqual(gandia.nombreEstacion, 'Gandia');
        assert.strictEqual(gandia.valor, 22);
        assert.strictEqual(gandia.unidad, 'µg/m³');
        assert.strictEqual(gandia.latitud, 38.96797739);
        assert.strictEqual(gandia.fecha.toISOString(), '2026-12-05T22:00:00.000Z');
        const co = mediciones.find((m) => m.contaminante === 'CO' && m.codigoEstacion === '46017002');
        assert.strictEqual(co.valor, 0.3);
        const coGandia = mediciones.find((m) => m.contaminante === 'CO' && m.codigoEstacion === '46131002');
        assert.strictEqual(coGandia.valor, 0);                     // «Sin datos» en el color, pero con valor
        const temp = mediciones.find((m) => m.contaminante === 'TEMP');
        assert.deepStrictEqual([temp.valor, temp.unidad], [-1.5, '°C']);
    });
});

describe('Estaciones oficiales de la GVA: base de datos y mapa (T033)', function () {

    let logica;
    const AHORA = new Date('2026-12-06T23:30:00Z');
    const pedidas = [];

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS, async () => { },
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
    });

    after(async function () {
        await logica.cerrar();
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        pedidas.length = 0;
        logica.estacionesOficiales = new EstacionesOficiales(logica, async (url) => {
            pedidas.push(url);
            if (url === URL_ESTACIONES) return CSV_ESTACIONES;
            if (url === URL_MEDICIONES) return CSV_MEDICIONES;
            throw new Error('URL inesperada');
        });
    });

    it('actualizar() descarga y guarda; repetirlo no duplica y las estaciones se descargan una vez', async function () {
        const r = await logica.estacionesOficiales.actualizar();
        assert.deepStrictEqual(r, { leidas: 8, guardadas: 8 });
        await logica.estacionesOficiales.actualizar();
        const [[{ total }]] = await logica.conexion.query('SELECT COUNT(*) AS total FROM MedicionesOficiales');
        assert.strictEqual(Number(total), 8);
        assert.deepStrictEqual(pedidas, [URL_ESTACIONES, URL_MEDICIONES, URL_MEDICIONES]);
    });

    it('si la GVA corrige un valor, se actualiza', async function () {
        await logica.estacionesOficiales.actualizar();
        const corregido = CSV_MEDICIONES.replace('"O3";"x";"x";22', '"O3";"x";"x";25');
        logica.estacionesOficiales.descargar = async (url) => (url === URL_MEDICIONES ? corregido : CSV_ESTACIONES);
        await logica.estacionesOficiales.actualizar();
        const [[fila]] = await logica.conexion.query(
            "SELECT valor FROM MedicionesOficiales WHERE codigoEstacion = '46131002' AND contaminante = 'O3' ORDER BY fechaHora DESC LIMIT 1");
        assert.strictEqual(fila.valor, 25);
    });

    it('si la descarga falla, actualizar() falla sin guardar nada', async function () {
        logica.estacionesOficiales.descargar = async () => { throw new Error('La GVA no responde'); };
        await assert.rejects(logica.estacionesOficiales.actualizar(), /no responde/);
        const [[{ total }]] = await logica.conexion.query('SELECT COUNT(*) AS total FROM MedicionesOficiales');
        assert.strictEqual(Number(total), 0);
    });

    it('el mapa da la última medición de cada estación con tipo "oficial" y su nombre', async function () {
        await logica.estacionesOficiales.actualizar();
        const ozono = await logica.mapa.ultimasMediciones('O3', undefined, AHORA);
        assert.strictEqual(ozono.length, 2);                       // Gandia (la de las 23:00) y Alzira
        const gandia = ozono.find((m) => m.municipio === 'Gandia');
        assert.strictEqual(gandia.valor, 22);
        assert.strictEqual(gandia.tipo, 'oficial');
        assert.strictEqual(gandia.unidad, 'µg/m³');
        assert.strictEqual(gandia.fecha, '2026-12-05T22:00:00.000Z');
        assert.ok(gandia.id < 0);
        assert.ok(Math.abs(gandia.lat - 38.96797739) < 1e-6 && Math.abs(gandia.lon + 0.19109882) < 1e-6);
        assert.deepStrictEqual(Object.keys(gandia).sort(), ['fecha', 'id', 'lat', 'lon', 'municipio', 'tipo', 'unidad', 'valor']);

        const no2 = await logica.mapa.ultimasMediciones('NO2', undefined, AHORA);
        assert.deepStrictEqual(no2.map((m) => [m.municipio, m.valor]), [['Gandia', 13]]);
        const co = await logica.mapa.ultimasMediciones('CO', undefined, AHORA);
        assert.deepStrictEqual(co.map((m) => [m.municipio, m.valor, m.unidad]).sort(),
            [['Alzira', 0.3, 'mg/m³'], ['Gandia', 0, 'mg/m³']]);
        const temperatura = await logica.mapa.ultimasMediciones('TEMP', undefined, AHORA);
        assert.deepStrictEqual(temperatura.map((m) => [m.municipio, m.valor, m.unidad, m.tipo]),
            [['Gandia', -1.5, '°C', 'oficial']]);
        const media = await logica.mapa.ultimasMediciones('TEMP', 24, AHORA, 'media');
        assert.deepStrictEqual(media.map((m) => [m.valor, m.unidad]), [[-1.5, '°C']]);
        const pm25 = await logica.mapa.ultimasMediciones('PM2.5', undefined, AHORA);
        assert.strictEqual(pm25[0].municipio, 'Benidorm');
    });

    it('las oficiales pueden tener hasta 72 horas (la GVA publica una vez al día); más antiguas, no', async function () {
        await logica.estacionesOficiales.actualizar();
        const dentro = new Date('2026-12-08T21:00:00Z');           // 71 h después de las 23:00 del día 5
        const fuera = new Date('2026-12-08T23:00:00Z');            // 73 h después
        assert.strictEqual((await logica.mapa.ultimasMediciones('O3', 1, dentro)).length, 2);
        assert.strictEqual((await logica.mapa.ultimasMediciones('O3', 1, fuera)).length, 0);
    });

    it('si el mapa pide más de 72 horas (7 días), las oficiales también miran más atrás', async function () {
        await logica.estacionesOficiales.actualizar();
        const seisDias = new Date('2026-12-11T20:00:00Z');         // unas 142 h después
        assert.strictEqual((await logica.mapa.ultimasMediciones('O3', 24, seisDias)).length, 0);
        assert.strictEqual((await logica.mapa.ultimasMediciones('O3', 168, seisDias)).length, 2);
    });

    it('con calculo "media" da la media de las horas publicadas de cada estación', async function () {
        await logica.estacionesOficiales.actualizar();
        const ozono = await logica.mapa.ultimasMediciones('O3', 24, AHORA, 'media');
        const gandia = ozono.find((m) => m.municipio === 'Gandia');
        assert.strictEqual(gandia.valor, 20);                     // (22 + 18) / 2
        assert.strictEqual(gandia.mediciones, 2);
        assert.strictEqual(gandia.fecha, '2026-12-05T22:00:00.000Z');
        assert.strictEqual(gandia.tipo, 'oficial');
        const unaHora = await logica.mapa.ultimasMediciones('O3', 1, AHORA, 'media');
        assert.strictEqual(unaHora.find((m) => m.municipio === 'Gandia').valor, 22);   // solo la última hora publicada
    });

    it('la interpolación solo usa los sensores ciudadanos', async function () {
        await logica.estacionesOficiales.actualizar();
        const mapa = await logica.mapa.interpolado(
            { contaminante: 'O3', latMin: '38.96', latMax: '38.98', lngMin: '-0.20', lngMax: '-0.18' }, AHORA);
        assert.deepStrictEqual(mapa.celdas, []);
    });
});
