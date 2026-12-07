// ------------------------------------------------------------
// logica_ayuda_fake.js
// Datos y lógica de prueba para la página Ayuda (T042 · H038).
// Permite listar y enviar incidencias, y leer y escribir en su
// conversación (T024), sin depender del servidor.
// Misma interfaz que LogicaAyudaReal (logica_ayuda_real.js).
// ------------------------------------------------------------

const CLAVE_SESION_AYUDA = "aeris_usuario";

class LogicaAyudaFake {

    // --------------------------------------------------------
    // retardo_ms: N --> LogicaAyudaFake() -->
    // --------------------------------------------------------
    constructor(retardo_ms = 150) {
        this.retardo_ms = retardo_ms;
        this.incidencias = [
            {
                idIncidencia: 1,
                idUsuario: 2,
                tipo: "sensor",
                asunto: "El sensor no se conecta por Bluetooth",
                descripcion: "Al pulsar el botón del sensor, la luz azul parpadea pero en la app de Android no aparece en la lista de dispositivos cercanos.",
                estado: "resuelta",
                respuesta: "Hola Laura, hemos verificado el número de serie de tu sensor. Había un problema de emparejamiento con la versión de firmware anterior. Ya hemos actualizado los parámetros y debería conectar en menos de 10 segundos.",
                responsable: { nombre: "Marc", rol: "tecnico" },
                fechaCreacion: "2026-11-15T11:20:00Z",
                fechaRespuesta: "2026-11-15T13:45:00Z",
                sensor: { idSensor: 1, numeroSerie: "092021010920" },
                mensajes: [
                    {
                        idMensaje: 101, texto: "Hola Laura, ¿qué versión de Android tienes? Así miramos si es cosa del emparejamiento.",
                        fecha: "2026-11-15T12:05:00Z", delUsuario: false, autor: { nombre: "Marc", rol: "tecnico" }
                    },
                    {
                        idMensaje: 102, texto: "Tengo Android 14, en un Samsung A54.",
                        fecha: "2026-11-15T12:40:00Z", delUsuario: true, autor: { nombre: "Laura", rol: "portador" }
                    },
                    {
                        idMensaje: 103, texto: "Hola Laura, hemos verificado el número de serie de tu sensor. Había un problema de emparejamiento con la versión de firmware anterior. Ya hemos actualizado los parámetros y debería conectar en menos de 10 segundos.",
                        fecha: "2026-11-15T13:45:00Z", delUsuario: false, autor: { nombre: "Marc", rol: "tecnico" }
                    }
                ]
            },
            {
                idIncidencia: 2,
                idUsuario: 2,
                tipo: "datos",
                asunto: "Duda sobre pico de ozono en el Grao",
                descripcion: "Ayer a las 15:30 mi sensor marcó 145 µg/m³ mientras que el mapa marcaba nivel bueno en la misma calle. ¿A qué se puede deber?",
                estado: "en curso",
                respuesta: null,
                responsable: null,
                fechaCreacion: "2026-11-18T09:10:00Z",
                fechaRespuesta: null,
                sensor: { idSensor: 1, numeroSerie: "092021010920" },
                mensajes: []
            }
        ];
    }

    // --------------------------------------------------------
    // r: Usuario | null <-- usuarioActual() <--
    // --------------------------------------------------------
    usuarioActual() {
        if (typeof sessionStorage === "undefined") return null;
        const guardado = sessionStorage.getItem(CLAVE_SESION_AYUDA);
        return guardado ? JSON.parse(guardado) : null;
    }

    // --------------------------------------------------------
    // --> obtenerMisIncidencias() --> ResultadoMisIncidencias
    //
    // ResultadoMisIncidencias = { correcto: B, incidencias: [ Incidencia ], error: Text, sinSesion: B }
    // --------------------------------------------------------
    async obtenerMisIncidencias() {
        if (this.retardo_ms > 0) {
            await new Promise(resolver => setTimeout(resolver, this.retardo_ms));
        }
        const usuario = this.usuarioActual();
        if (!usuario) {
            return { correcto: false, incidencias: [], error: "No has iniciado sesión", sinSesion: true };
        }
        // Devuelve las incidencias ordenadas por fecha más reciente primero
        const lista = [...this.incidencias].sort((a, b) => new Date(b.fechaCreacion) - new Date(a.fechaCreacion));
        return { correcto: true, incidencias: lista, error: "", sinSesion: false };
    }

    // --------------------------------------------------------
    // datos: { tipo, asunto, descripcion } --> crearIncidencia() --> ResultadoCrearIncidencia
    //
    // ResultadoCrearIncidencia = { correcto: B, incidencia: Incidencia | null, error: Text, campos: [ Text ] }
    // --------------------------------------------------------
    async crearIncidencia(datos) {
        if (this.retardo_ms > 0) {
            await new Promise(resolver => setTimeout(resolver, this.retardo_ms));
        }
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

        const nueva = {
            idIncidencia: this.incidencias.length + 1,
            idUsuario: usuario.id || 2,
            tipo,
            asunto,
            descripcion,
            estado: "abierta",
            respuesta: null,
            responsable: null,
            fechaCreacion: new Date().toISOString(),
            fechaRespuesta: null,
            sensor: null,
            mensajes: []
        };

        this.incidencias.unshift(nueva);
        return { correcto: true, incidencia: nueva, error: "", campos: [] };
    }

    // --------------------------------------------------------
    // id_incidencia: N --> obtenerMensajes() --> ResultadoMensajes      (T024)
    // Como GET /mensajesIncidencia: el más antiguo primero y sin la
    // descripción.
    // --------------------------------------------------------
    async obtenerMensajes(id_incidencia) {
        if (this.retardo_ms > 0) {
            await new Promise(resolver => setTimeout(resolver, this.retardo_ms));
        }
        if (!this.usuarioActual()) {
            return { correcto: false, mensajes: [], error: "No has iniciado sesión", sinSesion: true };
        }
        const incidencia = this.incidencias.find(i => i.idIncidencia === Number(id_incidencia));
        if (!incidencia) {
            return { correcto: false, mensajes: [], error: "Esa incidencia ya no existe", sinSesion: false };
        }
        return { correcto: true, mensajes: incidencia.mensajes.slice(), error: "", sinSesion: false };
    }

    // --------------------------------------------------------
    // id_incidencia: N, texto: Text --> enviarMensaje() --> ResultadoEnviarMensaje   (T024)
    // Como POST /enviarMensajeIncidencia: si estaba resuelta, se
    // vuelve a abrir.
    // --------------------------------------------------------
    async enviarMensaje(id_incidencia, texto) {
        if (this.retardo_ms > 0) {
            await new Promise(resolver => setTimeout(resolver, this.retardo_ms));
        }
        const usuario = this.usuarioActual();
        if (!usuario) {
            return { correcto: false, mensaje: null, error: "Debes iniciar sesión para escribir", campos: [], sinSesion: true };
        }
        const limpio = (texto || "").trim();
        if (!limpio || limpio.length > 2000) {
            return { correcto: false, mensaje: null, error: "Escribe un mensaje de hasta 2000 caracteres", campos: ["texto"], sinSesion: false };
        }
        const incidencia = this.incidencias.find(i => i.idIncidencia === Number(id_incidencia));
        if (!incidencia) {
            return { correcto: false, mensaje: null, error: "Esa incidencia ya no existe", campos: [], sinSesion: false };
        }
        const mensaje = {
            idMensaje: incidencia.idIncidencia * 100 + incidencia.mensajes.length + 1,
            texto: limpio,
            fecha: new Date().toISOString(),
            delUsuario: true,
            autor: { nombre: (usuario.nombre || "").split(" ")[0], rol: usuario.rol || "portador" }
        };
        incidencia.mensajes.push(mensaje);
        if (incidencia.estado === "resuelta") incidencia.estado = "abierta";
        return { correcto: true, mensaje, error: "", campos: [], sinSesion: false };
    }
}

if (typeof module !== "undefined") {
    module.exports = { LogicaAyudaFake, CLAVE_SESION_AYUDA };
}
