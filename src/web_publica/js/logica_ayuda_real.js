// ------------------------------------------------------------
// logica_ayuda_real.js
// Lógica de la página Ayuda que conecta con el servidor REST
// (/crearIncidencia y /misIncidencias, T041; la conversación de
// cada incidencia con /mensajesIncidencia y /enviarMensajeIncidencia,
// T043 y T024).
// Misma interfaz que LogicaAyudaFake (logica_ayuda_fake.js).
// ------------------------------------------------------------

const CLAVE_SESION_AYUDA_REAL = "aeris_usuario";

class LogicaAyudaReal {

    // --------------------------------------------------------
    // url_servidor: Text --> LogicaAyudaReal() -->
    // --------------------------------------------------------
    constructor(url_servidor = "") {
        this.url_servidor = url_servidor;
    }

    // --------------------------------------------------------
    // r: Usuario | null <-- usuarioActual() <--
    // --------------------------------------------------------
    usuarioActual() {
        if (typeof sessionStorage === "undefined") return null;
        const guardado = sessionStorage.getItem(CLAVE_SESION_AYUDA_REAL);
        return guardado ? JSON.parse(guardado) : null;
    }

    // --------------------------------------------------------
    // ruta: Text, metodo: Text, cuerpo: Objeto --> pedir() --> Respuesta | null
    // --------------------------------------------------------
    async pedir(ruta, metodo = "GET", cuerpo) {
        const usuario = this.usuarioActual();
        const cabeceras = {
            Authorization: "Bearer " + (usuario ? usuario.token : "")
        };
        if (cuerpo !== undefined) {
            cabeceras["Content-Type"] = "application/json";
        }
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
    // --> obtenerMisIncidencias() --> ResultadoMisIncidencias
    // --------------------------------------------------------
    async obtenerMisIncidencias() {
        const usuario = this.usuarioActual();
        if (!usuario) {
            return { correcto: false, incidencias: [], error: "No has iniciado sesión", sinSesion: true };
        }

        const respuesta = await this.pedir("/misIncidencias", "GET");
        if (respuesta === null) {
            return { correcto: false, incidencias: [], error: "No se puede conectar con el servidor", sinSesion: false };
        }
        if (respuesta.status === 401) {
            return { correcto: false, incidencias: [], error: "Tu sesión ha caducado", sinSesion: true };
        }
        if (!respuesta.ok) {
            return { correcto: false, incidencias: [], error: "Error al cargar tus incidencias", sinSesion: false };
        }

        const lista = await respuesta.json();
        return { correcto: true, incidencias: lista, error: "", sinSesion: false };
    }

    // --------------------------------------------------------
    // datos: { tipo, asunto, descripcion } --> crearIncidencia() --> ResultadoCrearIncidencia
    // --------------------------------------------------------
    async crearIncidencia(datos) {
        const usuario = this.usuarioActual();
        if (!usuario) {
            return { correcto: false, incidencia: null, error: "Debes iniciar sesión para enviar una incidencia", campos: [], sinSesion: true };
        }

        const asunto = (datos.asunto || "").trim();
        const descripcion = (datos.descripcion || "").trim();
        const tipo = datos.tipo || "otra";

        if (!asunto) {
            return { correcto: false, incidencia: null, error: "Escribe un asunto para la incidencia", campos: ["asunto"] };
        }
        if (!descripcion) {
            return { correcto: false, incidencia: null, error: "Escribe una descripción del problema", campos: ["descripcion"] };
        }

        const respuesta = await this.pedir("/crearIncidencia", "POST", { tipo, asunto, descripcion });
        if (respuesta === null) {
            return { correcto: false, incidencia: null, error: "No se puede conectar con el servidor", campos: [] };
        }
        if (respuesta.status === 401) {
            return { correcto: false, incidencia: null, error: "Tu sesión ha caducado. Vuelve a iniciar sesión", campos: [], sinSesion: true };
        }
        if (respuesta.status === 400) {
            const errorJSON = await respuesta.json().catch(() => ({}));
            return { correcto: false, incidencia: null, error: errorJSON.error || "Datos incorrectos", campos: errorJSON.campos || [] };
        }
        if (!respuesta.ok) {
            return { correcto: false, incidencia: null, error: "Error al enviar la incidencia", campos: [] };
        }

        const nueva = await respuesta.json();
        return { correcto: true, incidencia: nueva, error: "", campos: [] };
    }

    // --------------------------------------------------------
    // id_incidencia: N --> obtenerMensajes() --> ResultadoMensajes      (T024)
    //
    // GET /mensajesIncidencia?id=
    //   200 [ Mensaje ] la conversación, el más antiguo primero; la
    //   descripción de la incidencia no va en la lista.
    // ResultadoMensajes = { correcto: B, mensajes: [ Mensaje ], error: Text, sinSesion: B }
    // Mensaje = { idMensaje, texto, fecha, delUsuario, autor: { nombre, rol } | null }
    // --------------------------------------------------------
    async obtenerMensajes(id_incidencia) {
        if (!this.usuarioActual()) {
            return { correcto: false, mensajes: [], error: "No has iniciado sesión", sinSesion: true };
        }
        const respuesta = await this.pedir("/mensajesIncidencia?id=" + encodeURIComponent(id_incidencia), "GET");
        if (respuesta === null) {
            return { correcto: false, mensajes: [], error: "No se puede conectar con el servidor", sinSesion: false };
        }
        if (respuesta.status === 401) {
            return { correcto: false, mensajes: [], error: "Tu sesión ha caducado", sinSesion: true };
        }
        if (respuesta.status === 404) {
            return { correcto: false, mensajes: [], error: "Esa incidencia ya no existe", sinSesion: false };
        }
        if (!respuesta.ok) {
            return { correcto: false, mensajes: [], error: "No se ha podido cargar la conversación", sinSesion: false };
        }
        return { correcto: true, mensajes: await respuesta.json(), error: "", sinSesion: false };
    }

    // --------------------------------------------------------
    // id_incidencia: N, texto: Text --> enviarMensaje() --> ResultadoEnviarMensaje   (T024)
    //
    // POST /enviarMensajeIncidencia { idIncidencia, texto }
    //   201 Mensaje · 400 { error, campos } · 401 · 404
    // Si la incidencia estaba resuelta, el servidor la vuelve a abrir.
    // ResultadoEnviarMensaje = { correcto: B, mensaje: Mensaje | null, error: Text, campos: [ Text ], sinSesion: B }
    // --------------------------------------------------------
    async enviarMensaje(id_incidencia, texto) {
        if (!this.usuarioActual()) {
            return { correcto: false, mensaje: null, error: "Debes iniciar sesión para escribir", campos: [], sinSesion: true };
        }
        const limpio = (texto || "").trim();
        if (!limpio) {
            return { correcto: false, mensaje: null, error: "Escribe un mensaje antes de enviarlo", campos: ["texto"], sinSesion: false };
        }
        const respuesta = await this.pedir("/enviarMensajeIncidencia", "POST",
            { idIncidencia: Number(id_incidencia), texto: limpio });
        if (respuesta === null) {
            return { correcto: false, mensaje: null, error: "No se puede conectar con el servidor", campos: [], sinSesion: false };
        }
        if (respuesta.status === 401) {
            return { correcto: false, mensaje: null, error: "Tu sesión ha caducado. Vuelve a iniciar sesión", campos: [], sinSesion: true };
        }
        if (respuesta.status === 400) {
            const errorJSON = await respuesta.json().catch(() => ({}));
            return { correcto: false, mensaje: null, error: errorJSON.error || "El mensaje no es válido", campos: errorJSON.campos || [], sinSesion: false };
        }
        if (respuesta.status === 404) {
            return { correcto: false, mensaje: null, error: "Esa incidencia ya no existe", campos: [], sinSesion: false };
        }
        if (!respuesta.ok) {
            return { correcto: false, mensaje: null, error: "No se ha podido enviar el mensaje", campos: [], sinSesion: false };
        }
        return { correcto: true, mensaje: await respuesta.json(), error: "", campos: [], sinSesion: false };
    }
}

if (typeof module !== "undefined") {
    module.exports = { LogicaAyudaReal, CLAVE_SESION_AYUDA_REAL };
}
