/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de la página Mis lugares (T027 · H034)
// Criterios de validación de la tarjeta:
// 1. Si el portador añade un lugar con nombre y ubicación, se guarda en su cuenta.
// 2. Con 5 lugares, la web no deja añadir más.
// 3. Cada lugar muestra su nivel de ozono actual.
// 4. Se puede cambiar, borrar y activar o desactivar los avisos de cada lugar.
// 5. La lógica de la página tiene tests.
// ------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const { LogicaLugaresFake } = require("../js/logica_lugares_fake");
const { LogicaLugaresReal } = require("../js/logica_lugares_real");
const lugares = require("../js/mis_lugares");

const html = fs.readFileSync(path.join(__dirname, "../mis_lugares.html"), "utf8");
const SESION = { id: 2, nombre: "Laura", correo: "laura@correo.es", rol: "portador", token: "t" };
const $ = id => document.getElementById(id);
const visible = id => !$(id).classList.contains("oculto");
const tarjetas = () => [...document.querySelectorAll("#lista-mis-lugares .tarjeta-lugar")];
const nombres = () => tarjetas().map(t => t.querySelector(".nombre-lugar").textContent);

beforeEach(() => {
    document.documentElement.innerHTML = html.replace(/^[\s\S]*<html[^>]*>/, "").replace(/<\/html>[\s\S]*$/, "");
    sessionStorage.clear();
    sessionStorage.setItem("aeris_usuario", JSON.stringify(SESION));
    Object.assign(lugares.estadoLugares, { lugares: [], editando: null, posicion: null, borrando: null });
});

async function abrir(logica = new LogicaLugaresFake(0)) {
    const destinos = [];
    await lugares.conectarMisLugares(logica, url => destinos.push(url));
    return { logica, destinos };
}

function rellenar(nombre, direccion, tipo = "casa", posicion = { lat: 39.47, lon: -0.37 }) {
    $("campo-nombre").value = nombre;
    $("campo-direccion").value = direccion;
    $("campo-tipo").value = tipo;
    lugares.ponerPosicion(posicion);
}

describe("funciones", () => {
    test("nivelLugar() con los límites del ozono y sin datos", () => {
        expect(lugares.nivelLugar(62)).toEqual({ texto: "62 µg/m³ · Bueno", clase: "bueno" });
        expect(lugares.nivelLugar(118.4).texto).toBe("118 µg/m³ · Moderado");
        expect(lugares.nivelLugar(200).clase).toBe("malo");
        expect(lugares.nivelLugar(260).texto).toBe("260 µg/m³ · Muy malo");
        expect(lugares.nivelLugar(null)).toEqual({ texto: "Sin datos recientes", clase: "sin-datos" });
    });

    test("textoContador() y textoPosicion()", () => {
        expect(lugares.textoContador(3)).toBe("3 de 5 lugares guardados");
        expect(lugares.textoPosicion({ lat: 39.486671, lon: -0.358612 })).toBe("Posición: 39.48667, -0.35861");
        expect(lugares.textoPosicion(null)).toBe("Pulsa en el mapa para colocar el marcador");
    });

    test("validarLugar() pide nombre, dirección y posición, con los textos de la app", () => {
        const p = { lat: 1, lon: 1 };
        expect(lugares.validarLugar({ nombre: " ", direccion: "x", posicion: p }).error).toBe("Escribe un nombre para el lugar");
        expect(lugares.validarLugar({ nombre: "Casa", direccion: "", posicion: p }).error).toBe("Escribe una dirección para el lugar");
        expect(lugares.validarLugar({ nombre: "Casa", direccion: "Gandia", posicion: null }).campo).toBe("posicion");
        expect(lugares.validarLugar({ nombre: "a".repeat(81), direccion: "x", posicion: p }).campo).toBe("nombre");
        expect(lugares.validarLugar({ nombre: "Casa", direccion: "Gandia", posicion: p }).valido).toBe(true);
    });
});

describe("Criterio 3: cada lugar muestra su ozono actual", () => {
    test("pinta los lugares con su nivel y el estado de los avisos", async () => {
        await abrir();
        expect(nombres()).toEqual(["Casa", "Trabajo", "Gimnasio"]);
        expect($("texto-contador").textContent).toBe("3 de 5 lugares guardados");
        const [casa, , gimnasio] = tarjetas();
        expect(casa.querySelector(".nivel-lugar").textContent).toBe("62 µg/m³ · Bueno");
        expect(casa.querySelector(".interruptor").checked).toBe(true);
        expect(gimnasio.querySelector(".nivel-lugar").textContent).toBe("Sin datos recientes");
        expect(gimnasio.querySelector(".avisos-lugar span").textContent).toBe("Avisos desactivados");
        expect(visible("sin-lugares")).toBe(false);
    });

    test("sin lugares sale la tarjeta vacía de la app", async () => {
        const logica = new LogicaLugaresFake(0);
        logica.lugares = [];
        await abrir(logica);
        expect(visible("sin-lugares")).toBe(true);
        expect($("texto-contador").textContent).toBe("0 de 5 lugares guardados");
    });

    test("si no se pueden cargar lo dice, y sin sesión va a iniciar sesión", async () => {
        const logica = new LogicaLugaresFake(0);
        logica.obtenerLugares = async () => ({ correcto: false, lugares: [], error: "No se han podido cargar tus lugares" });
        await abrir(logica);
        expect($("error-lugares").textContent).toBe("No se han podido cargar tus lugares");

        logica.obtenerLugares = async () => ({ correcto: false, lugares: [], error: "", sinSesion: true });
        const { destinos } = await abrir(logica);
        expect(destinos).toContain("login.html");
    });

    test("lo que viene del servidor se pinta como texto", async () => {
        const logica = new LogicaLugaresFake(0);
        logica.lugares[0].nombre = "<img src=x onerror=alert(1)>";
        await abrir(logica);
        expect(document.querySelector("#lista-mis-lugares img")).toBeNull();
        expect(nombres()[0]).toBe("<img src=x onerror=alert(1)>");
    });
});

describe("Criterio 1: añadir un lugar", () => {
    test("con nombre, dirección y posición se guarda y sale en la lista", async () => {
        const { logica } = await abrir();
        rellenar("Colegio de Pau", "Carrer Major, 3, Gandia", "colegio");
        expect(await lugares.guardarLugar(null, logica, () => {})).toBe(true);
        expect(nombres()).toContain("Colegio de Pau");
        const guardado = logica.lugares.find(l => l.nombre === "Colegio de Pau");
        expect(guardado).toMatchObject({ tipo: "colegio", latitud: 39.47, longitud: -0.37, avisosActivos: true });
        expect($("texto-contador").textContent).toBe("4 de 5 lugares guardados");
        expect($("exito-lugar").textContent).toBe("Lugar guardado.");
        expect($("campo-nombre").value).toBe("");
    });

    test("sin posición en el mapa no se envía", async () => {
        const { logica } = await abrir();
        rellenar("Casa de mi madre", "Oliva", "casa", null);
        expect(await lugares.guardarLugar(null, logica, () => {})).toBe(false);
        expect($("error-lugar").textContent).toBe("Selecciona la posición del lugar en el mapa.");
        expect($("mapa-lugar").classList.contains("error")).toBe(true);
        expect(logica.lugares).toHaveLength(3);
    });

    test("los errores del servidor marcan su campo", async () => {
        const logica = new LogicaLugaresFake(0);
        logica.crearLugar = async () => ({ correcto: false, lugar: null, error: "La dirección no es válida", campos: ["direccion"] });
        await abrir(logica);
        rellenar("Casa", "x");
        await lugares.guardarLugar(null, logica, () => {});
        expect($("error-lugar").textContent).toBe("La dirección no es válida");
        expect($("campo-direccion").classList.contains("error")).toBe(true);
    });
});

describe("Criterio 2: como mucho 5 lugares", () => {
    test("con 5 lugares el formulario se bloquea y sale el aviso de la app", async () => {
        const logica = new LogicaLugaresFake(0);
        for (const n of ["Abuela", "Piscina"]) {
            logica.lugares.push({ idLugar: logica.siguienteId++, nombre: n, tipo: "otro", direccion: "Gandia", latitud: 39, longitud: -0.2, avisosActivos: true, ozonoActual: 80 });
        }
        await abrir(logica);
        expect($("texto-contador").textContent).toBe("5 de 5 lugares guardados");
        expect(visible("aviso-limite")).toBe(true);
        expect($("boton-guardar-lugar").disabled).toBe(true);
        expect($("campo-nombre").disabled).toBe(true);
        expect((await logica.crearLugar({ nombre: "Otro", tipo: "otro", direccion: "x", latitud: 1, longitud: 1 })).limite).toBe(true);
    });

    test("con 5 lugares se puede seguir editando uno", async () => {
        const logica = new LogicaLugaresFake(0);
        for (const n of ["Abuela", "Piscina"]) {
            logica.lugares.push({ idLugar: logica.siguienteId++, nombre: n, tipo: "otro", direccion: "Gandia", latitud: 39, longitud: -0.2, avisosActivos: true, ozonoActual: 80 });
        }
        await abrir(logica);
        tarjetas()[0].querySelector(".editar-lugar").click();
        expect($("boton-guardar-lugar").disabled).toBe(false);
    });
});

describe("Criterio 4: cambiar, borrar y activar o desactivar los avisos", () => {
    test("editar rellena el formulario y guarda los cambios", async () => {
        const { logica } = await abrir();
        tarjetas()[1].querySelector(".editar-lugar").click();
        expect($("titulo-formulario").textContent).toBe("Editar «Trabajo»");
        expect($("campo-direccion").value).toBe("Campus de Gandia, Grau de Gandia");
        expect($("boton-guardar-lugar").textContent).toBe("Guardar cambios");
        expect(visible("cancelar-edicion")).toBe(true);

        $("campo-nombre").value = "Universidad";
        expect(await lugares.guardarLugar(null, logica, () => {})).toBe(true);
        expect(nombres()[1]).toBe("Universidad");
        expect(logica.lugares).toHaveLength(3);
        expect($("titulo-formulario").textContent).toBe("Añadir nuevo lugar");
        expect($("exito-lugar").textContent).toBe("Cambios guardados.");
    });

    test("Cancelar deja el formulario como para añadir", async () => {
        await abrir();
        tarjetas()[0].querySelector(".editar-lugar").click();
        $("cancelar-edicion").click();
        expect($("titulo-formulario").textContent).toBe("Añadir nuevo lugar");
        expect($("campo-nombre").value).toBe("");
    });

    test("el interruptor activa y desactiva los avisos", async () => {
        const { logica } = await abrir();
        const interruptor = tarjetas()[2].querySelector(".interruptor");
        interruptor.checked = true;
        interruptor.dispatchEvent(new Event("change"));
        await new Promise(r => setTimeout(r, 0));
        expect(logica.lugares[2].avisosActivos).toBe(true);
        expect(tarjetas()[2].querySelector(".avisos-lugar span").textContent).toBe("Avisos activados");
    });

    test("si falla al cambiar los avisos, lo deja como estaba", async () => {
        const logica = new LogicaLugaresFake(0);
        logica.cambiarAvisos = async () => ({ correcto: false, error: "No se han podido cambiar los avisos" });
        await abrir(logica);
        expect(await lugares.cambiarAvisosLugar(logica, 1, false)).toBe(false);
        expect(tarjetas()[0].querySelector(".interruptor").checked).toBe(true);
        expect($("error-lugares").textContent).toBe("No se han podido cambiar los avisos");
    });

    test("borrar pide confirmación y lo quita", async () => {
        const { logica } = await abrir();
        tarjetas()[0].querySelector(".eliminar-lugar").click();
        expect(visible("dialogo-borrar")).toBe(true);
        expect($("texto-borrar").textContent).toBe("¿Seguro que deseas eliminar «Casa» de tus lugares habituales?");

        $("cancelar-borrar").click();
        expect(visible("dialogo-borrar")).toBe(false);
        expect(logica.lugares).toHaveLength(3);

        tarjetas()[0].querySelector(".eliminar-lugar").click();
        expect(await lugares.confirmarBorrado(logica, () => {})).toBe(true);
        expect(nombres()).toEqual(["Trabajo", "Gimnasio"]);
        expect($("texto-contador").textContent).toBe("2 de 5 lugares guardados");
    });
});

describe("LogicaLugaresReal con el servidor", () => {
    const respuestaFalsa = (status, cuerpo) => Promise.resolve({ status, ok: status >= 200 && status < 300, json: async () => cuerpo });
    beforeEach(() => { global.fetch = jest.fn(); });

    test("obtenerLugares() pide GET /lugares con el token", async () => {
        fetch.mockReturnValue(respuestaFalsa(200, [{ idLugar: 1, nombre: "Casa" }]));
        const r = await new LogicaLugaresReal("").obtenerLugares();
        expect(fetch.mock.calls[0][0]).toBe("/lugares");
        expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer t");
        expect(r.lugares).toEqual([{ idLugar: 1, nombre: "Casa" }]);
    });

    test("crear, editar, avisos y borrar usan POST, PUT, PATCH y DELETE", async () => {
        const logica = new LogicaLugaresReal("");
        fetch.mockReturnValue(respuestaFalsa(201, { idLugar: 4 }));
        await logica.crearLugar({ nombre: "Casa" });
        fetch.mockReturnValue(respuestaFalsa(200, { idLugar: 4 }));
        await logica.editarLugar(4, { nombre: "Piso" });
        await logica.cambiarAvisos(4, false);
        fetch.mockReturnValue(respuestaFalsa(204, null));
        expect((await logica.eliminarLugar(4)).correcto).toBe(true);
        expect(fetch.mock.calls.map(c => [c[1].method, c[0]])).toEqual([
            ["POST", "/lugares"], ["PUT", "/lugares/4"], ["PATCH", "/lugares/4"], ["DELETE", "/lugares/4"]
        ]);
        expect(JSON.parse(fetch.mock.calls[2][1].body)).toEqual({ avisosActivos: false });
    });

    test("traduce 409 (límite), 400 con campos, 401 y sin conexión", async () => {
        const logica = new LogicaLugaresReal("");
        fetch.mockReturnValueOnce(respuestaFalsa(409, {}));
        expect((await logica.crearLugar({})).limite).toBe(true);
        fetch.mockReturnValueOnce(respuestaFalsa(400, { error: "Datos no válidos", campos: ["nombre"] }));
        expect(await logica.crearLugar({})).toMatchObject({ correcto: false, campos: ["nombre"] });
        fetch.mockReturnValueOnce(respuestaFalsa(401, {}));
        expect((await logica.obtenerLugares()).sinSesion).toBe(true);
        fetch.mockReturnValueOnce(Promise.reject(new Error("red")));
        expect((await logica.eliminarLugar(1)).error).toBe("No se puede conectar con el servidor");
    });
});
