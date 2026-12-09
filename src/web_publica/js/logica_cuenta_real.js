// ------------------------------------------------------------
// logica_cuenta_real.js
// Lógica de la página Mi cuenta que habla con el servidor REST.
// Misma interfaz que LogicaCuentaFake (logica_cuenta_fake.js).
//
// Ya funcionan con el servidor de T016/T010:
//   GET  /usuarioActual     datos del perfil
//   POST /actualizarDatos   editar nombre, apellidos y correo
// La vinculación del sensor (T045) usa las rutas de T005:
//   POST /solicitarVinculacion   solicita el vínculo y envía el correo
// Resumen y exposición de T024:
//   GET  /miCuenta                     resumen, lugares y últimas mediciones
//   GET  /miExposicion?periodo=mes     medias diarias de ozono
//   GET  /estadoVinculacion            estado de la vinculación del sensor (T005)
//   POST /reenviarCorreoVinculacion    vuelve a mandar el correo al comprador (T005)
// Avisos de la campana (T028):
//   GET  /avisos                 lista paginada con el estado «leido» (T012)
//   GET  /avisos/sinLeer         contador global del usuario (T012)
//   POST /marcarAvisosLeidos     sincroniza las lecturas con la app (T012)
// Historial de aportaciones (T029):
//   GET  /misDatos?desde=<epoch-ms>&hasta=<epoch-ms> mediciones del portador
// ------------------------------------------------------------

const sesionCuenta = typeof module !== "undefined" ? require("./logica_cuenta_fake") : window;

// GET /avisos da como mucho 100 por llamada; se piden hasta 10 páginas
const AVISOS_POR_PAGINA = 100;
const PAGINAS_AVISOS_MAXIMAS = 10;

class LogicaCuentaReal {

    // --------------------------------------------------------
    // url_servidor: Text --> LogicaCuentaReal() -->
    // --------------------------------------------------------
    constructor(url_servidor) {
        this.url_servidor = url_servidor;
    }

    // --------------------------------------------------------
    // r: Usuario <-- usuarioActual() <--
    // --------------------------------------------------------
    usuarioActual() {
        const guardado = sessionStorage.getItem(sesionCuenta.CLAVE_SESION_CUENTA);
        return guardado ? JSON.parse(guardado) : null;
    }

    // --------------------------------------------------------
    // cerrarSesion() -->
    // --------------------------------------------------------
    cerrarSesion() {
        sessionStorage.removeItem(sesionCuenta.CLAVE_SESION_CUENTA);
    }

    // --------------------------------------------------------
    // ruta: Text, metodo: Text, cuerpo: Objeto --> pedir() --> Respuesta | null
    //
    // Hace la petición con el token de la sesión en la cabecera
    // Authorization. Si no hay conexión, devuelve null.
    // --------------------------------------------------------
    async pedir(ruta, metodo = "GET", cuerpo) {
        const usuario = this.usuarioActual();
        const cabeceras = { Authorization: "Bearer " + (usuario ? usuario.token : "") };
        if (cuerpo !== undefined) cabeceras["Content-Type"] = "application/json";
        try {
            return await fetch(this.url_servidor + ruta, {
                method: metodo,
                headers: cabeceras,
                body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo)
            });
        } catch (e) {
            return null;
        }
    }

    // --------------------------------------------------------
    // obtenerPerfil() --> r: ResultadoPerfil <--
    //
    // GET /usuarioActual
    //   200 { idUsuario, nombre, apellidos, correo, rol, fechaAlta,
    //         alertas, premiumHasta, foto } · 401
    // --------------------------------------------------------
    async obtenerPerfil() {
        const fallo = (error, sinSesion = false) => ({ correcto: false, perfil: null, error, sinSesion });
        if (!this.usuarioActual()) return fallo("Inicia sesión para ver tu cuenta", true);

        const respuesta = await this.pedir("/usuarioActual");
        if (respuesta === null) return fallo("No se puede conectar con el servidor");
        if (respuesta.status === 401) return fallo("Tu sesión ha caducado. Vuelve a iniciar sesión", true);
        if (!respuesta.ok) return fallo("Ha habido un error. Inténtalo de nuevo");

        const u = await respuesta.json();
        return {
            correcto: true,
            error: "",
            sinSesion: false,
            perfil: {
                nombre: u.nombre,
                apellidos: u.apellidos,
                correo: u.correo,
                rol: u.rol,
                alertas: Boolean(u.alertas),
                premiumHasta: u.premiumHasta || null,
                foto: u.foto || null
            }
        };
    }

    // --------------------------------------------------------
    // obtenerResumen() --> r: ResultadoResumen <--
    //
    // GET /miCuenta (T024)  200 Resumen · 404 sin sensor o sin mediciones
    // --------------------------------------------------------
    async obtenerResumen() {
        const respuesta = await this.pedir("/miCuenta");
        if (respuesta === null) return { correcto: false, resumen: null, error: "No se puede conectar con el servidor" };
        if (respuesta.status === 404) return { correcto: true, resumen: null, error: "" };
        if (respuesta.status === 401) {
            return { correcto: false, resumen: null, error: "Tu sesión ha caducado", sinSesion: true };
        }
        if (!respuesta.ok) return { correcto: false, resumen: null, error: "No se han podido cargar tus datos" };
        return { correcto: true, resumen: await respuesta.json(), error: "" };
    }

    // --------------------------------------------------------
    // desde: Fecha, hasta: Fecha --> obtenerMedicionesPeriodo()
    // --> r: ResultadoMediciones <--
    //
    // GET /misDatos?desde=<epoch-ms>&hasta=<epoch-ms>
    //   200 [ Medicion ] del usuario autenticado · 400 · 401 · 404 sin sensor
    // --------------------------------------------------------
    async obtenerMedicionesPeriodo(desde, hasta) {
        const consulta = new URLSearchParams({
            desde: String(desde.getTime()),
            hasta: String(hasta.getTime())
        });
        const respuesta = await this.pedir("/misDatos?" + consulta.toString());
        if (respuesta === null) {
            return { correcto: false, mediciones: [], error: "No se puede conectar con el servidor" };
        }
        if (respuesta.status === 401) {
            return { correcto: false, mediciones: [], error: "Tu sesión ha caducado", sinSesion: true };
        }
        if (respuesta.status === 404) {
            return { correcto: true, mediciones: [], error: "", sinSensor: true };
        }
        if (respuesta.status === 400) {
            return { correcto: false, mediciones: [], error: "El periodo seleccionado no es válido" };
        }
        if (!respuesta.ok) {
            return { correcto: false, mediciones: [], error: "No se han podido cargar las mediciones" };
        }
        return { correcto: true, mediciones: await respuesta.json(), error: "" };
    }

    // --------------------------------------------------------
    // periodo: Text --> obtenerExposicion() --> r: ResultadoExposicion <--
    //
    // GET /miExposicion?periodo=semana|mes|3meses (T024)
    //   200 [ { fecha, ozono } ] · 404 todavía sin datos
    // --------------------------------------------------------
    async obtenerExposicion(periodo) {
        const respuesta = await this.pedir("/miExposicion?periodo=" + encodeURIComponent(periodo));
        if (respuesta === null) return { correcto: false, puntos: [], error: "No se puede conectar con el servidor" };
        if (respuesta.status === 404) return { correcto: true, puntos: [], error: "" };
        if (!respuesta.ok) return { correcto: false, puntos: [], error: "No se ha podido cargar la gráfica" };
        return { correcto: true, puntos: await respuesta.json(), error: "" };
    }

    // --------------------------------------------------------
    // obtenerVinculacion() --> r: ResultadoVinculacion <--
    //
    // GET /estadoVinculacion (T005)
    //   200 { numeroSerie, correoComprador (ya oculto),
    //         estado: pendiente | confirmada | rechazada, fecha }
    //   404 el usuario no ha pedido vincular ningún sensor
    // Una pendiente de más de 48 h el servidor ya la da como
    // rechazada.
    // --------------------------------------------------------
    async obtenerVinculacion() {
        const respuesta = await this.pedir("/estadoVinculacion");
        if (respuesta === null) return { correcto: false, vinculacion: null, error: "No se puede conectar con el servidor" };
        if (respuesta.status === 404) {
            return { correcto: true, error: "",
                vinculacion: { estado: "sin_sensor", nodo: null, emailConfirmacion: null, fechaSolicitud: null, caducaEn: null } };
        }
        if (!respuesta.ok) return { correcto: false, vinculacion: null, error: "No se ha podido cargar el estado del sensor" };
        const v = await respuesta.json();
        const fecha = v.fecha ? new Date(v.fecha) : null;
        return {
            correcto: true,
            error: "",
            vinculacion: {
                estado: v.estado,
                nodo: v.numeroSerie || null,
                emailConfirmacion: v.correoComprador || null,
                fechaSolicitud: fecha ? fecha.toISOString() : null,
                caducaEn: fecha ? new Date(fecha.getTime() + 48 * 3600000).toISOString() : null
            }
        };
    }

    // --------------------------------------------------------
    // codigo: CodigoSensor --> solicitarVinculacion() --> r: ResultadoSolicitud
    //
    // POST /solicitarVinculacion { numeroSerie, sensibilidad? }
    //   201 pendiente · 200 ya confirmada · 400 · 404 no registrado · 409 ya vinculado · 401
    // --------------------------------------------------------
    async solicitarVinculacion(codigo) {
        const fallo = (error, sinSesion = false) => ({ correcto: false, solicitud: null, error, sinSesion });
        if (!this.usuarioActual()) return fallo("Inicia sesión para vincular tu sensor", true);
        if (!codigo || !codigo.numeroSerie) return fallo("El código del sensor no es válido");

        const cuerpo = { numeroSerie: codigo.numeroSerie };
        if (codigo.sensibilidad !== null && codigo.sensibilidad !== undefined) {
            cuerpo.sensibilidad = codigo.sensibilidad;
        }

        const respuesta = await this.pedir("/solicitarVinculacion", "POST", cuerpo);
        if (respuesta === null) return fallo("No se puede conectar con el servidor");
        if (respuesta.status === 400) return fallo("El código del sensor no es válido. Revisa la etiqueta.");
        if (respuesta.status === 401) return fallo("Tu sesión ha caducado. Vuelve a iniciar sesión", true);
        if (respuesta.status === 404) {
            return fallo("Este sensor no está registrado. Revisa el código o escríbenos desde Ayuda.");
        }
        if (respuesta.status === 409) return fallo("Este sensor ya está vinculado a otra cuenta.");
        if (!respuesta.ok) return fallo("No se ha podido vincular el sensor. Inténtalo de nuevo");
        return { correcto: true, solicitud: await respuesta.json(), error: "", sinSesion: false };
    }

    // --------------------------------------------------------
    // reenviarCorreo() --> r: ResultadoReenvio <--
    //
    // POST /reenviarCorreoVinculacion (T005)
    //   200 { mensaje } · 404 no hay ninguna pendiente · 401
    // El servidor no devuelve el correo: la página usa el que ya
    // está enseñando.
    // --------------------------------------------------------
    async reenviarCorreo() {
        const respuesta = await this.pedir("/reenviarCorreoVinculacion", "POST", {});
        const fallo = error => ({ correcto: false, emailConfirmacion: null, error });
        if (respuesta === null) return fallo("No se puede conectar con el servidor");
        if (respuesta.status === 404) return fallo("No hay ninguna vinculación pendiente");
        if (respuesta.status === 401) return fallo("Tu sesión ha caducado. Vuelve a iniciar sesión");
        if (!respuesta.ok) return fallo("No se ha podido reenviar el correo. Inténtalo de nuevo");
        return { correcto: true, emailConfirmacion: null, error: "" };
    }

    // --------------------------------------------------------
    // datos: DatosPerfil --> actualizarDatos() --> r: ResultadoEdicion <--
    //
    // POST /actualizarDatos { nombre, apellidos, correo }
    //   200 { nombre, apellidos, correo } · 400 { error, campos }
    //   409 correo de otra cuenta · 401
    // --------------------------------------------------------
    async actualizarDatos(datos) {
        const respuesta = await this.pedir("/actualizarDatos", "POST", datos);
        const fallo = (error, campos = []) => ({ correcto: false, perfil: null, error, campos });

        if (respuesta === null) return fallo("No se puede conectar con el servidor");
        if (respuesta.status === 409) return fallo("Ya hay otra cuenta con ese correo", ["correo"]);
        if (respuesta.status === 400) {
            const cuerpo = await respuesta.json();
            return fallo("Revisa los datos marcados", cuerpo.campos || []);
        }
        if (respuesta.status === 401) return fallo("Tu sesión ha caducado. Vuelve a iniciar sesión");
        if (!respuesta.ok) return fallo("Ha habido un error. Inténtalo de nuevo");

        const perfil = await respuesta.json();
        sesionCuenta.guardarEnSesion({ nombre: perfil.nombre, correo: perfil.correo });
        return { correcto: true, perfil, error: "", campos: [] };
    }

    // --------------------------------------------------------
    // obtenerAvisos() --> r: ResultadoAvisos <--                       (T028)
    //
    // GET /avisos/sinLeer  200 { sinLeer } · GET /avisos?desdeId=N
    // 200 [ Aviso ] (como mucho 100, del más antiguo al más nuevo) · 401
    // Pide página tras página (desdeId = el mayor idAviso recibido)
    // mientras lleguen llenas, hasta el límite existente, y usa el
    // contador sin paginar para que la insignia nunca dependa de ese límite.
    // --------------------------------------------------------
    async obtenerAvisos() {
        const fallo = (error, sinSesion = false) => ({ correcto: false, avisos: [], error, sinSesion });
        const respuestaContador = await this.pedir("/avisos/sinLeer");
        if (respuestaContador === null) return fallo("No se puede conectar con el servidor");
        if (respuestaContador.status === 401) return fallo("Tu sesión ha caducado. Vuelve a iniciar sesión", true);
        if (!respuestaContador.ok) return fallo("No se han podido cargar tus avisos");
        const contador = await respuestaContador.json().catch(() => null);
        if (!contador || !Number.isSafeInteger(contador.sinLeer) || contador.sinLeer < 0) {
            return fallo("La respuesta del servidor no es válida");
        }

        const avisos = [];
        let desdeId = 0;
        for (let pagina = 0; pagina < PAGINAS_AVISOS_MAXIMAS; pagina++) {
            const respuesta = await this.pedir("/avisos?desdeId=" + desdeId);
            if (respuesta === null) return fallo("No se puede conectar con el servidor");
            if (respuesta.status === 401) return fallo("Tu sesión ha caducado. Vuelve a iniciar sesión", true);
            if (!respuesta.ok) return fallo("No se han podido cargar tus avisos");
            const lista = await respuesta.json().catch(() => null);
            if (!Array.isArray(lista)) return fallo("La respuesta del servidor no es válida");
            avisos.push(...lista.map(a => ({ ...a, leido: a.leido === true || a.leido === 1 })));
            if (lista.length < AVISOS_POR_PAGINA) break;
            desdeId = Math.max(...lista.map(a => a.idAviso));
        }
        return { correcto: true, avisos, sinLeer: contador.sinLeer, error: "", sinSesion: false };
    }

    // --------------------------------------------------------
    // ids: [ N ] --> marcarAvisosLeidos() --> r: ( correcto: B, error: Text, sinSesion: B ) <--
    //
    // POST /marcarAvisosLeidos { ids }  204 · 400 · 401
    // --------------------------------------------------------
    async marcarAvisosLeidos(ids) {
        const respuesta = await this.pedir("/marcarAvisosLeidos", "POST", { ids });
        if (respuesta === null) return { correcto: false, error: "No se puede conectar con el servidor", sinSesion: false };
        if (respuesta.status === 401) return { correcto: false, error: "Tu sesión ha caducado. Vuelve a iniciar sesión", sinSesion: true };
        if (!respuesta.ok) return { correcto: false, error: "No se han podido marcar como leídos", sinSesion: false };
        return { correcto: true, error: "", sinSesion: false };
    }
}

if (typeof module !== "undefined") {
    module.exports = { LogicaCuentaReal };
}