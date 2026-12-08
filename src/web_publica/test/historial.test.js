/** @jest-environment jsdom */

const fs = require("fs");
const path = require("path");
const { LogicaCuentaFake } = require("../js/logica_cuenta_fake");
const historial = require("../js/historial");

const html = fs.readFileSync(path.join(__dirname, "../historial.html"), "utf8");
const SESION = {
    id: 2, nombre: "Laura Martínez", correo: "laura@correo.es", rol: "portador", token: "t"
};
const ahora = new Date(2026, 10, 8, 12, 0);
const mediciones = [
    { fecha: new Date(2026, 10, 8, 9, 0).toISOString(), valor: 82, unidad: "µg/m³" },
    { fecha: new Date(2026, 10, 8, 10, 0).toISOString(), valor: 110, unidad: "µg/m³" }
];
const visible = id => !document.getElementById(id).classList.contains("oculto");
const texto = id => document.getElementById(id).textContent;

beforeEach(() => {
    document.documentElement.innerHTML = html.replace(/^[\s\S]*<html[^>]*>/, "").replace(/<\/html>[\s\S]*$/, "");
    sessionStorage.clear();
    sessionStorage.setItem("aeris_usuario", JSON.stringify(SESION));
});

describe("leerPeriodo()", () => {
    test("acepta periodos de hasta 26 horas", () => {
        const desde = "2026-11-08T00:00";
        const hasta = "2026-11-09T02:00";
        expect(historial.leerPeriodo(desde, hasta).correcto).toBe(true);
    });

    test("rechaza fechas ausentes, invertidas y periodos mayores de 26 horas", () => {
        expect(historial.leerPeriodo("", "2026-11-08T12:00").correcto).toBe(false);
        expect(historial.leerPeriodo("2026-11-08T12:00", "2026-11-08T11:00").error)
            .toMatch(/anteriores/);
        expect(historial.leerPeriodo("2026-11-08T00:00", "2026-11-09T02:01").error)
            .toMatch(/26 horas/);
    });
});

describe("pintarMediciones()", () => {
    test("muestra el total del periodo, el gráfico y las filas", () => {
        historial.pintarMediciones(mediciones, new Date("2026-11-08T08:00:00Z"),
            new Date("2026-11-08T11:00:00Z"));

        expect(texto("total-periodo")).toBe("2");
        expect(document.querySelector("#grafica-mediciones polyline")).not.toBeNull();
        expect(document.querySelectorAll("#filas-mediciones tr")).toHaveLength(2);
        expect(visible("sin-mediciones")).toBe(false);
    });

    test("indica cuando el periodo no tiene mediciones", () => {
        historial.pintarMediciones([], new Date("2026-11-08T08:00:00Z"),
            new Date("2026-11-08T11:00:00Z"));

        expect(texto("total-periodo")).toBe("0");
        expect(visible("sin-mediciones")).toBe(true);
        expect(document.querySelectorAll("#filas-mediciones tr")).toHaveLength(0);
    });

    test("página la lista manteniendo el total de mediciones", () => {
        const muchas = Array.from({ length: 30 }, (_, indice) => ({
            fecha: new Date(2026, 10, 8, 9, indice).toISOString(),
            valor: 80 + indice,
            unidad: "µg/m³"
        }));

        historial.pintarMediciones(muchas, new Date("2026-11-08T08:00:00Z"),
            new Date("2026-11-08T11:00:00Z"));

        expect(texto("total-periodo")).toBe("30");
        expect(document.querySelectorAll("#filas-mediciones tr")).toHaveLength(25);
        historial.pintarTabla(muchas, 2);
        expect(document.querySelectorAll("#filas-mediciones tr")).toHaveLength(5);
        expect(texto("pagina-actual")).toBe("Página 2 de 2");
    });
});

describe("cargarHistorial()", () => {
    test("redirige al login sin sesión", async () => {
        sessionStorage.clear();
        const irA = jest.fn();
        await expect(historial.cargarHistorial(new LogicaCuentaFake(0, ahora), irA, ahora)).resolves.toBeNull();
        expect(irA).toHaveBeenCalledWith("login.html");
    });

    test("carga el resumen personal, su total y las mediciones del periodo", async () => {
        const logica = new LogicaCuentaFake(0, ahora);
        logica.obtenerMedicionesPeriodo = async () => ({ correcto: true, mediciones, error: "" });

        const estado = await historial.cargarHistorial(logica, jest.fn(), ahora);

        expect(estado.mediciones).toHaveLength(2);
        expect(texto("nombre-cabecera")).toBe("Laura M.");
        expect(texto("total-historico")).toBe("18.426");
        expect(texto("total-periodo")).toBe("2");
        expect(visible("historial")).toBe(true);
    });

    test("establece un periodo inicial válido aunque se abra a medianoche", async () => {
        const medianoche = new Date(2026, 10, 8, 0, 0);
        const logica = new LogicaCuentaFake(0, medianoche);
        logica.obtenerMedicionesPeriodo = async () => ({ correcto: true, mediciones: [], error: "" });

        await historial.cargarHistorial(logica, jest.fn(), medianoche);

        const periodo = historial.leerPeriodo(
            document.getElementById("fecha-desde").value,
            document.getElementById("fecha-hasta").value
        );
        expect(periodo.correcto).toBe(true);
        expect(periodo.hasta.getTime() - periodo.desde.getTime()).toBe(60 * 60 * 1000);
    });

    test("la lógica fake devuelve solo mediciones dentro del intervalo", async () => {
        const logica = new LogicaCuentaFake(0, ahora);
        const desde = new Date(ahora.getTime() - 4 * 60 * 60 * 1000);
        const hasta = new Date(ahora.getTime() - 2 * 60 * 60 * 1000);

        const resultado = await logica.obtenerMedicionesPeriodo(desde, hasta);

        expect(resultado.correcto).toBe(true);
        expect(resultado.mediciones.length).toBeGreaterThan(0);
        expect(resultado.mediciones.every(medicion => {
            const fecha = new Date(medicion.fecha).getTime();
            return fecha >= desde.getTime() && fecha < hasta.getTime();
        })).toBe(true);
    });

    test("no permite consultar el historial a una cuenta sin rol de portador", async () => {
        sessionStorage.setItem("aeris_usuario", JSON.stringify({ ...SESION, rol: "ciudadano" }));
        const irA = jest.fn();
        await expect(historial.cargarHistorial(new LogicaCuentaFake(0, ahora), irA, ahora)).resolves.toBeNull();
        expect(irA).not.toHaveBeenCalled();
        expect(visible("error-carga")).toBe(true);
    });

    test("redirige al login cuando la sesión caduca al cargar el resumen", async () => {
        const logica = new LogicaCuentaFake(0, ahora);
        logica.obtenerResumen = async () => ({
            correcto: false, resumen: null, error: "Tu sesión ha caducado", sinSesion: true
        });
        const irA = jest.fn();

        await expect(historial.cargarHistorial(logica, irA, ahora)).resolves.toBeNull();

        expect(irA).toHaveBeenCalledWith("login.html");
        expect(sessionStorage.getItem("aeris_usuario")).toBeNull();
    });
});
