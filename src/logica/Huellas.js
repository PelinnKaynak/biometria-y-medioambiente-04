// ---------------------------------------------------------------------------
// Fichero:     Huellas.js
// Descripción: Inicio de sesión con huella (T023 · H002). El servidor nunca
//              ve la huella: el móvil la comprueba con BiometricPrompt y,
//              si es correcta, abre una clave aleatoria guardada en el
//              Android Keystore (la «TextoHuella» del esquema del profesor).
//              Aquí solo se guarda el SHA-256 de esa clave, unido al
//              usuario que la activó con la sesión abierta:
//                - activar()     = altaUsuario(TextoHuella, idUsuario)
//                - entrar()      = comprobarContraseña(TextoHuella) -> sesión
//                - desactivar()  = quitar la huella de ese móvil
//              Como los tokens, una huella deja de valer si la contraseña
//              cambia, y caduca si no se usa en 30 días.
//              Usa la tabla Huellas. Diseño en doc/logica_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const crypto = require('crypto');
const Seguridad = require('./Seguridad');

const MAX_HUELLAS_POR_USUARIO = 5;            // móviles con la huella activada a la vez
const DIAS_CADUCIDAD = 30;                    // sin usarla, hay que volver a entrar con contraseña
const MS_POR_DIA = 24 * 60 * 60 * 1000;
const MAX_DISPOSITIVO = 100;
// La app manda 32 bytes aleatorios en base64url (43 caracteres). Se acepta
// de 43 a 128 por si un día se usa una clave más larga.
const FORMATO_CLAVE = /^[A-Za-z0-9_-]{43,128}$/;

// ---------------------------------------------------------------------------
// clave: Texto --> hashClave() --> Texto
// What it does: SHA-256 of the key in hex. The key is 256 random bits, so a
//               fast hash is enough (it cannot be guessed like a password)
//               and lets the server find the user by the hash.
// ---------------------------------------------------------------------------
function hashClave(clave) {
    return crypto.createHash('sha256').update(String(clave)).digest('hex');
}

// ---------------------------------------------------------------------------
// clave: Texto --> esClaveValida() --> V/F
// ---------------------------------------------------------------------------
function esClaveValida(clave) {
    return typeof clave === 'string' && FORMATO_CLAVE.test(clave);
}

class Huellas {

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
    // idUsuario: N, clave: Texto, dispositivo: Texto
    //     --> activar() --> ( idHuella, fechaAlta )
    // What it does: links the key of this phone to the user of the session.
    //               If the same key was already saved, it is replaced. At most
    //               5 phones per user: with a 6th, the one used longest ago is
    //               deleted. Throws DATOS_NO_VALIDOS.
    // -----------------------------------------------------------------------
    async activar(idUsuario, clave, dispositivo, ahora = new Date()) {
        const campos = [];
        if (!esClaveValida(clave)) campos.push('clave');
        const nombre = typeof dispositivo === 'string' ? dispositivo.trim() : '';
        if (nombre.length === 0 || nombre.length > MAX_DISPOSITIVO) campos.push('dispositivo');
        if (campos.length > 0) {
            throw this.error('DATOS_NO_VALIDOS', 'Datos de la huella no válidos', campos);
        }

        const [[usuario]] = await this.conexion.execute(
            'SELECT passwordHash FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
        const hash = hashClave(clave);
        await this.conexion.execute('DELETE FROM Huellas WHERE claveHash = ?', [hash]);
        const [resultado] = await this.conexion.execute(
            `INSERT INTO Huellas (idUsuario, claveHash, dispositivo, huellaContrasena, fechaAlta, ultimoUso)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [idUsuario, hash, nombre, Seguridad.huellaContrasenya(usuario.passwordHash), ahora, ahora]);

        // Si ya tenía 5, se borra la que lleva más tiempo sin usarse
        const [filas] = await this.conexion.execute(
            'SELECT idHuella FROM Huellas WHERE idUsuario = ? ORDER BY ultimoUso DESC, idHuella DESC', [idUsuario]);
        const sobran = filas.slice(MAX_HUELLAS_POR_USUARIO).map((f) => f.idHuella);
        for (const id of sobran) {
            await this.conexion.execute('DELETE FROM Huellas WHERE idHuella = ?', [id]);
        }
        return { idHuella: resultado.insertId, fechaAlta: ahora.toISOString() };
    }

    // -----------------------------------------------------------------------
    // clave: Texto --> entrar() --> SesionIniciada
    // What it does: finds who the key belongs to and opens a session for him,
    //               like iniciarSesion() with the password. Throws
    //               HUELLA_NO_VALIDA if the key is unknown, the account is not
    //               active, the password has changed since it was activated or
    //               it has not been used for 30 days (in the last two cases the
    //               key is deleted, so the app asks for the password).
    // -----------------------------------------------------------------------
    async entrar(clave, ahora = new Date()) {
        const noValida = () => this.error('HUELLA_NO_VALIDA',
            'La huella ya no sirve para entrar. Inicia sesión con tu contraseña.');
        if (!esClaveValida(clave)) {
            throw noValida();
        }
        const [filas] = await this.conexion.execute(
            `SELECT h.idHuella, h.idUsuario, h.huellaContrasena, h.ultimoUso, u.passwordHash, u.estado
               FROM Huellas h JOIN Usuarios u ON u.idUsuario = h.idUsuario
              WHERE h.claveHash = ?`, [hashClave(clave)]);
        if (filas.length !== 1 || filas[0].estado !== 'activo') {
            throw noValida();
        }
        const huella = filas[0];
        const caducada = ahora.getTime() - new Date(huella.ultimoUso).getTime() > DIAS_CADUCIDAD * MS_POR_DIA;
        const contrasenaCambiada = Seguridad.huellaContrasenya(huella.passwordHash) !== huella.huellaContrasena;
        if (caducada || contrasenaCambiada) {
            await this.conexion.execute('DELETE FROM Huellas WHERE idHuella = ?', [huella.idHuella]);
            throw noValida();
        }
        await this.conexion.execute('UPDATE Huellas SET ultimoUso = ? WHERE idHuella = ?', [ahora, huella.idHuella]);
        return this.logica.crearSesion(huella.idUsuario);
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, idHuella: N --> desactivar() -->
    // What it does: deletes the fingerprint of one phone (Perfil switch off).
    //               It goes by idHuella (the app keeps it when it activates
    //               the fingerprint), so turning it off does not need the
    //               finger. Only the user's own: one of another user is
    //               ignored. Nothing to delete is not an error.
    // -----------------------------------------------------------------------
    async desactivar(idUsuario, idHuella) {
        const id = Number(idHuella);
        if (!Number.isInteger(id) || id < 1) {
            throw this.error('DATOS_NO_VALIDOS', 'El identificador de la huella no es válido', ['idHuella']);
        }
        await this.conexion.execute('DELETE FROM Huellas WHERE idUsuario = ? AND idHuella = ?', [idUsuario, id]);
    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> listar() --> Lista<( idHuella, dispositivo, fechaAlta, ultimoUso )>
    // What it does: the phones with the fingerprint on, last used first.
    //               Never returns the key or its hash.
    // -----------------------------------------------------------------------
    async listar(idUsuario) {
        const [filas] = await this.conexion.execute(
            `SELECT idHuella, dispositivo, fechaAlta, ultimoUso FROM Huellas
              WHERE idUsuario = ? ORDER BY ultimoUso DESC, idHuella DESC`, [idUsuario]);
        return filas.map((f) => ({
            idHuella: f.idHuella,
            dispositivo: f.dispositivo,
            fechaAlta: new Date(f.fechaAlta).toISOString(),
            ultimoUso: new Date(f.ultimoUso).toISOString()
        }));
    }
}

module.exports = { Huellas, hashClave, esClaveValida, MAX_HUELLAS_POR_USUARIO, DIAS_CADUCIDAD };
