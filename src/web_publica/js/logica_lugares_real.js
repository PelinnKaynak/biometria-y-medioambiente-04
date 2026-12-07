// ------------------------------------------------------------
// logica_lugares_real.js
// Lógica de la página Mis lugares (T027 · H034) que habla con el
// servidor REST. Rutas (T046, ya existen):
//   GET    /lugares              200 [ Lugar ] · 401
//   POST   /lugares              201 Lugar · 400 { error, campos } · 409 límite de cinco · 401
//   PUT    /lugares/:idLugar     200 Lugar · 400 · 404 · 401
//   PATCH  /lugares/:idLugar     200 Lugar · 400 · 404 · 401
//   DELETE /lugares/:idLugar     204 · 404 · 401
// Lugar = ( idLugar, nombre, tipo, direccion, latitud, longitud,
//           avisosActivos, ozonoActual: R | null )
// Misma interfaz que LogicaLugaresFake (logica_lugares_fake.js).
// ------------------------------------------------------------

const CLAVE_SESION_LUGARES_REAL = "aeris_usuario";

class LogicaLugaresReal {

    // --------------------------------------------------------
    // url_servidor: Text --> LogicaLugaresReal() -->
    // --------------------------------------------------------
    constructor(url_servidor = "") {
        this.url_servidor = url_servidor;
    }

    // --------------------------------------------------------
    // r: Usuario | null <-- usuarioActual() <--
    // --------------------------------------------------------
    usuarioActual() {
        if (typeof sessionStorage === "undefined") return null;
        const guardado = sessionStorage.getItem(CLAVE_SESION_LUGARES_REAL);
        return guardado ? JSON.parse(guardado) : null;
    }

    // --------------------------------------------------------
    // cerrarSesion() -->
    // --------------------------------------------------------
    cerrarSesion() {
        sessionStorage.removeItem(CLAVE_SESION_LUGARES_REAL);
    }

    // --------------------------------------------------------
    // ruta: Text, metodo: Text, cuerpo: Objeto --> pedir() --> Respuesta | null
    // Con el token de la sesión. Sin conexión devuelve null.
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
    // respuesta: Respuesta | null, textoError: Text --> errorDe() --> Resultado de error | null
    // Traduce los fallos comunes. null si la respuesta fue bien.
    // --------------------------------------------------------
    async errorDe(respuesta, textoError) {
        if (respuesta === null) return { correcto: false, error: "No se puede conectar con el servidor", campos: [] };
        if (respuesta.status === 401) return { correcto: false, error: "Tu sesión ha caducado. Vuelve a iniciar sesión", campos: [], sinSesion: true };
        if (respuesta.status === 409) return { correcto: false, error: "Has alcanzado el límite máximo de 5 lugares. Elimina uno para añadir otro.", campos: [], limite: true };
        if (respuesta.status === 404) return { correcto: false, error: "Ese lugar ya no existe", campos: [] };
        if (respuesta.status === 400) {
            const cuerpo = await respuesta.json().catch(() => ({}));
            return { correcto: false, error: cuerpo.error || "Revisa los datos del lugar", campos: cuerpo.campos || [] };
        }
        if (!respuesta.ok) return { correcto: false, error: textoError, campos: [] };
        return null;
    }

    // --------------------------------------------------------
    // obtenerLugares() --> r: ( correcto: B, lugares: [ Lugar ], error: Text ) <--
    // --------------------------------------------------------
    async obtenerLugares() {
        const respuesta = await this.pedir("/lugares");
        const error = await this.errorDe(respuesta, "No se han podido cargar tus lugares");
        if (error) return { ...error, lugares: [] };
        return { correcto: true, lugares: await respuesta.json(), error: "", campos: [] };
    }

    // --------------------------------------------------------
    // datos: DatosLugar --> crearLugar() --> r: ( correcto: B, lugar: Lugar | null, error: Text, campos: [ Text ] ) <--
    // DatosLugar = ( nombre, tipo, direccion, latitud, longitud, avisosActivos )
    // --------------------------------------------------------
    async crearLugar(datos) {
        const respuesta = await this.pedir("/lugares", "POST", datos);
        const error = await this.errorDe(respuesta, "No se ha podido guardar el lugar");
        if (error) return { ...error, lugar: null };
        return { correcto: true, lugar: await respuesta.json(), error: "", campos: [] };
    }

    // --------------------------------------------------------
    // id: N, datos: DatosLugar --> editarLugar() --> r: igual que crearLugar() <--
    // --------------------------------------------------------
    async editarLugar(id, datos) {
        const respuesta = await this.pedir("/lugares/" + encodeURIComponent(id), "PUT", datos);
        const error = await this.errorDe(respuesta, "No se han podido guardar los cambios");
        if (error) return { ...error, lugar: null };
        return { correcto: true, lugar: await respuesta.json(), error: "", campos: [] };
    }

    // --------------------------------------------------------
    // id: N, activos: B --> cambiarAvisos() --> r: igual que crearLugar() <--
    // --------------------------------------------------------
    async cambiarAvisos(id, activos) {
        const respuesta = await this.pedir("/lugares/" + encodeURIComponent(id), "PATCH", { avisosActivos: activos });
        const error = await this.errorDe(respuesta, "No se han podido cambiar los avisos");
        if (error) return { ...error, lugar: null };
        return { correcto: true, lugar: await respuesta.json(), error: "", campos: [] };
    }

    // --------------------------------------------------------
    // id: N --> eliminarLugar() --> r: ( correcto: B, error: Text ) <--
    // --------------------------------------------------------
    async eliminarLugar(id) {
        const respuesta = await this.pedir("/lugares/" + encodeURIComponent(id), "DELETE");
        const error = await this.errorDe(respuesta, "No se ha podido eliminar el lugar");
        if (error) return error;
        return { correcto: true, error: "", campos: [] };
    }
}

if (typeof module !== "undefined") {
    module.exports = { LogicaLugaresReal, CLAVE_SESION_LUGARES_REAL };
}
