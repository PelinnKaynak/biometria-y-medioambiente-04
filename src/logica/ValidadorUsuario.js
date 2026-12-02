// ---------------------------------------------------------------------------
// Fichero:     ValidadorUsuario.js
// Descripción: Comprueba los datos de registro y las contraseñas con las
//              mismas reglas que la app (ValidadorRegistro.java). El servidor
//              no se fía de lo que llega: vuelve a comprobarlo todo.
//              Es el único sitio del servidor con las normas de la
//              contraseña (registro, cambio, restablecer y alta desde el
//              panel). Diseño en doc/logica_design.md. Tareas T016 (Sprint 2)
//              y T001 (Sprint 3).
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const LONGITUD_MINIMA_CONTRASENA = 8;
const LONGITUD_MAXIMA = { nombre: 50, apellidos: 100, correo: 255 };
// Mismos patrones que ValidadorRegistro.java (app)
const PATRON_CORREO = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
// Letras (con tilde, ñ…) separadas por un espacio, guion o apóstrofo, como en la app
const PATRON_NOMBRE = /^\p{L}+([ '’-]\p{L}+)*$/u;
// Normas de la contraseña (T001): mayúscula, minúscula, número y símbolo
const PATRON_MAYUSCULA = /\p{Lu}/u;
const PATRON_MINUSCULA = /\p{Ll}/u;
const PATRON_NUMERO = /[0-9]/;
const PATRON_SIMBOLO = /[^\p{L}0-9\s]/u;
// Partes del nombre o del correo con menos letras no se comprueban (p. ej. «Li»)
const LONGITUD_MINIMA_PARTE = 3;
// El mismo texto en el servidor, la web y la app (T002)
const MENSAJE_CONTRASENA = 'La contraseña debe tener al menos 8 caracteres, con una mayúscula, '
    + 'una minúscula, un número y un símbolo, y no puede contener tu nombre ni tu correo.';

// ---------------------------------------------------------------------------
// nombre: Texto, apellidos: Texto, correo: Texto, contrasena: Texto
//     --> validarRegistro() --> Lista<Texto>
// What it does: returns the names of the wrong fields (empty list if all ok).
// ---------------------------------------------------------------------------
function validarRegistro(nombre, apellidos, correo, contrasena) {
    const erroneos = [];
    if (!esNombreValido(nombre, LONGITUD_MAXIMA.nombre)) {
        erroneos.push('nombre');
    }
    if (!esNombreValido(apellidos, LONGITUD_MAXIMA.apellidos)) {
        erroneos.push('apellidos');
    }
    if (!esCorreoValido(correo)) {
        erroneos.push('correo');
    }
    if (!esContrasenaSegura(contrasena, { nombre, apellidos, correo })) {
        erroneos.push('contrasena');
    }
    return erroneos;
}

// ---------------------------------------------------------------------------
// texto: Texto --> estaVacio() --> V/F
// What it does: true if it is not text or has only spaces.
// ---------------------------------------------------------------------------
function estaVacio(texto) {
    return typeof texto !== 'string' || texto.trim().length === 0;
}

// ---------------------------------------------------------------------------
// texto: Texto, longitudMaxima: N --> esNombreValido() --> V/F
// What it does: true if it only has letters (accents included) separated by
//               one space, hyphen or apostrophe, and is not too long.
//               Numbers and symbols such as _ @ . are not allowed.
// ---------------------------------------------------------------------------
function esNombreValido(texto, longitudMaxima) {
    if (estaVacio(texto)) {
        return false;
    }
    const limpio = texto.trim();
    return limpio.length <= longitudMaxima && PATRON_NOMBRE.test(limpio);
}

// ---------------------------------------------------------------------------
// correo: Texto --> esCorreoValido() --> V/F
// What it does: true if it looks like name@domain.ext and is not too long.
// ---------------------------------------------------------------------------
function esCorreoValido(correo) {
    return !estaVacio(correo)
        && correo.trim().length <= LONGITUD_MAXIMA.correo
        && PATRON_CORREO.test(correo.trim());
}

// ---------------------------------------------------------------------------
// contrasena: Texto, datos: { nombre?, apellidos?, correo? }
//     --> problemasContrasena() --> Lista<Texto>
// What it does: the rules the password breaks (empty list if it is good):
//               'longitud' (less than 8 characters), 'mayuscula', 'minuscula',
//               'numero', 'simbolo' (none of them) and 'datosPersonales' (it
//               contains the name, a surname or the part of the email before
//               the @, without caring about upper case or accents).
// ---------------------------------------------------------------------------
function problemasContrasena(contrasena, datos = {}) {
    if (typeof contrasena !== 'string') {
        return ['longitud', 'mayuscula', 'minuscula', 'numero', 'simbolo'];
    }
    const problemas = [];
    if (contrasena.length < LONGITUD_MINIMA_CONTRASENA) problemas.push('longitud');
    if (!PATRON_MAYUSCULA.test(contrasena)) problemas.push('mayuscula');
    if (!PATRON_MINUSCULA.test(contrasena)) problemas.push('minuscula');
    if (!PATRON_NUMERO.test(contrasena)) problemas.push('numero');
    if (!PATRON_SIMBOLO.test(contrasena)) problemas.push('simbolo');
    if (contieneDatosPersonales(contrasena, datos || {})) problemas.push('datosPersonales');
    return problemas;
}

// ---------------------------------------------------------------------------
// contrasena: Texto, datos: { nombre?, apellidos?, correo? } --> esContrasenaSegura() --> V/F
// What it does: true if the password follows all the rules (problemasContrasena).
// ---------------------------------------------------------------------------
function esContrasenaSegura(contrasena, datos = {}) {
    return problemasContrasena(contrasena, datos).length === 0;
}

// ---------------------------------------------------------------------------
// contrasena: Texto, datos: { nombre?, apellidos?, correo? } --> contieneDatosPersonales() --> V/F
// What it does: true if the password contains a word of the name or of the
//               surnames, or the part of the email before the @ (only parts
//               of 3 letters or more).
// ---------------------------------------------------------------------------
function contieneDatosPersonales(contrasena, { nombre, apellidos, correo }) {
    const texto = sinTildes(contrasena);
    const partes = [];
    for (const valor of [nombre, apellidos]) {
        if (typeof valor === 'string') partes.push(...valor.split(/[\s'’-]+/));
    }
    if (typeof correo === 'string' && correo.includes('@')) {
        partes.push(correo.trim().split('@')[0]);
    }
    return partes
        .map(sinTildes)
        .some((parte) => parte.length >= LONGITUD_MINIMA_PARTE && texto.includes(parte));
}

function sinTildes(texto) {
    return String(texto).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// ---------------------------------------------------------------------------
// correo: Texto --> normalizarCorreo() --> Texto
// What it does: removes spaces and puts the email in lower case (as the app).
// ---------------------------------------------------------------------------
function normalizarCorreo(correo) {
    return String(correo).trim().toLowerCase();
}

module.exports = {
    LONGITUD_MINIMA_CONTRASENA, MENSAJE_CONTRASENA,
    validarRegistro, estaVacio, esNombreValido, esCorreoValido, esContrasenaSegura,
    problemasContrasena, normalizarCorreo
};
