// ---------------------------------------------------------------------------
// Fichero:     Premium.js
// Descripción: AERIS Premium con pago simulado (T002 del Sprint 4). Guarda
//              cada plan contratado en la tabla Suscripciones y mantiene
//              Usuarios.premiumHasta, que es lo que miran el resto de
//              funciones (avisos en los lugares, previsión de 48 horas…).
//              No se cobra nada: «activar» hace como si el pago hubiera ido
//              bien. Planes: mensual (2,99 €) y anual (24,99 €), como en
//              Figma y en la web. Si ya era Premium, el plan nuevo empieza
//              cuando acaba el que tiene. Diseño en doc/logica_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

// Planes que se pueden contratar. «recompensa» no se contrata: lo pone el
// canje de puntos (T005) con regalarMeses().
const PLANES = {
    mensual: { meses: 1, precio: 2.99 },
    anual: { meses: 12, precio: 24.99 }
};
const PLAN_RECOMPENSA = 'recompensa';
const MAX_MESES_REGALO = 12;

// ---------------------------------------------------------------------------
// fecha: Fecha, meses: N --> sumarMeses() --> Fecha
// What it does: the same day some months later (in UTC). If that month is
//               shorter (31 January + 1 month), the last day of the month.
// ---------------------------------------------------------------------------
function sumarMeses(fecha, meses) {
    const resultado = new Date(fecha.getTime());
    const dia = resultado.getUTCDate();
    resultado.setUTCDate(1);
    resultado.setUTCMonth(resultado.getUTCMonth() + meses);
    const ultimoDia = new Date(Date.UTC(resultado.getUTCFullYear(), resultado.getUTCMonth() + 1, 0)).getUTCDate();
    resultado.setUTCDate(Math.min(dia, ultimoDia));
    return resultado;
}

// ---------------------------------------------------------------------------
// premiumHasta: Fecha | Texto | null, ahora: Fecha --> estaActivo() --> V/F
// What it does: true if the Premium end date is still in the future.
// ---------------------------------------------------------------------------
function estaActivo(premiumHasta, ahora = new Date()) {
    if (!premiumHasta) return false;
    const hasta = premiumHasta instanceof Date ? premiumHasta : new Date(premiumHasta);
    return !Number.isNaN(hasta.getTime()) && hasta > ahora;
}

// ---------------------------------------------------------------------------
// plan: Texto --> esPlanValido() --> V/F
// ---------------------------------------------------------------------------
function esPlanValido(plan) {
    return typeof plan === 'string' && Object.prototype.hasOwnProperty.call(PLANES, plan);
}

class Premium {

    // -----------------------------------------------------------------------
    // logica: Logica --> constructor()
    // -----------------------------------------------------------------------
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
    // --> planes() --> Lista<{ plan, meses, precio }>
    // What it does: the plans that can be bought, for the Premium screen.
    // -----------------------------------------------------------------------
    planes() {
        return Object.entries(PLANES).map(([plan, datos]) => ({ plan, ...datos }));
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, ahora: Fecha --> estado() --> { premium, plan, desde, hasta }
    // What it does: whether the user is Premium now, with the plan in force
    //               and its dates. Without Premium: { premium: false, plan:
    //               'gratuito', desde: null, hasta: null }. Throws
    //               USUARIO_NO_EXISTE.
    // -----------------------------------------------------------------------
    async estado(idUsuario, ahora = new Date()) {
        const [[usuario]] = await this.conexion.execute(
            'SELECT premiumHasta FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
        if (!usuario) {
            throw this.error('USUARIO_NO_EXISTE', 'El usuario no existe');
        }
        if (!estaActivo(usuario.premiumHasta, ahora)) {
            return { premium: false, plan: 'gratuito', desde: null, hasta: null };
        }
        // El plan que se está usando ahora (o el último, si premiumHasta se puso a mano)
        const [suscripciones] = await this.conexion.execute(
            `SELECT plan, inicio FROM Suscripciones
              WHERE idUsuario = ? AND estado = 'activa' AND inicio <= ? AND fin > ?
              ORDER BY inicio DESC LIMIT 1`,
            [idUsuario, ahora, ahora]);
        const actual = suscripciones[0];
        return {
            premium: true,
            plan: actual ? actual.plan : 'premium',
            desde: actual ? actual.inicio : null,
            hasta: usuario.premiumHasta
        };
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, ahora: Fecha --> esPremium() --> V/F
    // -----------------------------------------------------------------------
    async esPremium(idUsuario, ahora = new Date()) {
        const [[usuario]] = await this.conexion.execute(
            'SELECT premiumHasta FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
        return Boolean(usuario) && estaActivo(usuario.premiumHasta, ahora);
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, plan: Texto, ahora: Fecha --> activar() --> { premium, plan, desde, hasta }
    // What it does: «Hazte Premium» with the simulated payment: saves the
    //               plan (mensual or anual) in Suscripciones and moves
    //               Usuarios.premiumHasta. If the user is already Premium,
    //               the new plan starts when the current one ends. Throws
    //               DATOS_NO_VALIDOS (campo «plan») and USUARIO_NO_EXISTE.
    // -----------------------------------------------------------------------
    async activar(idUsuario, plan, ahora = new Date()) {
        if (!esPlanValido(plan)) {
            throw this.error('DATOS_NO_VALIDOS', 'El plan tiene que ser «mensual» o «anual»', ['plan']);
        }
        const { meses, precio } = PLANES[plan];
        await this.anadirTiempo(idUsuario, plan, meses, precio, ahora);
        return this.estado(idUsuario, ahora);
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, meses: N, ahora: Fecha --> regalarMeses() --> { premium, plan, desde, hasta }
    // What it does: free months of Premium (for example, a reward bought
    //               with points, T005). Same rules as activar(), price 0.
    //               Throws DATOS_NO_VALIDOS (campo «meses») and USUARIO_NO_EXISTE.
    // -----------------------------------------------------------------------
    async regalarMeses(idUsuario, meses, ahora = new Date()) {
        if (!Number.isInteger(meses) || meses < 1 || meses > MAX_MESES_REGALO) {
            throw this.error('DATOS_NO_VALIDOS', `Los meses tienen que ser de 1 a ${MAX_MESES_REGALO}`, ['meses']);
        }
        await this.anadirTiempo(idUsuario, PLAN_RECOMPENSA, meses, 0, ahora);
        return this.estado(idUsuario, ahora);
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, plan: Texto, meses: N, precio: R, ahora: Fecha --> anadirTiempo()   (privado)
    // What it does: in one transaction, reads premiumHasta (locking the row so
    //               two payments at once do not overlap), saves the new
    //               subscription and moves premiumHasta to its end.
    // -----------------------------------------------------------------------
    async anadirTiempo(idUsuario, plan, meses, precio, ahora) {
        const conexion = await this.conexion.getConnection();
        try {
            await conexion.beginTransaction();
            const [[usuario]] = await conexion.execute(
                'SELECT premiumHasta FROM Usuarios WHERE idUsuario = ? FOR UPDATE', [idUsuario]);
            if (!usuario) {
                throw this.error('USUARIO_NO_EXISTE', 'El usuario no existe');
            }
            const inicio = estaActivo(usuario.premiumHasta, ahora) ? new Date(usuario.premiumHasta) : ahora;
            const fin = sumarMeses(inicio, meses);
            await conexion.execute(
                `INSERT INTO Suscripciones (idUsuario, plan, inicio, fin, precio, estado, fechaAlta)
                 VALUES (?, ?, ?, ?, ?, 'activa', ?)`,
                [idUsuario, plan, inicio, fin, precio, ahora]);
            await conexion.execute('UPDATE Usuarios SET premiumHasta = ? WHERE idUsuario = ?', [fin, idUsuario]);
            await conexion.commit();
        } catch (error) {
            await conexion.rollback();
            throw error;
        } finally {
            conexion.release();
        }
    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> historial() --> Lista<{ idSuscripcion, plan, inicio, fin, precio, estado }>
    // What it does: every plan the user has had, the newest first.
    // -----------------------------------------------------------------------
    async historial(idUsuario) {
        const [filas] = await this.conexion.execute(
            `SELECT idSuscripcion, plan, inicio, fin, precio, estado
               FROM Suscripciones WHERE idUsuario = ? ORDER BY inicio DESC, idSuscripcion DESC`,
            [idUsuario]);
        return filas.map((f) => ({ ...f, precio: Number(f.precio) }));
    }
}

module.exports = { Premium, PLANES, PLAN_RECOMPENSA, sumarMeses, estaActivo, esPlanValido };
