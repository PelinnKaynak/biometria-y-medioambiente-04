// ---------------------------------------------------------------------------
// Fichero:     Contaminantes.js
// Descripción: Información de los seis contaminantes del aire (T010 · H021) y
//              umbral de alerta de cada usuario (H015). La información sale
//              de la tabla InformacionContaminantes; el umbral se guarda en
//              Usuarios.umbralAlerta, que es el que ya usan las alertas
//              (Alertas.js y MiCuenta.js). El umbral es de ozono, el único
//              contaminante que mide AERIS, y puede ser:
//                - "recomendado": el valor guía de la OMS (100 µg/m³),
//                - "maximo": el máximo permitido (180 µg/m³, umbral de información),
//                - "personalizado": un número mayor que 0 y no superior al máximo.
//              Diseño en doc/logica_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       06/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const MODOS = ['recomendado', 'maximo', 'personalizado'];
const CODIGO_OZONO = 'O3';

// ---------------------------------------------------------------------------
// Contaminantes: clase de lógica de negocio colgada de Logica (logica.contaminantes)
// ---------------------------------------------------------------------------
class Contaminantes {

    constructor(logica) {
        this.logica = logica;
    }

    get conexion() {
        return this.logica.conexion;
    }

    error(codigo, mensaje, campos = []) {
        const { ErrorLogica } = require('./Logica');
        return new ErrorLogica(codigo, mensaje, campos);
    }

    // -----------------------------------------------------------------------
    // --> listar() --> [ Contaminante ]
    // Contaminante = { codigo, nombre, formula, descripcion, fuentes, efectosSalud,
    //                  efectosMedioambiente, valorRecomendado, periodoRecomendado,
    //                  maximoLegal, periodoMaximo, unidad, loMideAeris }
    // What it does: the six pollutants with their effects and their recommended
    //               and maximum values, the ozone first (the order of the screen).
    // -----------------------------------------------------------------------
    async listar() {
        const [filas] = await this.conexion.execute(
            `SELECT codigo, nombre, formula, descripcion, fuentes, efectosSalud, efectosMedioambiente,
                    valorRecomendado, periodoRecomendado, maximoLegal, periodoMaximo, unidad, loMideAeris
               FROM InformacionContaminantes ORDER BY orden`);
        return filas.map((f) => ({
            codigo: f.codigo, nombre: f.nombre, formula: f.formula, descripcion: f.descripcion,
            fuentes: f.fuentes, efectosSalud: f.efectosSalud, efectosMedioambiente: f.efectosMedioambiente,
            valorRecomendado: Number(f.valorRecomendado), periodoRecomendado: f.periodoRecomendado,
            maximoLegal: Number(f.maximoLegal), periodoMaximo: f.periodoMaximo,
            unidad: f.unidad, loMideAeris: Boolean(f.loMideAeris)
        }));
    }

    // -----------------------------------------------------------------------
    // --> limitesOzono() --> { recomendado: N, maximo: N, unidad: Texto }
    // What it does: the two fixed values of the alert threshold. Throws
    //               DATOS_NO_VALIDOS if the BD has no ozone information.
    // -----------------------------------------------------------------------
    async limitesOzono() {
        const [[ozono]] = await this.conexion.execute(
            'SELECT valorRecomendado, maximoLegal, unidad FROM InformacionContaminantes WHERE codigo = ?',
            [CODIGO_OZONO]);
        if (!ozono) {
            throw new Error('Falta el ozono en InformacionContaminantes (importa usuarios.sql o actualizar_T010b.sql)');
        }
        return { recomendado: Number(ozono.valorRecomendado), maximo: Number(ozono.maximoLegal), unidad: ozono.unidad };
    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> obtenerUmbral() --> UmbralAlerta
    // UmbralAlerta = { modo: "recomendado" | "maximo" | "personalizado", valor: N,
    //                  recomendado: N, maximo: N, unidad: Texto }
    // What it does: the alert threshold the user has now. If he never chose
    //               one, the alerts use the maximum, so that is what it says.
    // -----------------------------------------------------------------------
    async obtenerUmbral(idUsuario) {
        const limites = await this.limitesOzono();
        const [[usuario]] = await this.conexion.execute(
            'SELECT umbralAlerta FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
        const guardado = usuario && usuario.umbralAlerta !== null ? Number(usuario.umbralAlerta) : null;
        const valor = guardado === null ? limites.maximo : guardado;
        const modo = valor === limites.recomendado ? 'recomendado'
            : valor === limites.maximo ? 'maximo' : 'personalizado';
        return { modo, valor, ...limites };
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, modo: Texto, valor: N | undefined --> guardarUmbral() --> UmbralAlerta
    // What it does: saves the threshold in Usuarios.umbralAlerta. With
    //               "personalizado", valor must be a number greater than 0 and
    //               not greater than the maximum. Throws DATOS_NO_VALIDOS
    //               (campos ["modo"] or ["valor"]) and saves nothing if not.
    // -----------------------------------------------------------------------
    async guardarUmbral(idUsuario, modo, valor) {
        if (!MODOS.includes(modo)) {
            throw this.error('DATOS_NO_VALIDOS',
                'El modo del umbral debe ser «recomendado», «maximo» o «personalizado»', ['modo']);
        }
        const limites = await this.limitesOzono();
        let nuevo;
        if (modo === 'recomendado') {
            nuevo = limites.recomendado;
        } else if (modo === 'maximo') {
            nuevo = limites.maximo;
        } else {
            if (typeof valor !== 'number' || !Number.isFinite(valor) || valor <= 0) {
                throw this.error('DATOS_NO_VALIDOS',
                    `El umbral personalizado debe ser un número mayor que 0 (en ${limites.unidad})`, ['valor']);
            }
            if (valor > limites.maximo) {
                throw this.error('DATOS_NO_VALIDOS',
                    `El umbral personalizado no puede superar el máximo permitido (${limites.maximo} ${limites.unidad})`,
                    ['valor']);
            }
            nuevo = valor;
        }
        await this.conexion.execute('UPDATE Usuarios SET umbralAlerta = ? WHERE idUsuario = ?', [nuevo, idUsuario]);
        return this.obtenerUmbral(idUsuario);
    }
}

module.exports = { Contaminantes, MODOS };
