// ---------------------------------------------------------------------------
// Fichero:     test_clima_prevision.js
// Descripción: Tests del clima de la previsión de ozono (T020): cada hora lleva
//              su clima, se guarda 30 minutos y un fallo de Open-Meteo nunca
//              deja sin previsión. No usan la red, MySQL ni Python.
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const express = require('express');
const { ServicioClima } = require('../ClimaPrevision');
const { cargarRutasPrevision } = require('../RutasPrevision');

const PRIMERA = '2026-12-05T18:00:00';
const SEGUNDA = '2026-12-05T19:00:00';
const RESULTADO = {
    zona: 'Gandia',
    predicciones: [{ fecha_hora: PRIMERA, ozono_predicho: 40 }, { fecha_hora: SEGUNDA, ozono_predicho: 50 }]
};

// respuesta de Open-Meteo con solo la primera hora
function respuestaOpenMeteo() {
    return {
        ok: true,
        status: 200,
        json: async () => ({
            hourly: {
                time: [Date.parse(PRIMERA) / 1000],
                temperature_2m: [17.4],
                relative_humidity_2m: [70],
                wind_speed_10m: [11.2],
                weather_code: [3],
                cloud_cover: [20],
                shortwave_radiation: [650]
            }
        })
    };
}

const SIN_LOG = { warn() {} };

describe('Clima de la previsión de ozono (T020)', function () {

    it('añade a cada hora su clima, y null a la que no lo tiene', async function () {
        const clima = new ServicioClima({ pedir: async () => respuestaOpenMeteo() });
        const r = await clima.anadirClima(RESULTADO);

        assert.deepStrictEqual(r.predicciones[0].clima,
            { temperatura: 17.4, humedad: 70, viento: 11.2, codigo: 3, nubes: 20, sol: 650 });
        assert.strictEqual(r.predicciones[1].clima, null);
        assert.strictEqual(r.predicciones[0].ozono_predicho, 40);
        assert.strictEqual(r.clima_fuente, 'Open-Meteo');
        assert.strictEqual(RESULTADO.predicciones[0].clima, undefined, 'no modifica el original');
    });

    it('guarda la respuesta 30 minutos y las peticiones simultáneas comparten una', async function () {
        let llamadas = 0;
        let ahora = 0;
        const clima = new ServicioClima({
            ahora: () => ahora,
            pedir: async () => { llamadas++; return respuestaOpenMeteo(); }
        });
        await Promise.all([clima.anadirClima(RESULTADO), clima.anadirClima(RESULTADO)]);
        ahora = 29 * 60 * 1000;
        await clima.anadirClima(RESULTADO);
        assert.strictEqual(llamadas, 1);
        ahora = 31 * 60 * 1000;
        await clima.anadirClima(RESULTADO);
        assert.strictEqual(llamadas, 2);
    });

    it('si Open-Meteo falla, la previsión sale con clima null y no insiste enseguida', async function () {
        let llamadas = 0;
        const clima = new ServicioClima({
            log: SIN_LOG,
            pedir: async () => { llamadas++; throw new Error('sin red'); }
        });
        const r = await clima.anadirClima(RESULTADO);
        await clima.anadirClima(RESULTADO);

        assert.strictEqual(r.predicciones.length, 2);
        assert.strictEqual(r.predicciones[0].clima, null);
        assert.strictEqual(r.clima_fuente, undefined);
        assert.strictEqual(llamadas, 1);
    });

    it('un código de error o un cuerpo raro tampoco rompen nada', async function () {
        for (const mala of [{ ok: false, status: 500 }, { ok: true, status: 200, json: async () => ({}) }]) {
            const clima = new ServicioClima({ log: SIN_LOG, pedir: async () => mala });
            const r = await clima.anadirClima(RESULTADO);
            assert.strictEqual(r.predicciones[0].clima, null);
        }
    });

    it('GET /api/prevision/ozono devuelve el clima de cada hora', async function () {
        const app = express();
        cargarRutasPrevision(app, {
            servicio: { predecir: async () => RESULTADO },
            clima: new ServicioClima({ pedir: async () => respuestaOpenMeteo() })
        });
        const conexion = app.listen(0);
        try {
            const respuesta = await fetch(`http://localhost:${conexion.address().port}/api/prevision/ozono`);
            const cuerpo = await respuesta.json();
            assert.strictEqual(respuesta.status, 200);
            assert.strictEqual(cuerpo.predicciones[0].clima.temperatura, 17.4);
        } finally {
            conexion.close();
        }
    });
});
