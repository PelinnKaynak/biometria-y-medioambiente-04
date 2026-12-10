/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de la página Previsión (T026): la lógica (mejor momento,
// recomendación, días, clima, avisos) y lo que se pinta en la página.
// ------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const prev = require("../js/prevision");
const { crearPrevisionDePrueba } = require("../js/logica_prevision_fake");

const cargar = pagina => {
    const html = fs.readFileSync(path.join(__dirname, "../" + pagina), "utf8");
    document.documentElement.innerHTML = html.replace(/^[\s\S]*<html[^>]*>/, "").replace(/<\/html>[\s\S]*$/, "");
};

const dos = n => String(n).padStart(2, "0");

// 48 horas desde el 10/12/2026 a las 10:00; «valor» da el ozono de cada una (por posición)
function json(valor, extra = {}) {
    const predicciones = [];
    for (let i = 0; i < 48; i++) {
        const fecha = new Date(2026, 11, 10, 10 + i);
        predicciones.push({
            fecha_hora: `${fecha.getFullYear()}-${dos(fecha.getMonth() + 1)}-${dos(fecha.getDate())}T${dos(fecha.getHours())}:00:00`,
            ozono_predicho: typeof valor === "function" ? valor(i, fecha) : valor,
            clima: { temperatura: 20.4, humedad: 55, viento: 12.2, codigo: 3 }
        });
    }
    return { zona: "Gandia", simulados: false, ultima_observacion_utilizada: "2026-12-10T09:00:00", predicciones, ...extra };
}

describe("leerFechaPrevision()", () => {
    test("lee la hora sin moverla de zona", () => {
        const f = prev.leerFechaPrevision("2026-12-10T16:00:00");
        expect([f.getFullYear(), f.getMonth(), f.getDate(), f.getHours()]).toEqual([2026, 11, 10, 16]);
    });
    test("una fecha mala da null", () => {
        for (const mala of ["", null, undefined, "ayer", "2026-13-40T10:00:00", "2026-02-31T10:00:00"]) {
            expect(prev.leerFechaPrevision(mala)).toBeNull();
        }
    });
});

describe("leerPrevision()", () => {
    test("lee las 48 horas con su nivel de ozono de la web, no el del servidor", () => {
        const p = prev.leerPrevision(json(i => (i === 0 ? 240 : 100)));
        expect(p.horas).toHaveLength(48);
        expect(p.horas[0].nivel.texto).toBe("Malo");
        expect(p.horas[1].nivel.texto).toBe("Bueno");
        expect(p.pico.ozono).toBe(240);
    });

    test("se saltan las horas con fecha mala o ozono que no es un número", () => {
        const datos = json(60);
        datos.predicciones[0].ozono_predicho = null;
        datos.predicciones[1].fecha_hora = "basura";
        datos.predicciones[2].ozono_predicho = "alto";
        datos.predicciones[3] = null;
        expect(prev.leerPrevision(datos).horas).toHaveLength(44);
    });

    test("sin ninguna hora válida o sin lista da null", () => {
        expect(prev.leerPrevision(null)).toBeNull();
        expect(prev.leerPrevision({})).toBeNull();
        expect(prev.leerPrevision({ predicciones: [] })).toBeNull();
        expect(prev.leerPrevision({ predicciones: [{ fecha_hora: "x", ozono_predicho: 5 }] })).toBeNull();
    });

    test("campos null o «null» no acaban escritos en la pantalla", () => {
        const p = prev.leerPrevision(json(60, { advertencia: null, modelo: "null", explicacion: " NULL ", zona: null, calculada_en: "ayer" }));
        expect(p.advertencia).toBe("");
        expect(p.modelo).toBe("");
        expect(p.explicacion).toBe("");
        expect(p.zona).toBe("Gandia");
        expect(p.calculadaEn).toBeNull();
    });

    test("lee la explicación y si la previsión no está actualizada", () => {
        const p = prev.leerPrevision(json(60, { explicacion: "Sube por el calor.", desactualizada: true, calculada_en: "2026-12-10T10:30:00.000Z" }));
        expect(p.explicacion).toBe("Sube por el calor.");
        expect(p.desactualizada).toBe(true);
        expect(p.calculadaEn).toBeInstanceOf(Date);
        expect(prev.leerPrevision(json(60)).desactualizada).toBe(false);
    });
});

describe("clima", () => {
    test("nombreCielo() usa los mismos nombres que la app", () => {
        const esperado = { 0: "Despejado", 1: "Poco nuboso", 2: "Poco nuboso", 3: "Nublado", 45: "Niebla", 53: "Llovizna", 63: "Lluvia", 81: "Lluvia", 73: "Nieve", 86: "Nieve", 95: "Tormenta" };
        for (const [codigo, nombre] of Object.entries(esperado)) expect(prev.nombreCielo(Number(codigo))).toBe(nombre);
        expect(prev.nombreCielo(999)).toBeNull();
        expect(prev.nombreCielo(null)).toBeNull();
    });

    test("textoClima() dice lo que venga", () => {
        expect(prev.textoClima(prev.leerClima({ temperatura: 17.6, humedad: 70, viento: 11.2, codigo: 3 })))
            .toBe("18 °C · Nublado · viento 11 km/h · humedad 70 %");
        expect(prev.textoClima(prev.leerClima({ temperatura: 17.4 }))).toBe("17 °C");
        expect(prev.textoClima(null)).toBe("Clima no disponible");
    });

    test("sin temperatura válida no hay clima", () => {
        expect(prev.leerClima({ humedad: 50 })).toBeNull();
        expect(prev.leerClima({ temperatura: "20" })).toBeNull();
        expect(prev.leerClima(null)).toBeNull();
    });
});

describe("mejor momento y recomendación", () => {
    test("elige las 2 horas seguidas más bajas entre las 07:00 y las 22:00", () => {
        // la madrugada es más baja (20) pero no cuenta; el día más bajo es a las 19:00–20:00 de hoy
        const p = prev.leerPrevision(json((i, f) => (f.getHours() < 7 ? 20 : f.getHours() === 19 || f.getHours() === 20 ? 50 : 120)));
        expect(p.mejor.horas).toBe(2);
        expect(p.mejor.inicio.getHours()).toBe(19);
        expect(p.mejor.fin.getHours()).toBe(21);
        expect(p.mejor.media).toBe(50);
        expect(prev.textoFranja(p.mejor, p)).toBe("Hoy 19:00–21:00");
    });

    test("si solo hay horas de noche, usa la más baja de todas", () => {
        const fecha = h => new Date(2026, 11, 10, h);
        const horas = [2, 3, 4].map((h, i) => ({ fecha: fecha(h), ozono: [30, 10, 20][i], nivel: { clase: "bueno" }, clima: null }));
        const mejor = prev.mejorMomento(horas);
        expect(mejor.horas).toBe(1);
        expect(mejor.media).toBe(10);
    });

    test("textoFranja() de una sola hora", () => {
        const p = prev.leerPrevision(json(60));
        expect(prev.textoFranja({ inicio: new Date(2026, 11, 11, 8), fin: new Date(2026, 11, 11, 9), horas: 1 }, p)).toBe("Mañana a las 08:00");
    });

    test("recomienda limitar el aire libre solo si TODAS las horas son Malo o Muy malo", () => {
        expect(prev.leerPrevision(json(200)).limitar).toBe(true);
        expect(prev.leerPrevision(json(i => (i % 2 ? 300 : 200))).limitar).toBe(true);
        expect(prev.leerPrevision(json(i => (i === 5 ? 180 : 200))).limitar).toBe(false);
        expect(prev.leerPrevision(json(60)).limitar).toBe(false);
    });

    test("el límite del nivel: 180 es Moderado y 181 es Malo", () => {
        expect(prev.leerPrevision(json(180)).limitar).toBe(false);
        expect(prev.leerPrevision(json(181)).limitar).toBe(true);
    });
});

describe("días", () => {
    const p = prev.leerPrevision(json(60));

    test("hoy es el día de la última observación; después mañana y pasado mañana", () => {
        expect(prev.nombreDia(new Date(2026, 11, 10, 23), p)).toBe("hoy");
        expect(prev.nombreDia(new Date(2026, 11, 11, 0), p)).toBe("mañana");
        expect(prev.nombreDia(new Date(2026, 11, 12, 5), p)).toBe("pasado mañana");
        expect(prev.nombreDia(new Date(2026, 11, 14, 5), p)).toBe("lunes 14");
    });

    test("sin última observación, hoy es el día de la primera hora", () => {
        const sin = prev.leerPrevision(json(60, { ultima_observacion_utilizada: null }));
        expect(prev.diasDesdeHoy(new Date(2026, 11, 11, 3), sin)).toBe(1);
    });

    test("agruparPorDia() separa la previsión de 48 horas en días", () => {
        const grupos = prev.agruparPorDia(p);
        expect(grupos.map(g => g.dias)).toEqual([0, 1, 2]);
        expect(grupos.map(g => g.horas.length)).toEqual([14, 24, 10]);
    });
});

describe("avisos", () => {
    test("los datos simulados llevan siempre su aviso", () => {
        const p = prev.leerPrevision(json(60, { simulados: true, advertencia: "Datos de prueba." }));
        expect(prev.textoAviso(p)).toBe("Datos de prueba. No es una previsión real.");
        expect(prev.textoAviso(prev.leerPrevision(json(60, { simulados: true })))).toContain("demostración");
    });

    test("previsión no actualizada, con o sin fecha de cálculo", () => {
        const con = prev.leerPrevision(json(60, { desactualizada: true, calculada_en: new Date(2026, 11, 10, 8, 5).toISOString() }));
        expect(prev.textoDesactualizada(con)).toBe("No se ha podido recalcular la previsión. Estás viendo la última que se calculó, el 10/12 08:05.");
        const sin = prev.leerPrevision(json(60, { desactualizada: true }));
        expect(prev.textoDesactualizada(sin)).toBe("No se ha podido recalcular la previsión. Estás viendo la última que se calculó.");
    });
});

describe("la página", () => {
    beforeEach(() => cargar("prevision.html"));

    const ver = id => !document.getElementById(id).hidden;

    test("pinta el pico, el mejor momento, la gráfica con 48 barras y las horas por día", () => {
        prev.pintarPrevision(prev.leerPrevision(json((i, f) => (f.getHours() === 16 ? 170 : 90))));
        expect(ver("contenido-prevision")).toBe(true);
        expect(ver("cargando-prevision")).toBe(false);
        expect(document.getElementById("valor-pico").textContent).toBe("170 µg/m³");
        expect(document.getElementById("hora-pico").textContent).toBe("Hoy a las 16:00");
        expect(document.getElementById("nivel-pico").textContent).toBe("Moderado");
        expect(document.getElementById("punto-pico").className).toContain("punto-moderado");
        expect(document.querySelectorAll("#grafica-prevision .barra-grafica")).toHaveLength(48);
        expect(document.querySelectorAll("#grafica-prevision .barra-moderado")).toHaveLength(2);
        expect(document.querySelectorAll("#lista-horas .dia-prevision")).toHaveLength(3);
        expect(document.querySelectorAll("#lista-horas tbody tr")).toHaveLength(48);
        expect(document.querySelectorAll("#lista-horas .fila-pico")).toHaveLength(1);
        expect(document.getElementById("grafica-prevision").getAttribute("aria-label")).toContain("Pico de 170 µg/m³");
    });

    test("cada hora enseña su ozono con su nivel y su clima", () => {
        prev.pintarPrevision(prev.leerPrevision(json(60)));
        const fila = document.querySelector("#lista-horas tbody tr");
        expect(fila.cells[0].textContent).toBe("10:00");
        expect(fila.cells[1].textContent).toBe("60 µg/m³ · Bueno");
        expect(fila.cells[2].textContent).toBe("20 °C · Nublado · viento 12 km/h · humedad 55 %");
    });

    test("una hora sin clima lo dice y, si ninguna lo tiene, avisa", () => {
        const datos = json(60);
        datos.predicciones.forEach(p => delete p.clima);
        prev.pintarPrevision(prev.leerPrevision(datos));
        expect(document.querySelector("#lista-horas tbody tr").cells[2].textContent).toBe("Clima no disponible");
        expect(ver("aviso-sin-clima")).toBe(true);
        expect(document.getElementById("pie-prevision").textContent).not.toContain("Open-Meteo");

        prev.pintarPrevision(prev.leerPrevision(json(60)));
        expect(ver("aviso-sin-clima")).toBe(false);
        expect(document.getElementById("pie-prevision").textContent).toContain("Clima: previsión de Open-Meteo.com");
    });

    test("la recomendación de limitar el aire libre solo sale si todo es Malo o Muy malo", () => {
        prev.pintarPrevision(prev.leerPrevision(json(250)));
        expect(ver("tarjeta-limitar")).toBe(true);
        prev.pintarPrevision(prev.leerPrevision(json(60)));
        expect(ver("tarjeta-limitar")).toBe(false);
    });

    test("el aviso de simulados se ve y el de no actualizada solo cuando toca", () => {
        prev.pintarPrevision(prev.leerPrevision(json(60, { simulados: true })));
        expect(ver("aviso-simulado")).toBe(true);
        expect(ver("aviso-desactualizada")).toBe(false);
        prev.pintarPrevision(prev.leerPrevision(json(60, { simulados: false, desactualizada: true })));
        expect(ver("aviso-simulado")).toBe(false);
        expect(ver("aviso-desactualizada")).toBe(true);
    });

    test("la explicación del pico solo sale si el servidor la manda", () => {
        prev.pintarPrevision(prev.leerPrevision(json(60, { explicacion: "El ozono sube hasta las 16:00 por el calor." })));
        expect(ver("tarjeta-explicacion")).toBe(true);
        expect(document.getElementById("texto-explicacion").textContent).toContain("16:00");
        prev.pintarPrevision(prev.leerPrevision(json(60)));
        expect(ver("tarjeta-explicacion")).toBe(false);
    });

    test("la leyenda tiene los cuatro niveles con sus rangos", () => {
        prev.pintarPrevision(prev.leerPrevision(json(60)));
        const textos = [...document.querySelectorAll("#leyenda-niveles li")].map(li => li.textContent);
        expect(textos).toEqual(["Bueno 0 – 100 µg/m³", "Moderado 101 – 180 µg/m³", "Malo 181 – 240 µg/m³", "Muy malo > 240 µg/m³"]);
    });

    test("cargarPrevision() pinta la previsión de la lógica", async () => {
        await prev.cargarPrevision({ obtenerPrevision: async () => ({ correcto: true, prevision: crearPrevisionDePrueba(new Date(2026, 11, 10, 9)), tipo: "", error: "" }) });
        expect(ver("contenido-prevision")).toBe(true);
        expect(document.querySelectorAll("#lista-horas tbody tr")).toHaveLength(48);
    });

    test("si la previsión no está disponible, avisa y deja reintentar", async () => {
        await prev.cargarPrevision({ obtenerPrevision: async () => ({ correcto: false, prevision: null, tipo: "no_disponible", error: "La previsión no está disponible ahora mismo" }) });
        expect(ver("error-prevision")).toBe(true);
        expect(ver("contenido-prevision")).toBe(false);
        expect(document.getElementById("texto-error-prevision").textContent).toBe("La previsión no está disponible ahora mismo");
        expect(document.getElementById("boton-reintentar-prevision")).not.toBeNull();
    });

    test("si el servidor responde bien pero sin horas válidas, también avisa", async () => {
        await prev.cargarPrevision({ obtenerPrevision: async () => ({ correcto: true, prevision: { predicciones: [{ fecha_hora: "x" }] }, tipo: "", error: "" }) });
        expect(ver("error-prevision")).toBe(true);
        expect(document.getElementById("texto-error-prevision").textContent).toBe("No hay predicciones disponibles en este momento.");
    });
});

describe("enlaces de la web", () => {
    test.each(["index.html", "mapa.html", "contaminantes.html", "ayuda.html", "mi_cuenta.html", "historial.html", "prevision.html"])(
        "%s tiene Previsión en el menú", pagina => {
            cargar(pagina);
            const enlaces = [...document.querySelectorAll("nav a")].map(a => a.getAttribute("href"));
            expect(enlaces).toContain("prevision.html");
        });

    test("prevision.html marca su enlace como la página actual", () => {
        cargar("prevision.html");
        expect(document.querySelector('#menu-inicio a[aria-current="page"]').getAttribute("href")).toBe("prevision.html");
    });
});
