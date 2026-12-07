// ------------------------------------------------------------
// logica_admin_real.js
// Lógica del panel de administración que habla con el
// servidor REST. Las rutas de nodos (T021 y T022) están
// definidas en doc/web_admin_design.md y las tiene que
// implementar el servidor. Envía el token de la sesión en la
// cabecera Authorization.
// ------------------------------------------------------------

const CLAVE_SESION_ADMIN_REAL = "aeris_usuario";
// Estado de una cuenta dada de baja en la web y en el servidor (T027)
const ESTADO_BAJA_WEB = "baja";
const ESTADO_BAJA_SERVIDOR = "inactivo";

class LogicaAdminReal {

    // --------------------------------------------------------
    // url_servidor: Text --> LogicaAdminReal() -->
    // --------------------------------------------------------
    constructor(url_servidor) {
        this.url_servidor = url_servidor;
    }

    // --------------------------------------------------------
    // r: Usuario <-- usuarioActual() <--
    // --------------------------------------------------------
    usuarioActual() {
        const guardado = sessionStorage.getItem(CLAVE_SESION_ADMIN_REAL);
        return guardado ? JSON.parse(guardado) : null;
    }

    // --------------------------------------------------------
    // cerrarSesion() -->
    // --------------------------------------------------------
    cerrarSesion() {
        sessionStorage.removeItem(CLAVE_SESION_ADMIN_REAL);
    }

    // --------------------------------------------------------
    // ruta: Text, metodo: Text, cuerpo: Objeto --> pedir()
    //       --> ( respuesta: Respuesta, error: Text, cuerpoError: Objeto )
    //
    // Hace la petición con el token de la sesión. Si algo
    // falla, devuelve el mensaje que hay que mostrar y, si el
    // servidor lo manda, el cuerpo del error ({ error, campos }).
    // --------------------------------------------------------
    async pedir(ruta, metodo = "GET", cuerpo = null) {
        const usuario = this.usuarioActual();
        const opciones = {
            method: metodo,
            headers: { Authorization: "Bearer " + (usuario ? usuario.token : "") }
        };
        if (cuerpo !== null) {
            opciones.headers["Content-Type"] = "application/json";
            opciones.body = JSON.stringify(cuerpo);
        }

        let respuesta;
        try {
            respuesta = await fetch(this.url_servidor + ruta, opciones);
        } catch (e) {
            return { respuesta: null, error: "No se puede conectar con el servidor", cuerpoError: null };
        }
        if (respuesta.ok) return { respuesta, error: "", cuerpoError: null };

        let cuerpoError = null;
        try { cuerpoError = await respuesta.json(); } catch (e) { /* sin cuerpo */ }

        const mensajes = {
            401: "La sesión ha caducado. Vuelve a iniciar sesión",
            403: "Tu cuenta no tiene permiso para hacer esto"
        };
        const error = mensajes[respuesta.status] ||
            (cuerpoError && cuerpoError.error) || "Ha habido un error. Inténtalo de nuevo";
        return { respuesta: null, error, cuerpoError };
    }

    // --------------------------------------------------------
    // r: ResultadoResumen <-- obtenerResumenNodos() <--
    //
    // GET /nodos/resumen
    //   200 { total, activos, inactivos24h, inactivos7d, porCalibrar }
    // --------------------------------------------------------
    async obtenerResumenNodos() {
        const { respuesta, error } = await this.pedir("/nodos/resumen");
        if (!respuesta) return { correcto: false, resumen: null, error };
        return { correcto: true, resumen: await respuesta.json(), error: "" };
    }

    // --------------------------------------------------------
    // filtro: FiltroNodos --> obtenerNodos() -->
    //       r: ResultadoNodos <--
    //
    // GET /nodos?busqueda=&estado=&pagina=&porPagina=
    //   200 { nodos: [ Nodo ], total }
    // --------------------------------------------------------
    async obtenerNodos(filtro) {
        return this.pedirNodos("/nodos", filtro);
    }

    // --------------------------------------------------------
    // filtro: FiltroNodos --> obtenerNodosMapa() -->
    //       r: ResultadoNodos <--
    //
    // GET /nodos/mapa?busqueda=&estado=
    //   200 { nodos: [ Nodo ], total }   (sin paginar)
    // --------------------------------------------------------
    async obtenerNodosMapa(filtro) {
        return this.pedirNodos("/nodos/mapa", { busqueda: filtro.busqueda, estado: filtro.estado, pagina: 1, porPagina: 0 });
    }

    // --------------------------------------------------------
    // id: Text --> desvincularNodo() --> r: ResultadoOperacion <--
    //
    // POST /nodos/:numeroSerie/desvincular   (solo administrador)
    //   200 { numeroSerie } · 403 · 404 { error }
    // --------------------------------------------------------
    async desvincularNodo(id) {
        const { respuesta, error } =
            await this.pedir("/nodos/" + encodeURIComponent(id) + "/desvincular", "POST");
        if (respuesta) return { correcto: true, error: "" };
        return { correcto: false, error };
    }

    // --------------------------------------------------------
    // ruta: Text, filtro: FiltroNodos --> pedirNodos() -->
    //       r: ResultadoNodos <--
    // --------------------------------------------------------
    async pedirNodos(ruta, filtro) {
        const parametros = new URLSearchParams({
            busqueda: filtro.busqueda || "",
            estado: filtro.estado || "todos",
            pagina: String(filtro.pagina),
            porPagina: String(filtro.porPagina)
        });
        const { respuesta, error } = await this.pedir(ruta + "?" + parametros);
        if (!respuesta) return { correcto: false, nodos: [], total: 0, error };

        const datos = await respuesta.json();
        return { correcto: true, nodos: datos.nodos, total: datos.total, error: "" };
    }

    // --------------------------------------------------------
    // r: ResultadoConteo <-- obtenerConteoUsuarios() <--
    //
    // GET /usuarios/conteo
    //   200 { todos, portadores, premium, administradores, tecnicos }
    // --------------------------------------------------------
    async obtenerConteoUsuarios() {
        const { respuesta, error } = await this.pedir("/usuarios/conteo");
        if (!respuesta) return { correcto: false, conteo: null, error };
        return { correcto: true, conteo: await respuesta.json(), error: "" };
    }

    // --------------------------------------------------------
    // filtro: FiltroUsuarios --> obtenerUsuarios() -->
    //       r: ResultadoUsuarios <--
    //
    // GET /usuarios?busqueda=&grupo=&estado=&orden=&sentido=&pagina=&porPagina=
    //   200 { usuarios: [ UsuarioAdmin ], total }
    // orden: "alta" | "nombre" | "conexion", sentido: "asc" | "desc" (T006)
    // El servidor llama «inactivo» a las cuentas dadas de baja y
    // la web «baja»; aquí se traduce en los dos sentidos.
    // --------------------------------------------------------
    async obtenerUsuarios(filtro) {
        const estado = filtro.estado || "todos";
        const parametros = new URLSearchParams({
            busqueda: filtro.busqueda || "",
            grupo: filtro.grupo || "todos",
            estado: estado === ESTADO_BAJA_WEB ? ESTADO_BAJA_SERVIDOR : estado,
            orden: filtro.orden || "alta",
            sentido: filtro.sentido || "desc",
            pagina: String(filtro.pagina),
            porPagina: String(filtro.porPagina)
        });
        const { respuesta, error } = await this.pedir("/usuarios?" + parametros);
        if (!respuesta) return { correcto: false, usuarios: [], total: 0, error };
        const datos = await respuesta.json();
        const usuarios = datos.usuarios.map(u =>
            u.estado === ESTADO_BAJA_SERVIDOR ? { ...u, estado: ESTADO_BAJA_WEB } : u);
        return { correcto: true, usuarios, total: datos.total, error: "" };
    }

    // --------------------------------------------------------
    // filtros: FiltroIncidencias --> obtenerIncidencias() -->
    //       r: ResultadoIncidencias <--
    //
    // GET /incidencias?estado=&tipo=
    // --------------------------------------------------------
    async obtenerIncidencias(filtros = {}) {
        const parametros = new URLSearchParams();
        if (filtros.estado && filtros.estado !== "todos") parametros.set("estado", filtros.estado);
        if (filtros.tipo && filtros.tipo !== "todos") parametros.set("tipo", filtros.tipo);
        const consulta = parametros.toString();
        const { respuesta, error } = await this.pedir("/incidencias" + (consulta ? "?" + consulta : ""));
        if (!respuesta) return { correcto: false, incidencias: [], error };
        return { correcto: true, incidencias: await respuesta.json(), error: "" };
    }

    // --------------------------------------------------------
    // id_incidencia: N --> obtenerIncidencia() --> IncidenciaGestion
    // GET /incidencia?id=
    // --------------------------------------------------------
    async obtenerIncidencia(id_incidencia) {
        const parametros = new URLSearchParams({ id: String(id_incidencia) });
        const { respuesta, error } = await this.pedir("/incidencia?" + parametros);
        if (!respuesta) return { correcto: false, incidencia: null, error };
        return { correcto: true, incidencia: await respuesta.json(), error: "" };
    }

    // --------------------------------------------------------
    // id_incidencia: N --> obtenerMensajesIncidencia() -->
    //       r: ResultadoMensajes <--                          (T043)
    //
    // GET /mensajesIncidencia?id=
    //   200 [ Mensaje ]  la conversación, el más antiguo primero;
    //   la descripción de la incidencia es el primer mensaje y no
    //   va en la lista.
    //   Mensaje = { idMensaje, texto, fecha, delUsuario,
    //               autor: { idUsuario, nombre, rol } | null }
    // --------------------------------------------------------
    async obtenerMensajesIncidencia(id_incidencia) {
        const parametros = new URLSearchParams({ id: String(id_incidencia) });
        const { respuesta, error } = await this.pedir("/mensajesIncidencia?" + parametros);
        if (!respuesta) return { correcto: false, mensajes: [], error };
        return { correcto: true, mensajes: await respuesta.json(), error: "" };
    }

    // --------------------------------------------------------
    // GET /numeroIncidenciasAbiertas --> { abiertas }
    // --------------------------------------------------------
    async obtenerNumeroIncidenciasAbiertas() {
        const { respuesta, error } = await this.pedir("/numeroIncidenciasAbiertas");
        if (!respuesta) return { correcto: false, abiertas: null, error };
        const datos = await respuesta.json();
        return { correcto: true, abiertas: datos.abiertas, error: "" };
    }

    // --------------------------------------------------------
    // datos: { idIncidencia, respuesta?, estado? }
    // --> responderIncidencia() --> IncidenciaGestion
    // --------------------------------------------------------
    async responderIncidencia(datos) {
        const { respuesta, error, cuerpoError } =
            await this.pedir("/responderIncidencia", "POST", datos);
        if (!respuesta) return { correcto: false, incidencia: null, error, campos: (cuerpoError && cuerpoError.campos) || [] };
        return { correcto: true, incidencia: await respuesta.json(), error: "", campos: [], modoDemo: false };
    }

    // --------------------------------------------------------
    // datos: NuevoUsuario --> crearUsuario() -->
    //       r: ResultadoCreacion <--
    //
    // POST /usuarios { nombre, apellidos, correo, rol }
    //   201 UsuarioAdmin · 400 { error, campos } · 409 { error }
    // Sin contraseña: la cuenta queda pendiente y el servidor le
    // envía el correo para que elija la suya.
    // --------------------------------------------------------
    async crearUsuario(datos) {
        const { respuesta, error, cuerpoError } = await this.pedir("/usuarios", "POST", datos);
        if (respuesta) return { correcto: true, error: "", campos: [] };
        const campos = (cuerpoError && cuerpoError.campos) || [];
        if (error === "El correo ya tiene una cuenta") return { correcto: false, error, campos: ["correo"] };
        return { correcto: false, error, campos };
    }

    // --------------------------------------------------------
    // id_usuario: N, rol: Text --> cambiarRol() -->
    //       r: ResultadoOperacion <--
    //
    // PATCH /usuarios/:idUsuario/rol { rol }
    //   200 UsuarioAdmin · 400 { error } · 403 (su propio rol)
    // --------------------------------------------------------
    async cambiarRol(id_usuario, rol) {
        const { respuesta, error, cuerpoError } =
            await this.pedir("/usuarios/" + id_usuario + "/rol", "PATCH", { rol });
        if (respuesta) return { correcto: true, error: "" };
        return { correcto: false, error: (cuerpoError && cuerpoError.error) || error };
    }

    // --------------------------------------------------------
    // ids: [ N ] --> darDeBaja() --> r: ResultadoOperacion <--
    //
    // POST /usuarios/baja { ids }
    //   200 { bajas } · 400 { error } · 403 (se incluye a sí mismo)
    // --------------------------------------------------------
    async darDeBaja(ids) {
        const { respuesta, error, cuerpoError } = await this.pedir("/usuarios/baja", "POST", { ids });
        if (respuesta) return { correcto: true, error: "" };
        return { correcto: false, error: (cuerpoError && cuerpoError.error) || error };
    }

    // --------------------------------------------------------
    // ids: [ N ], asunto: Text, mensaje: Text --> enviarAviso() -->
    //       r: ResultadoAviso <--
    //
    // ResultadoAviso = ( correcto: B, error: Text, campos: [ Text ],
    //                    enviados: N, fallidos: [ { idUsuario, correo } ] )
    //
    // POST /usuarios/aviso { ids, asunto, mensaje }   (T007)
    //   200 { enviados, fallidos } · 400 { error, campos } · 404 · 502
    // --------------------------------------------------------
    async enviarAviso(ids, asunto, mensaje) {
        const { respuesta, error, cuerpoError } =
            await this.pedir("/usuarios/aviso", "POST", { ids, asunto, mensaje });
        if (respuesta) {
            const cuerpo = await respuesta.json();
            return { correcto: true, error: "", campos: [], enviados: cuerpo.enviados, fallidos: cuerpo.fallidos || [] };
        }
        return {
            correcto: false, error: (cuerpoError && cuerpoError.error) || error,
            campos: (cuerpoError && cuerpoError.campos) || [], enviados: 0, fallidos: []
        };
    }
}

if (typeof module !== "undefined") {
    module.exports = { LogicaAdminReal };
}