// ---------------------------------------------------------------------------
// Fichero:     test_mapa.js
// Descripción: Pruebas de la lógica del mapa (T009): suavizado por sensor,
//              combinación de sensores cercanos, interpolación con radio de
//              50 m, rejilla del mapa interpolado, última medición de cada
//              sensor sin datos del portador y validación de la consulta.
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/12/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const { Logica } = require('../Logica');
const {
    suavizarSensor, combinarCercanos, interpolar, celdasInterpoladas, municipioCercano,
    distanciaM, radioDesdeEntorno
} = require('../Mapa');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('./bdPruebas');

const AHORA = new Date('2026-11-19T12:00:00Z');
const GANDIA = { latitud: 38.9677, longitud: -0.1812 };
const M_LAT = 1 / 111320;                  // grados de latitud en 1 metro

// Punto a «metros» metros al norte de Gandia
function alNorte(metros, valor, extra = {}) {
    return { latitud: GANDIA.latitud + metros * M_LAT, longitud: GANDIA.longitud, valor, ...extra };
}

describe('Mapa: postprocesado e interpolación (T009)', function () {

    it('distanciaM() mide metros', function () {
        const d = distanciaM(GANDIA.latitud, GANDIA.longitud, GANDIA.latitud + 100 * M_LAT, GANDIA.longitud);
        assert.ok(Math.abs(d - 100) < 0.5, d);
    });

    it('suaviza con la mediana de las lecturas seguidas del sensor y quita un pico', function () {
        const lecturas = [100, 102, 400, 98, 101].map((valor, i) => alNorte(0, valor,
            { fecha: new Date(AHORA.getTime() - i * 60000) }));
        const punto = suavizarSensor(lecturas);
        assert.strictEqual(punto.valor, 101);
        assert.strictEqual(punto.lecturas, 5);
        assert.strictEqual(punto.fecha.getTime(), AHORA.getTime());
        assert.strictEqual(suavizarSensor([]), null);
    });

    it('con menos de 3 lecturas seguidas no suaviza: usa la última', function () {
        const punto = suavizarSensor([
            alNorte(0, 190, { fecha: AHORA }),
            alNorte(0, 90, { fecha: new Date(AHORA.getTime() - 60000) })
        ]);
        assert.strictEqual(punto.valor, 190);
        assert.strictEqual(punto.lecturas, 2);
    });

    it('no mezcla lecturas de hace más de 10 minutos ni de otro sitio (el sensor se ha movido)', function () {
        const punto = suavizarSensor([
            alNorte(0, 80, { fecha: AHORA }),
            alNorte(0, 200, { fecha: new Date(AHORA.getTime() - 11 * 60000) }),   // muy antigua
            alNorte(300, 200, { fecha: new Date(AHORA.getTime() - 60000) })         // a 300 m
        ]);
        assert.strictEqual(punto.valor, 80);
        assert.strictEqual(punto.lecturas, 1);
    });

    it('combina en un punto los sensores a menos de 10 m', function () {
        const puntos = combinarCercanos([
            alNorte(0, 100, { fecha: AHORA }),
            alNorte(6, 120, { fecha: new Date(AHORA.getTime() - 60000) }),
            alNorte(500, 50, { fecha: AHORA })
        ]);
        assert.strictEqual(puntos.length, 2);
        const juntos = puntos.find((p) => p.sensores === 2);
        assert.strictEqual(juntos.valor, 110);
        assert.ok(distanciaM(juntos.latitud, juntos.longitud, GANDIA.latitud + 3 * M_LAT, GANDIA.longitud) < 0.5);
    });

    it('interpola dando más peso a la medición cercana y solo hasta 50 m', function () {
        const puntos = [alNorte(0, 80), alNorte(40, 160)];
        const estimado = interpolar(GANDIA.latitud + 10 * M_LAT, GANDIA.longitud, puntos);
        assert.ok(estimado > 80 && estimado < 120, estimado);
        assert.strictEqual(interpolar(GANDIA.latitud, GANDIA.longitud, puntos), 80);   // encima de una
        // A 60 m al sur de la primera no queda ninguna dentro de 50 m
        assert.strictEqual(interpolar(GANDIA.latitud - 60 * M_LAT, GANDIA.longitud, puntos), null);
        assert.strictEqual(interpolar(0, 0, []), null);
    });

    it('el radio se configura con MAPA_RADIO_M entre 20 y 50 m', function () {
        assert.strictEqual(radioDesdeEntorno(undefined), 50);
        assert.strictEqual(radioDesdeEntorno('30'), 30);
        assert.strictEqual(radioDesdeEntorno('5'), 20);
        assert.strictEqual(radioDesdeEntorno('200'), 50);
        assert.strictEqual(radioDesdeEntorno('abc'), 50);
    });

    it('la rejilla solo tiene celdas a menos de 50 m de una medición y dentro de la zona', function () {
        const puntos = [alNorte(0, 100)];
        const zona = { latMin: 38.96, latMax: 38.98, lngMin: -0.19, lngMax: -0.17 };
        const celdas = celdasInterpoladas(puntos, zona);
        // Un círculo de 50 m con celdas de 10 m: unas 78 celdas
        assert.ok(celdas.length > 60 && celdas.length < 100, celdas.length);
        for (const c of celdas) {
            assert.ok(distanciaM(c.lat, c.lon, GANDIA.latitud, GANDIA.longitud) <= 50);
            assert.strictEqual(c.valor, 100);
        }
        // Con la zona lejos de la medición no hay ninguna celda
        assert.deepStrictEqual(celdasInterpoladas(puntos, { latMin: 39.4, latMax: 39.5, lngMin: -0.4, lngMax: -0.3 }), []);
    });

    it('las celdas no se mueven al cambiar la zona pedida', function () {
        const puntos = [alNorte(0, 100)];
        const a = celdasInterpoladas(puntos, { latMin: 38.96, latMax: 38.98, lngMin: -0.19, lngMax: -0.17 });
        const b = celdasInterpoladas(puntos, { latMin: 38.9, latMax: 39.0, lngMin: -0.25, lngMax: -0.1 });
        assert.deepStrictEqual(a.map((c) => [c.lat, c.lon]), b.map((c) => [c.lat, c.lon]));
    });

    it('pone el nombre del municipio más cercano (o nada si está lejos)', function () {
        assert.strictEqual(municipioCercano(38.97, -0.18), 'Gandia');
        assert.strictEqual(municipioCercano(39.47, -0.37), 'Valencia');
        assert.strictEqual(municipioCercano(0, 0), '');
    });
});

describe('Mapa con la base de datos (T009)', function () {
    let logica, laura, idOzono;

    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS, async () => {},
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');
    });

    beforeEach(async function () {
        await vaciarTablas(logica.conexion);
        laura = await logica.registrarUsuario('Laura', 'Martínez', 'laura@aeris.es', 'Aire2026!', true, true);
        const [ozono] = await logica.conexion.execute(
            "INSERT INTO Contaminantes (nombre, unidad) VALUES ('O3', 'µg/m³')");
        idOzono = ozono.insertId;
    });

    after(async function () {
        await logica.cerrar();
    });

    async function crearSensor() {
        const [sensor] = await logica.conexion.execute(
            'INSERT INTO Sensores (numeroSerie, sensibilidad, correoCompra, idUsuario) VALUES (?, ?, ?, ?)',
            [`AERI${String(Math.floor(Math.random() * 1e12)).padStart(12, '0')}`, -44.75, 'laura@aeris.es', laura.idUsuario]);
        return sensor.insertId;
    }

    async function medir(idSensor, metrosAlNorte, valor, haceMinutos, temperatura = null) {
        await logica.conexion.execute(
            `INSERT INTO Mediciones (idSensor, idUsuario, idContaminante, valorMedicion, temperatura, ubicacion, fechaHora)
             VALUES (?, ?, ?, ?, ?, ST_GeomFromText(?), ?)`,
            [idSensor, laura.idUsuario, idOzono, valor, temperatura,
                `POINT(${GANDIA.longitud} ${GANDIA.latitud + metrosAlNorte * M_LAT})`,
                new Date(AHORA.getTime() - haceMinutos * 60000)]);
    }

    it('da la última medición de cada sensor con valor, ubicación y fecha, sin datos del portador', async function () {
        const s1 = await crearSensor();
        const s2 = await crearSensor();
        await medir(s1, 0, 90, 30);
        await medir(s1, 0, 95, 5);         // la última de s1
        await medir(s2, 200, 140, 10);
        const mediciones = await logica.mapa.ultimasMediciones('O3', undefined, AHORA);

        assert.strictEqual(mediciones.length, 2);
        assert.deepStrictEqual(Object.keys(mediciones[0]).sort(),
            ['fecha', 'id', 'lat', 'lon', 'municipio', 'tipo', 'unidad', 'valor']);
        assert.strictEqual(mediciones[0].valor, 95);
        assert.strictEqual(mediciones[0].fecha, new Date(AHORA.getTime() - 5 * 60000).toISOString());
        assert.ok(Math.abs(mediciones[0].lat - GANDIA.latitud) < 1e-6);
        assert.strictEqual(mediciones[0].tipo, 'ciudadano');
        assert.strictEqual(mediciones[0].unidad, 'µg/m³');
        assert.strictEqual(mediciones[0].municipio, 'Gandia');
        const texto = JSON.stringify(mediciones);
        assert.ok(!/idUsuario|idSensor|correo|numeroSerie|AERI\d/.test(texto), texto);
    });

    it('solo cuenta las mediciones de las últimas horas pedidas (24 por defecto)', async function () {
        const s1 = await crearSensor();
        await medir(s1, 0, 90, 25 * 60);
        assert.deepStrictEqual(await logica.mapa.ultimasMediciones('O3', undefined, AHORA), []);
        assert.strictEqual((await logica.mapa.ultimasMediciones('O3', 48, AHORA)).length, 1);
    });

    it('con calculo "media" da la media de cada sensor en el periodo y cuántas mediciones son', async function () {
        const s1 = await crearSensor();
        const s2 = await crearSensor();
        await medir(s1, 0, 80, 3 * 24 * 60);     // hace 3 días
        await medir(s1, 0, 100, 25 * 60);        // hace 25 horas
        await medir(s1, 0, 120, 5);              // la última
        await medir(s2, 200, 60, 10 * 24 * 60);  // hace 10 días: fuera de 7 días
        const semana = await logica.mapa.ultimasMediciones('O3', 168, AHORA, 'media');
        assert.strictEqual(semana.length, 1);
        assert.strictEqual(semana[0].valor, 100);                 // (80 + 100 + 120) / 3
        assert.strictEqual(semana[0].mediciones, 3);
        assert.strictEqual(semana[0].fecha, new Date(AHORA.getTime() - 5 * 60000).toISOString());
        assert.strictEqual(semana[0].tipo, 'ciudadano');
        const mes = await logica.mapa.ultimasMediciones('O3', 720, AHORA, 'media');
        assert.strictEqual(mes.length, 2);
        const dia = await logica.mapa.ultimasMediciones('O3', 24, AHORA, 'media');
        assert.strictEqual(dia[0].valor, 120);                    // solo la de hace 5 min
        const ultima = await logica.mapa.ultimasMediciones('O3', 168, AHORA);
        assert.strictEqual(ultima[0].valor, 120);
        assert.ok(!('mediciones' in ultima[0]));
    });

    it('el mapa interpolado con calculo "media" usa la media de cada sensor', async function () {
        const s1 = await crearSensor();
        await medir(s1, 0, 50, 2 * 24 * 60);
        await medir(s1, 0, 150, 5);
        const zona = { latMin: '38.96', latMax: '38.98', lngMin: '-0.19', lngMax: '-0.17' };
        const conMedia = await logica.mapa.interpolado({ ...zona, horas: '168', calculo: 'media' }, AHORA);
        const cerca = conMedia.celdas.reduce((a, c) => (Math.abs(c.lat - GANDIA.latitud) + Math.abs(c.lon - GANDIA.longitud)
            < Math.abs(a.lat - GANDIA.latitud) + Math.abs(a.lon - GANDIA.longitud) ? c : a));
        assert.ok(Math.abs(cerca.valor - 100) < 0.01, JSON.stringify(cerca));
    });

    it('acepta hasta 720 horas (un mes) y un calculo desconocido da error', async function () {
        assert.deepStrictEqual(await logica.mapa.ultimasMediciones('O3', 720, AHORA), []);
        await assert.rejects(logica.mapa.ultimasMediciones('O3', 721, AHORA),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.includes('horas'));
        await assert.rejects(logica.mapa.ultimasMediciones('O3', 24, AHORA, 'suma'),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.includes('calculo'));
    });

    it('TEMP da la temperatura que manda el sensor con el ozono (T018), en °C', async function () {
        const s1 = await crearSensor();
        const s2 = await crearSensor();
        await medir(s1, 0, 90, 30, 13.0);
        await medir(s1, 0, 95, 5, 14.5);         // la última de s1
        await medir(s2, 200, 140, 10);           // sin temperatura (sensor sin Vtemp): no sale
        const ahora = await logica.mapa.ultimasMediciones('TEMP', undefined, AHORA);
        const ciudadanas = ahora.filter((m) => m.tipo === 'ciudadano');
        assert.deepStrictEqual(ciudadanas.map((m) => [m.valor, m.unidad, m.municipio]), [[14.5, '°C', 'Gandia']]);
        const media = await logica.mapa.ultimasMediciones('TEMP', 24, AHORA, 'media');
        const mediaCiudadana = media.filter((m) => m.tipo === 'ciudadano');
        assert.deepStrictEqual(mediaCiudadana.map((m) => [m.valor, m.mediciones]), [[13.75, 2]]);
        const ozono = await logica.mapa.ultimasMediciones('O3', undefined, AHORA);
        assert.strictEqual(ozono.length, 2);     // el ozono no cambia
    });

    it('un contaminante sin mediciones da una lista vacía; uno desconocido, error', async function () {
        assert.deepStrictEqual(await logica.mapa.ultimasMediciones('NO2', undefined, AHORA), []);
        await assert.rejects(logica.mapa.ultimasMediciones('XYZ', undefined, AHORA),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.includes('contaminante'));
        await assert.rejects(logica.mapa.ultimasMediciones('O3', 0, AHORA),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.includes('horas'));
    });

    it('el mapa interpolado suaviza, combina y solo pinta hasta 50 m', async function () {
        const s1 = await crearSensor();
        const s2 = await crearSensor();
        await medir(s1, 0, 100, 3);
        await medir(s1, 0, 500, 2);         // pico suelto
        await medir(s1, 0, 104, 1);
        await medir(s2, 5, 120, 1);         // a 5 m: se combina con s1
        const mapa = await logica.mapa.interpolado(
            { contaminante: 'O3', latMin: '38.96', latMax: '38.98', lngMin: '-0.19', lngMax: '-0.17' }, AHORA);

        assert.strictEqual(mapa.contaminante, 'O3');
        assert.strictEqual(mapa.radioM, 50);
        assert.strictEqual(mapa.tamanoCeldaM, 10);
        assert.ok(mapa.celdas.length > 0);
        // s1 suavizado = mediana(100, 500, 104) = 104; combinado con s2 (120) = 112
        for (const c of mapa.celdas) {
            assert.strictEqual(c.valor, 112);
            assert.ok(distanciaM(c.lat, c.lon, GANDIA.latitud + 2.5 * M_LAT, GANDIA.longitud) <= 50.01);
        }
    });

    it('rechaza una zona mal escrita o demasiado grande', async function () {
        await assert.rejects(logica.mapa.interpolado({ latMin: 'a', latMax: 39, lngMin: -0.2, lngMax: -0.1 }, AHORA),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.includes('latMin'));
        await assert.rejects(logica.mapa.interpolado({ latMin: 38, latMax: 39, lngMin: -0.2, lngMax: -0.1 }, AHORA),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.includes('latMax'));
        await assert.rejects(logica.mapa.interpolado({ latMin: 39, latMax: 38.9, lngMin: -0.2, lngMax: -0.1 }, AHORA),
            (e) => e.codigo === 'DATOS_NO_VALIDOS');
    });

    it('los lugares usan la misma interpolación: sin mediciones a menos de 50 m no tienen valor', async function () {
        const s1 = await crearSensor();
        await medir(s1, 0, 90, 10);
        const lugar = (metros) => ({
            nombre: 'Casa', tipo: 'casa', direccion: 'Gandia',
            latitud: GANDIA.latitud + metros * M_LAT, longitud: GANDIA.longitud
        });
        const cerca = await logica.lugares.crear(laura.idUsuario, lugar(30), AHORA);
        const lejos = await logica.lugares.crear(laura.idUsuario, { ...lugar(200), nombre: 'Trabajo', tipo: 'trabajo' }, AHORA);
        assert.strictEqual(cerca.ozonoActual, 90);
        assert.strictEqual(lejos.ozonoActual, null);
    });
});
