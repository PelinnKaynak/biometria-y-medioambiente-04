// ------------------------------------------------------------
// logica_lugares_fake.js
// Datos de prueba de la página Mis lugares (T027 · H034), sin
// servidor. Misma interfaz que LogicaLugaresReal y las mismas
// reglas que el servidor (Lugares.js): como mucho 5 lugares,
// nombre de hasta 80 caracteres y dirección de hasta 255.
// ------------------------------------------------------------

const CLAVE_SESION_LUGARES = "aeris_usuario";
const MAXIMO_LUGARES = 5;
const TIPOS_LUGAR = ["casa", "trabajo", "colegio", "otro"];

// --------------------------------------------------------
// ms: N --> esperarLugares() --> Promesa
// --------------------------------------------------------
function esperarLugares(ms) {
    return ms > 0 ? new Promise(resolver => setTimeout(resolver, ms)) : Promise.resolve();
}

class LogicaLugaresFake {

    // --------------------------------------------------------
    // retardo_ms: N --> LogicaLugaresFake() -->
    // Los mismos lugares que el diseño de Figma «Mis lugares».
    // --------------------------------------------------------
    constructor(retardo_ms = 200) {
        this.retardo_ms = retardo_ms;
        this.siguienteId = 4;
        this.lugares = [
            { idLugar: 1, nombre: "Casa", tipo: "casa", direccion: "Benimaclet, Valencia", latitud: 39.48667, longitud: -0.35861, avisosActivos: true, ozonoActual: 62 },
            { idLugar: 2, nombre: "Trabajo", tipo: "trabajo", direccion: "Campus de Gandia, Grau de Gandia", latitud: 38.99592, longitud: -0.16597, avisosActivos: true, ozonoActual: 118 },
            { idLugar: 3, nombre: "Gimnasio", tipo: "otro", direccion: "El Grau, Valencia", latitud: 39.4621, longitud: -0.3239, avisosActivos: false, ozonoActual: null }
        ];
    }

    // --------------------------------------------------------
    // r: Usuario | null <-- usuarioActual() <--
    // --------------------------------------------------------
    usuarioActual() {
        if (typeof sessionStorage === "undefined") return null;
        const guardado = sessionStorage.getItem(CLAVE_SESION_LUGARES);
        return guardado ? JSON.parse(guardado) : null;
    }

    // --------------------------------------------------------
    // cerrarSesion() -->
    // --------------------------------------------------------
    cerrarSesion() {
        sessionStorage.removeItem(CLAVE_SESION_LUGARES);
    }

    // --------------------------------------------------------
    // datos: DatosLugar --> validar() --> [ Text ]   campos que fallan
    // --------------------------------------------------------
    validar(datos) {
        const campos = [];
        const nombre = typeof datos.nombre === "string" ? datos.nombre.trim() : "";
        const direccion = typeof datos.direccion === "string" ? datos.direccion.trim() : "";
        if (!nombre || nombre.length > 80) campos.push("nombre");
        if (!TIPOS_LUGAR.includes(datos.tipo)) campos.push("tipo");
        if (!direccion || direccion.length > 255) campos.push("direccion");
        if (!Number.isFinite(datos.latitud) || Math.abs(datos.latitud) > 90) campos.push("latitud");
        if (!Number.isFinite(datos.longitud) || Math.abs(datos.longitud) > 180) campos.push("longitud");
        return campos;
    }

    // --------------------------------------------------------
    // obtenerLugares() --> r: ( correcto, lugares, error ) <--
    // --------------------------------------------------------
    async obtenerLugares() {
        await esperarLugares(this.retardo_ms);
        return { correcto: true, lugares: this.lugares.map(l => ({ ...l })), error: "", campos: [] };
    }

    // --------------------------------------------------------
    // datos: DatosLugar --> crearLugar() --> r: ( correcto, lugar, error, campos ) <--
    // --------------------------------------------------------
    async crearLugar(datos) {
        await esperarLugares(this.retardo_ms);
        if (this.lugares.length >= MAXIMO_LUGARES) {
            return { correcto: false, lugar: null, error: "Has alcanzado el límite máximo de 5 lugares. Elimina uno para añadir otro.", campos: [], limite: true };
        }
        const campos = this.validar(datos);
        if (campos.length) return { correcto: false, lugar: null, error: "Revisa los datos del lugar", campos };
        const lugar = {
            idLugar: this.siguienteId++, nombre: datos.nombre.trim(), tipo: datos.tipo, direccion: datos.direccion.trim(),
            latitud: datos.latitud, longitud: datos.longitud, avisosActivos: datos.avisosActivos !== false, ozonoActual: null
        };
        this.lugares.push(lugar);
        return { correcto: true, lugar: { ...lugar }, error: "", campos: [] };
    }

    // --------------------------------------------------------
    // id: N, datos: DatosLugar --> editarLugar() --> r <--
    // --------------------------------------------------------
    async editarLugar(id, datos) {
        await esperarLugares(this.retardo_ms);
        const lugar = this.lugares.find(l => l.idLugar === Number(id));
        if (!lugar) return { correcto: false, lugar: null, error: "Ese lugar ya no existe", campos: [] };
        const campos = this.validar(datos);
        if (campos.length) return { correcto: false, lugar: null, error: "Revisa los datos del lugar", campos };
        Object.assign(lugar, {
            nombre: datos.nombre.trim(), tipo: datos.tipo, direccion: datos.direccion.trim(),
            latitud: datos.latitud, longitud: datos.longitud
        });
        return { correcto: true, lugar: { ...lugar }, error: "", campos: [] };
    }

    // --------------------------------------------------------
    // id: N, activos: B --> cambiarAvisos() --> r <--
    // --------------------------------------------------------
    async cambiarAvisos(id, activos) {
        await esperarLugares(this.retardo_ms);
        const lugar = this.lugares.find(l => l.idLugar === Number(id));
        if (!lugar) return { correcto: false, lugar: null, error: "Ese lugar ya no existe", campos: [] };
        lugar.avisosActivos = Boolean(activos);
        return { correcto: true, lugar: { ...lugar }, error: "", campos: [] };
    }

    // --------------------------------------------------------
    // id: N --> eliminarLugar() --> r: ( correcto, error ) <--
    // --------------------------------------------------------
    async eliminarLugar(id) {
        await esperarLugares(this.retardo_ms);
        const antes = this.lugares.length;
        this.lugares = this.lugares.filter(l => l.idLugar !== Number(id));
        return this.lugares.length < antes
            ? { correcto: true, error: "", campos: [] }
            : { correcto: false, error: "Ese lugar ya no existe", campos: [] };
    }
}

if (typeof module !== "undefined") {
    module.exports = { LogicaLugaresFake, CLAVE_SESION_LUGARES, MAXIMO_LUGARES, TIPOS_LUGAR };
}
