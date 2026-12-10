// ---------------------------------------------------------------------------
// Fichero:     test_api.js
// Descripción: Tests de la API REST de usuarios y autenticación. Arranca el
//              servidor en un puerto libre con la BD de pruebas aeris_test
//              (MySQL de XAMPP en marcha) y le hace peticiones HTTP reales.
//              Los correos no se envían: se apuntan.
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// ---------------------------------------------------------------------------
'use strict';

const assert = require('assert');
const { Logica } = require('../../logica/Logica');
const { CONFIG_BD_PRUEBAS, crearBDPruebas, vaciarTablas } = require('../../logica/test/bdPruebas');
const { crearServidor } = require('../ServidorREST');
const { requiereSesion, extraerToken } = require('../Autorizacion');

describe('API REST de usuarios y autenticación', function () {

    let logica, conexion, url;
    let correos;

    // ---- ayuda: petición HTTP con JSON ----
    async function peticion(metodo, ruta, cuerpo, token) {
        const cabeceras = { 'Content-Type': 'application/json' };
        if (token) {
            cabeceras.Authorization = `Bearer ${token}`;
        }
        const r = await fetch(url + ruta, {
            method: metodo, headers: cabeceras,
            body: cuerpo === undefined ? undefined : (typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo))
        });
        const texto = await r.text();
        return { codigo: r.status, cuerpo: texto ? JSON.parse(texto) : null };
    }

    const PELIN = { nombre: 'Pelin', apellidos: 'Kaynak', correo: 'pelin@aeris.es', contrasena: 'Aire2026!', privacidadAceptada: true, mayorDe14: true };

    async function crearAdmin() {
        const { cuerpo } = await peticion('POST', '/registrarUsuario',
            { ...PELIN, correo: 'admin@aeris.es' });
        await logica.conexion.execute(
            'UPDATE Usuarios SET esAdministrador = TRUE WHERE idUsuario = ?', [cuerpo.idUsuario]);
        return cuerpo;
    }



    before(async function () {
        await crearBDPruebas();
        logica = await Logica.crear(CONFIG_BD_PRUEBAS,
            async (destinatario, asunto, texto, extra) => {
                if (!asunto.includes('bienvenida')) correos.push({ destinatario, texto, extra });   // la bienvenida no se apunta aquí
            },
            'http://localhost:8080/restablecer.html', 'clave-de-pruebas');

        // Rutas solo para probar los roles (no existen en el servidor real)
        const servidor = crearServidor(logica, (s) => {
            s.get('/pruebaSoloAdmin', requiereSesion(logica, ['administrador']),
                (p, r) => r.json({ ok: true, usuario: p.usuario }));
        });
        conexion = servidor.listen(0);
        url = `http://127.0.0.1:${conexion.address().port}`;
    });

    beforeEach(async function () {
        correos = [];
        await vaciarTablas(logica.conexion);
    });

    after(async function () {
        conexion.close();
        await logica.cerrar();
    });

    // --- POST /registrarUsuario ---------------------------------------------

    it('POST /registrarUsuario válido: 201, crea el usuario con la contraseña cifrada', async function () {
        const r = await peticion('POST', '/registrarUsuario', PELIN);
        assert.strictEqual(r.codigo, 201);
        assert.strictEqual(r.cuerpo.rol, 'ciudadano');
        assert.match(r.cuerpo.token, /^[\w-]+\.[\w-]+$/);

        const [filas] = await logica.conexion.query('SELECT email, passwordHash FROM Usuarios');
        assert.strictEqual(filas.length, 1);
        assert.strictEqual(filas[0].email, 'pelin@aeris.es');
        assert.ok(!filas[0].passwordHash.includes('Aire2026!'));
    });

    it('POST /registrarUsuario con el JSON que envía la app (LogicaFakeRegistro.crearJSON)', async function () {
        const r = await peticion('POST', '/registrarUsuario',
            '{"nombre":"Pelin","apellidos":"Kaynak","correo":"pelin@aeris.es","contrasena":"Aire2026!","privacidadAceptada":true,"mayorDe14":true}');
        assert.strictEqual(r.codigo, 201);
    });

    it('POST /registrarUsuario sin privacidadAceptada o distinta de true: 400 y no se guarda (T003)', async function () {
        const { privacidadAceptada, ...sinCampo } = PELIN;
        for (const cuerpo of [sinCampo, { ...PELIN, privacidadAceptada: false },
            { ...PELIN, privacidadAceptada: 'true' }, { ...PELIN, privacidadAceptada: 1 }]) {
            const r = await peticion('POST', '/registrarUsuario', cuerpo);
            assert.strictEqual(r.codigo, 400);
            assert.deepStrictEqual(r.cuerpo.campos, ['privacidadAceptada']);
        }
        const [filas] = await logica.conexion.query('SELECT COUNT(*) AS n FROM Usuarios');
        assert.strictEqual(filas[0].n, 0);
    });

    it('POST /registrarUsuario sin mayorDe14 o distinto de true: 400 y no se guarda', async function () {
        const { mayorDe14, ...sinCampo } = PELIN;
        for (const cuerpo of [sinCampo, { ...PELIN, mayorDe14: false },
            { ...PELIN, mayorDe14: 'true' }, { ...PELIN, mayorDe14: 1 }]) {
            const r = await peticion('POST', '/registrarUsuario', cuerpo);
            assert.strictEqual(r.codigo, 400);
            assert.deepStrictEqual(r.cuerpo.campos, ['mayorDe14']);
        }
        const [filas] = await logica.conexion.query('SELECT COUNT(*) AS n FROM Usuarios');
        assert.strictEqual(filas[0].n, 0);
    });

    it('POST /registrarUsuario con privacidadAceptada true guarda la fecha de aceptación (T003)', async function () {
        const r = await peticion('POST', '/registrarUsuario', PELIN);
        assert.strictEqual(r.codigo, 201);
        const [[fila]] = await logica.conexion.query(
            'SELECT fechaAceptacionPrivacidad AS f FROM Usuarios WHERE idUsuario = ?', [r.cuerpo.idUsuario]);
        assert.ok(fila.f instanceof Date);
        assert.ok(Math.abs(Date.now() - fila.f.getTime()) < 3600 * 1000 * 2);
    });

    it('POST /registrarUsuario con un correo ya registrado: 409', async function () {
        await peticion('POST', '/registrarUsuario', PELIN);
        const r = await peticion('POST', '/registrarUsuario', { ...PELIN, correo: 'PELIN@aeris.es' });
        assert.strictEqual(r.codigo, 409);
    });

    it('POST /registrarUsuario con datos incorrectos: 400 con los campos erróneos', async function () {
        const r = await peticion('POST', '/registrarUsuario', { nombre: 'Pelin', correo: 'pelin@', contrasena: '123' });
        assert.strictEqual(r.codigo, 400);
        assert.deepStrictEqual(r.cuerpo.campos, ['apellidos', 'correo', 'contrasena', 'privacidadAceptada', 'mayorDe14']);
    });

    it('POST /registrarUsuario con números o símbolos en el nombre: 400 y no se guarda', async function () {
        const r = await peticion('POST', '/registrarUsuario', { ...PELIN, nombre: 'Pelin_2', apellidos: 'Kaynak3' });
        assert.strictEqual(r.codigo, 400);
        assert.deepStrictEqual(r.cuerpo.campos, ['nombre', 'apellidos']);
        const [filas] = await logica.conexion.query('SELECT COUNT(*) AS n FROM Usuarios');
        assert.strictEqual(filas[0].n, 0);
    });

    it('JSON mal formado: 400 · ruta que no existe: 404', async function () {
        assert.strictEqual((await peticion('POST', '/registrarUsuario', '{nombre:')).codigo, 400);
        assert.strictEqual((await peticion('GET', '/noExiste')).codigo, 404);
    });

    // --- POST /iniciarSesion ------------------------------------------------

    it('POST /iniciarSesion correcto: 200 con token y rol', async function () {
        await peticion('POST', '/registrarUsuario', PELIN);
        const r = await peticion('POST', '/iniciarSesion', { correo: 'Pelin@AERIS.es', contrasena: 'Aire2026!' });
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.rol, 'ciudadano');
        assert.strictEqual(r.cuerpo.nombre, 'Pelin');
        assert.match(r.cuerpo.token, /^[\w-]+\.[\w-]+$/);
    });

    it('POST /iniciarSesion incorrecto: 401 (mismo mensaje si el correo no existe)', async function () {
        await peticion('POST', '/registrarUsuario', PELIN);
        const a = await peticion('POST', '/iniciarSesion', { correo: 'pelin@aeris.es', contrasena: 'mala2026' });
        const b = await peticion('POST', '/iniciarSesion', { correo: 'nadie@aeris.es', contrasena: 'Aire2026!' });
        assert.strictEqual(a.codigo, 401);
        assert.strictEqual(b.codigo, 401);
        assert.deepStrictEqual(a.cuerpo, b.cuerpo);
    });

    // --- sesión y roles -----------------------------------------------------

    it('GET /usuarioActual con sesión: 200 con los datos, sin la contraseña', async function () {
        const { cuerpo } = await peticion('POST', '/registrarUsuario', PELIN);
        const r = await peticion('GET', '/usuarioActual', undefined, cuerpo.token);
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.correo, 'pelin@aeris.es');
        assert.strictEqual(r.cuerpo.rol, 'ciudadano');
        assert.ok(!JSON.stringify(r.cuerpo).includes('scrypt'));
    });

    it('petición sin sesión o con un token inventado: 401', async function () {
        assert.strictEqual((await peticion('GET', '/usuarioActual')).codigo, 401);
        assert.strictEqual((await peticion('GET', '/usuarioActual', undefined, 'c'.repeat(64))).codigo, 401);
        assert.strictEqual((await peticion('GET', '/pruebaSoloAdmin')).codigo, 401);
    });

    it('técnico sin permiso de administrador: 403 · con permiso: 200', async function () {
        const { cuerpo } = await peticion('POST', '/registrarUsuario', PELIN);

        await logica.conexion.query(
            'UPDATE Usuarios SET esTecnico = TRUE WHERE idUsuario = ?',
            [cuerpo.idUsuario]
        );

        const sinPermiso = await peticion('GET', '/pruebaSoloAdmin', undefined, cuerpo.token);
        assert.strictEqual(sinPermiso.codigo, 403);

        await logica.conexion.query(
            'UPDATE Usuarios SET esAdministrador = TRUE WHERE idUsuario = ?',
            [cuerpo.idUsuario]
        );

        const conPermiso = await peticion('GET', '/pruebaSoloAdmin', undefined, cuerpo.token);
        assert.strictEqual(conPermiso.codigo, 200);
        assert.strictEqual(conPermiso.cuerpo.usuario.esAdministrador, true);
        assert.strictEqual(conPermiso.cuerpo.usuario.esTecnico, true);
        assert.strictEqual(conPermiso.cuerpo.usuario.esPortador, false);
    });

    it('GET y POST /usuarios deniegan el acceso a quien no es administrador', async function () {
        assert.strictEqual((await peticion('GET', '/usuarios')).codigo, 401);
        const { cuerpo } = await peticion('POST', '/registrarUsuario', PELIN);
        assert.strictEqual((await peticion('GET', '/usuarios', undefined, cuerpo.token)).codigo, 403);
        assert.strictEqual((await peticion('POST', '/usuarios', {
            ...PELIN, correo: 'tecnico@aeris.es', rol: 'tecnico'
        }, cuerpo.token)).codigo, 403);
        await logica.conexion.execute(
            'UPDATE Usuarios SET esTecnico = TRUE WHERE idUsuario = ?', [cuerpo.idUsuario]);
        assert.strictEqual((await peticion('GET', '/usuarios', undefined, cuerpo.token)).codigo, 403);
    });

    it('la API permite gestionar cuentas, protege el rol propio e impide login tras la baja', async function () {
        const admin = await crearAdmin();
        const alta = await peticion('POST', '/usuarios', {
            nombre: 'Teo', apellidos: 'Técnico', correo: 'teo@aeris.es',
            contrasena: 'Panel2026!', rol: 'tecnico'
        }, admin.token);
        assert.strictEqual(alta.codigo, 201);
        assert.strictEqual(alta.cuerpo.rol, 'tecnico');
        assert.strictEqual(alta.cuerpo.estado, 'activo');

        const altaAdmin = await peticion('POST', '/usuarios', {
            nombre: 'Alba', apellidos: 'Admin', correo: 'alba@aeris.es',
            contrasena: 'Gestor2026!', rol: 'administrador'
        }, admin.token);
        assert.strictEqual(altaAdmin.codigo, 201);
        assert.strictEqual(altaAdmin.cuerpo.rol, 'administrador');
        assert.ok(!JSON.stringify(altaAdmin.cuerpo).includes('passwordHash'));

        const lista = await peticion('GET', '/usuarios?busqueda=Teo&rol=tecnico&estado=activo',
            undefined, admin.token);
        assert.strictEqual(lista.codigo, 200);
        assert.strictEqual(lista.cuerpo.total, 1);
        assert.strictEqual(lista.cuerpo.usuarios[0].correo, 'teo@aeris.es');

        const propia = await peticion('PATCH', `/usuarios/${admin.idUsuario}/rol`,
            { rol: 'tecnico' }, admin.token);
        assert.strictEqual(propia.codigo, 403);

        const cambioAdmin = await peticion('PATCH', `/usuarios/${altaAdmin.cuerpo.idUsuario}/rol`,
            { rol: 'tecnico' }, admin.token);
        assert.strictEqual(cambioAdmin.codigo, 200);
        assert.strictEqual(cambioAdmin.cuerpo.rol, 'tecnico');
        const inicioAdmin = await peticion('POST', '/iniciarSesion',
            { correo: 'alba@aeris.es', contrasena: 'Gestor2026!' });
        assert.strictEqual(inicioAdmin.codigo, 200);
        assert.strictEqual(inicioAdmin.cuerpo.rol, 'tecnico');

        const sesion = await peticion('POST', '/iniciarSesion',
            { correo: 'teo@aeris.es', contrasena: 'Panel2026!' });
        assert.strictEqual(sesion.codigo, 200);
        assert.strictEqual(sesion.cuerpo.rol, 'tecnico');

        const cambio = await peticion('PATCH', `/usuarios/${alta.cuerpo.idUsuario}/rol`,
            { rol: 'administrador' }, admin.token);
        assert.strictEqual(cambio.codigo, 200);
        assert.strictEqual(cambio.cuerpo.rol, 'administrador');

        const baja = await peticion('DELETE', `/usuarios/${alta.cuerpo.idUsuario}`, undefined, admin.token);
        assert.strictEqual(baja.codigo, 204);
        assert.strictEqual((await peticion('POST', '/iniciarSesion',
            { correo: 'teo@aeris.es', contrasena: 'Panel2026!' })).codigo, 401);
        assert.strictEqual((await peticion('GET', '/usuarios', undefined, sesion.cuerpo.token)).codigo, 401);
    });

    it('el panel: GET /usuarios/conteo, filtro por grupo, alta sin contraseña y POST /usuarios/baja', async function () {
        const admin = await crearAdmin();
        assert.strictEqual((await peticion('GET', '/usuarios/conteo')).codigo, 401);
        const pelin = await peticion('POST', '/registrarUsuario', PELIN);
        assert.strictEqual((await peticion('GET', '/usuarios/conteo', undefined, pelin.cuerpo.token)).codigo, 403);

        // Alta desde el panel, sin contraseña: queda pendiente
        const alta = await peticion('POST', '/usuarios', {
            nombre: 'Teo', apellidos: 'Técnico', correo: 'teo@aeris.es', rol: 'tecnico'
        }, admin.token);
        assert.strictEqual(alta.codigo, 201);
        assert.strictEqual(alta.cuerpo.estado, 'pendiente');

        const conteo = await peticion('GET', '/usuarios/conteo', undefined, admin.token);
        assert.strictEqual(conteo.codigo, 200);
        assert.strictEqual(conteo.cuerpo.tecnicos, 1);
        assert.strictEqual(conteo.cuerpo.administradores, 1);

        const tecnicos = await peticion('GET', '/usuarios?grupo=tecnicos&estado=pendiente', undefined, admin.token);
        assert.strictEqual(tecnicos.cuerpo.total, 1);
        assert.strictEqual(tecnicos.cuerpo.usuarios[0].nodo, null);
        assert.strictEqual((await peticion('GET', '/usuarios?grupo=otro', undefined, admin.token)).codigo, 400);

        // Baja de varios a la vez; nunca de uno mismo
        const propia = await peticion('POST', '/usuarios/baja',
            { ids: [pelin.cuerpo.idUsuario, admin.idUsuario] }, admin.token);
        assert.strictEqual(propia.codigo, 403);
        const baja = await peticion('POST', '/usuarios/baja',
            { ids: [pelin.cuerpo.idUsuario, alta.cuerpo.idUsuario] }, admin.token);
        assert.strictEqual(baja.codigo, 200);
        assert.deepStrictEqual(baja.cuerpo, { bajas: 2 });
        assert.strictEqual((await peticion('POST', '/iniciarSesion',
            { correo: PELIN.correo, contrasena: PELIN.contrasena })).codigo, 401);
        assert.strictEqual((await peticion('POST', '/usuarios/baja', { ids: [] }, admin.token)).codigo, 400);
    });

    it('POST /usuarios/aviso (T007): solo administrador, 200 { enviados, fallidos } · 400 · 404', async function () {
        const admin = await crearAdmin();
        const pelin = await peticion('POST', '/registrarUsuario', PELIN);
        const aviso = { ids: [pelin.cuerpo.idUsuario], asunto: 'Tu sensor', mensaje: '¿Sigues usándolo?' };

        assert.strictEqual((await peticion('POST', '/usuarios/aviso', aviso)).codigo, 401);
        assert.strictEqual((await peticion('POST', '/usuarios/aviso', aviso, pelin.cuerpo.token)).codigo, 403);

        correos = [];
        const r = await peticion('POST', '/usuarios/aviso', aviso, admin.token);
        assert.strictEqual(r.codigo, 200);
        assert.deepStrictEqual(r.cuerpo, { enviados: 1, fallidos: [] });
        assert.strictEqual(correos.length, 1);
        assert.strictEqual(correos[0].destinatario, PELIN.correo);
        assert.ok(correos[0].texto.includes('¿Sigues usándolo?'));

        const sinMensaje = await peticion('POST', '/usuarios/aviso', { ...aviso, mensaje: '  ' }, admin.token);
        assert.strictEqual(sinMensaje.codigo, 400);
        assert.deepStrictEqual(sinMensaje.cuerpo.campos, ['mensaje']);
        assert.strictEqual((await peticion('POST', '/usuarios/aviso', { ...aviso, ids: [999999] }, admin.token)).codigo, 404);
    });

    it('GET /usuarios devuelve ultimaConexion y ordena con orden y sentido (T005) · 400 si no son válidos', async function () {
        const admin = await crearAdmin();
        const pelin = await peticion('POST', '/registrarUsuario', PELIN);
        await logica.conexion.execute('UPDATE Usuarios SET ultimaConexion = NULL WHERE idUsuario = ?', [pelin.cuerpo.idUsuario]);

        const porConexion = await peticion('GET', '/usuarios?orden=conexion&sentido=desc', undefined, admin.token);
        assert.strictEqual(porConexion.codigo, 200);
        assert.deepStrictEqual(porConexion.cuerpo.usuarios.map((u) => u.correo), ['admin@aeris.es', PELIN.correo]);
        assert.ok(!Number.isNaN(Date.parse(porConexion.cuerpo.usuarios[0].ultimaConexion)));
        assert.strictEqual(porConexion.cuerpo.usuarios[1].ultimaConexion, null);

        // Al iniciar sesión pasa a tener fecha
        assert.strictEqual((await peticion('POST', '/iniciarSesion',
            { correo: PELIN.correo, contrasena: PELIN.contrasena })).codigo, 200);
        const despues = await peticion('GET', '/usuarios?orden=nombre&sentido=asc', undefined, admin.token);
        assert.ok(despues.cuerpo.usuarios.every((u) => u.ultimaConexion !== null));

        const mal = await peticion('GET', '/usuarios?orden=correo&sentido=abajo', undefined, admin.token);
        assert.strictEqual(mal.codigo, 400);
        assert.deepStrictEqual(mal.cuerpo.campos, ['orden', 'sentido']);
    });

    // --- alertas del perfil (T010) -------------------------------------------

    it('POST /cambiarAlertas con sesión: 204 y GET /usuarioActual devuelve el valor nuevo', async function () {
        const { cuerpo } = await peticion('POST', '/registrarUsuario', PELIN);
        assert.strictEqual((await peticion('GET', '/usuarioActual', undefined, cuerpo.token)).cuerpo.alertas, true);
        const r = await peticion('POST', '/cambiarAlertas', { alertas: false }, cuerpo.token);
        assert.strictEqual(r.codigo, 204);
        assert.strictEqual((await peticion('GET', '/usuarioActual', undefined, cuerpo.token)).cuerpo.alertas, false);
    });

    it('POST /cambiarAlertas sin sesión: 401 · con un valor no válido: 400', async function () {
        assert.strictEqual((await peticion('POST', '/cambiarAlertas', { alertas: false })).codigo, 401);
        const { cuerpo } = await peticion('POST', '/registrarUsuario', PELIN);
        assert.strictEqual((await peticion('POST', '/cambiarAlertas', { alertas: 'si' }, cuerpo.token)).codigo, 400);
    });

    // --- editar mis datos y foto (T010) --------------------------------------

    it('POST /actualizarDatos: 200 con los datos nuevos · 400 · 409 · 401', async function () {
        const { cuerpo } = await peticion('POST', '/registrarUsuario', PELIN);
        await peticion('POST', '/registrarUsuario', { ...PELIN, correo: 'ana@aeris.es' });
        const r = await peticion('POST', '/actualizarDatos',
            { nombre: 'Pelin', apellidos: 'Kaynak Demir', correo: 'pelin.k@aeris.es' }, cuerpo.token);
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(r.cuerpo.correo, 'pelin.k@aeris.es');
        const mal = await peticion('POST', '/actualizarDatos', { nombre: '', apellidos: 'K', correo: 'x' }, cuerpo.token);
        assert.strictEqual(mal.codigo, 400);
        assert.deepStrictEqual(mal.cuerpo.campos, ['nombre', 'correo']);
        assert.strictEqual((await peticion('POST', '/actualizarDatos',
            { nombre: 'Pelin', apellidos: 'Kaynak', correo: 'ana@aeris.es' }, cuerpo.token)).codigo, 409);
        assert.strictEqual((await peticion('POST', '/actualizarDatos', { nombre: 'Pelin' })).codigo, 401);
    });

    it('POST /cambiarContrasenya: 200 con token nuevo · 403 actual incorrecta · 400 débil', async function () {
        const { cuerpo } = await peticion('POST', '/registrarUsuario', PELIN);
        assert.strictEqual((await peticion('POST', '/cambiarContrasenya',
            { contrasenaActual: 'mal12345', contrasenaNueva: 'Ozono2027!' }, cuerpo.token)).codigo, 403);
        assert.strictEqual((await peticion('POST', '/cambiarContrasenya',
            { contrasenaActual: PELIN.contrasena, contrasenaNueva: 'corta' }, cuerpo.token)).codigo, 400);
        const r = await peticion('POST', '/cambiarContrasenya',
            { contrasenaActual: PELIN.contrasena, contrasenaNueva: 'Ozono2027!' }, cuerpo.token);
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual((await peticion('GET', '/usuarioActual', undefined, r.cuerpo.token)).codigo, 200);
        assert.strictEqual((await peticion('GET', '/usuarioActual', undefined, cuerpo.token)).codigo, 401);
    });

    it('POST /cambiarFoto: 204 y GET /usuarioActual la devuelve · 400 si no es imagen', async function () {
        const { cuerpo } = await peticion('POST', '/registrarUsuario', PELIN);
        const foto = '/9j/' + 'A'.repeat(40000);    // tamaño de una foto real de 256x256
        assert.strictEqual((await peticion('POST', '/cambiarFoto', { foto }, cuerpo.token)).codigo, 204);
        assert.strictEqual((await peticion('GET', '/usuarioActual', undefined, cuerpo.token)).cuerpo.foto, foto);
        assert.strictEqual((await peticion('POST', '/cambiarFoto', { foto: 'no es una foto' }, cuerpo.token)).codigo, 400);
        assert.strictEqual((await peticion('POST', '/cambiarFoto', {}, cuerpo.token)).codigo, 400);
    });

    it('POST /registrarUsuario con contraseña débil: 400 con el texto de las normas (T001)', async function () {
        const r = await peticion('POST', '/registrarUsuario', { ...PELIN, contrasena: 'Pelin2026!' });
        assert.strictEqual(r.codigo, 400);
        assert.deepStrictEqual(r.cuerpo.campos, ['contrasena']);
        assert.match(r.cuerpo.mensajeContrasena, /^La contraseña debe tener al menos 8 caracteres/);
    });

    it('POST /cambiarContrasenya dos veces seguidas: 429 con la hora en que se podrá (T001)', async function () {
        const { cuerpo } = await peticion('POST', '/registrarUsuario', PELIN);
        const r = await peticion('POST', '/cambiarContrasenya',
            { contrasenaActual: PELIN.contrasena, contrasenaNueva: 'Ozono2027!' }, cuerpo.token);
        const otra = await peticion('POST', '/cambiarContrasenya',
            { contrasenaActual: 'Ozono2027!', contrasenaNueva: 'Nueva2026!' }, r.cuerpo.token);
        assert.strictEqual(otra.codigo, 429);
        assert.match(otra.cuerpo.error, /Podrás volver a cambiarla/);
        assert.ok(!Number.isNaN(Date.parse(otra.cuerpo.disponibleDesde)));
    });

    it('POST /solicitarRecuperacion más de 3 veces en una hora: 429 (T001)', async function () {
        await peticion('POST', '/registrarUsuario', PELIN);
        for (let i = 0; i < 3; i++) {
            assert.strictEqual((await peticion('POST', '/solicitarRecuperacion', { correo: 'pelin@aeris.es' })).codigo, 200);
        }
        const r = await peticion('POST', '/solicitarRecuperacion', { correo: 'pelin@aeris.es' });
        assert.strictEqual(r.codigo, 429);
        assert.match(r.cuerpo.error, /Podrás pedir otro/);
        assert.strictEqual(correos.length, 3);
    });

    // --- recuperación de contraseña -----------------------------------------

    it('POST /solicitarRecuperacion con un correo registrado: 200 y envía el enlace', async function () {
        await peticion('POST', '/registrarUsuario', PELIN);
        const r = await peticion('POST', '/solicitarRecuperacion', { correo: 'pelin@aeris.es' });
        assert.strictEqual(r.codigo, 200);
        assert.strictEqual(correos.length, 1);
        assert.match(correos[0].texto, /restablecer\.html\?token=[\w-]+\.[\w-]+/);
    });

    it('POST /solicitarRecuperacion con un correo no registrado: 404 y no envía nada', async function () {
        const r = await peticion('POST', '/solicitarRecuperacion', { correo: 'nadie@aeris.es' });
        assert.strictEqual(r.codigo, 404);
        assert.strictEqual(r.cuerpo.error, 'No hay ninguna cuenta con este correo');
        assert.strictEqual(correos.length, 0);
    });

    it('POST /solicitarRecuperacion con un correo mal formado: 400', async function () {
        assert.strictEqual((await peticion('POST', '/solicitarRecuperacion', { correo: 'pelin@' })).codigo, 400);
        assert.strictEqual(correos.length, 0);
    });

    it('POST /restablecerContrasenya: 204, la nueva contraseña funciona y el enlace no se puede repetir', async function () {
        await peticion('POST', '/registrarUsuario', PELIN);
        await peticion('POST', '/solicitarRecuperacion', { correo: 'pelin@aeris.es' });
        const token = correos[0].texto.match(/token=(\S+)/)[1];

        assert.strictEqual((await peticion('POST', '/restablecerContrasenya', { token, contrasena: 'Nueva2026!' })).codigo, 204);
        assert.strictEqual((await peticion('POST', '/iniciarSesion', { correo: 'pelin@aeris.es', contrasena: 'Nueva2026!' })).codigo, 200);
        assert.strictEqual((await peticion('POST', '/restablecerContrasenya', { token, contrasena: 'Distinta2026!' })).codigo, 400);
    });

    it('GET /privacidad.html: el servidor publica la política de privacidad (T003)', async function () {
        const r = await fetch(url + '/privacidad.html');
        assert.strictEqual(r.status, 200);
        assert.match(r.headers.get('content-type'), /text\/html/);
        assert.ok((await r.text()).includes('Política de privacidad de AERIS'));
    });

    it('GET /restablecer.html: el servidor sirve la página del enlace de recuperación', async function () {
        const r = await fetch(url + '/restablecer.html');
        assert.strictEqual(r.status, 200);
        assert.match(r.headers.get('content-type'), /text\/html/);
        assert.ok((await r.text()).includes('js/logica_real.js'));
        // la llamada al servidor está en el JS de la web (web pública actualizada)
        const js = await fetch(url + '/js/logica_real.js');
        assert.strictEqual(js.status, 200);
        assert.ok((await js.text()).includes('/restablecerContrasenya'));
    });

    // --- Autorizacion.extraerToken ------------------------------------------

    it('extraerToken() solo acepta "Bearer <token>"', function () {
        assert.strictEqual(extraerToken('Bearer abc'), 'abc');
        assert.strictEqual(extraerToken('bearer   abc '), 'abc');
        assert.strictEqual(extraerToken('abc'), null);
        assert.strictEqual(extraerToken(undefined), null);
    });
});