// ------------------------------------------------------------
// logica_mapa_real.js
// Lógica del mapa de la página principal que habla con el
// servidor REST. Misma interfaz que LogicaMapaFake.
//
// Ruta del servidor (T009):
//   GET /mediciones?contaminante=O3
//     200 [ MedicionMapa ]  última medición de cada sensor ([] si no hay)
//   GET /mapa/interpolado?contaminante=O3&latMin=&latMax=&lngMin=&lngMax=   (T036)
//     200 MapaInterpolado  celdas a menos de 50 m de alguna medición
//     400 zona no válida (más de 0,5° por lado)
// ------------------------------------------------------------

const sesionMapa = typeof module !== "undefined" ? require("./logica_mapa_fake") : window;

class LogicaMapaReal {

    // --------------------------------------------------------
    // url_servidor: Text --> LogicaMapaReal() -->
    // --------------------------------------------------------
    constructor(url_servidor) {
        this.url_servidor = url_servidor;
    }

    // --------------------------------------------------------
    // r: Usuario | null <-- usuarioActual() <--
    // --------------------------------------------------------
    usuarioActual() {
        const guardado = sessionStorage.getItem(sesionMapa.CLAVE_SESION_MAPA);
        return guardado ? JSON.parse(guardado) : null;
    }

    // --------------------------------------------------------
    // contaminante: Text --> obtenerMediciones() --> r: ResultadoMapa <--
    //
    // GET /mediciones?contaminante=O3   200 [ MedicionMapa ] · 404 sin datos
    //   contaminante TEMP: 400 mientras el servidor no tenga temperatura (T032)
    // --------------------------------------------------------
    async obtenerMediciones(contaminante) {
        let respuesta;
        try {
            respuesta = await fetch(this.url_servidor + "/mediciones?contaminante=" + encodeURIComponent(contaminante));
        } catch (e) {
            return { correcto: false, mediciones: [], error: "No se puede conectar con el servidor" };
        }
        if (respuesta.status === 404) return { correcto: true, mediciones: [], error: "" };
        // El servidor todavía no guarda la temperatura y responde 400 a TEMP:
        // es que no hay mediciones, igual que en la app (T032)
        if (respuesta.status === 400 && contaminante === "TEMP") return { correcto: true, mediciones: [], error: "" };
        if (!respuesta.ok) return { correcto: false, mediciones: [], error: "No se han podido cargar las mediciones" };
        return { correcto: true, mediciones: await respuesta.json(), error: "" };
    }

    // --------------------------------------------------------
    // contaminante: Text, zona: Zona --> obtenerInterpolado() --> r: ResultadoInterpolado <--   (T036)
    //
    // GET /mapa/interpolado?contaminante=O3&latMin=..&latMax=..&lngMin=..&lngMax=..
    //   200 { contaminante, unidad, radioM, tamanoCeldaM, celdas }
    // --------------------------------------------------------
    async obtenerInterpolado(contaminante, zona) {
        const parametros = new URLSearchParams({
            contaminante,
            latMin: String(zona.latMin), latMax: String(zona.latMax),
            lngMin: String(zona.lngMin), lngMax: String(zona.lngMax)
        });
        let respuesta;
        try {
            respuesta = await fetch(this.url_servidor + "/mapa/interpolado?" + parametros.toString());
        } catch (e) {
            return { correcto: false, datos: null, error: "No se puede conectar con el servidor" };
        }
        if (!respuesta.ok) return { correcto: false, datos: null, error: "No se ha podido cargar la capa interpolada" };
        return { correcto: true, datos: await respuesta.json(), error: "" };
    }
}

if (typeof module !== "undefined") {
    module.exports = { LogicaMapaReal };
}