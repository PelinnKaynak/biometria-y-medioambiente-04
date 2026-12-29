// ---------------------------------------------------------------------------
// Fichero:     Logica.js
// Descripción: Lógica de negocio de usuarios y autenticación: registro,
//              inicio de sesión, comprobación de la sesión y del rol, y
//              recuperación de la contraseña, y el aviso de alertas del
//              perfil, la edición de los datos y la foto (T010), y la
//              vinculación de sensores confirmada por correo (T005), y los
//              datos de la página Mi cuenta (T024). El inicio de sesión con
//              huella (T023) está en Huellas.js y AERIS Premium (T002 del
//              Sprint 4) en Premium.js. Las incidencias (T041)
//              están en Incidencias.js, las mediciones (T017) en
//              Mediciones.js, los nodos del panel (T021) en Nodos.js y los
//              lugares (T046) en Lugares.js. Es la única parte que habla con
//              la base de datos (MySQL, tablas Usuarios, Sensores,
//              Contaminantes, Mediciones y Lugares). Las sesiones y los enlaces de
//              recuperación y de vinculación son tokens firmados: no usan tablas.
//              Diseño en doc/logica_design.md. Tarea T016 · H001, H002.
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const mysql = require('mysql2/promise');
const Seguridad = require('./Seguridad');
const Validador = require('./ValidadorUsuario');
const { crearCorreoBienvenida } = require('./CorreoBienvenida');
const { crearCorreoRecuperacion } = require('./CorreoRecuperacion');
const { crearCorreoVinculacion } = require('./CorreoVinculacion');
const { crearCorreoDesvinculacion } = require('./CorreoDesvinculacion');
const { Incidencias } = require('./Incidencias');
const { Mediciones } = require('./Mediciones');
const { Nodos } = require('./Nodos');
const { Lugares } = require('./Lugares');
const { Mapa } = require('./Mapa');
const { EstacionesOficiales } = require('./EstacionesOficiales');
const { Usuarios } = require('./Usuarios');
const { Huellas } = require('./Huellas');
const { Contaminantes } = require('./Contaminantes');
const { Premium, estaActivo } = require('./Premium');
const MiCuenta = require('./MiCuenta');

function obtenerRoles(usuario) {
    return {
        esAdministrador: Boolean(usuario.esAdministrador),
        esTecnico: Boolean(usuario.esTecnico),
        esPortador: Boolean(usuario.esPortador)
    };
}

function obtenerRolCompatible(roles) {
    if (roles.esAdministrador) return 'administrador';
    if (roles.esTecnico) return 'tecnico';
    if (roles.esPortador) return 'portador';
    return 'ciudadano';
}
// rol de quien se registra desde la app
const DURACION_SESION_SEGUNDOS = 30 * 24 * 60 * 60;      // 30 días
const DURACION_RECUPERACION_SEGUNDOS = 30 * 60;          // 30 minutos (criterio de T003)
const TIPO_SESION = 'sesion';
const TIPO_RECUPERACION = 'recuperacion';
const TIPO_VINCULACION = 'vinculacion';
const DURACION_VINCULACION_SEGUNDOS = 48 * 60 * 60;     // 48 horas (diseño de Figma)
const ESTADO_PENDIENTE = 'pendiente';
const ESTADO_CONFIRMADA = 'confirmada';
const ESTADO_RECHAZADA = 'rechazada';

// ---------------------------------------------------------------------------
// ErrorLogica: error con un código que el servidor REST traduce a HTTP.
//   codigo ∈ { DATOS_NO_VALIDOS, CORREO_YA_REGISTRADO, CORREO_NO_REGISTRADO,
//              CREDENCIALES_INCORRECTAS, TOKEN_NO_VALIDO,
//              SENSOR_NO_REGISTRADO, SENSOR_YA_VINCULADO, SIN_SOLICITUD,
//              INCIDENCIA_NO_EXISTE, SENSOR_NO_ES_TUYO, SIN_SENSOR, SIN_MEDICIONES,
//              USUARIO_NO_EXISTE, NO_PUEDE_QUITAR_ADMIN_PROPIO, NO_PUEDE_DARSE_DE_BAJA,
//              HUELLA_NO_VALIDA }
// ---------------------------------------------------------------------------
class ErrorLogica extends Error {
    // datos: campos que se añaden a la respuesta de error (p. ej. disponibleDesde)
    constructor(codigo, mensaje, campos = [], datos = {}) {
        super(mensaje);
        this.name = 'ErrorLogica';
        this.codigo = codigo;
        this.campos = campos;
        this.datos = datos;
    }
}

const TAMANYO_MAXIMO_FOTO = 200000;     // caracteres en base64 (unos 150 KB)
const MENSAJE_CONTRASENA_IGUAL = 'La contraseña nueva tiene que ser distinta de la actual';
// Límites para no cambiar la contraseña continuamente (T001, pedido por el PO)
const HORAS_ENTRE_CAMBIOS_CONTRASENA = 24;
const MAXIMO_RECUPERACIONES_POR_HORA = 3;
const MS_POR_HORA = 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// foto: Texto --> esFotoValida() --> V/F
// What it does: true if it is base64 text of a JPEG ("/9j/") or a PNG
//               ("iVBOR") that is not too big.
// ---------------------------------------------------------------------------
function esFotoValida(foto) {
    return typeof foto === 'string'
        && foto.length > 0 && foto.length <= TAMANYO_MAXIMO_FOTO
        && /^[A-Za-z0-9+/]+={0,2}$/.test(foto)
        && (foto.startsWith('/9j/') || foto.startsWith('iVBOR'));
}

// ---------------------------------------------------------------------------
// correo: Texto --> ocultarCorreo() --> Texto
// What it does: keeps the first letter and the domain:
//               «pkaynak@upv.edu.es» -> «p•••••@upv.edu.es». The app only
//               sees this, never the buyer's full e-mail.
// ---------------------------------------------------------------------------
function ocultarCorreo(correo) {
    const arroba = String(correo || '').indexOf('@');
    return arroba > 0 ? correo[0] + '•••••' + correo.substring(arroba) : '•••••';
}

// ---------------------------------------------------------------------------
// Logica class: business logic of users and authentication.
// ---------------------------------------------------------------------------
class Logica {

    // -----------------------------------------------------------------------
    // conexion: Pool, enviarCorreo: Función, urlRestablecer: Texto, claveTokens: Texto,
    // urlVinculacion: Texto
    //     --> constructor()
    // What it does: keeps the BD connection, the function that sends emails,
    //               the web page that opens the recovery link, the secret
    //               key that signs the tokens and the address of the links
    //               of the linking e-mail (by default, /responderVinculacion
    //               on the same server as urlRestablecer). Use Logica.crear()
    //               instead of new.
    // -----------------------------------------------------------------------
    constructor(conexion, enviarCorreo, urlRestablecer, claveTokens, urlVinculacion) {
        this.conexion = conexion;
        this.enviarCorreo = enviarCorreo;
        this.urlRestablecer = urlRestablecer;
        this.claveTokens = claveTokens;
        this.urlVinculacion = urlVinculacion || `${new URL(urlRestablecer).origin}/responderVinculacion`;
        this.incidencias = new Incidencias(this);     // T041: logica.incidencias.crear(…), …
        this.mediciones = new Mediciones(this);       // T017: logica.mediciones.guardar(…), …
        this.nodos = new Nodos(this);                 // T021: logica.nodos.buscar(…), …
        this.lugares = new Lugares(this);             // T046: CRUD y exposición interpolada.
        this.mapa = new Mapa(this);                   // T009: mapa de puntos e interpolado.
        this.estacionesOficiales = new EstacionesOficiales(this);   // T033: datos de la GVA.
        this.usuarios = new Usuarios(this);           // T027: gestión de cuentas del panel.
        this.huellas = new Huellas(this);             // T023: entrar con la huella del móvil.
        this.contaminantes = new Contaminantes(this); // T010: información de contaminantes y umbral de alerta.
        this.premium = new Premium(this);             // T002 (Sprint 4): AERIS Premium con pago simulado.
    }

    // -----------------------------------------------------------------------
    // configBD: { host, port, user, password, database },
    // enviarCorreo: ( destinatario: Texto, asunto: Texto, texto: Texto, extra ) --> Promesa,
    // urlRestablecer: Texto, claveTokens: Texto, urlVinculacion: Texto (opcional)
    //     --> crear() --> Logica
    // What it does: opens the connection pool, checks that the BD answers and
    //               returns the Logica object.
    // -----------------------------------------------------------------------
    static async crear(configBD, enviarCorreo, urlRestablecer, claveTokens, urlVinculacion) {
        if (Validador.estaVacio(claveTokens)) {
            throw new Error('Falta la clave para firmar los tokens');
        }
        // timezone 'Z': las fechas de la BD están en UTC
        const conexion = mysql.createPool({ ...configBD, timezone: 'Z', waitForConnections: true, connectionLimit: 10 });
        await conexion.query('SELECT 1');
        return new Logica(conexion, enviarCorreo, urlRestablecer, claveTokens, urlVinculacion);
    }

    // -----------------------------------------------------------------------
    // --> cerrar() -->
    // What it does: closes the connection pool.
    // -----------------------------------------------------------------------
    async cerrar() {
        await this.conexion.end();
    }

    // -----------------------------------------------------------------------
    // nombre: Texto, apellidos: Texto, correo: Texto, contrasena: Texto,
    // privacidadAceptada: V/F, mayorDe14: V/F --> registrarUsuario() --> SesionIniciada
    // What it does: checks the data (privacidadAceptada and mayorDe14 must be
    //               exactly true: T003 and the minimum age of 14 of the privacy
    //               policy), saves the user with the password hash and the date
    //               when he accepted the privacy policy
    //               (ciudadano, sin permisos adicionales), opens a session and sends him the
    //               welcome email in the background (if it fails, the sign-up
    //               still works). Throws DATOS_NO_VALIDOS or CORREO_YA_REGISTRADO.
    // -----------------------------------------------------------------------
    async registrarUsuario(nombre, apellidos, correo, contrasena, privacidadAceptada, mayorDe14) {
        const erroneos = Validador.validarRegistro(nombre, apellidos, correo, contrasena);
        if (privacidadAceptada !== true) {
            erroneos.push('privacidadAceptada');
        }
        if (mayorDe14 !== true) {
            erroneos.push('mayorDe14');
        }
        if (erroneos.length > 0) {
            throw errorDatos('Datos de registro no válidos', erroneos);
        }

        const hash = await Seguridad.calcularHash(contrasena);
        let idUsuario;
        try {
            const [resultado] = await this.conexion.execute(
                `INSERT INTO Usuarios (nombre, apellidos, email, passwordHash, esAdministrador, esTecnico, esPortador,
                                       fechaAceptacionPrivacidad)
                 VALUES (?, ?, ?, ?, FALSE, FALSE, FALSE, UTC_TIMESTAMP())`,
                [nombre.trim(), apellidos.trim(), Validador.normalizarCorreo(correo), hash]);
            idUsuario = resultado.insertId;
        } catch (error) {
            if (error.code === 'ER_DUP_ENTRY') {
                throw new ErrorLogica('CORREO_YA_REGISTRADO', 'El correo ya tiene una cuenta');
            }
            throw error;
        }

        const sesion = await this.crearSesion(idUsuario);
        this.enviarBienvenida(Validador.normalizarCorreo(correo), nombre.trim());   // sin esperar
        return sesion;
    }

    // -----------------------------------------------------------------------
    // correo: Texto, nombre: Texto --> enviarBienvenida() --> Promesa
    // What it does: sends the welcome email (logos of SenseTech and AERIS and
    //               what the app can do). An error is only written in the
    //               server console: it never stops the sign-up.
    // -----------------------------------------------------------------------
    enviarBienvenida(correo, nombre) {
        const mensaje = crearCorreoBienvenida(nombre);
        return Promise.resolve()
            .then(() => this.enviarCorreo(correo, mensaje.asunto, mensaje.texto,
                { html: mensaje.html, adjuntos: mensaje.adjuntos }))
            .catch((error) => console.error(`No se ha podido enviar la bienvenida a ${correo}:`, error.message));
    }

    // -----------------------------------------------------------------------
    // correo: Texto, contrasena: Texto --> iniciarSesion() --> SesionIniciada
    // What it does: opens a session if the email and the password are right.
    //               Throws CREDENCIALES_INCORRECTAS (same error if the email
    //               does not exist, so nobody can find out which emails exist).
    // -----------------------------------------------------------------------
    async iniciarSesion(correo, contrasena) {
        if (Validador.estaVacio(correo) || typeof contrasena !== 'string' || contrasena.length === 0) {
            throw new ErrorLogica('CREDENCIALES_INCORRECTAS', 'Correo o contraseña incorrectos');
        }
        const [filas] = await this.conexion.execute(
            "SELECT idUsuario, passwordHash FROM Usuarios WHERE email = ? AND estado = 'activo'",
            [Validador.normalizarCorreo(correo)]);

        const correcta = filas.length === 1
            && await Seguridad.comprobarContrasenya(contrasena, filas[0].passwordHash);
        if (!correcta) {
            throw new ErrorLogica('CREDENCIALES_INCORRECTAS', 'Correo o contraseña incorrectos');
        }
        return this.crearSesion(filas[0].idUsuario);
    }

    // -----------------------------------------------------------------------
    // token: Texto --> comprobarSesion() --> UsuarioSesion | null
    // What it does: returns { idUsuario, rol } if the token is a session token
    //               signed by this server, not expired, and the password has
    //               not changed since; null if not. The rol is read from the
    //               BD, so a rol change counts at once.
    // -----------------------------------------------------------------------
    async comprobarSesion(token) {
        const usuario = await this.leerTokenDeUsuario(token, TIPO_SESION);

        return usuario ? {
            idUsuario: usuario.idUsuario,
            rol: obtenerRolCompatible(obtenerRoles(usuario)),
            ...obtenerRoles(usuario)
        } : null;

    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> obtenerUsuario() --> DatosUsuario | null
    // What it does: returns the user's data (never the password hash) and
    //               his linked sensor: sensor (its name) and numeroSerie,
    //               that the app needs to keep only the Bluetooth packets of
    //               that sensor (T017). Both null if he has no sensor.
    // -----------------------------------------------------------------------
    async obtenerUsuario(idUsuario) {
        const [filas] = await this.conexion.execute(
            `SELECT idUsuario, nombre, apellidos, email, esAdministrador, esTecnico, esPortador, fechaAlta, alertas, premiumHasta, foto
            FROM Usuarios WHERE idUsuario = ?`,
            [idUsuario]);
        if (filas.length !== 1) {
            return null;
        }
        const f = filas[0];
        const [sensores] = await this.conexion.execute(
            'SELECT nombre, numeroSerie FROM Sensores WHERE idUsuario = ? ORDER BY idSensor LIMIT 1', [idUsuario]);
        const sensor = sensores[0];
        return {
            idUsuario: f.idUsuario, nombre: f.nombre, apellidos: f.apellidos,

            correo: f.email, rol: obtenerRolCompatible(obtenerRoles(f)), ...obtenerRoles(f), fechaAlta: f.fechaAlta,

            alertas: Boolean(f.alertas), premiumHasta: f.premiumHasta, premium: estaActivo(f.premiumHasta), foto: f.foto,
            sensor: sensor ? sensor.nombre : null, numeroSerie: sensor ? sensor.numeroSerie : null
        };
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, nombre: Texto, apellidos: Texto, correo: Texto
    //     --> actualizarDatos() --> DatosBasicos
    // What it does: changes the name, surname and email of the user (same
    //               rules as the sign-up) and returns { nombre, apellidos,
    //               correo }. Throws DATOS_NO_VALIDOS (with the wrong fields)
    //               or CORREO_YA_REGISTRADO if another account has that email.
    // -----------------------------------------------------------------------
    async actualizarDatos(idUsuario, nombre, apellidos, correo) {
        const erroneos = [];
        if (!Validador.esNombreValido(nombre, 50)) erroneos.push('nombre');
        if (!Validador.esNombreValido(apellidos, 100)) erroneos.push('apellidos');
        if (!Validador.esCorreoValido(correo)) erroneos.push('correo');
        if (erroneos.length > 0) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', 'Datos no válidos', erroneos);
        }
        const datos = {
            nombre: nombre.trim(), apellidos: apellidos.trim(), correo: Validador.normalizarCorreo(correo)
        };
        try {
            await this.conexion.execute(
                'UPDATE Usuarios SET nombre = ?, apellidos = ?, email = ? WHERE idUsuario = ?',
                [datos.nombre, datos.apellidos, datos.correo, idUsuario]);
        } catch (error) {
            if (error.code === 'ER_DUP_ENTRY') {
                throw new ErrorLogica('CORREO_YA_REGISTRADO', 'El correo ya tiene una cuenta');
            }
            throw error;
        }
        return datos;
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, contrasenaActual: Texto, contrasenaNueva: Texto
    //     --> cambiarContrasenya() --> SesionIniciada
    // What it does: changes the password if the current one is right. The old
    //               session tokens stop working (other phones are logged out),
    //               so it returns a new session for this phone.
    //               Throws DATOS_NO_VALIDOS (the new one breaks the rules or is
    //               the same), CONTRASENA_INCORRECTA (the current one is wrong)
    //               or CAMBIO_DEMASIADO_PRONTO (changed less than 24 h ago).
    // -----------------------------------------------------------------------
    async cambiarContrasenya(idUsuario, contrasenaActual, contrasenaNueva) {
        const [filas] = await this.conexion.execute(
            `SELECT nombre, apellidos, email, passwordHash, fechaCambioContrasena
               FROM Usuarios WHERE idUsuario = ?`, [idUsuario]);
        const usuario = filas[0] || {};
        if (!Validador.esContrasenaSegura(contrasenaNueva,
            { nombre: usuario.nombre, apellidos: usuario.apellidos, correo: usuario.email })) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', Validador.MENSAJE_CONTRASENA, ['contrasenaNueva']);
        }
        const correcta = filas.length === 1 && typeof contrasenaActual === 'string'
            && await Seguridad.comprobarContrasenya(contrasenaActual, usuario.passwordHash);
        if (!correcta) {
            throw new ErrorLogica('CONTRASENA_INCORRECTA', 'La contraseña actual no es correcta');
        }
        comprobarPlazoCambio(usuario.fechaCambioContrasena, new Date());
        if (contrasenaNueva === contrasenaActual) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', MENSAJE_CONTRASENA_IGUAL, ['contrasenaNueva']);
        }
        const hash = await Seguridad.calcularHash(contrasenaNueva);
        await this.conexion.execute(
            'UPDATE Usuarios SET passwordHash = ?, fechaCambioContrasena = UTC_TIMESTAMP() WHERE idUsuario = ?',
            [hash, idUsuario]);
        return this.crearSesion(idUsuario);
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, foto: Texto | null --> cambiarFoto() -->
    // What it does: saves the profile photo (a JPEG or PNG in base64, at most
    //               TAMANYO_MAXIMO_FOTO characters), or deletes it with null.
    //               Throws DATOS_NO_VALIDOS if it is not a valid image.
    // -----------------------------------------------------------------------
    async cambiarFoto(idUsuario, foto) {
        if (foto !== null && !esFotoValida(foto)) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', 'La foto no es válida', ['foto']);
        }
        await this.conexion.execute('UPDATE Usuarios SET foto = ? WHERE idUsuario = ?', [foto, idUsuario]);
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, alertas: V/F --> cambiarAlertas() -->
    // What it does: saves if the user wants to receive notifications
    //               (column alertas). Throws DATOS_NO_VALIDOS if alertas is
    //               not true or false. Used by the Perfil screen (T010).
    // -----------------------------------------------------------------------
    async cambiarAlertas(idUsuario, alertas) {
        if (typeof alertas !== 'boolean') {
            throw new ErrorLogica('DATOS_NO_VALIDOS', 'alertas tiene que ser true o false', ['alertas']);
        }
        await this.conexion.execute('UPDATE Usuarios SET alertas = ? WHERE idUsuario = ?',
            [alertas, idUsuario]);
    }

    // T012: incluye el estado de lectura almacenado en el servidor.
    // Conserva el contrato paginado que ya consumen la app y la web.
    async listarAvisos(idUsuario, desdeId = 0) {
        if (!Number.isSafeInteger(desdeId) || desdeId < 0) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', 'desdeId no es válido', ['desdeId']);
        }

        const [avisos] = await this.conexion.execute(
            `SELECT idAviso, tipo, contaminante, valor, unidad, zona,
                latitud, longitud, fechaCreacion, leido
           FROM Avisos
          WHERE idUsuario = ? AND idAviso > ?
          ORDER BY idAviso
          LIMIT 100`,
            [idUsuario, desdeId]
        );

        return avisos;
    }

    // T012: contador global, sin límite de paginación.
    async contarAvisosSinLeer(idUsuario) {
        const [[fila]] = await this.conexion.execute(
            'SELECT COUNT(*) AS sinLeer FROM Avisos WHERE idUsuario = ? AND leido = FALSE',
            [idUsuario]
        );
        return Number(fila.sinLeer);
    }

    // T012: actualización idempotente y aislada por usuario.
    // Un ID inexistente o ajeno no se modifica ni revela si existe.
    async marcarAvisosLeidos(idUsuario, ids) {
        const MAX_IDS = 1000; // la web puede marcar hasta 10 paginas de 100
        if (!Array.isArray(ids) || ids.length > MAX_IDS ||
            ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
            throw new ErrorLogica('DATOS_NO_VALIDOS',
                'ids debe ser una lista de hasta 1000 identificadores positivos', ['ids']);
        }
        const unicos = [...new Set(ids)];
        if (unicos.length === 0) return;

        const marcadores = unicos.map(() => '?').join(', ');
        await this.conexion.execute(
            `UPDATE Avisos SET leido = TRUE WHERE idUsuario = ? AND idAviso IN (${marcadores})`,
            [idUsuario, ...unicos]
        );
    }

    // -----------------------------------------------------------------------
    // correo: Texto --> solicitarRecuperacion() -->
    // What it does: if the email has an account, makes a signed recovery token
    //               (30 minutes) and sends the link by email.
    //               Throws DATOS_NO_VALIDOS if the email is not valid and
    //               CORREO_NO_REGISTRADO if it has no account (no email is sent).
    //               At most 3 links per hour to the same email: the 4th
    //               throws DEMASIADAS_RECUPERACIONES (T001).
    // -----------------------------------------------------------------------
    async solicitarRecuperacion(correo) {
        if (!Validador.esCorreoValido(correo)) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', 'El correo no tiene un formato válido', ['correo']);
        }
        const correoNormalizado = Validador.normalizarCorreo(correo);
        const [filas] = await this.conexion.execute(
            'SELECT idUsuario, nombre, passwordHash FROM Usuarios WHERE email = ?', [correoNormalizado]);
        if (filas.length !== 1) {
            throw new ErrorLogica('CORREO_NO_REGISTRADO', 'No hay ninguna cuenta con este correo');
        }
        await this.contarRecuperacion(filas[0].idUsuario, new Date());

        const token = this.crearToken(filas[0], TIPO_RECUPERACION, DURACION_RECUPERACION_SEGUNDOS);
        const enlace = `${this.urlRestablecer}?token=${token}`;
        const mensaje = crearCorreoRecuperacion(filas[0].nombre, enlace, DURACION_RECUPERACION_SEGUNDOS / 60);
        await this.enviarCorreo(correoNormalizado, mensaje.asunto, mensaje.texto,
            { html: mensaje.html, adjuntos: mensaje.adjuntos });
    }

    // -----------------------------------------------------------------------
    // token: Texto, contrasenaNueva: Texto --> restablecerContrasenya() -->
    // What it does: changes the password if the link token is valid and not
    //               expired and the new one is not the same as the current one. As the password changes, the same link cannot be
    //               used again and all the open sessions stop working.
    //               Throws DATOS_NO_VALIDOS, TOKEN_NO_VALIDO or
    //               CAMBIO_DEMASIADO_PRONTO (changed less than 24 h ago).
    // -----------------------------------------------------------------------
    async restablecerContrasenya(token, contrasenaNueva) {
        if (!Validador.esContrasenaSegura(contrasenaNueva)) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', Validador.MENSAJE_CONTRASENA, ['contrasena']);
        }
        const usuario = await this.leerTokenDeUsuario(token, TIPO_RECUPERACION);
        if (!usuario) {
            throw new ErrorLogica('TOKEN_NO_VALIDO', 'El enlace no es válido o ha caducado');
        }
        const [[datos]] = await this.conexion.execute(
            'SELECT nombre, apellidos, email, fechaCambioContrasena FROM Usuarios WHERE idUsuario = ?',
            [usuario.idUsuario]);
        if (!Validador.esContrasenaSegura(contrasenaNueva,
            { nombre: datos.nombre, apellidos: datos.apellidos, correo: datos.email })) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', Validador.MENSAJE_CONTRASENA, ['contrasena']);
        }
        comprobarPlazoCambio(datos.fechaCambioContrasena, new Date());
        if (await Seguridad.comprobarContrasenya(contrasenaNueva, usuario.passwordHash)) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', MENSAJE_CONTRASENA_IGUAL, ['contrasena']);
        }
        const hash = await Seguridad.calcularHash(contrasenaNueva);
        // Una cuenta creada desde el panel (pendiente) queda activa al elegir su contraseña
        await this.conexion.execute(
            `UPDATE Usuarios SET passwordHash = ?, fechaCambioContrasena = UTC_TIMESTAMP(),
                    estado = CASE WHEN estado = 'pendiente' THEN 'activo' ELSE estado END
              WHERE idUsuario = ?`,
            [hash, usuario.idUsuario]);
    }

    // =======================================================================
    // Vinculación de sensores confirmada por correo (T005)
    // =======================================================================

    // -----------------------------------------------------------------------
    // idUsuario: N, numeroSerie: Texto, sensibilidad: R | null
    //     --> solicitarVinculacion() --> Solicitud
    // Solicitud = { numeroSerie, correoComprador (oculto), estado, fecha }
    // What it does: the user has scanned the label of a sensor. Saves the
    //               request in the sensor (pending, with the date) and sends
    //               the e-mail to whoever bought it (correoCompra), with a
    //               link to confirm and another to reject (48 h). If the
    //               sensor is already his, answers «confirmada» without
    //               sending anything. If the e-mail fails it is only written
    //               in the console: the request stays and can be re-sent.
    //               Throws DATOS_NO_VALIDOS (serial is not 12 digits or the
    //               sensitivity is not a number), SENSOR_NO_REGISTRADO or
    //               SENSOR_YA_VINCULADO (it belongs to another account).
    // -----------------------------------------------------------------------
    async solicitarVinculacion(idUsuario, numeroSerie, sensibilidad) {
        const serie = String(numeroSerie || '').trim();
        if (!/^\d{12}$/.test(serie)) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', 'El número de serie no es válido', ['numeroSerie']);
        }
        if (sensibilidad !== undefined && sensibilidad !== null
            && (typeof sensibilidad !== 'number' || !Number.isFinite(sensibilidad))) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', 'La sensibilidad no es válida', ['sensibilidad']);
        }
        const [filas] = await this.conexion.execute(
            'SELECT idSensor, numeroSerie, correoCompra, idUsuario FROM Sensores WHERE numeroSerie = ?', [serie]);
        if (filas.length !== 1) {
            throw new ErrorLogica('SENSOR_NO_REGISTRADO', 'Este sensor no está registrado');
        }
        const sensor = filas[0];
        if (sensor.idUsuario === idUsuario) {
            return {
                numeroSerie: serie, correoComprador: ocultarCorreo(sensor.correoCompra),
                estado: ESTADO_CONFIRMADA, fecha: new Date()
            };
        }
        if (sensor.idUsuario !== null) {
            throw new ErrorLogica('SENSOR_YA_VINCULADO', 'Este sensor ya está vinculado a otra cuenta');
        }
        const fecha = this.ahoraEnSegundos();
        await this.conexion.execute(
            `UPDATE Sensores SET sensibilidad = COALESCE(?, sensibilidad), idSolicitante = ?,
                    estadoSolicitud = ?, fechaSolicitud = ? WHERE idSensor = ?`,
            [typeof sensibilidad === 'number' ? sensibilidad : null, idUsuario, ESTADO_PENDIENTE, fecha, sensor.idSensor]);
        await this.enviarCorreoVinculacion(sensor, idUsuario, fecha);
        return {
            numeroSerie: serie, correoComprador: ocultarCorreo(sensor.correoCompra),
            estado: ESTADO_PENDIENTE, fecha
        };
    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> estadoVinculacion() --> Solicitud
    // What it does: the user's last request. A pending one older than 48 h
    //               counts as «rechazada» (the link has expired). Throws
    //               SIN_SOLICITUD if he has not asked for any.
    // -----------------------------------------------------------------------
    async estadoVinculacion(idUsuario) {
        const sensor = await this.ultimaSolicitud(idUsuario);
        if (!sensor) {
            throw new ErrorLogica('SIN_SOLICITUD', 'No has pedido vincular ningún sensor');
        }
        let estado = sensor.estadoSolicitud;
        if (estado === ESTADO_PENDIENTE && this.haCaducado(sensor.fechaSolicitud)) {
            estado = ESTADO_RECHAZADA;
        }
        return {
            numeroSerie: sensor.numeroSerie, correoComprador: ocultarCorreo(sensor.correoCompra),
            estado, fecha: sensor.fechaSolicitud
        };
    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> reenviarCorreoVinculacion() -->
    // What it does: sends the e-mail of the pending request again with a new
    //               date: the 48 h start again and the old links stop
    //               working. Throws SIN_SOLICITUD if there is no pending one.
    // -----------------------------------------------------------------------
    async reenviarCorreoVinculacion(idUsuario) {
        const sensor = await this.ultimaSolicitud(idUsuario);
        if (!sensor || sensor.estadoSolicitud !== ESTADO_PENDIENTE) {
            throw new ErrorLogica('SIN_SOLICITUD', 'No hay ninguna vinculación pendiente');
        }
        const fecha = this.ahoraEnSegundos();
        await this.conexion.execute('UPDATE Sensores SET fechaSolicitud = ? WHERE idSensor = ?',
            [fecha, sensor.idSensor]);
        await this.enviarCorreoVinculacion(sensor, idUsuario, fecha);
    }

    // -----------------------------------------------------------------------
    // token: Texto, acepta: V/F --> responderVinculacion() --> Respuesta
    // Respuesta = { estado, numeroSerie, nombreSolicitante }
    // What it does: the buyer has pressed a button of the e-mail. If the
    //               link is valid (signed, not expired, and it is the last
    //               e-mail of a request that is still pending), links the
    //               sensor to the user who asked (acepta) or rejects it.
    //               Throws TOKEN_NO_VALIDO otherwise.
    // -----------------------------------------------------------------------
    async responderVinculacion(token, acepta) {
        const datos = Seguridad.leerToken(token, this.claveTokens);
        if (!datos || datos.t !== TIPO_VINCULACION || !Number.isInteger(datos.s) || !Number.isInteger(datos.u)) {
            throw new ErrorLogica('TOKEN_NO_VALIDO', 'El enlace no es válido o ha caducado');
        }
        const conexion = await this.conexion.getConnection();
        let transaccionIniciada = false;
        try {
            await conexion.beginTransaction();
            transaccionIniciada = true;
            const [filas] = await conexion.execute(
                `SELECT s.idSensor, s.numeroSerie, s.idUsuario, s.idSolicitante, s.estadoSolicitud, s.fechaSolicitud,
                        u.nombre, u.apellidos
                   FROM Sensores s JOIN Usuarios u ON u.idUsuario = s.idSolicitante
                  WHERE s.idSensor = ? FOR UPDATE`, [datos.s]);
            const sensor = filas[0];
            if (!sensor || sensor.idSolicitante !== datos.u || sensor.estadoSolicitud !== ESTADO_PENDIENTE
                || Math.floor(sensor.fechaSolicitud.getTime() / 1000) !== datos.f || sensor.idUsuario !== null) {
                throw new ErrorLogica('TOKEN_NO_VALIDO', 'El enlace no es válido o ya se ha usado');
            }
            if (acepta) {
                await conexion.execute(
                    'UPDATE Sensores SET idUsuario = ?, estadoSolicitud = ? WHERE idSensor = ?',
                    [datos.u, ESTADO_CONFIRMADA, sensor.idSensor]);
                await conexion.execute(
                    'UPDATE Usuarios SET esPortador = TRUE WHERE idUsuario = ?',
                    [datos.u]
                );
            } else {
                await conexion.execute('UPDATE Sensores SET estadoSolicitud = ? WHERE idSensor = ?',
                    [ESTADO_RECHAZADA, sensor.idSensor]);
            }
            await conexion.commit();
            transaccionIniciada = false;
            return {
                estado: acepta ? ESTADO_CONFIRMADA : ESTADO_RECHAZADA,
                numeroSerie: sensor.numeroSerie, nombreSolicitante: `${sensor.nombre} ${sensor.apellidos}`
            };
        } catch (error) {
            if (transaccionIniciada) await conexion.rollback();
            throw error;
        } finally {
            conexion.release();
        }
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, ahora: Fecha (opcional) --> resumenCuenta() --> Resumen
    // Resumen = { nodo, ultimaSincronizacion, medicionesTotal, medicionesMes, medicionesMesAnterior,
    //             puntos, nivel, siguienteNivel, puntosSiguienteNivel,
    //             exposicionMedia, horasOzonoAlto, umbralAviso,
    //             lugares: [ Lugar ], ultimasMediciones: [ MedicionCuenta ] }
    // MedicionCuenta = { fecha, lugar, latitud, longitud, ozono }
    // What it does: the data of the web page Mi cuenta (T024 · H035), with
    //               the same keys as LogicaCuentaFake:
    //               - medicionesMes / medicionesMesAnterior: this calendar
    //                 month and the one before (UTC).
    //               - exposicionMedia: average ozone of the last 30 days
    //                 (null if there is none).
    //               - horasOzonoAlto: hours of the last 7 days with some
    //                 ozone value above the user's alert threshold
    //                 (umbralAlerta, or 180 µg/m³).
    //               - puntos: PROVISIONAL, one per saved measurement, until
    //                 MovimientosPuntos exists. The level comes from MiCuenta.
    //               - lugares: the user's saved places with current
    //                 interpolated ozone from recent sensor measurements.
    //               - ultimasMediciones: the last 4 ozone values, with the
    //                 coordinates as the place.
    //               Throws SIN_SENSOR if the user has no linked sensor and
    //               SIN_MEDICIONES if it has not sent anything yet.
    // -----------------------------------------------------------------------
    async resumenCuenta(idUsuario, ahora = new Date()) {
        const sensor = await this.sensorDelUsuario(idUsuario);
        const { inicioMes, inicioMesAnterior } = MiCuenta.limitesDeMes(ahora);

        const [[cuenta]] = await this.conexion.execute(
            `SELECT COUNT(*) AS total,
                    COALESCE(SUM(fechaHora >= ?), 0) AS mes,
                    COALESCE(SUM(fechaHora >= ? AND fechaHora < ?), 0) AS mesAnterior,
                    MAX(fechaHora) AS ultima
               FROM Mediciones WHERE idUsuario = ?`,
            [inicioMes, inicioMesAnterior, inicioMes, idUsuario]);
        if (Number(cuenta.total) === 0) {
            throw new ErrorLogica('SIN_MEDICIONES', 'Todavía no hay mediciones de tu sensor');
        }

        const [[usuario]] = await this.conexion.execute(
            'SELECT umbralAlerta FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
        const umbral = usuario && usuario.umbralAlerta !== null
            ? Number(usuario.umbralAlerta) : MiCuenta.UMBRAL_AVISO_POR_DEFECTO;
        const ozono = this.condicionOzono();

        const [[media]] = await this.conexion.execute(
            `SELECT AVG(valorMedicion) AS media FROM Mediciones
              WHERE idUsuario = ? AND ${ozono.sql} AND fechaHora >= ?`,
            [idUsuario, ...ozono.valores, MiCuenta.haceDias(ahora, MiCuenta.DIAS_EXPOSICION_MEDIA)]);

        const [[horas]] = await this.conexion.execute(
            `SELECT COUNT(DISTINCT DATE_FORMAT(fechaHora, '%Y-%m-%d %H')) AS horas FROM Mediciones
              WHERE idUsuario = ? AND ${ozono.sql} AND fechaHora >= ? AND valorMedicion > ?`,
            [idUsuario, ...ozono.valores, MiCuenta.haceDias(ahora, MiCuenta.DIAS_HORAS_ALTAS), umbral]);

        const [ultimas] = await this.conexion.execute(
            `SELECT fechaHora, valorMedicion, ST_Y(ubicacion) AS latitud, ST_X(ubicacion) AS longitud
               FROM Mediciones WHERE idUsuario = ? AND ${ozono.sql}
              ORDER BY fechaHora DESC, idMedicion DESC LIMIT ${MiCuenta.NUMERO_ULTIMAS_MEDICIONES}`,
            [idUsuario, ...ozono.valores]);

        const puntos = Number(cuenta.total);
        const lugares = await this.lugares.paraCuenta(idUsuario, ahora);
        return {
            nodo: sensor.numeroSerie,
            ultimaSincronizacion: sensor.ultimaConexion || cuenta.ultima,
            medicionesTotal: Number(cuenta.total),
            medicionesMes: Number(cuenta.mes),
            medicionesMesAnterior: Number(cuenta.mesAnterior),
            puntos,
            ...MiCuenta.nivelDePuntos(puntos),
            exposicionMedia: media.media === null ? null : Math.round(Number(media.media)),
            horasOzonoAlto: Number(horas.horas),
            umbralAviso: umbral,
            lugares,
            ultimasMediciones: ultimas.map((m) => ({
                fecha: m.fechaHora,
                lugar: MiCuenta.textoDelSitio(m.latitud, m.longitud),
                latitud: Number(m.latitud),
                longitud: Number(m.longitud),
                ozono: Number(m.valorMedicion)
            }))
        };
    }

    // -----------------------------------------------------------------------
    // idUsuario: N, periodo: Texto, ahora: Fecha (opcional) --> exposicion() --> [ PuntoExposicion ]
    // PuntoExposicion = { fecha: Fecha (ese día a las 12:00 UTC), ozono: R }
    // What it does: the average ozone of each day of the period
    //               (semana = 7 días, mes = 30, 3meses = 90) for the graph of
    //               Mi cuenta. Days without measurements are left out.
    //               Throws DATOS_NO_VALIDOS if the period is not one of those
    //               and SIN_SENSOR if the user has no linked sensor.
    // -----------------------------------------------------------------------
    async exposicion(idUsuario, periodo, ahora = new Date()) {
        const dias = MiCuenta.diasDelPeriodo(periodo);
        if (dias === null) {
            throw new ErrorLogica('DATOS_NO_VALIDOS', 'El periodo tiene que ser semana, mes o 3meses', ['periodo']);
        }
        await this.sensorDelUsuario(idUsuario);
        const ozono = this.condicionOzono();
        const [filas] = await this.conexion.execute(
            `SELECT DATE_FORMAT(fechaHora, '%Y-%m-%d') AS dia, AVG(valorMedicion) AS media FROM Mediciones
              WHERE idUsuario = ? AND ${ozono.sql} AND fechaHora >= ?
              GROUP BY dia ORDER BY dia`,
            [idUsuario, ...ozono.valores, MiCuenta.haceDias(ahora, dias)]);
        return filas.map((f) => ({ fecha: new Date(`${f.dia}T12:00:00Z`), ozono: Math.round(Number(f.media)) }));
    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> sensorDelUsuario() --> { idSensor, numeroSerie, ultimaConexion }
    // What it does: the sensor linked to the user (the first one if he has
    //               several). Throws SIN_SENSOR if there is none.
    // -----------------------------------------------------------------------
    async sensorDelUsuario(idUsuario) {
        const [filas] = await this.conexion.execute(
            'SELECT idSensor, numeroSerie, ultimaConexion FROM Sensores WHERE idUsuario = ? ORDER BY idSensor LIMIT 1',
            [idUsuario]);
        if (filas.length === 0) {
            throw new ErrorLogica('SIN_SENSOR', 'No tienes ningún sensor vinculado');
        }
        return filas[0];
    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> obtenerMiSensor() --> SensorUsuario
    // SensorUsuario = { nombre, numeroSerie, bateria: N | null, ultimaConexion: Fecha | null }
    // What it does: returns the linked sensor details needed by the app,
    //               without requiring that it has already sent measurements.
    // -----------------------------------------------------------------------
    async obtenerMiSensor(idUsuario) {
        const [filas] = await this.conexion.execute(
            `SELECT nombre, numeroSerie, bateria, ultimaConexion
               FROM Sensores WHERE idUsuario = ? ORDER BY idSensor LIMIT 1`,
            [idUsuario]);
        if (filas.length === 0) {
            throw new ErrorLogica('SIN_SENSOR', 'No tienes ningún sensor vinculado');
        }
        const sensor = filas[0];
        return {
            nombre: sensor.nombre,
            numeroSerie: sensor.numeroSerie,
            bateria: sensor.bateria === null ? null : Number(sensor.bateria),
            ultimaConexion: sensor.ultimaConexion
        };
    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> desvincularMiSensor() --> { numeroSerie }
    // What it does: the user unlinks their first linked sensor. If no other
    //               sensor remains, they stop being a carrier
    //               (esPortador = FALSE). The sensor stays unassigned (in the
    //               buyer's «Mis sensores») and the buyer (correoCompra) gets
    //               an e-mail (T017); if it fails, the unlink still works.
    //               Throws SIN_SENSOR if they have none.
    // -----------------------------------------------------------------------
    async desvincularMiSensor(idUsuario) {
        const { numeroSerie, correoCompra } = await this.desvincularEnTransaccion(
            `SELECT idSensor, numeroSerie, idUsuario, correoCompra FROM Sensores
              WHERE idUsuario = ? ORDER BY idSensor LIMIT 1 FOR UPDATE`,
            [idUsuario], 'No tienes ningún sensor vinculado');
        await this.enviarCorreoDesvinculacion(correoCompra, idUsuario, numeroSerie, new Date());
        return { numeroSerie };
    }

    // -----------------------------------------------------------------------
    // correoCompra: Texto | null, idUsuario: N, numeroSerie: Texto, fecha: Date
    //     --> enviarCorreoDesvinculacion() -->
    // What it does: tells whoever bought the sensor that this user has unlinked it
    //               (or, with porAdministrador, that an administrator
    //               did). A failure is only written in the console.
    // -----------------------------------------------------------------------
    async enviarCorreoDesvinculacion(correoCompra, idUsuario, numeroSerie, fecha, porAdministrador = false) {
        if (!correoCompra) {
            return;
        }
        try {
            const [filas] = await this.conexion.execute(
                'SELECT nombre, apellidos, email FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
            const usuario = filas[0];
            const mensaje = crearCorreoDesvinculacion({
                nombreUsuario: `${usuario.nombre} ${usuario.apellidos}`, correoUsuario: usuario.email,
                numeroSerie, fecha, porAdministrador
            });
            await this.enviarCorreo(correoCompra, mensaje.asunto, mensaje.texto,
                { html: mensaje.html, adjuntos: mensaje.adjuntos });
        } catch (error) {
            console.error(`No se ha podido avisar de la desvinculación a ${correoCompra}:`, error.message);
        }
    }

    // -----------------------------------------------------------------------
    // numeroSerie: Texto --> desvincularSensor() --> { numeroSerie, idUsuario }
    // What it does: an administrator unlinks a sensor from whoever has it,
    //               from the Nodos panel; the buyer gets an e-mail (T017). The sensor and its measurements
    //               stay in the database, so it can be linked again (to that
    //               person or another) and the history is kept. If it was the
    //               user's only sensor, they stop being a carrier. Throws
    //               SIN_SENSOR if that sensor does not exist or is not linked
    //               to anybody.
    // -----------------------------------------------------------------------
    async desvincularSensor(numeroSerie) {
        const resultado = await this.desvincularEnTransaccion(
            `SELECT idSensor, numeroSerie, idUsuario, correoCompra FROM Sensores
              WHERE numeroSerie = ? AND idUsuario IS NOT NULL FOR UPDATE`,
            [String(numeroSerie || '')], 'Ese sensor no existe o no está vinculado a nadie');
        await this.enviarCorreoDesvinculacion(
            resultado.correoCompra, resultado.idUsuario, resultado.numeroSerie, new Date(), true);
        return { numeroSerie: resultado.numeroSerie, idUsuario: resultado.idUsuario };
    }

    // -----------------------------------------------------------------------
    // sqlSensor: Texto, valores: [ ], mensajeSinSensor: Texto
    //     --> desvincularEnTransaccion() --> { numeroSerie, idUsuario }
    // What it does: the common part of the two unlinks. In one transaction
    //               it clears the owner and the link request of the sensor
    //               found with sqlSensor (and turns its light off) and, if
    //               the user has no other sensor, sets esPortador = FALSE.
    // -----------------------------------------------------------------------
    async desvincularEnTransaccion(sqlSensor, valores, mensajeSinSensor) {
        const conexion = await this.conexion.getConnection();
        let transaccionIniciada = false;
        try {
            await conexion.beginTransaction();
            transaccionIniciada = true;
            const [sensores] = await conexion.execute(sqlSensor, valores);
            const sensor = sensores[0];
            if (!sensor) {
                throw new ErrorLogica('SIN_SENSOR', mensajeSinSensor);
            }
            const idUsuario = sensor.idUsuario;

            await conexion.execute(
                'SELECT idUsuario FROM Usuarios WHERE idUsuario = ? FOR UPDATE',
                [idUsuario]);
            const [[cuenta]] = await conexion.execute(
                'SELECT COUNT(*) AS restantes FROM Sensores WHERE idUsuario = ? AND idSensor <> ?',
                [idUsuario, sensor.idSensor]);
            await conexion.execute(
                `UPDATE Sensores
                    SET idUsuario = NULL, idSolicitante = NULL, estadoSolicitud = NULL,
                        fechaSolicitud = NULL, luzActiva = FALSE
                  WHERE idSensor = ?`,
                [sensor.idSensor]);

            if (Number(cuenta.restantes) === 0) {
                await conexion.execute(
                    'UPDATE Usuarios SET esPortador = FALSE WHERE idUsuario = ?',
                    [idUsuario]);
            }

            await conexion.commit();
            transaccionIniciada = false;
            return { numeroSerie: sensor.numeroSerie, idUsuario, correoCompra: sensor.correoCompra };
        } catch (error) {
            if (transaccionIniciada) await conexion.rollback();
            throw error;
        } finally {
            conexion.release();
        }
    }

    // -----------------------------------------------------------------------
    // --> condicionOzono() --> { sql: Texto, valores: [ Texto ] }
    // What it does: the WHERE part that keeps only the ozone measurements.
    // -----------------------------------------------------------------------
    condicionOzono() {
        const huecos = MiCuenta.NOMBRES_OZONO.map(() => '?').join(', ');
        return {
            sql: `idContaminante IN (SELECT idContaminante FROM Contaminantes WHERE nombre IN (${huecos}))`,
            valores: MiCuenta.NOMBRES_OZONO
        };
    }

    // -----------------------------------------------------------------------
    // sensor: { idSensor, numeroSerie, correoCompra }, idUsuario: N, fecha: Date
    //     --> enviarCorreoVinculacion() -->
    // What it does: signs the link token { s: idSensor, u: idUsuario,
    //               f: fecha in seconds } (48 h) and sends the e-mail to
    //               correoCompra. A failure is only written in the console.
    // -----------------------------------------------------------------------
    async enviarCorreoVinculacion(sensor, idUsuario, fecha) {
        const [filas] = await this.conexion.execute(
            'SELECT nombre, apellidos, email FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
        const usuario = filas[0];
        const token = Seguridad.firmarToken({
            s: sensor.idSensor, u: idUsuario, t: TIPO_VINCULACION,
            f: Math.floor(fecha.getTime() / 1000),
            exp: Math.floor(fecha.getTime() / 1000) + DURACION_VINCULACION_SEGUNDOS
        }, this.claveTokens);
        const mensaje = crearCorreoVinculacion({
            nombreSolicitante: `${usuario.nombre} ${usuario.apellidos}`, correoSolicitante: usuario.email,
            numeroSerie: sensor.numeroSerie, fecha,
            enlaceSi: `${this.urlVinculacion}?token=${token}&respuesta=si`,
            enlaceNo: `${this.urlVinculacion}?token=${token}&respuesta=no`,
            horas: DURACION_VINCULACION_SEGUNDOS / 3600
        });
        try {
            await this.enviarCorreo(sensor.correoCompra, mensaje.asunto, mensaje.texto,
                { html: mensaje.html, adjuntos: mensaje.adjuntos });
        } catch (error) {
            console.error(`No se ha podido enviar el correo de vinculación a ${sensor.correoCompra}:`, error.message);
        }
    }

    // idUsuario: N --> ultimaSolicitud() --> FilaSensor | null   (la más reciente)
    async ultimaSolicitud(idUsuario) {
        const [filas] = await this.conexion.execute(
            `SELECT idSensor, numeroSerie, correoCompra, estadoSolicitud, fechaSolicitud FROM Sensores
              WHERE idSolicitante = ? AND fechaSolicitud IS NOT NULL
              ORDER BY fechaSolicitud DESC, idSensor DESC LIMIT 1`, [idUsuario]);
        return filas[0] || null;
    }

    // fecha: Date --> haCaducado() --> V/F   (más de 48 h)
    haCaducado(fecha) {
        return Date.now() - fecha.getTime() > DURACION_VINCULACION_SEGUNDOS * 1000;
    }

    // --> ahoraEnSegundos() --> Date   (sin milisegundos: es lo que guarda DATETIME)
    ahoraEnSegundos() {
        return new Date(Math.floor(Date.now() / 1000) * 1000);
    }

    // -----------------------------------------------------------------------
    // idUsuario: N --> crearSesion() --> SesionIniciada
    // What it does: makes a signed session token (30 days) and returns
    //               { idUsuario, token, rol, nombre }. It also saves now
    //               as the user's last connection (T005 of Sprint 3).
    // -----------------------------------------------------------------------
    async crearSesion(idUsuario) {
        const [filas] = await this.conexion.execute(

            `SELECT idUsuario, nombre, esAdministrador, esTecnico, esPortador, passwordHash
            FROM Usuarios WHERE idUsuario = ?`, [idUsuario]);
        const usuario = filas[0];
        const token = this.crearToken(usuario, TIPO_SESION, DURACION_SESION_SEGUNDOS);
        // Última conexión que ve el administrador en Usuarios (T005)
        await this.conexion.execute(
            'UPDATE Usuarios SET ultimaConexion = UTC_TIMESTAMP() WHERE idUsuario = ?', [idUsuario]);

        return { idUsuario, token, rol: obtenerRolCompatible(obtenerRoles(usuario)), ...obtenerRoles(usuario), nombre: usuario.nombre };

    }

    // -----------------------------------------------------------------------
    // usuario: { idUsuario, passwordHash }, tipo: Texto, segundos: N
    //     --> crearToken() --> Texto
    // What it does: signs { u: idUsuario, t: tipo, exp, h: huella de la contraseña }.
    // -----------------------------------------------------------------------
    crearToken(usuario, tipo, segundos) {
        return Seguridad.firmarToken({
            u: usuario.idUsuario,
            t: tipo,
            exp: Math.floor(Date.now() / 1000) + segundos,
            h: Seguridad.huellaContrasenya(usuario.passwordHash)
        }, this.claveTokens);
    }

    // -----------------------------------------------------------------------
    // token: Texto, tipo: Texto --> leerTokenDeUsuario() --> FilaUsuario | null
    // What it does: checks the signature, expiry and type of the token, reads
    //               the user and checks that the password has not changed
    //               since the token was made. Returns the user's row or null.
    // -----------------------------------------------------------------------
    // -----------------------------------------------------------------------
    // idUsuario: N, ahora: Fecha --> contarRecuperacion() -->
    // What it does: counts one more recovery email for the user. The count
    //               starts again one hour after the first one; if there have
    //               already been 3 in that hour, it throws
    //               DEMASIADAS_RECUPERACIONES with the time of the next one.
    // -----------------------------------------------------------------------
    async contarRecuperacion(idUsuario, ahora) {
        const haceUnaHora = new Date(ahora.getTime() - MS_POR_HORA);
        const [resultado] = await this.conexion.execute(
            `UPDATE Usuarios
                SET recuperacionesEnviadas = IF(recuperacionesDesde IS NULL OR recuperacionesDesde <= ?,
                                                1, recuperacionesEnviadas + 1),
                    recuperacionesDesde = IF(recuperacionesDesde IS NULL OR recuperacionesDesde <= ?,
                                             ?, recuperacionesDesde)
              WHERE idUsuario = ?
                AND NOT (recuperacionesDesde IS NOT NULL AND recuperacionesDesde > ?
                         AND recuperacionesEnviadas >= ?)`,
            [haceUnaHora, haceUnaHora, ahora, idUsuario, haceUnaHora, MAXIMO_RECUPERACIONES_POR_HORA]);
        if (resultado.affectedRows === 0) {
            const [[fila]] = await this.conexion.execute(
                'SELECT recuperacionesDesde FROM Usuarios WHERE idUsuario = ?', [idUsuario]);
            const disponible = new Date(new Date(fila.recuperacionesDesde).getTime() + MS_POR_HORA);
            throw new ErrorLogica('DEMASIADAS_RECUPERACIONES',
                `Ya hemos enviado varios enlaces a este correo. Podrás pedir otro a las ${horaEspanya(disponible)}.`,
                [], { disponibleDesde: disponible.toISOString() });
        }
    }

    async leerTokenDeUsuario(token, tipo) {
        const datos = Seguridad.leerToken(token, this.claveTokens);
        if (!datos || datos.t !== tipo || !Number.isInteger(datos.u)) {
            return null;
        }
        const [filas] = await this.conexion.execute(
            `SELECT idUsuario, esAdministrador, esTecnico, esPortador, passwordHash, estado
            FROM Usuarios WHERE idUsuario = ?`, [datos.u]);
        if (filas.length !== 1
            || (tipo === TIPO_SESION && filas[0].estado !== 'activo')
            || Seguridad.huellaContrasenya(filas[0].passwordHash) !== datos.h) {
            return null;
        }
        return filas[0];
    }
}

// ---------------------------------------------------------------------------
// mensaje: Texto, erroneos: Lista<Texto> --> errorDatos() --> ErrorLogica
// What it does: DATOS_NO_VALIDOS with the wrong fields. If the password is one
//               of them, the answer also brings the text of the rules
//               (mensajeContrasena), the same one the web and the app show.
// ---------------------------------------------------------------------------
function errorDatos(mensaje, erroneos) {
    const datos = erroneos.includes('contrasena') ? { mensajeContrasena: Validador.MENSAJE_CONTRASENA } : {};
    return new ErrorLogica('DATOS_NO_VALIDOS', mensaje, erroneos, datos);
}

// ---------------------------------------------------------------------------
// fechaCambio: Fecha | null, ahora: Fecha --> comprobarPlazoCambio() -->
// What it does: throws CAMBIO_DEMASIADO_PRONTO if the password was changed
//               less than 24 hours ago, with the time when it can be changed
//               again (disponibleDesde). Never changed (null): nothing.
// ---------------------------------------------------------------------------
function comprobarPlazoCambio(fechaCambio, ahora) {
    if (!fechaCambio) {
        return;
    }
    const disponible = new Date(new Date(fechaCambio).getTime() + HORAS_ENTRE_CAMBIOS_CONTRASENA * MS_POR_HORA);
    if (ahora < disponible) {
        throw new ErrorLogica('CAMBIO_DEMASIADO_PRONTO',
            `Ya has cambiado la contraseña hace poco. Podrás volver a cambiarla el ${fechaEspanya(disponible)} `
            + `a las ${horaEspanya(disponible)}.`,
            [], { disponibleDesde: disponible.toISOString() });
    }
}

// fecha: Fecha --> horaEspanya() / fechaEspanya() --> Texto   («18:42» / «02/12/2026», hora de España)
function horaEspanya(fecha) {
    return fecha.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' });
}

function fechaEspanya(fecha) {
    return fecha.toLocaleDateString('es-ES',
        { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric' });
}

module.exports = { Logica, ErrorLogica, ocultarCorreo, HORAS_ENTRE_CAMBIOS_CONTRASENA, MAXIMO_RECUPERACIONES_POR_HORA };