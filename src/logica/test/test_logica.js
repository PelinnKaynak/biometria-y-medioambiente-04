// ---------------------------------------------------------------------------
// Fichero:     test_logica.js
// Descripción: Tests de Logica.js contra la base de datos de pruebas
//              aeris_test (MySQL de XAMPP en marcha). El envío de correos se
//              sustituye por una función que los apunta.
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const fs = require('fs');
const { Logica } = require('../Logica');
const Seguridad = require('../Seguridad');
const { crearCorreoBienvenida } = require('../CorreoBienvenida');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('./bdPruebas');

const URL_RESTABLECER = 'http://localhost:8080/restablecer.html';
const CLAVE = 'clave-de-pruebas';

describe('Logica (usuarios y autenticación)', function () {

    let logica;
    let correos;        // correos de recuperación "enviados" en cada test
    let bienvenidas;    // correos de bienvenida

    before(async function () {
        await crearBDPruebas();     // también prueba que el script SQL funciona en una BD vacía
        logica = await Logica.crear(CONFIG_BD_PRUEBAS,
            async (destinatario, asunto, texto, extra) => {
                (asunto.includes('bienvenida') ? bienvenidas : correos).push({ destinatario, asunto, texto, extra });
            },
            URL_RESTABLECER, CLAVE);
    });

    beforeEach(async function () {
        correos = [];
        bienvenidas = [];
        await vaciarTablas(logica.conexion);
    });

    after(async function () {
        await logica.cerrar();
    });

    // token del enlace del último correo enviado
    function tokenDelUltimoCorreo() {
        return correos[correos.length - 1].texto.match(/token=(\S+)/)[1];
    }

    // --- registro -----------------------------------------------------------

    it('registrarUsuario() crea el usuario sin permisos y abre su sesión', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', ' Pelin@AERIS.es ', 'Aire2026!', true, true);
        assert.ok(sesion.idUsuario > 0);
        assert.strictEqual(sesion.rol, 'ciudadano');
        assert.strictEqual(sesion.nombre, 'Pelin');
        assert.ok(Seguridad.leerToken(sesion.token, CLAVE));

        const usuario = await logica.obtenerUsuario(sesion.idUsuario);
        assert.strictEqual(usuario.correo, 'pelin@aeris.es');
        assert.strictEqual(usuario.apellidos, 'Kaynak');
        assert.strictEqual(usuario.hashContrasenya, undefined);

        assert.strictEqual(sesion.esAdministrador, false);
        assert.strictEqual(sesion.esTecnico, false);
        assert.strictEqual(sesion.esPortador, false);
    });

    it('obtenerUsuario() devuelve alertas = true por defecto', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        assert.strictEqual((await logica.obtenerUsuario(sesion.idUsuario)).alertas, true);
    });

    it('cambiarAlertas() guarda el valor nuevo y se puede volver a activar', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.cambiarAlertas(sesion.idUsuario, false);
        assert.strictEqual((await logica.obtenerUsuario(sesion.idUsuario)).alertas, false);
        await logica.cambiarAlertas(sesion.idUsuario, true);
        assert.strictEqual((await logica.obtenerUsuario(sesion.idUsuario)).alertas, true);
    });

    it('cambiarAlertas() con un valor que no es true ni false lanza DATOS_NO_VALIDOS', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await assert.rejects(logica.cambiarAlertas(sesion.idUsuario, 'no'), { codigo: 'DATOS_NO_VALIDOS' });
        assert.strictEqual((await logica.obtenerUsuario(sesion.idUsuario)).alertas, true);
    });

    it('actualizarDatos() cambia nombre, apellidos y correo (normalizado)', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const datos = await logica.actualizarDatos(sesion.idUsuario, ' María ', 'García-López', ' Maria@AERIS.es ');
        assert.deepStrictEqual(datos, { nombre: 'María', apellidos: 'García-López', correo: 'maria@aeris.es' });
        const usuario = await logica.obtenerUsuario(sesion.idUsuario);
        assert.strictEqual(usuario.correo, 'maria@aeris.es');
        assert.strictEqual(usuario.nombre, 'María');
        await logica.iniciarSesion('maria@aeris.es', 'Aire2026!');   // el correo nuevo sirve para entrar
    });

    it('actualizarDatos() con datos no válidos o con el correo de otra cuenta lanza un error', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.registrarUsuario('Ana', 'Ruiz', 'ana@aeris.es', 'Aire2026!', true, true);
        await assert.rejects(logica.actualizarDatos(sesion.idUsuario, 'P3lin', '', 'mal'),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.join() === 'nombre,apellidos,correo');
        await assert.rejects(logica.actualizarDatos(sesion.idUsuario, 'Pelin', 'Kaynak', 'ana@aeris.es'),
            { codigo: 'CORREO_YA_REGISTRADO' });
    });

    it('cambiarContrasenya() con la actual correcta: la nueva funciona y da un token nuevo', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const nueva = await logica.cambiarContrasenya(sesion.idUsuario, 'Aire2026!', 'Ozono2027!');
        assert.ok(await logica.comprobarSesion(nueva.token));
        assert.strictEqual(await logica.comprobarSesion(sesion.token), null);   // la sesión vieja se cierra
        await logica.iniciarSesion('pelin@aeris.es', 'Ozono2027!');
    });

    it('restablecerContrasenya() con la misma contraseña que la actual lanza DATOS_NO_VALIDOS', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.solicitarRecuperacion('pelin@aeris.es');
        const token = correos[0].texto.match(/token=(\S+)/)[1];
        await assert.rejects(logica.restablecerContrasenya(token, 'Aire2026!'),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.message.includes('distinta de la actual'));
        await logica.restablecerContrasenya(token, 'Ozono2027!');      // el enlace sigue valiendo
    });

    it('cambiarContrasenya() con la misma contraseña que la actual lanza DATOS_NO_VALIDOS', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await assert.rejects(logica.cambiarContrasenya(sesion.idUsuario, 'Aire2026!', 'Aire2026!'),
            { codigo: 'DATOS_NO_VALIDOS' });
    });

    it('cambiarContrasenya() con la actual incorrecta o una nueva débil lanza un error', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await assert.rejects(logica.cambiarContrasenya(sesion.idUsuario, 'otra1234', 'Ozono2027!'),
            { codigo: 'CONTRASENA_INCORRECTA' });
        await assert.rejects(logica.cambiarContrasenya(sesion.idUsuario, 'Aire2026!', 'corta'),
            { codigo: 'DATOS_NO_VALIDOS' });
        await logica.iniciarSesion('pelin@aeris.es', 'Aire2026!');   // no ha cambiado
    });

    it('cambiarFoto() guarda un JPEG en base64, lo quita con null y rechaza lo que no es imagen', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        assert.strictEqual((await logica.obtenerUsuario(sesion.idUsuario)).foto, null);
        await logica.cambiarFoto(sesion.idUsuario, '/9j/4AAQSkZJRgABAQ==');
        assert.strictEqual((await logica.obtenerUsuario(sesion.idUsuario)).foto, '/9j/4AAQSkZJRgABAQ==');
        await logica.cambiarFoto(sesion.idUsuario, null);
        assert.strictEqual((await logica.obtenerUsuario(sesion.idUsuario)).foto, null);
        for (const mala of ['', 'hola', '<script>', '/9j/' + 'A'.repeat(200000), 123]) {
            await assert.rejects(logica.cambiarFoto(sesion.idUsuario, mala), { codigo: 'DATOS_NO_VALIDOS' });
        }
    });

    it('registrarUsuario() envía el correo de bienvenida con los dos logos', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', ' Pelin@AERIS.es ', 'Aire2026!', true, true);
        await new Promise((r) => setImmediate(r));      // se envía sin esperar
        assert.strictEqual(bienvenidas.length, 1);
        const c = bienvenidas[0];
        assert.strictEqual(c.destinatario, 'pelin@aeris.es');
        assert.strictEqual(c.asunto, 'Te damos la bienvenida a AERIS');
        assert.ok(c.texto.includes('Hola, Pelin'));
        assert.ok(c.extra.html.includes('cid:logo-aeris') && c.extra.html.includes('cid:logo-sensetech'));
        assert.deepStrictEqual(c.extra.adjuntos.map((a) => a.cid), ['logo-aeris', 'logo-sensetech']);
        for (const a of c.extra.adjuntos) assert.ok(fs.existsSync(a.path), a.path);
    });

    it('si el correo de bienvenida falla, el registro sigue funcionando', async function () {
        const otra = new Logica(logica.conexion, async () => { throw new Error('Gmail caído'); }, URL_RESTABLECER, CLAVE);
        const errorOriginal = console.error;
        console.error = () => { };
        try {
            const sesion = await otra.registrarUsuario('Ana', 'Ruiz', 'ana@aeris.es', 'Aire2026!', true, true);
            assert.ok(sesion.token);
            await new Promise((r) => setImmediate(r));
        } finally {
            console.error = errorOriginal;
        }
    });

    it('el correo de recuperación lleva el enlace en el texto y en el botón del HTML, con los logos', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.solicitarRecuperacion('pelin@aeris.es');
        const c = correos[0];
        const enlace = c.texto.match(/(http\S+token=\S+)/)[1];
        assert.ok(c.extra.html.includes(`href="${enlace}"`));
        assert.ok(c.extra.html.includes('Crear contraseña nueva'));
        assert.deepStrictEqual(c.extra.adjuntos.map((a) => a.cid), ['logo-aeris', 'logo-sensetech']);
    });

    it('el nombre no puede meter HTML en el correo de bienvenida', function () {
        const { html } = crearCorreoBienvenida('<b>Pelin</b>');
        assert.ok(!html.includes('<b>Pelin</b>'));
        assert.ok(html.includes('&lt;b&gt;Pelin&lt;/b&gt;'));
    });

    it('registrarUsuario() guarda la contraseña cifrada, nunca en claro', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const [filas] = await logica.conexion.query('SELECT passwordHash FROM Usuarios');
        assert.ok(filas[0].passwordHash.startsWith('scrypt$'));
        assert.ok(!filas[0].passwordHash.includes('Aire2026!'));
    });

    it('registrarUsuario() con un correo ya registrado lanza CORREO_YA_REGISTRADO', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await assert.rejects(
            logica.registrarUsuario('Otra', 'Persona', 'PELIN@aeris.es', 'Distinta2026!', true, true),
            { codigo: 'CORREO_YA_REGISTRADO' });
    });

    it('registrarUsuario() sin aceptar la privacidad lanza DATOS_NO_VALIDOS y no guarda nada (T003)', async function () {
        for (const valor of [undefined, false, 'true', 1, null]) {
            await assert.rejects(
                logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', valor, true),
                { codigo: 'DATOS_NO_VALIDOS', campos: ['privacidadAceptada'] });
        }
        const [filas] = await logica.conexion.query('SELECT COUNT(*) AS n FROM Usuarios');
        assert.strictEqual(filas[0].n, 0);
    });

    it('registrarUsuario() sin confirmar que se tienen 14 años o más lanza DATOS_NO_VALIDOS y no guarda nada', async function () {
        for (const valor of [undefined, false, 'true', 1, null]) {
            await assert.rejects(
                logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, valor),
                { codigo: 'DATOS_NO_VALIDOS', campos: ['mayorDe14'] });
        }
        const [filas] = await logica.conexion.query('SELECT COUNT(*) AS n FROM Usuarios');
        assert.strictEqual(filas[0].n, 0);
    });

    it('registrarUsuario() guarda la fecha en que se aceptó la privacidad (T003)', async function () {
        const antes = Date.now() - 2000;
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const [[fila]] = await logica.conexion.query(
            'SELECT fechaAceptacionPrivacidad AS f FROM Usuarios WHERE idUsuario = ?', [sesion.idUsuario]);
        assert.ok(fila.f instanceof Date);
        assert.ok(fila.f.getTime() >= antes - 3600 * 1000 * 2 && fila.f.getTime() <= Date.now() + 3600 * 1000 * 2);
    });

    it('registrarUsuario() con datos incorrectos lanza DATOS_NO_VALIDOS y no guarda nada', async function () {
        await assert.rejects(
            logica.registrarUsuario('', 'Kaynak', 'pelin@', 'corta'),
            { codigo: 'DATOS_NO_VALIDOS', campos: ['nombre', 'correo', 'contrasena', 'privacidadAceptada', 'mayorDe14'] });
        const [filas] = await logica.conexion.query('SELECT COUNT(*) AS n FROM Usuarios');
        assert.strictEqual(filas[0].n, 0);
    });

    // --- inicio y cierre de sesión ------------------------------------------

    it('iniciarSesion() con correo y contraseña correctos devuelve token y rol', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const sesion = await logica.iniciarSesion('PELIN@aeris.es', 'Aire2026!');
        assert.strictEqual(sesion.rol, 'ciudadano');
        assert.deepStrictEqual(await logica.comprobarSesion(sesion.token), {
            idUsuario: sesion.idUsuario,
            rol: 'ciudadano',
            esAdministrador: false,
            esTecnico: false,
            esPortador: false
        });
    });

    it('iniciarSesion() con contraseña incorrecta o correo desconocido lanza CREDENCIALES_INCORRECTAS', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await assert.rejects(logica.iniciarSesion('pelin@aeris.es', 'aire2027'), { codigo: 'CREDENCIALES_INCORRECTAS' });
        await assert.rejects(logica.iniciarSesion('nadie@aeris.es', 'Aire2026!'), { codigo: 'CREDENCIALES_INCORRECTAS' });
        await assert.rejects(logica.iniciarSesion('', ''), { codigo: 'CREDENCIALES_INCORRECTAS' });
    });

    it('usuarios.crear() crea cuentas solo de técnico o administrador y protege el hash', async function () {
        const usuario = await logica.usuarios.crear({
            nombre: 'Aina', apellidos: 'Núñez', correo: 'Aina@aeris.es',
            contrasena: 'Panel2026!', rol: 'tecnico'
        });
        assert.strictEqual(usuario.rol, 'tecnico');
        assert.strictEqual(usuario.estado, 'activo');

        const [filas] = await logica.conexion.execute(
            'SELECT email, passwordHash, esAdministrador, esTecnico FROM Usuarios WHERE idUsuario = ?',
            [usuario.idUsuario]);
        assert.strictEqual(filas[0].email, 'aina@aeris.es');
        assert.ok(!filas[0].passwordHash.includes('Panel2026!'));
        assert.strictEqual(Boolean(filas[0].esAdministrador), false);
        assert.strictEqual(Boolean(filas[0].esTecnico), true);

        const admin = await logica.usuarios.crear({
            nombre: 'Alba', apellidos: 'Admin', correo: 'alba@aeris.es',
            contrasena: 'Gestor2026!', rol: 'administrador'
        });
        assert.strictEqual(admin.rol, 'administrador');

        await assert.rejects(logica.usuarios.crear({
            nombre: 'Aina', apellidos: 'Núñez', correo: 'aina@aeris.es',
            contrasena: 'Panel2026!', rol: 'ciudadano'
        }), { codigo: 'DATOS_NO_VALIDOS' });
        await assert.rejects(logica.usuarios.crear({
            nombre: 'Otra', apellidos: 'Persona', correo: 'AINA@aeris.es',
            contrasena: 'Panel2026!', rol: 'administrador'
        }), { codigo: 'CORREO_YA_REGISTRADO' });
    });

    it('usuarios.buscar() filtra por nombre, rol y estado y pagina sin exponer credenciales', async function () {
        const tecnica = await logica.usuarios.crear({
            nombre: 'Aina', apellidos: 'Núñez', correo: 'aina@aeris.es',
            contrasena: 'Panel2026!', rol: 'tecnico'
        });
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const encontrados = await logica.usuarios.buscar({
            busqueda: 'Aina Núñez', rol: 'tecnico', estado: 'activo', pagina: 1, porPagina: 1
        });
        assert.strictEqual(encontrados.total, 1);
        assert.strictEqual(encontrados.usuarios[0].idUsuario, tecnica.idUsuario);
        assert.strictEqual(encontrados.usuarios[0].correo, 'aina@aeris.es');
        assert.strictEqual(Object.prototype.hasOwnProperty.call(encontrados.usuarios[0], 'passwordHash'), false);

        await logica.usuarios.darDeBaja(tecnica.idUsuario);
        assert.strictEqual((await logica.usuarios.buscar({ rol: 'tecnico', estado: 'activo' })).total, 0);
        assert.strictEqual((await logica.usuarios.buscar({ rol: 'tecnico', estado: 'inactivo' })).total, 1);
        await assert.rejects(logica.usuarios.buscar({ rol: 'invalido' }), { codigo: 'DATOS_NO_VALIDOS' });
    });

    it('usuarios.cambiarRol() aplica el rol y no permite al administrador quitarse el suyo', async function () {
        const admin = await logica.registrarUsuario('Ana', 'Admin', 'ana@aeris.es', 'Gestor2026!', true, true);
        const usuario = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.conexion.execute(
            'UPDATE Usuarios SET esAdministrador = TRUE WHERE idUsuario = ?', [admin.idUsuario]);

        const actualizado = await logica.usuarios.cambiarRol(usuario.idUsuario, 'portador', admin.idUsuario);
        assert.strictEqual(actualizado.rol, 'portador');
        await assert.rejects(
            logica.usuarios.cambiarRol(admin.idUsuario, 'tecnico', admin.idUsuario),
            { codigo: 'NO_PUEDE_QUITAR_ADMIN_PROPIO' });
        await assert.rejects(
            logica.usuarios.cambiarRol(999999, 'tecnico', admin.idUsuario),
            { codigo: 'USUARIO_NO_EXISTE' });
    });

    it('usuarios.crear() sin contraseña deja la cuenta pendiente y envía el correo para elegirla', async function () {
        const tecnico = await logica.usuarios.crear({
            nombre: 'Teo', apellidos: 'Técnico', correo: 'teo@aeris.es', rol: 'tecnico'
        });
        assert.strictEqual(tecnico.estado, 'pendiente');
        assert.strictEqual(correos.length, 1);
        assert.strictEqual(correos[0].destinatario, 'teo@aeris.es');

        // Mientras está pendiente no puede entrar con ninguna contraseña
        await assert.rejects(logica.iniciarSesion('teo@aeris.es', 'Panel2026!'), { codigo: 'CREDENCIALES_INCORRECTAS' });

        // Elige la suya con el enlace del correo y la cuenta queda activa
        const token = /token=([^\s"&<]+)/.exec(correos[0].texto)[1];
        await logica.restablecerContrasenya(token, 'Panel2026!');
        assert.strictEqual((await logica.usuarios.obtener(tecnico.idUsuario)).estado, 'activo');
        const sesion = await logica.iniciarSesion('teo@aeris.es', 'Panel2026!');
        assert.strictEqual(sesion.esTecnico, true);
    });

    it('usuarios.buscar() por grupo usa los tres campos de roles y devuelve el nodo', async function () {
        const admin = await logica.registrarUsuario('Ana', 'Admin', 'ana@aeris.es', 'Gestor2026!', true, true);
        const marc = await logica.registrarUsuario('Marc', 'Ribes', 'marc@aeris.es', 'Clave2026!', true, true);
        await logica.conexion.execute('UPDATE Usuarios SET esAdministrador = TRUE WHERE idUsuario = ?', [admin.idUsuario]);
        await logica.conexion.execute(
            'UPDATE Usuarios SET esTecnico = TRUE, esPortador = TRUE WHERE idUsuario = ?', [marc.idUsuario]);
        await logica.conexion.execute(
            `INSERT INTO Sensores (numeroSerie, sensibilidad, correoCompra, idUsuario)
             VALUES ('111122223333', -40, 'marc@aeris.es', ?)`, [marc.idUsuario]);

        const tecnicos = await logica.usuarios.buscar({ grupo: 'tecnicos' });
        const portadores = await logica.usuarios.buscar({ grupo: 'portadores' });
        assert.deepStrictEqual(tecnicos.usuarios.map((u) => u.correo), ['marc@aeris.es']);
        assert.deepStrictEqual(portadores.usuarios.map((u) => u.correo), ['marc@aeris.es']);
        assert.strictEqual(tecnicos.usuarios[0].rol, 'tecnico');
        assert.strictEqual(tecnicos.usuarios[0].nodo, '111122223333');
        assert.strictEqual(tecnicos.usuarios[0].esPortador, true);
        assert.strictEqual((await logica.usuarios.buscar({ grupo: 'premium' })).total, 0);
        await logica.conexion.execute(
            'UPDATE Usuarios SET premiumHasta = UTC_TIMESTAMP() + INTERVAL 30 DAY WHERE idUsuario = ?', [marc.idUsuario]);
        const premium = await logica.usuarios.buscar({ grupo: 'premium' });
        assert.strictEqual(premium.total, 1);
        assert.strictEqual(premium.usuarios[0].premium, true);
        assert.strictEqual((await logica.usuarios.buscar({ grupo: 'administradores' })).usuarios[0].nodo, null);
        await assert.rejects(logica.usuarios.buscar({ grupo: 'otro' }), { codigo: 'DATOS_NO_VALIDOS' });

        assert.deepStrictEqual(await logica.usuarios.conteo(),
            { todos: 2, portadores: 1, premium: 1, administradores: 1, tecnicos: 1 });
    });

    it('usuarios.cambiarRol() no quita el rol de portador a quien tiene un sensor vinculado', async function () {
        const admin = await logica.registrarUsuario('Ana', 'Admin', 'ana@aeris.es', 'Gestor2026!', true, true);
        const pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.conexion.execute('UPDATE Usuarios SET esAdministrador = TRUE WHERE idUsuario = ?', [admin.idUsuario]);
        await logica.conexion.execute('UPDATE Usuarios SET esPortador = TRUE WHERE idUsuario = ?', [pelin.idUsuario]);
        await logica.conexion.execute(
            `INSERT INTO Sensores (numeroSerie, sensibilidad, correoCompra, idUsuario)
             VALUES ('111122223333', -40, 'pelin@aeris.es', ?)`, [pelin.idUsuario]);

        const tecnica = await logica.usuarios.cambiarRol(pelin.idUsuario, 'tecnico', admin.idUsuario);
        assert.strictEqual(tecnica.rol, 'tecnico');
        assert.strictEqual(tecnica.esTecnico, true);
        assert.strictEqual(tecnica.esPortador, true);
        assert.strictEqual(tecnica.nodo, '111122223333');

        // Sin sensor, pasar a técnico sí deja de ser portador
        const otra = await logica.registrarUsuario('Laura', 'Martínez', 'laura@aeris.es', 'Clave2026!', true, true);
        await logica.conexion.execute('UPDATE Usuarios SET esPortador = TRUE WHERE idUsuario = ?', [otra.idUsuario]);
        assert.strictEqual((await logica.usuarios.cambiarRol(otra.idUsuario, 'tecnico', admin.idUsuario)).esPortador, false);
    });

    it('usuarios.darDeBajaVarios() da de baja a todos o a ninguno', async function () {
        const admin = await logica.registrarUsuario('Ana', 'Admin', 'ana@aeris.es', 'Gestor2026!', true, true);
        const pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const laura = await logica.registrarUsuario('Laura', 'Martínez', 'laura@aeris.es', 'Clave2026!', true, true);

        await assert.rejects(logica.usuarios.darDeBajaVarios([pelin.idUsuario, admin.idUsuario], admin.idUsuario),
            { codigo: 'NO_PUEDE_DARSE_DE_BAJA' });
        await assert.rejects(logica.usuarios.darDeBajaVarios([pelin.idUsuario, 999999], admin.idUsuario),
            { codigo: 'USUARIO_NO_EXISTE' });
        await assert.rejects(logica.usuarios.darDeBajaVarios([], admin.idUsuario), { codigo: 'DATOS_NO_VALIDOS' });
        assert.strictEqual((await logica.usuarios.obtener(pelin.idUsuario)).estado, 'activo');

        assert.deepStrictEqual(
            await logica.usuarios.darDeBajaVarios([pelin.idUsuario, laura.idUsuario], admin.idUsuario), { bajas: 2 });
        assert.strictEqual((await logica.usuarios.obtener(pelin.idUsuario)).estado, 'inactivo');
        assert.strictEqual((await logica.usuarios.obtener(laura.idUsuario)).estado, 'inactivo');
    });

    // --- última conexión y orden de la lista (T005) -----------------------------

    it('iniciarSesion() guarda la última conexión y usuarios.buscar() la devuelve', async function () {
        const pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.conexion.execute('UPDATE Usuarios SET ultimaConexion = NULL WHERE idUsuario = ?', [pelin.idUsuario]);
        let [usuario] = (await logica.usuarios.buscar({})).usuarios;
        assert.strictEqual(usuario.ultimaConexion, null);

        const antes = Date.now() - 2000;
        await logica.iniciarSesion('pelin@aeris.es', 'Aire2026!');
        [usuario] = (await logica.usuarios.buscar({})).usuarios;
        assert.ok(usuario.ultimaConexion instanceof Date);
        assert.ok(usuario.ultimaConexion.getTime() >= antes && usuario.ultimaConexion.getTime() <= Date.now() + 2000);

        // Con la contraseña mal no cuenta como conexión
        await logica.conexion.execute('UPDATE Usuarios SET ultimaConexion = NULL WHERE idUsuario = ?', [pelin.idUsuario]);
        await assert.rejects(logica.iniciarSesion('pelin@aeris.es', 'Otra2026!'), { codigo: 'CREDENCIALES_INCORRECTAS' });
        assert.strictEqual((await logica.usuarios.buscar({})).usuarios[0].ultimaConexion, null);
    });

    it('usuarios.buscar() ordena por última conexión, nombre o alta, con los que nunca se han conectado al final', async function () {
        const marc = await logica.registrarUsuario('Marc', 'Ribes', 'marc@aeris.es', 'Clave2026!', true, true);
        const ana = await logica.registrarUsuario('Ana', 'Soler', 'ana@aeris.es', 'Gestor2026!', true, true);
        const laura = await logica.registrarUsuario('Laura', 'Peris', 'laura@aeris.es', 'Bici2026!', true, true);
        await logica.conexion.execute(
            `UPDATE Usuarios SET ultimaConexion = CASE idUsuario
                 WHEN ? THEN UTC_TIMESTAMP() - INTERVAL 2 DAY
                 WHEN ? THEN NULL
                 ELSE UTC_TIMESTAMP() - INTERVAL 1 HOUR END,
               fechaAlta = CASE idUsuario
                 WHEN ? THEN UTC_TIMESTAMP() - INTERVAL 30 DAY
                 WHEN ? THEN UTC_TIMESTAMP() - INTERVAL 20 DAY
                 ELSE UTC_TIMESTAMP() - INTERVAL 10 DAY END`,
            [marc.idUsuario, ana.idUsuario, marc.idUsuario, ana.idUsuario]);
        const nombres = async (filtro) => (await logica.usuarios.buscar(filtro)).usuarios.map((u) => u.nombre);

        assert.deepStrictEqual(await nombres({}), ['Laura', 'Ana', 'Marc']);
        assert.deepStrictEqual(await nombres({ orden: 'alta', sentido: 'asc' }), ['Marc', 'Ana', 'Laura']);
        assert.deepStrictEqual(await nombres({ orden: 'nombre' }), ['Ana', 'Laura', 'Marc']);
        assert.deepStrictEqual(await nombres({ orden: 'nombre', sentido: 'desc' }), ['Marc', 'Laura', 'Ana']);
        assert.deepStrictEqual(await nombres({ orden: 'conexion' }), ['Laura', 'Marc', 'Ana']);
        assert.deepStrictEqual(await nombres({ orden: 'conexion', sentido: 'asc' }), ['Marc', 'Laura', 'Ana']);
        // El orden se mantiene al pasar de página
        assert.deepStrictEqual(await nombres({ orden: 'conexion', pagina: 2, porPagina: 2 }), ['Ana']);

        await assert.rejects(logica.usuarios.buscar({ orden: 'correo' }),
            { codigo: 'DATOS_NO_VALIDOS', campos: ['orden'] });
        await assert.rejects(logica.usuarios.buscar({ orden: 'nombre', sentido: 'arriba' }),
            { codigo: 'DATOS_NO_VALIDOS', campos: ['sentido'] });
        await assert.rejects(logica.usuarios.buscar({ orden: 'fechaAlta; DROP TABLE Usuarios' }),
            { codigo: 'DATOS_NO_VALIDOS' });
    });

    // --- aviso por correo desde el panel (T007) --------------------------------

    it('usuarios.enviarAviso() manda el mensaje a cada usuario, firmado por el administrador', async function () {
        const admin = await logica.registrarUsuario('Ana', 'García', 'ana@aeris.es', 'Panel2026!', true, true);
        const pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const laura = await logica.registrarUsuario('Laura', 'Martínez', 'laura@aeris.es', 'Bici2026!', true, true);

        const resultado = await logica.usuarios.enviarAviso([pelin.idUsuario, laura.idUsuario, pelin.idUsuario],
            { asunto: '  Tu sensor  ', mensaje: 'Hace un mes que no mides.\n¿Sigues usándolo?' }, admin.idUsuario);

        assert.deepStrictEqual(resultado, { enviados: 2, fallidos: [] });
        assert.deepStrictEqual(correos.map((c) => c.destinatario).sort(), ['laura@aeris.es', 'pelin@aeris.es']);
        const paraPelin = correos.find((c) => c.destinatario === 'pelin@aeris.es');
        assert.strictEqual(paraPelin.asunto, 'AERIS · Tu sensor');
        assert.ok(paraPelin.texto.startsWith('Hola, Pelin:'));
        assert.ok(paraPelin.texto.includes('¿Sigues usándolo?'));
        assert.ok(paraPelin.texto.includes('Ana, del equipo de AERIS'));
        assert.ok(paraPelin.extra.html.includes('Hace un mes que no mides.'));
    });

    it('usuarios.enviarAviso() comprueba los datos antes de enviar nada', async function () {
        const admin = await logica.registrarUsuario('Ana', 'García', 'ana@aeris.es', 'Panel2026!', true, true);
        const pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const aviso = { asunto: 'Tu sensor', mensaje: '¿Sigues usándolo?' };

        await assert.rejects(logica.usuarios.enviarAviso([], aviso, admin.idUsuario), { codigo: 'DATOS_NO_VALIDOS' });
        await assert.rejects(logica.usuarios.enviarAviso(['x'], aviso, admin.idUsuario), { codigo: 'DATOS_NO_VALIDOS' });
        await assert.rejects(logica.usuarios.enviarAviso([pelin.idUsuario], { asunto: ' ', mensaje: 'Hola' }, admin.idUsuario),
            { codigo: 'DATOS_NO_VALIDOS', campos: ['asunto'] });
        await assert.rejects(logica.usuarios.enviarAviso([pelin.idUsuario], { asunto: 'Hola', mensaje: 'a'.repeat(2001) }, admin.idUsuario),
            { codigo: 'DATOS_NO_VALIDOS', campos: ['mensaje'] });
        await assert.rejects(logica.usuarios.enviarAviso([pelin.idUsuario, 999999], aviso, admin.idUsuario),
            { codigo: 'USUARIO_NO_EXISTE' });
        assert.strictEqual(correos.length, 0);
    });

    it('usuarios.enviarAviso() dice qué correos han fallado y da error si fallan todos', async function () {
        const admin = await logica.registrarUsuario('Ana', 'García', 'ana@aeris.es', 'Panel2026!', true, true);
        const pelin = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        const laura = await logica.registrarUsuario('Laura', 'Martínez', 'laura@aeris.es', 'Bici2026!', true, true);
        const aviso = { asunto: 'Tu sensor', mensaje: '¿Sigues usándolo?' };
        const enviarDeVerdad = logica.enviarCorreo;
        const errorConsola = console.error;
        console.error = () => {};
        try {
            logica.enviarCorreo = async (destinatario) => {
                if (destinatario === 'laura@aeris.es') throw new Error('buzón lleno');
            };
            assert.deepStrictEqual(
                await logica.usuarios.enviarAviso([pelin.idUsuario, laura.idUsuario], aviso, admin.idUsuario),
                { enviados: 1, fallidos: [{ idUsuario: laura.idUsuario, correo: 'laura@aeris.es' }] });

            logica.enviarCorreo = async () => { throw new Error('SMTP caído'); };
            await assert.rejects(logica.usuarios.enviarAviso([pelin.idUsuario], aviso, admin.idUsuario),
                { codigo: 'CORREO_NO_ENVIADO' });
        } finally {
            logica.enviarCorreo = enviarDeVerdad;
            console.error = errorConsola;
        }
    });

    it('darDeBaja() impide nuevos inicios de sesión e invalida las sesiones existentes', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.usuarios.darDeBaja(sesion.idUsuario);

        await assert.rejects(
            logica.iniciarSesion('pelin@aeris.es', 'Aire2026!'),
            { codigo: 'CREDENCIALES_INCORRECTAS' });
        assert.strictEqual(await logica.comprobarSesion(sesion.token), null);
    });

    it('comprobarSesion() devuelve los permisos actuales con el mismo token', async function () {
        const sesion = await logica.registrarUsuario('Ana', 'Admin', 'ana@aeris.es', 'Gestor2026!', true, true);

        await logica.conexion.query(
            `UPDATE Usuarios
            SET esAdministrador = TRUE, esTecnico = TRUE, esPortador = TRUE
         WHERE idUsuario = ?`,
            [sesion.idUsuario]
        );

        assert.deepStrictEqual(await logica.comprobarSesion(sesion.token), {
            idUsuario: sesion.idUsuario,
            rol: 'administrador',
            esAdministrador: true,
            esTecnico: true,
            esPortador: true
        });
    });

    it('comprobarSesion() devuelve null con un token inventado, vacío o caducado', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        assert.strictEqual(await logica.comprobarSesion('a'.repeat(64)), null);
        assert.strictEqual(await logica.comprobarSesion(''), null);
        assert.strictEqual(await logica.comprobarSesion(undefined), null);
        const caducado = Seguridad.firmarToken(
            { ...Seguridad.leerToken(sesion.token, CLAVE), exp: Math.floor(Date.now() / 1000) - 1 }, CLAVE);
        assert.strictEqual(await logica.comprobarSesion(caducado), null);
        assert.strictEqual(await logica.comprobarSesion(sesion.token.replace(/.$/, c => c === 'A' ? 'B' : 'A')), null);
    });

    it('un enlace de recuperación no sirve como sesión', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.solicitarRecuperacion('pelin@aeris.es');
        assert.strictEqual(await logica.comprobarSesion(tokenDelUltimoCorreo()), null);
    });


    it('la BD tiene las tablas principales y no guarda sesiones', async function () {
        const [tablas] = await logica.conexion.query('SHOW TABLES');

        const nombres = tablas.map(
            t => Object.values(t)[0].toLowerCase()
        );

        for (const tabla of [
            'usuarios',
            'contaminantes',
            'sensores',
            'mediciones'
        ]) {
            assert.ok(nombres.includes(tabla));
        }

        assert.ok(!nombres.includes('sesiones'));
    });


    // --- recuperación de contraseña -----------------------------------------

    it('solicitarRecuperacion() con un correo registrado envía el enlace', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.solicitarRecuperacion('Pelin@aeris.es');
        assert.strictEqual(correos.length, 1);
        assert.strictEqual(correos[0].destinatario, 'pelin@aeris.es');
        assert.ok(correos[0].texto.includes(URL_RESTABLECER + '?token='));
        const datos = Seguridad.leerToken(tokenDelUltimoCorreo(), CLAVE);
        assert.ok(datos);
        const minutos = (datos.exp - Date.now() / 1000) / 60;
        assert.ok(minutos > 29 && minutos <= 30, 'el enlace caduca a los 30 minutos');
        assert.ok(correos[0].texto.includes('30 minutos'));
    });

    it('solicitarRecuperacion() con un correo no registrado lanza CORREO_NO_REGISTRADO y no envía nada', async function () {
        await assert.rejects(logica.solicitarRecuperacion('nadie@aeris.es'), { codigo: 'CORREO_NO_REGISTRADO' });
        await assert.rejects(logica.solicitarRecuperacion('no-es-un-correo'), { codigo: 'DATOS_NO_VALIDOS' });
        assert.strictEqual(correos.length, 0);
    });

    it('restablecerContrasenya() cambia la contraseña y cierra las sesiones abiertas', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.solicitarRecuperacion('pelin@aeris.es');
        await logica.restablecerContrasenya(tokenDelUltimoCorreo(), 'Nueva2026!');

        assert.strictEqual(await logica.comprobarSesion(sesion.token), null);
        await assert.rejects(logica.iniciarSesion('pelin@aeris.es', 'Aire2026!'), { codigo: 'CREDENCIALES_INCORRECTAS' });
        assert.ok((await logica.iniciarSesion('pelin@aeris.es', 'Nueva2026!')).token);
    });

    it('el enlace de recuperación solo se puede usar una vez', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.solicitarRecuperacion('pelin@aeris.es');
        const token = tokenDelUltimoCorreo();
        await logica.restablecerContrasenya(token, 'Nueva2026!');
        await assert.rejects(logica.restablecerContrasenya(token, 'Distinta2026!'), { codigo: 'TOKEN_NO_VALIDO' });
    });

    it('restablecerContrasenya() rechaza un enlace caducado, inventado o una contraseña débil', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.solicitarRecuperacion('pelin@aeris.es');
        const token = tokenDelUltimoCorreo();

        await assert.rejects(logica.restablecerContrasenya(token, 'corta'), { codigo: 'DATOS_NO_VALIDOS' });
        await assert.rejects(logica.restablecerContrasenya('b'.repeat(64), 'Nueva2026!'), { codigo: 'TOKEN_NO_VALIDO' });
        const caducado = Seguridad.firmarToken(
            { ...Seguridad.leerToken(token, CLAVE), exp: Math.floor(Date.now() / 1000) - 1 }, CLAVE);
        await assert.rejects(logica.restablecerContrasenya(caducado, 'Nueva2026!'), { codigo: 'TOKEN_NO_VALIDO' });
    });

    // --- límites de la contraseña (T001, Sprint 3) ---------------------------

    // Simula que el último cambio de contraseña fue hace «horas» horas
    async function cambioHace(idUsuario, horas) {
        await logica.conexion.execute(
            'UPDATE Usuarios SET fechaCambioContrasena = ? WHERE idUsuario = ?',
            [new Date(Date.now() - horas * 3600 * 1000), idUsuario]);
    }

    it('cambiarContrasenya() rechaza una nueva con el nombre o el correo y envía el texto de las normas', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await assert.rejects(logica.cambiarContrasenya(sesion.idUsuario, 'Aire2026!', 'Kaynak2027!'),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.message.includes('no puede contener tu nombre'));
        await assert.rejects(logica.cambiarContrasenya(sesion.idUsuario, 'Aire2026!', 'ozono2027!'),
            { codigo: 'DATOS_NO_VALIDOS' });            // sin mayúscula
    });

    it('registrarUsuario() con una contraseña débil devuelve también el texto de las normas', async function () {
        await assert.rejects(logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Pelin2026!', true, true),
            (e) => e.codigo === 'DATOS_NO_VALIDOS' && e.campos.join() === 'contrasena'
                && e.datos.mensajeContrasena.startsWith('La contraseña debe tener al menos 8 caracteres'));
    });

    it('no se puede cambiar la contraseña otra vez antes de 24 horas, ni desde el perfil ni con el enlace', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.cambiarContrasenya(sesion.idUsuario, 'Aire2026!', 'Ozono2027!');

        await assert.rejects(logica.cambiarContrasenya(sesion.idUsuario, 'Ozono2027!', 'Nueva2026!'),
            (e) => e.codigo === 'CAMBIO_DEMASIADO_PRONTO' && e.message.includes('Podrás volver a cambiarla')
                && Math.abs(new Date(e.datos.disponibleDesde) - Date.now() - 24 * 3600 * 1000) < 60000);
        await logica.solicitarRecuperacion('pelin@aeris.es');
        await assert.rejects(logica.restablecerContrasenya(tokenDelUltimoCorreo(), 'Nueva2026!'),
            { codigo: 'CAMBIO_DEMASIADO_PRONTO' });
        // La contraseña no ha cambiado
        assert.ok((await logica.iniciarSesion('pelin@aeris.es', 'Ozono2027!')).token);
    });

    it('pasadas 24 horas sí se puede volver a cambiar la contraseña', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.cambiarContrasenya(sesion.idUsuario, 'Aire2026!', 'Ozono2027!');
        await cambioHace(sesion.idUsuario, 23);
        await assert.rejects(logica.cambiarContrasenya(sesion.idUsuario, 'Ozono2027!', 'Nueva2026!'),
            { codigo: 'CAMBIO_DEMASIADO_PRONTO' });
        await cambioHace(sesion.idUsuario, 25);
        await logica.cambiarContrasenya(sesion.idUsuario, 'Ozono2027!', 'Nueva2026!');
        assert.ok((await logica.iniciarSesion('pelin@aeris.es', 'Nueva2026!')).token);
    });

    it('restablecer la contraseña también cuenta como cambio', async function () {
        const sesion = await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.solicitarRecuperacion('pelin@aeris.es');
        await logica.restablecerContrasenya(tokenDelUltimoCorreo(), 'Nueva2026!');
        await assert.rejects(logica.cambiarContrasenya(sesion.idUsuario, 'Nueva2026!', 'Ozono2027!'),
            { codigo: 'CAMBIO_DEMASIADO_PRONTO' });
    });

    it('se envían como mucho 3 enlaces de recuperación por hora a un mismo correo', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        for (let i = 0; i < 3; i++) {
            await logica.solicitarRecuperacion('pelin@aeris.es');
        }
        await assert.rejects(logica.solicitarRecuperacion('PELIN@aeris.es'),
            (e) => e.codigo === 'DEMASIADAS_RECUPERACIONES' && e.message.includes('Podrás pedir otro')
                && typeof e.datos.disponibleDesde === 'string');
        assert.strictEqual(correos.length, 3);

        // Una hora después del primero, el contador vuelve a empezar
        await logica.conexion.execute(
            "UPDATE Usuarios SET recuperacionesDesde = ? WHERE email = 'pelin@aeris.es'",
            [new Date(Date.now() - 61 * 60 * 1000)]);
        await logica.solicitarRecuperacion('pelin@aeris.es');
        assert.strictEqual(correos.length, 4);
    });

    it('el límite de enlaces es por correo: otra cuenta puede pedir el suyo', async function () {
        await logica.registrarUsuario('Pelin', 'Kaynak', 'pelin@aeris.es', 'Aire2026!', true, true);
        await logica.registrarUsuario('Ana', 'Ruiz', 'ana@aeris.es', 'Aire2026!', true, true);
        for (let i = 0; i < 3; i++) {
            await logica.solicitarRecuperacion('pelin@aeris.es');
        }
        await logica.solicitarRecuperacion('ana@aeris.es');
        assert.strictEqual(correos[correos.length - 1].destinatario, 'ana@aeris.es');
    });
});
