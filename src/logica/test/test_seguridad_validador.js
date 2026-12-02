// ---------------------------------------------------------------------------
// Fichero:     test_seguridad_validador.js
// Descripción: Tests de Seguridad.js y ValidadorUsuario.js (no usan la BD).
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const Seguridad = require('../Seguridad');
const Validador = require('../ValidadorUsuario');

describe('Seguridad', function () {

    it('el hash no contiene la contraseña y se puede comprobar', async function () {
        const hash = await Seguridad.calcularHash('Aire2026!');
        assert.ok(hash.startsWith('scrypt$'));
        assert.ok(!hash.includes('Aire2026!'));
        assert.strictEqual(await Seguridad.comprobarContrasenya('Aire2026!', hash), true);
        assert.strictEqual(await Seguridad.comprobarContrasenya('aire2027', hash), false);
    });

    it('la misma contraseña da hashes distintos (sal aleatoria)', async function () {
        assert.notStrictEqual(await Seguridad.calcularHash('Aire2026!'), await Seguridad.calcularHash('Aire2026!'));
    });

    it('un hash con formato incorrecto no se acepta', async function () {
        assert.strictEqual(await Seguridad.comprobarContrasenya('Aire2026!', 'Aire2026!'), false);
    });

    it('firmarToken() y leerToken(): solo vale con la misma clave y sin modificar', function () {
        const exp = Math.floor(Date.now() / 1000) + 60;
        const token = Seguridad.firmarToken({ u: 7, t: 'sesion', exp }, 'clave');
        assert.deepStrictEqual(Seguridad.leerToken(token, 'clave'), { u: 7, t: 'sesion', exp });
        assert.strictEqual(Seguridad.leerToken(token, 'otra clave'), null);

        const [datos, firma] = token.split('.');
        const datosCambiados = Buffer.from(JSON.stringify({ u: 1, t: 'sesion', exp })).toString('base64url');
        assert.strictEqual(Seguridad.leerToken(`${datosCambiados}.${firma}`, 'clave'), null);
        assert.strictEqual(Seguridad.leerToken('no-es-un-token', 'clave'), null);
        assert.strictEqual(Seguridad.leerToken(undefined, 'clave'), null);
    });

    it('leerToken() rechaza un token caducado', function () {
        const token = Seguridad.firmarToken({ u: 7, exp: Math.floor(Date.now() / 1000) - 1 }, 'clave');
        assert.strictEqual(Seguridad.leerToken(token, 'clave'), null);
    });

    it('huellaContrasenya() cambia si cambia el hash', function () {
        assert.match(Seguridad.huellaContrasenya('scrypt$a$b'), /^[0-9a-f]{16}$/);
        assert.notStrictEqual(Seguridad.huellaContrasenya('scrypt$a$b'), Seguridad.huellaContrasenya('scrypt$a$c'));
    });
});

describe('ValidadorUsuario', function () {

    it('datos correctos: no hay campos erróneos', function () {
        assert.deepStrictEqual(Validador.validarRegistro('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!'), []);
    });

    it('campos vacíos o que faltan', function () {
        assert.deepStrictEqual(Validador.validarRegistro('  ', undefined, '', null),
            ['nombre', 'apellidos', 'correo', 'contrasena']);
    });

    it('nombre y apellidos: solo letras, espacios, guiones y apóstrofos', function () {
        assert.strictEqual(Validador.esNombreValido('María José', 50), true);
        assert.strictEqual(Validador.esNombreValido('Núñez García-López', 100), true);
        assert.strictEqual(Validador.esNombreValido("O'Connor", 100), true);
        for (const malo of ['Pelin2', 'Pe_lin', 'Pelin@', 'Pelin.', '-Pelin', 'Ana  María', 'a'.repeat(51)]) {
            assert.strictEqual(Validador.esNombreValido(malo, 50), false, malo);
        }
        assert.deepStrictEqual(Validador.validarRegistro('Pelin3', 'Kay_nak', 'pelin@aeris.es', 'Aire2026!'),
            ['nombre', 'apellidos']);
    });

    it('correo con formato incorrecto', function () {
        assert.strictEqual(Validador.esCorreoValido('pelin@'), false);
        assert.strictEqual(Validador.esCorreoValido('pelin@aeris'), false);
        assert.strictEqual(Validador.esCorreoValido(' Pelin@AERIS.es '), true);
    });

    it('contraseña débil: corta o sin mayúscula, minúscula, número o símbolo (T001)', function () {
        assert.deepStrictEqual(Validador.problemasContrasena('Ai2!'), ['longitud']);
        assert.deepStrictEqual(Validador.problemasContrasena('aire2026!'), ['mayuscula']);
        assert.deepStrictEqual(Validador.problemasContrasena('AIRE2026!'), ['minuscula']);
        assert.deepStrictEqual(Validador.problemasContrasena('AireLimpio!'), ['numero']);
        assert.deepStrictEqual(Validador.problemasContrasena('Aire2026'), ['simbolo']);
        assert.strictEqual(Validador.esContrasenaSegura('12345678'), false);
        assert.strictEqual(Validador.esContrasenaSegura(undefined), false);
        assert.strictEqual(Validador.esContrasenaSegura('Aire2026!'), true);
        assert.strictEqual(Validador.esContrasenaSegura('Ñandú 2026€'), true);   // tildes, espacio y €
    });

    it('la contraseña no puede contener el nombre, los apellidos ni el correo (T001)', function () {
        const datos = { nombre: 'María José', apellidos: 'García-López', correo: 'mjgarcia@aeris.es' };
        assert.deepStrictEqual(Validador.problemasContrasena('Maria2026!', datos), ['datosPersonales']);
        assert.deepStrictEqual(Validador.problemasContrasena('2026!LOPEZx', datos), ['datosPersonales']);
        assert.deepStrictEqual(Validador.problemasContrasena('Mjgarcia1!', datos), ['datosPersonales']);
        assert.strictEqual(Validador.esContrasenaSegura('Aire2026!', datos), true);
        // Las partes de menos de 3 letras no cuentan
        assert.strictEqual(Validador.esContrasenaSegura('Aire2026!Li', { nombre: 'Li' }), true);
    });

    it('validarRegistro() comprueba la contraseña con el nombre y el correo', function () {
        assert.deepStrictEqual(Validador.validarRegistro('Pelin', 'Kaynak', 'pelin@aeris.es', 'Pelin2026!'),
            ['contrasena']);
        assert.deepStrictEqual(Validador.validarRegistro('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!'), []);
    });

    it('el mensaje de las normas es el mismo que muestran la web y la app', function () {
        assert.strictEqual(Validador.MENSAJE_CONTRASENA,
            'La contraseña debe tener al menos 8 caracteres, con una mayúscula, una minúscula, un número '
            + 'y un símbolo, y no puede contener tu nombre ni tu correo.');
    });

    it('normaliza el correo como la app', function () {
        assert.strictEqual(Validador.normalizarCorreo('  Pelin@AERIS.es '), 'pelin@aeris.es');
    });
});
