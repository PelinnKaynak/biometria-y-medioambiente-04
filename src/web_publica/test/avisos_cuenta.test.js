/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de la campana de avisos de Mi cuenta (T028 · H015)
// Criterios de validación de la tarjeta:
// 1. La campana muestra el número de avisos sin leer.
// 2. Al pulsarla se ven los avisos con el contaminante, el valor, la zona y la hora.
// 3. Al abrir un aviso se ve en el mapa y queda leído (también en la app,
//    cuando el servidor lo guarde con la T012).
// ------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const { LogicaCuentaFake } = require("../js/logica_cuenta_fake");
const avisos = require("../js/avisos_cuenta");

const html = fs.readFileSync(path.join(__dirname, "../mi_cuenta.html"), "utf8");
const AHORA = new Date(2026, 11, 7, 12, 0);
const SESION = { id: 2, nombre: "Laura", correo: "laura@correo.es", rol: "portador", token: "t" };
const $ = id => document.getElementById(id);
const visible = id => !$(id).classList.contains("oculto");

function cargarPagina() {
    document.documentElement.innerHTML = html.replace(/^[\s\S]*<html[^>]*>/, "").replace(/<\/html>[\s\S]*$/, "");
}

async function abrirPagina(logica = new LogicaCuentaFake(0, AHORA, "vinculado")) {
    const destinos = [];
    await avisos.conectarAvisos(logica, url => destinos.push(url), AHORA);
    return { logica, destinos };
}

beforeEach(() => {
    cargarPagina();
    sessionStorage.clear();
    sessionStorage.setItem("aeris_usuario", JSON.stringify(SESION));
    avisos.estadoAvisos.avisos = [];
    avisos.estadoAvisos.sinLeerTotal = null;
    avisos.estadoAvisos.abierto = false;
    avisos.estadoAvisos.ahora = null;
});

describe("textos de cada aviso", () => {
    test("nivelAviso() usa los límites del ozono de la web", () => {
        expect(avisos.nivelAviso(90)).toEqual({ clase: "bueno", palabra: "bajo" });
        expect(avisos.nivelAviso(164).palabra).toBe("moderado");
        expect(avisos.nivelAviso(214).palabra).toBe("alto");
        expect(avisos.nivelAviso(248)).toEqual({ clase: "muy-malo", palabra: "muy alto" });
    });

    test("título y detalle de un aviso de lugar y de uno personal", () => {
        const lugar = { tipo: "lugar", contaminante: "O3", valor: 196, unidad: "µg/m³", zona: "Casa (Benimaclet, Valencia)" };
        expect(avisos.tituloAviso(lugar)).toBe("Ozono alto en Casa");
        expect(avisos.detalleAviso(lugar)).toBe("196 µg/m³ · Benimaclet, Valencia");

        const personal = { tipo: "personal", contaminante: "O3", valor: 214.4, unidad: "µg/m³", latitud: 38.96812, longitud: -0.17941 };
        expect(avisos.tituloAviso(personal)).toBe("Ozono alto en tu zona");
        expect(avisos.detalleAviso(personal)).toBe("214 µg/m³ · donde estabas (38.968, -0.179)");
    });

    test("horaAviso() dice hoy, ayer o el día", () => {
        expect(avisos.horaAviso(new Date(2026, 11, 7, 9, 42).toISOString(), AHORA)).toBe("Hoy · 09:42");
        expect(avisos.horaAviso(new Date(2026, 11, 6, 17, 30).toISOString(), AHORA)).toBe("Ayer · 17:30");
        expect(avisos.horaAviso(new Date(2026, 11, 3, 16, 5).toISOString(), AHORA)).toBe("3 dic · 16:05");
    });

    test("enlaceMapa() lleva las coordenadas y el texto del aviso", () => {
        const url = avisos.enlaceMapa({ tipo: "lugar", contaminante: "O3", valor: 164, zona: "Trabajo (Campus)", latitud: 38.99, longitud: -0.16 });
        const parametros = new URLSearchParams(url.split("?")[1]);
        expect(url.startsWith("mapa.html?")).toBe(true);
        expect(parametros.get("lat")).toBe("38.99");
        expect(parametros.get("lon")).toBe("-0.16");
        expect(parametros.get("aviso")).toBe("Ozono moderado en Trabajo · 164 µg/m³ · Campus");
    });
});

describe("Criterio 1: la campana cuenta los avisos sin leer", () => {
    test("con los avisos de prueba salen 2 sin leer", async () => {
        await abrirPagina();
        expect(visible("insignia-avisos")).toBe(true);
        expect($("insignia-avisos").textContent).toBe("2");
        expect($("boton-avisos").getAttribute("aria-label")).toBe("Avisos, 2 sin leer");
    });

    test("sin avisos sin leer, la campana no lleva número", async () => {
        const logica = new LogicaCuentaFake(0, AHORA, "vinculado");
        logica.avisos.forEach(a => { a.leido = true; });
        await abrirPagina(logica);
        expect(visible("insignia-avisos")).toBe(false);
        expect($("boton-avisos").getAttribute("aria-label")).toBe("Avisos");
    });

    test("más de 9 sin leer se ve como 9+", () => {
        avisos.estadoAvisos.avisos = Array.from({ length: 12 }, (_, i) => ({
            idAviso: i + 1, tipo: "personal", contaminante: "O3", valor: 200, unidad: "µg/m³",
            latitud: 39, longitud: -0.3, fechaCreacion: AHORA.toISOString(), leido: false
        }));
        avisos.pintarAvisos(new LogicaCuentaFake(0, AHORA), () => {});
        expect($("insignia-avisos").textContent).toBe("9+");
    });

    test("el panel enseña los 20 más recientes, pero la campana cuenta todos", () => {
        avisos.estadoAvisos.avisos = Array.from({ length: 25 }, (_, i) => ({
            idAviso: i + 1, tipo: "personal", contaminante: "O3", valor: 200, unidad: "µg/m³",
            latitud: 39, longitud: -0.3, fechaCreacion: new Date(AHORA.getTime() - (25 - i) * 60000).toISOString(), leido: i < 10
        }));
        avisos.pintarAvisos(new LogicaCuentaFake(0, AHORA), () => {});
        const ids = [...document.querySelectorAll(".fila-aviso")].map(f => f.dataset.id);
        expect(ids).toHaveLength(20);
        expect(ids[0]).toBe("25");
        expect($("resumen-avisos").textContent).toBe("15 sin leer");
    });

    test("la campana usa el contador global aunque el listado esté limitado", () => {
        avisos.estadoAvisos.avisos = [{
            idAviso: 1, tipo: "personal", contaminante: "O3", valor: 200, unidad: "µg/m³",
            latitud: 39, longitud: -0.3, fechaCreacion: AHORA.toISOString(), leido: false
        }];
        avisos.estadoAvisos.sinLeerTotal = 1050;
        avisos.pintarAvisos(new LogicaCuentaFake(0, AHORA), () => {});
        expect($("insignia-avisos").textContent).toBe("9+");
        expect($("boton-avisos").getAttribute("aria-label")).toBe("Avisos, 1050 sin leer");
        expect($("resumen-avisos").textContent).toBe("1050 sin leer");
    });
});

describe("Criterio 2: al pulsar la campana se ven los avisos", () => {
    test("el panel se abre y se cierra con la campana, la X y Escape", async () => {
        await abrirPagina();
        expect(visible("panel-avisos")).toBe(false);

        $("boton-avisos").click();
        expect(visible("panel-avisos")).toBe(true);
        expect($("boton-avisos").getAttribute("aria-expanded")).toBe("true");

        $("cerrar-avisos").click();
        expect(visible("panel-avisos")).toBe(false);

        $("boton-avisos").click();
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
        expect(visible("panel-avisos")).toBe(false);
    });

    test("cada aviso tiene contaminante, valor, zona y hora; el más nuevo primero", async () => {
        await abrirPagina();
        const filas = [...document.querySelectorAll("#lista-avisos .fila-aviso")];
        expect(filas.map(f => f.dataset.id)).toEqual(["14", "13", "12", "11"]);
        expect(filas.map(f => f.querySelector(".asunto-aviso").textContent)).toEqual([
            "Ozono alto en tu zona", "Ozono moderado en Trabajo", "Ozono alto en Casa", "Ozono muy alto en tu zona"
        ]);
        expect(filas[2].querySelector(".detalle-aviso").textContent).toBe("196 µg/m³ · Benimaclet, Valencia");
        expect(filas[0].querySelector("time").textContent).toBe("Hoy · 11:10");
        expect(filas.map(f => f.classList.contains("aviso-sin-leer"))).toEqual([true, true, false, false]);
        expect(filas.map(f => f.querySelector(".nivel-aviso").classList[1])).toEqual(["malo", "moderado", "malo", "muy-malo"]);
        expect($("resumen-avisos").textContent).toBe("2 sin leer");
    });

    test("sin avisos sale el texto de que no hay", async () => {
        const logica = new LogicaCuentaFake(0, AHORA, "vinculado");
        logica.avisos = [];
        await abrirPagina(logica);
        expect(visible("sin-avisos")).toBe(true);
        expect($("marcar-leidos").hidden).toBe(true);
    });

    test("si no se pueden cargar, lo dice", async () => {
        const logica = new LogicaCuentaFake(0, AHORA, "vinculado");
        logica.obtenerAvisos = async () => ({ correcto: false, avisos: [], error: "No se han podido cargar tus avisos" });
        await abrirPagina(logica);
        expect(visible("error-avisos")).toBe(true);
        expect($("error-avisos").textContent).toBe("No se han podido cargar tus avisos");
    });

    test("lo que viene del servidor se pinta como texto, no como HTML", () => {
        avisos.estadoAvisos.avisos = [{ idAviso: 1, tipo: "lugar", contaminante: "O3", valor: 200, unidad: "µg/m³",
            zona: "<img src=x onerror=alert(1)> (calle)", latitud: 39, longitud: -0.3, fechaCreacion: AHORA.toISOString(), leido: false }];
        avisos.pintarAvisos(new LogicaCuentaFake(0, AHORA), () => {});
        expect(document.querySelector("#lista-avisos img")).toBeNull();
        expect(document.querySelector(".asunto-aviso").textContent).toContain("<img");
    });
});

describe("Criterio 3: al abrir un aviso queda leído y se ve en el mapa", () => {
    test("«Ver en el mapa» lo marca como leído y va al mapa en ese punto", async () => {
        const { logica, destinos } = await abrirPagina();
        document.querySelector('.fila-aviso[data-id="14"] .ver-en-mapa').click();
        await new Promise(r => setTimeout(r, 0));

        expect(logica.avisos.find(a => a.idAviso === 14).leido).toBe(true);
        expect($("insignia-avisos").textContent).toBe("1");
        expect(destinos).toHaveLength(1);
        const parametros = new URLSearchParams(destinos[0].split("?")[1]);
        expect(parametros.get("lat")).toBe("38.96812");
        expect(parametros.get("aviso")).toContain("Ozono alto en tu zona");
    });

    test("«Marcar todos como leídos» quita el número de la campana", async () => {
        const { logica } = await abrirPagina();
        $("marcar-leidos").click();
        await new Promise(r => setTimeout(r, 0));
        expect(visible("insignia-avisos")).toBe(false);
        expect($("resumen-avisos").textContent).toBe("Todos leídos");
        expect(logica.avisos.every(a => a.leido)).toBe(true);
    });

    test("si falla el guardado, no navega al mapa y restaura el aviso sin leer", async () => {
        const logica = new LogicaCuentaFake(0, AHORA, "vinculado");
        logica.marcarAvisosLeidos = async () => ({
            correcto: false, error: "No se han podido marcar como leídos", sinSesion: false
        });
        const { destinos } = await abrirPagina(logica);
        document.querySelector('.fila-aviso[data-id="14"] .ver-en-mapa').click();
        await new Promise(r => setTimeout(r, 0));
        expect($("insignia-avisos").textContent).toBe("2");
        expect(destinos).toHaveLength(0);
        expect($("error-avisos").textContent).toBe("No se han podido marcar como leídos");
    });

    test("si falla al guardarlo, vuelve a dejarlo sin leer y avisa", async () => {
        const logica = new LogicaCuentaFake(0, AHORA, "vinculado");
        logica.marcarAvisosLeidos = async () => ({ correcto: false, error: "No se han podido marcar como leídos", pendiente: false });
        await abrirPagina(logica);
        expect(await avisos.marcarLeidos(logica, [14], () => {})).toBe(false);
        expect($("insignia-avisos").textContent).toBe("2");
        expect($("error-avisos").textContent).toBe("No se han podido marcar como leídos");
    });
});
