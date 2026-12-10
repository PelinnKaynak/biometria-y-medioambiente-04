/** @jest-environment jsdom */

const fs = require("fs");
const path = require("path");
const {
    CODIGOS_CONTAMINANTES,
    COPIA_LOCAL_CONTAMINANTES,
    respuestaContaminantesValida,
    obtenerContaminantes,
    iniciarPaginaContaminantes,
    textoValor
} = require("../js/contaminantes");

const cargarPagina = () => {
    const html = fs.readFileSync(path.join(__dirname, "../contaminantes.html"), "utf8");
    document.documentElement.innerHTML = html.replace(/^[\s\S]*<html[^>]*>/, "").replace(/<\/html>[\s\S]*$/, "");
};

const respuesta = (datos, ok = true) => ({
    ok,
    json: async () => datos
});

describe("información de los seis contaminantes", () => {
    test("la copia local conserva los contaminantes y límites de la app", () => {
        expect(COPIA_LOCAL_CONTAMINANTES.map(item => item.codigo)).toEqual(CODIGOS_CONTAMINANTES);
        expect(COPIA_LOCAL_CONTAMINANTES.map(item => [item.valorRecomendado, item.maximoLegal])).toEqual([
            [100, 180], [25, 200], [40, 350], [4, 10], [45, 50], [15, 25]
        ]);
        expect(COPIA_LOCAL_CONTAMINANTES.every(item =>
            item.descripcion && item.fuentes && item.efectosSalud && item.efectosMedioambiente &&
            item.periodoRecomendado && item.periodoMaximo && item.unidad)).toBe(true);
        expect(COPIA_LOCAL_CONTAMINANTES.filter(item => item.loMideAeris).map(item => item.codigo)).toEqual(["O3"]);
    });

    test("solo acepta una respuesta completa, única y con datos válidos", () => {
        expect(respuestaContaminantesValida(COPIA_LOCAL_CONTAMINANTES)).toBe(true);
        expect(respuestaContaminantesValida(COPIA_LOCAL_CONTAMINANTES.slice(1))).toBe(false);
        expect(respuestaContaminantesValida([
            ...COPIA_LOCAL_CONTAMINANTES.slice(1),
            { ...COPIA_LOCAL_CONTAMINANTES[0], valorRecomendado: NaN }
        ])).toBe(false);
    });

    test("formatea unidades y decimales en español", () => {
        expect(textoValor(4, "mg/m³")).toBe("4 mg/m³");
        expect(textoValor(2.5, "µg/m³")).toBe("2,5 µg/m³");
    });
});

describe("carga desde la API y fallback", () => {
    test("consulta GET /contaminantes y ordena la respuesta de la API", async () => {
        const datos = [...COPIA_LOCAL_CONTAMINANTES].reverse();
        const fetcher = jest.fn(async () => respuesta(datos));
        const resultado = await obtenerContaminantes(fetcher, "http://localhost:8080/");

        expect(fetcher).toHaveBeenCalledWith("http://localhost:8080/contaminantes");
        expect(resultado.desdeCopiaLocal).toBe(false);
        expect(resultado.contaminantes.map(item => item.codigo)).toEqual(CODIGOS_CONTAMINANTES);
    });

    test.each([
        ["respuesta HTTP fallida", async () => respuesta([], false)],
        ["error de red", async () => { throw new Error("sin conexión"); }],
        ["respuesta incompleta", async () => respuesta(COPIA_LOCAL_CONTAMINANTES.slice(1))]
    ])("usa la copia local ante %s", async (_caso, fetcher) => {
        const resultado = await obtenerContaminantes(fetcher);
        expect(resultado.desdeCopiaLocal).toBe(true);
        expect(resultado.contaminantes.map(item => item.codigo)).toEqual(CODIGOS_CONTAMINANTES);
    });
});

describe("pantalla Contaminantes", () => {
    beforeEach(cargarPagina);

    test("muestra seis selectores y deja claro de dónde vienen los datos", () => {
        expect([...document.querySelectorAll("[data-contaminante]")].map(boton => boton.dataset.contaminante))
            .toEqual(CODIGOS_CONTAMINANTES);
        expect(document.querySelector(".nota-origen").textContent).toContain("El sensor AERIS solo mide ozono");
        expect(document.querySelector(".nota-origen").textContent).toContain("estaciones oficiales");
    });

    test("pinta los campos de la API y permite elegir otro contaminante", async () => {
        const datosApi = COPIA_LOCAL_CONTAMINANTES.map(item => ({ ...item }));
        datosApi[1].nombre = "NO₂ recibido de la API";
        datosApi[1].valorRecomendado = 26;
        const fetcher = jest.fn(async () => respuesta(datosApi));

        await iniciarPaginaContaminantes(fetcher, "https://aeris.example");

        expect(fetcher).toHaveBeenCalledWith("https://aeris.example/contaminantes");
        expect(document.getElementById("detalle-nombre").textContent).toBe("Ozono");
        expect(document.getElementById("detalle-descripcion").textContent).toBe(datosApi[0].descripcion);
        expect(document.getElementById("detalle-origen").textContent).toBe("Lo mide el sensor AERIS");
        expect(document.getElementById("valor-recomendado").textContent).toBe("100 µg/m³");

        document.querySelector('[data-contaminante="NO2"]').click();
        expect(document.getElementById("detalle-nombre").textContent).toBe("NO₂ recibido de la API");
        expect(document.getElementById("detalle-fuentes").textContent).toBe(datosApi[1].fuentes);
        expect(document.getElementById("detalle-salud").textContent).toBe(datosApi[1].efectosSalud);
        expect(document.getElementById("detalle-medioambiente").textContent).toBe(datosApi[1].efectosMedioambiente);
        expect(document.getElementById("valor-recomendado").textContent).toBe("26 µg/m³");
        expect(document.getElementById("valor-legal").textContent).toBe("200 µg/m³");
        expect(document.getElementById("periodo-legal").textContent).toBe("1 hora");
        expect(document.querySelector('[data-contaminante="NO2"]').getAttribute("aria-pressed")).toBe("true");
        expect(document.querySelector('[data-contaminante="O3"]').getAttribute("aria-pressed")).toBe("false");
        expect(document.getElementById("estado-contaminantes").textContent).toBe("");
    });

    test("muestra un aviso visible al usar la copia local", async () => {
        await iniciarPaginaContaminantes(async () => respuesta([], false));
        expect(document.getElementById("detalle-nombre").textContent).toBe("Ozono");
        expect(document.getElementById("estado-contaminantes").textContent).toContain("copia local");
        expect(document.getElementById("detalle-contaminante").getAttribute("aria-busy")).toBe("false");
    });
});
