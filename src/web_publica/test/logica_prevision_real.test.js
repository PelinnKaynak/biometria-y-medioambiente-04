/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de LogicaPrevisionReal con fetch falso
// (GET /api/prevision/ozono, T032 · T011) y de la lógica de prueba
// ------------------------------------------------------------

const { LogicaPrevisionReal } = require("../js/logica_prevision_real");
const { LogicaPrevisionFake, crearPrevisionDePrueba } = require("../js/logica_prevision_fake");

const respuesta = (status, cuerpo) =>
    Promise.resolve({ status, ok: status >= 200 && status < 300, json: () => Promise.resolve(cuerpo) });

const CUERPO = { zona: "Gandia", predicciones: [{ fecha_hora: "2026-12-10T10:00:00", ozono_predicho: 60 }] };

beforeEach(() => {
    global.fetch = jest.fn();
});

test("pide la previsión de Gandia al servidor", async () => {
    fetch.mockReturnValue(respuesta(200, CUERPO));
    const r = await new LogicaPrevisionReal("http://srv").obtenerPrevision();
    expect(fetch.mock.calls[0][0]).toBe("http://srv/api/prevision/ozono?zona=Gandia");
    expect(r).toEqual({ correcto: true, prevision: CUERPO, tipo: "", error: "" });
});

test("con el servidor en el mismo sitio la ruta empieza por /api", async () => {
    fetch.mockReturnValue(respuesta(200, CUERPO));
    await new LogicaPrevisionReal().obtenerPrevision();
    expect(fetch.mock.calls[0][0]).toBe("/api/prevision/ozono?zona=Gandia");
});

test.each([[503], [504], [500]])("con %i dice que la previsión no está disponible", async estado => {
    fetch.mockReturnValue(respuesta(estado, { error: "x", motivo: "no_disponible" }));
    const r = await new LogicaPrevisionReal("").obtenerPrevision();
    expect(r.correcto).toBe(false);
    expect(r.tipo).toBe("no_disponible");
});

test("con 400 (zona sin modelo) lo indica", async () => {
    fetch.mockReturnValue(respuesta(400, { zona_disponible: "Gandia" }));
    expect((await new LogicaPrevisionReal("").obtenerPrevision()).tipo).toBe("zona");
});

test("sin conexión lo dice", async () => {
    fetch.mockRejectedValue(new Error("red"));
    const r = await new LogicaPrevisionReal("").obtenerPrevision();
    expect(r).toEqual({ correcto: false, prevision: null, tipo: "conexion", error: "No se puede conectar con el servidor" });
});

test("una respuesta sin predicciones o que no es JSON no rompe nada", async () => {
    fetch.mockReturnValue(respuesta(200, { zona: "Gandia", predicciones: [] }));
    expect((await new LogicaPrevisionReal("").obtenerPrevision()).tipo).toBe("sin_datos");
    fetch.mockReturnValue(Promise.resolve({ status: 200, ok: true, json: () => Promise.reject(new Error("no es JSON")) }));
    expect((await new LogicaPrevisionReal("").obtenerPrevision()).tipo).toBe("no_disponible");
    fetch.mockReturnValue(respuesta(200, null));
    expect((await new LogicaPrevisionReal("").obtenerPrevision()).tipo).toBe("sin_datos");
});

describe("LogicaPrevisionFake", () => {
    test("devuelve 48 horas desde la hora siguiente, con clima, pico y fechas sin zona", async () => {
        const r = await new LogicaPrevisionFake().obtenerPrevision();
        expect(r.correcto).toBe(true);
        expect(r.prevision.predicciones).toHaveLength(48);
        expect(r.prevision.predicciones[0].fecha_hora).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:00:00$/);
        expect(r.prevision.predicciones.every(p => p.clima && typeof p.clima.temperatura === "number")).toBe(true);
        expect(r.prevision.valor_pico).toBe(Math.max(...r.prevision.predicciones.map(p => p.ozono_predicho)));
    });

    test("empieza en la hora siguiente a la dada", () => {
        const p = crearPrevisionDePrueba(new Date(2026, 11, 10, 10, 30));
        expect(p.predicciones[0].fecha_hora).toBe("2026-12-10T11:00:00");
        expect(p.predicciones[47].fecha_hora).toBe("2026-12-12T10:00:00");
    });
});
