/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas del mapa público (mapa.html, T012)
// ------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const { LogicaMapaFake } = require("../js/logica_mapa_fake");
const inicio = require("../js/inicio");

const html = fs.readFileSync(path.join(__dirname, "../mapa.html"), "utf8");
const AHORA = new Date(2026, 10, 8, 18, 50);
const texto = id => document.getElementById(id).textContent;
const visible = id => !document.getElementById(id).classList.contains("oculto");

function estadoInicial() {
    return { contaminante: "O3", mediciones: [], tipos: ["ciudadano", "oficial"], zona: { ...inicio.ZONA_POR_DEFECTO }, ahora: AHORA };
}

beforeEach(() => {
    document.documentElement.innerHTML = html.replace(/^[\s\S]*<html[^>]*>/, "").replace(/<\/html>[\s\S]*$/, "");
    sessionStorage.clear();
});

describe("nivelContaminante()", () => {
    test.each([
        ["O3", 84, "Bueno"], ["O3", 100, "Bueno"], ["O3", 150, "Moderado"], ["O3", 196, "Malo"], ["O3", 260, "Muy malo"],
        ["NO2", 18, "Bueno"], ["NO2", 92, "Malo"], ["PM10", 31, "Moderado"], ["CO", 0.4, "Bueno"], ["CO", 12, "Muy malo"]
    ])("%s con %p es %s", (contaminante, valor, nivel) => {
        expect(inicio.nivelContaminante(contaminante, valor).texto).toBe(nivel);
    });
});

describe("distancias y búsqueda", () => {
    const mediciones = [
        { municipio: "Gandia", lat: 38.967, lon: -0.181 },
        { municipio: "Valencia", lat: 39.470, lon: -0.376 },
        { municipio: "Castelló de la Plana", lat: 39.986, lon: -0.051 }
    ];

    test("distanciaKm() entre Gandia y Valencia ronda los 58 km", () => {
        expect(inicio.distanciaKm(mediciones[0], mediciones[1])).toBeCloseTo(58, -1);
    });

    test("medicionMasCercana() elige la más próxima", () => {
        expect(inicio.medicionMasCercana(mediciones, { lat: 39.4, lon: -0.4 }).municipio).toBe("Valencia");
        expect(inicio.medicionMasCercana([], { lat: 0, lon: 0 })).toBeNull();
    });

    test("buscarMunicipio() no tiene en cuenta mayúsculas ni tildes", () => {
        expect(inicio.buscarMunicipio("castello", mediciones).municipio).toBe("Castelló de la Plana");
        expect(inicio.buscarMunicipio("VALENCIA", mediciones).municipio).toBe("Valencia");
        expect(inicio.buscarMunicipio("gan", mediciones).municipio).toBe("Gandia");
        expect(inicio.buscarMunicipio("Lugo", mediciones)).toBeNull();
        expect(inicio.buscarMunicipio("  ", mediciones)).toBeNull();
    });

    test("listaMunicipios() quita repetidos y ordena", () => {
        expect(inicio.listaMunicipios([...mediciones, mediciones[0]])).toEqual(["Castelló de la Plana", "Gandia", "Valencia"]);
    });

    test("filtrarPorTipo() deja solo las capas marcadas", () => {
        const m = [{ tipo: "ciudadano" }, { tipo: "oficial" }];
        expect(inicio.filtrarPorTipo(m, ["oficial"])).toEqual([{ tipo: "oficial" }]);
    });
});

describe("textos", () => {
    test("textoActualizado() hoy, ayer y otro día", () => {
        expect(inicio.textoActualizado(new Date(2026, 10, 8, 18, 42).toISOString(), AHORA)).toBe("Actualizado hoy a las 18:42");
        expect(inicio.textoActualizado(new Date(2026, 10, 7, 9, 5).toISOString(), AHORA)).toBe("Actualizado ayer a las 9:05");
        expect(inicio.textoActualizado(new Date(2026, 10, 3, 9, 5).toISOString(), AHORA)).toBe("Actualizado el 3 nov a las 9:05");
    });

    test("accesoCabecera() según la sesión", () => {
        expect(inicio.accesoCabecera(null)).toEqual({ texto: "Acceder", url: "login.html" });
        expect(inicio.accesoCabecera({ rol: "portador" })).toEqual({ texto: "Mi cuenta", url: "mi_cuenta.html" });
        expect(inicio.accesoCabecera({ rol: "administrador" }).url).toBe("../web_admin/panel_nodos.html");
    });

    test("pintarCabecera() cambia el botón Acceder", () => {
        inicio.pintarCabecera({ rol: "portador" });
        expect(texto("boton-acceder")).toBe("Mi cuenta");
        expect(document.getElementById("boton-acceder").getAttribute("href")).toBe("mi_cuenta.html");
    });
});

describe("cambiarContaminante() y Tu zona", () => {
    test("con ozono muestra la medición de Gandia", async () => {
        const estado = estadoInicial();
        const pintar = jest.fn();

        await inicio.cambiarContaminante(new LogicaMapaFake(0, AHORA), estado, "O3", pintar);

        expect(pintar).toHaveBeenCalled();
        expect(texto("titulo-zona")).toBe("Tu zona ahora · Gandia");
        expect(texto("nivel-zona")).toBe("Bueno");
        expect(texto("valor-zona")).toBe("Ozono: 84 µg/m³");
        expect(document.querySelector("[data-contaminante=O3]").classList.contains("activo")).toBe(true);
        expect(document.querySelectorAll("#lista-municipios option").length).toBeGreaterThan(10);
        expect(visible("aviso-mapa")).toBe(false);
    });

    test("al cambiar a NO2 marca el botón y usa sus límites", async () => {
        const estado = estadoInicial();
        await inicio.cambiarContaminante(new LogicaMapaFake(0, AHORA), estado, "NO2", jest.fn());
        expect(document.querySelector("[data-contaminante=NO2]").getAttribute("aria-pressed")).toBe("true");
        expect(document.querySelector("[data-contaminante=O3]").getAttribute("aria-pressed")).toBe("false");
        expect(texto("valor-zona")).toBe("NO₂: 18 µg/m³");
    });

    test("sin estaciones oficiales no hay NO2 y lo dice", async () => {
        const estado = estadoInicial();
        estado.tipos = ["ciudadano"];
        await inicio.cambiarContaminante(new LogicaMapaFake(0, AHORA), estado, "NO2", jest.fn());
        expect(texto("nivel-zona")).toBe("Sin datos");
    });

    test("si la medición más cercana está lejos dice dónde se midió", async () => {
        const estado = estadoInicial();
        estado.zona = { municipio: "Xàtiva", lat: 38.99, lon: -0.52 };
        await inicio.cambiarContaminante(new LogicaMapaFake(0, AHORA), estado, "O3", jest.fn());
        expect(texto("valor-zona")).toMatch(/\(medido en /);
    });

    test("sin mediciones (servidor sin T017) avisa en el mapa", async () => {
        const estado = estadoInicial();
        const logica = { obtenerMediciones: async () => ({ correcto: true, mediciones: [], error: "" }) };
        await inicio.cambiarContaminante(logica, estado, "O3", jest.fn());
        expect(visible("aviso-mapa")).toBe(true);
        expect(texto("aviso-mapa")).toBe("Todavía no hay mediciones para mostrar en el mapa.");
    });

    test("si falla el servidor enseña el error", async () => {
        const estado = estadoInicial();
        const logica = { obtenerMediciones: async () => ({ correcto: false, mediciones: [], error: "No se puede conectar con el servidor" }) };
        await inicio.cambiarContaminante(logica, estado, "O3", jest.fn());
        expect(texto("aviso-mapa")).toBe("No se puede conectar con el servidor");
    });
});

describe("buscar()", () => {
    test("un municipio con mediciones pasa a ser Tu zona y mueve el mapa", async () => {
        const estado = estadoInicial();
        await inicio.cambiarContaminante(new LogicaMapaFake(0, AHORA), estado, "O3", jest.fn());
        const irAPunto = jest.fn();

        expect(inicio.buscar(estado, "alicante", irAPunto)).toBe(true);

        expect(texto("titulo-zona")).toBe("Tu zona ahora · Alicante");
        expect(texto("nivel-zona")).toBe("Malo");
        expect(irAPunto).toHaveBeenCalledWith(expect.objectContaining({ municipio: "Alicante" }));
    });

    test("un municipio sin mediciones avisa y no mueve el mapa", async () => {
        const estado = estadoInicial();
        await inicio.cambiarContaminante(new LogicaMapaFake(0, AHORA), estado, "O3", jest.fn());
        const irAPunto = jest.fn();

        expect(inicio.buscar(estado, "Lugo", irAPunto)).toBe(false);

        expect(texto("aviso-buscar")).toBe("No hay mediciones en «Lugo»");
        expect(irAPunto).not.toHaveBeenCalled();
    });
});

describe("LogicaMapaFake", () => {
    test("los sensores ciudadanos solo miden ozono", async () => {
        const logica = new LogicaMapaFake(0, AHORA);
        const ozono = await logica.obtenerMediciones("O3");
        const no2 = await logica.obtenerMediciones("NO2");
        expect(ozono.mediciones.some(m => m.tipo === "ciudadano")).toBe(true);
        expect(no2.mediciones.every(m => m.tipo === "oficial")).toBe(true);
        expect(no2.mediciones[0].unidad).toBe("µg/m³");
        expect((await logica.obtenerMediciones("CO")).mediciones[0].unidad).toBe("mg/m³");
    });

    test("rechaza un contaminante desconocido", async () => {
        const r = await new LogicaMapaFake(0, AHORA).obtenerMediciones("SO2");
        expect(r.correcto).toBe(false);
    });
});

describe("vista inicial del mapa", () => {
    test("empieza acercado a Gandia y se puede alejar hasta ver España", () => {
        expect(inicio.ZONA_POR_DEFECTO.municipio).toBe("Gandia");
        expect(inicio.ZOOM_INICIAL).toBeGreaterThanOrEqual(11);
        expect(inicio.ZOOM_MINIMO).toBeLessThanOrEqual(6);
    });
});

describe("menú de la página del mapa", () => {
    test("tiene los enlaces a Ayuda y a Planes de la portada", () => {
        const enlaces = [...document.querySelectorAll("#menu-inicio a")].map((a) => a.textContent.trim());
        expect(enlaces).toEqual(["Inicio", "Mapa", "Contaminantes", "Ayuda", "Planes"]);
        expect(document.querySelector('#menu-inicio a[href="index.html#planes"]')).not.toBeNull();
    });
});
describe("puntoDelEnlace() (T028)", () => {
    test("lee lat, lon y el texto del aviso", () => {
        expect(inicio.puntoDelEnlace("?lat=38.96812&lon=-0.17941&aviso=Ozono+alto+en+tu+zona"))
            .toEqual({ lat: 38.96812, lon: -0.17941, texto: "Ozono alto en tu zona" });
    });

    test("sin coordenadas o con coordenadas imposibles no hay punto", () => {
        expect(inicio.puntoDelEnlace("")).toBeNull();
        expect(inicio.puntoDelEnlace("?lat=39")).toBeNull();
        expect(inicio.puntoDelEnlace("?lat=abc&lon=1")).toBeNull();
        expect(inicio.puntoDelEnlace("?lat=95&lon=1")).toBeNull();
    });

    test("el texto se recorta a 200 caracteres", () => {
        expect(inicio.puntoDelEnlace("?lat=1&lon=1&aviso=" + "a".repeat(300)).texto).toHaveLength(200);
    });
});

// ------------------------------------------------------------
// Capa interpolada (T036)
// ------------------------------------------------------------

describe("zonaParaPedir() (T036)", () => {
    test("ordena los lados y devuelve la zona", () => {
        expect(inicio.zonaParaPedir(38.97, 38.96, -0.17, -0.19)).toEqual({ latMin: 38.96, latMax: 38.97, lngMin: -0.19, lngMax: -0.17 });
    });

    test("null si un lado pasa de 0,5° o la zona no tiene tamaño", () => {
        expect(inicio.zonaParaPedir(38, 38.6, -0.2, -0.1)).toBeNull();
        expect(inicio.zonaParaPedir(38.9, 39, -1, 0)).toBeNull();
        expect(inicio.zonaParaPedir(38.9, 38.9, -0.2, -0.1)).toBeNull();
    });

    test("recorta la zona al mundo", () => {
        expect(inicio.zonaParaPedir(89.8, 90.2, 179.8, 180.3)).toEqual({ latMin: 89.8, latMax: 90, lngMin: 179.8, lngMax: 180 });
    });
});

describe("mapaInterpoladoDesdeJSON() (T036)", () => {
    test("se salta las celdas no válidas y pone 50 m y 10 m si faltan", () => {
        const datos = inicio.mapaInterpoladoDesdeJSON({
            contaminante: "O3", unidad: "µg/m³",
            celdas: [{ lat: 38.967, lon: -0.181, valor: 84 }, { lat: "x", lon: 0, valor: 1 }, { lat: 95, lon: 0, valor: 1 }, null]
        });
        expect(datos.celdas).toHaveLength(1);
        expect(datos.radioM).toBe(50);
        expect(datos.tamanoCeldaM).toBe(10);
    });

    test("una respuesta rara da un mapa vacío", () => {
        expect(inicio.mapaInterpoladoDesdeJSON(null).celdas).toEqual([]);
        expect(inicio.mapaInterpoladoDesdeJSON({ celdas: "no" }).celdas).toEqual([]);
    });
});

describe("celdas (T036)", () => {
    const datos = { contaminante: "O3", unidad: "µg/m³", radioM: 50, tamanoCeldaM: 10, celdas: [{ lat: 38.967, lon: -0.181, valor: 95.4 }] };

    test("cada celda mide 10 m de lado", () => {
        const [[sur, oeste], [norte, este]] = inicio.limitesCelda(datos.celdas[0], 10);
        expect((norte - sur) * 111320).toBeCloseTo(10, 5);
        expect((este - oeste) * 111320 * Math.cos(38.967 * Math.PI / 180)).toBeCloseTo(10, 5);
    });

    test("celdaEn() encuentra la celda pulsada y nada fuera de ella", () => {
        expect(inicio.celdaEn(datos, 38.96702, -0.18102)).toBe(datos.celdas[0]);
        expect(inicio.celdaEn(datos, 38.9672, -0.181)).toBeNull();
    });

    test("la ficha dice el valor estimado, el nivel y la distancia", () => {
        const ficha = inicio.textoFichaEstimada(datos, datos.celdas[0]);
        expect(ficha.valor).toBe("≈ 95 µg/m³ · Bueno");
        expect(ficha.detalle).toBe("Valor estimado (capa interpolada)");
        expect(ficha.origen).toBe("Calculado con las mediciones a menos de 50 m");
    });

    test("la ficha se monta como texto", () => {
        const nodo = inicio.contenidoFichaEstimada({ valor: "<b>x</b>", detalle: "d", origen: "o" });
        expect(nodo.querySelector("b")).toBeNull();
        expect(nodo.textContent).toContain("<b>x</b>");
    });
});

describe("cargarInterpolado() (T036)", () => {
    const CERCA = { zoom: 16, sur: 38.964, norte: 38.970, oeste: -0.186, este: -0.176 };

    test("acercado pide la zona visible y guarda las celdas", async () => {
        const capa = inicio.crearCapaInterpolada();
        const pintar = jest.fn();
        expect(await inicio.cargarInterpolado(new LogicaMapaFake(0, AHORA), capa, estadoInicial(), CERCA, pintar)).toBe(true);
        expect(capa.datos.celdas.length).toBeGreaterThan(50);
        expect(capa.datos.celdas.every(c => c.lat >= CERCA.sur && c.lat <= CERCA.norte)).toBe(true);
        expect(pintar).toHaveBeenCalled();
        expect(visible("pista-capa")).toBe(false);
    });

    test("no hay celdas a más de 50 m de una medición", async () => {
        const capa = inicio.crearCapaInterpolada();
        await inicio.cargarInterpolado(new LogicaMapaFake(0, AHORA), capa, estadoInicial(), CERCA, () => {});
        const puntos = (await new LogicaMapaFake(0, AHORA).obtenerMediciones("O3")).mediciones;
        for (const celda of capa.datos.celdas) {
            const minima = Math.min(...puntos.map(p => inicio.distanciaKm(celda, p) * 1000));
            expect(minima).toBeLessThanOrEqual(50.5);
        }
    });

    test("lejos (zoom < 13) vacía la capa sin preguntar y pide acercarse", async () => {
        const logica = { obtenerInterpolado: jest.fn() };
        const capa = inicio.crearCapaInterpolada();
        capa.datos.celdas = [{ lat: 1, lon: 1, valor: 1 }];
        await inicio.cargarInterpolado(logica, capa, estadoInicial(), { ...CERCA, zoom: 12 }, () => {});
        expect(logica.obtenerInterpolado).not.toHaveBeenCalled();
        expect(capa.datos.celdas).toEqual([]);
        expect(visible("pista-capa")).toBe(true);
    });

    test("tira la respuesta si ya se ha pedido otra zona", async () => {
        let responder;
        const logica = { obtenerInterpolado: () => new Promise(r => { responder = r; }) };
        const capa = inicio.crearCapaInterpolada();
        const primera = inicio.cargarInterpolado(logica, capa, estadoInicial(), CERCA, () => {});
        capa.peticion++;                    // el mapa se ha movido
        responder({ correcto: true, datos: { contaminante: "O3", celdas: [{ lat: 1, lon: 1, valor: 1 }] } });
        expect(await primera).toBe(false);
        expect(capa.datos.celdas).toEqual([]);
    });

    test("sin conexión se queda con las celdas que tenía", async () => {
        const capa = inicio.crearCapaInterpolada();
        capa.datos.celdas = [{ lat: 1, lon: 1, valor: 1 }];
        const logica = { obtenerInterpolado: async () => ({ correcto: false, datos: null, error: "x" }) };
        await inicio.cargarInterpolado(logica, capa, estadoInicial(), CERCA, () => {});
        expect(capa.datos.celdas).toHaveLength(1);
    });

    test("con la capa oculta no pide nada", async () => {
        const logica = { obtenerInterpolado: jest.fn() };
        const capa = { ...inicio.crearCapaInterpolada(), visible: false };
        expect(await inicio.cargarInterpolado(logica, capa, estadoInicial(), CERCA, () => {})).toBe(false);
        expect(logica.obtenerInterpolado).not.toHaveBeenCalled();
    });
});

describe("botón de la capa interpolada (T036)", () => {
    test("empieza visible y alterna el texto, aria-pressed y la nota", () => {
        const capa = inicio.crearCapaInterpolada();
        const recargar = jest.fn();
        const pintar = jest.fn();
        inicio.pintarBotonCapa(capa);
        const boton = document.getElementById("boton-capa-interpolada");
        expect(boton.getAttribute("aria-pressed")).toBe("true");
        expect(texto("texto-capa-interpolada")).toBe("Ocultar la capa interpolada");

        inicio.cambiarCapaInterpolada(capa, recargar, pintar);
        expect(capa.visible).toBe(false);
        expect(boton.getAttribute("aria-pressed")).toBe("false");
        expect(texto("texto-capa-interpolada")).toBe("Mostrar la capa interpolada");
        expect(visible("nota-capa")).toBe(false);
        expect(pintar).toHaveBeenCalled();

        inicio.cambiarCapaInterpolada(capa, recargar, pintar);
        expect(capa.visible).toBe(true);
        expect(recargar).toHaveBeenCalledTimes(1);
        expect(visible("nota-capa")).toBe(true);
    });

    test("ocultarla descarta la respuesta que esté en camino", () => {
        const capa = inicio.crearCapaInterpolada();
        const antes = capa.peticion;
        inicio.cambiarCapaInterpolada(capa, () => {}, () => {});
        expect(capa.peticion).toBe(antes + 1);
    });
});
