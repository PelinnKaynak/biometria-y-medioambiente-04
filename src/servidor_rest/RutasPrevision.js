// ---------------------------------------------------------------------------
// Fichero:     RutasPrevision.js
// Descripción: Ruta GET /api/prevision/ozono?zona=Gandia del servidor REST. La
//              previsión la calcula ServicioPrediccion (worker Python con
//              arranque perezoso, caché de 5 minutos y recuperación de caídas);
//              esta ruta solo valida la zona y traduce el resultado a HTTP.
//              Un fallo de la previsión nunca afecta a las demás rutas.
//              Diseño en doc/servidor_rest_design.md. Tarea T032.
// Autores:     Equipo 04 – SenseTech
// Fecha:       19/11/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const {
    ServicioPrediccion,
    ErrorPrevision,
    MOTIVO_NO_DISPONIBLE,
    MOTIVO_TIEMPO_AGOTADO,
    MOTIVO_DESACTIVADA
} = require('./ServicioPrediccion');

const crypto = require('crypto');
const express = require('express');
const { validarPrevision, estaAntigua } = require('./AlmacenPrevision');

const ZONA_DISPONIBLE = 'Gandia';
const MOTIVO_NO_CALCULADA = 'no_se_pudo_calcular';
const MOTIVO_ANTIGUA = 'antigua';
const MOTIVO_SIN_CONFIGURAR = 'recepcion_no_configurada';

// textoRecibido: cualquiera, token: Text --> tokenValido() --> B
// What it does: compara en tiempo constante «Bearer <token>» con el token del servidor.
function tokenValido(cabecera, token) {
    const esperado = crypto.createHash('sha256').update(`Bearer ${token}`).digest();
    const recibido = crypto.createHash('sha256').update(String(cabecera || '')).digest();
    return crypto.timingSafeEqual(esperado, recibido);
}

// ---------------------------------------------------------------------------
// servidor: Express, opciones: { activa: B, servicio: ServicioPrediccion,
//           servicioOpciones: Object, clima: ServicioClima | null,
//           almacen: AlmacenPrevision | null, python: B, token: Text }
//     --> cargarRutasPrevision() --> ServicioPrediccion
// What it does: añade GET /api/prevision/ozono. Con activa = false la ruta
//               responde 503 «desactivada» y Python no se lanza nunca. El
//               worker no se lanza aquí, sino en la primera petición.
//               Con «clima», cada hora lleva además su clima previsto (T020).
//               Con «almacen» (T011), si no se puede calcular (o python = false,
//               como en la UPV) se devuelve la última previsión calculada con
//               «desactualizada» y «calculada_en»; y POST recibe la que envía
//               el script generar_prevision.py (con «token»).
//               Devuelve el servicio (los tests y el cierre pueden usarlo).
// ---------------------------------------------------------------------------
function cargarRutasPrevision(servidor, opciones = {}) {
    const activa = opciones.activa !== false;
    const servicio = opciones.servicio || new ServicioPrediccion(opciones.servicioOpciones);

    const clima = opciones.clima || null;
    // T011: última previsión calculada (por si no se puede calcular) y recepción del script
    const almacen = opciones.almacen || null;
    const usarPython = opciones.python !== false;
    const token = opciones.token || '';
    const ahora = opciones.ahora || Date.now;
    let ultimoCalculo = null;       // { origen, registro }: lo último que devolvió Python

    // Calcula con Python y guarda el resultado (solo cuando es un cálculo nuevo, no de la caché)
    async function calcular() {
        const origen = await servicio.predecir();
        if (!almacen) {
            return origen;
        }
        if (!ultimoCalculo || ultimoCalculo.origen !== origen) {
            ultimoCalculo = { origen, registro: almacen.guardar(origen) };
        }
        return ultimoCalculo.registro;
    }

    // Cuerpo de respuesta, con la última previsión guardada indicando que lo es
    function desdeAlmacen(registro, noSePudoCalcular) {
        const antigua = estaAntigua(registro.calculada_en, ahora());
        if (!noSePudoCalcular && !antigua) {
            return { ...registro, desactualizada: false };
        }
        return {
            ...registro,
            desactualizada: true,
            motivo_desactualizada: noSePudoCalcular ? MOTIVO_NO_CALCULADA : MOTIVO_ANTIGUA
        };
    }

    servidor.get('/api/prevision/ozono', async (peticion, respuesta) => {
        try {
            const zona = String(peticion.query.zona || ZONA_DISPONIBLE).trim();

            if (zona.toLowerCase() !== ZONA_DISPONIBLE.toLowerCase()) {
                return respuesta.status(400).json({
                    error: 'El modelo disponible solo permite predicciones para Gandia.',
                    zona_solicitada: zona,
                    zona_disponible: ZONA_DISPONIBLE
                });
            }

            if (!activa) {
                return respuesta.status(503).json({
                    error: 'La previsión no está activada en el servidor.',
                    motivo: MOTIVO_DESACTIVADA
                });
            }

            const inicio = Date.now();
            let resultado = null;
            let fallo = null;
            if (usarPython) {
                try {
                    resultado = await calcular();
                    if (almacen) {
                        resultado = { ...resultado, desactualizada: false };
                    }
                } catch (error) {
                    fallo = error;
                }
            }
            if (!resultado) {
                // Sin Python o con Python caído: la última previsión calculada, indicándolo
                const guardada = almacen ? almacen.leer() : null;
                if (!guardada) {
                    throw fallo || new ErrorPrevision(MOTIVO_NO_DISPONIBLE, 'Servicio de predicción no disponible.');
                }
                resultado = desdeAlmacen(guardada, fallo !== null);
            }
            if (clima) {
                resultado = await clima.anadirClima(resultado);
            }
            return respuesta.json({
                ...resultado,
                tiempo_respuesta_ms: Date.now() - inicio
            });
        } catch (error) {
            return responderError(respuesta, error);
        }
    });

    // El script generar_prevision.py (T011) envía aquí la previsión cada hora cuando el
    // servidor no puede ejecutar Python. Solo con el token PREVISION_TOKEN del servidor.
    servidor.post('/api/prevision/ozono', express.json({ limit: '1mb' }), (peticion, respuesta) => {
        if (!almacen || !token) {
            return respuesta.status(503).json({
                error: 'La recepción de previsiones no está configurada en el servidor.',
                motivo: MOTIVO_SIN_CONFIGURAR
            });
        }
        if (!tokenValido(peticion.get('Authorization'), token)) {
            return respuesta.status(401).json({ error: 'Token no válido.' });
        }
        const problemas = validarPrevision(peticion.body);
        if (problemas.length > 0) {
            return respuesta.status(400).json({ error: 'La previsión enviada no es válida.', campos: problemas });
        }
        const { calculada_en: calculadaEn, desactualizada, motivo_desactualizada: motivo, ...datos } = peticion.body;
        const registro = almacen.guardar(datos, calculadaEn);
        ultimoCalculo = null;
        return respuesta.json({ guardada: true, calculada_en: registro.calculada_en });
    });

    return servicio;
}

// ---------------------------------------------------------------------------
// respuesta: Response, error: Error --> responderError() -->
// What it does: 504 si se agotó el tiempo; 503 en cualquier otro fallo. El
//               cliente solo recibe un texto genérico y el «motivo»; el
//               detalle (trazas de Python, rutas…) se queda en el log.
// ---------------------------------------------------------------------------
function responderError(respuesta, error) {
    if (!(error instanceof ErrorPrevision)) {
        console.error('[previsión] error inesperado:', error);
    }
    const agotado = error instanceof ErrorPrevision && error.motivo === MOTIVO_TIEMPO_AGOTADO;
    if (respuesta.headersSent) {
        return undefined;
    }
    return respuesta.status(agotado ? 504 : 503).json(agotado
        ? { error: 'Tiempo de espera agotado.', motivo: MOTIVO_TIEMPO_AGOTADO }
        : { error: 'Servicio de predicción no disponible.', motivo: MOTIVO_NO_DISPONIBLE });
}

module.exports = { cargarRutasPrevision };
