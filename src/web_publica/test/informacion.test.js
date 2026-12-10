/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de las páginas de información (contaminantes,
// normativa y consejos)
// ------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const info = require("../js/informacion");

const cargar = pagina => {
    const html = fs.readFileSync(path.join(__dirname, "../" + pagina), "utf8");
    document.documentElement.innerHTML = html.replace(/^[\s\S]*<html[^>]*>/, "").replace(/<\/html>[\s\S]*$/, "");
};

describe("cabecera", () => {
    test.each(["index.html", "contaminantes.html", "normativa.html", "consejos.html"])("%s: Acceder cambia con la sesión y el menú se abre", pagina => {
        cargar(pagina);
        info.iniciarCabeceraInfo({ rol: "portador" });
        expect(document.getElementById("boton-acceder").textContent).toBe("Mi cuenta");
        document.getElementById("boton-menu-inicio").click();
        expect(document.getElementById("menu-inicio").classList.contains("abierto")).toBe(true);
    });
});

describe("enlaces", () => {
    test("contaminantes lleva a normativa y a consejos", () => {
        cargar("contaminantes.html");
        const enlaces = [...document.querySelectorAll(".tarjeta-enlace")].map(a => a.getAttribute("href"));
        expect(enlaces).toEqual(["normativa.html", "consejos.html"]);
    });

    test("los textos oficiales se abren en otra pestaña", () => {
        cargar("normativa.html");
        const enlaces = [...document.querySelectorAll(".tarjeta-texto")];
        expect(enlaces).toHaveLength(4);
        expect(enlaces.every(a => a.target === "_blank" && a.rel === "noopener")).toBe(true);
    });
});

describe("portada (index.html)", () => {
    beforeEach(() => cargar("index.html"));

    test("el menú tiene Inicio, Mapa, Previsión, Contaminantes, Ayuda y Planes, con Inicio marcado", () => {
        const enlaces = [...document.querySelectorAll("#menu-inicio a")];
        expect(enlaces.map(a => a.getAttribute("href"))).toEqual(["index.html", "mapa.html", "prevision.html", "contaminantes.html", "ayuda.html", "#planes"]);
        expect(enlaces[0].getAttribute("aria-current")).toBe("page");
    });

    test("«Ver el mapa» lleva a mapa.html y «Cómo funciona» baja a la sección del proyecto", () => {
        expect(document.querySelector(".boton-portada").getAttribute("href")).toBe("mapa.html");
        expect(document.querySelector(".enlace-portada").getAttribute("href")).toBe("#proyecto");
        expect(document.getElementById("proyecto")).not.toBeNull();
    });

    test("la sección de la app tiene las cuatro funciones y el móvil", () => {
        expect(document.querySelectorAll("#la-app [data-funcion]")).toHaveLength(4);
        expect(document.getElementById("pantalla-app").getAttribute("src")).toBe("img/app-inicio.jpg");
    });

    test("la portada no carga el mapa", () => {
        expect(document.getElementById("mapa")).toBeNull();
    });
});

describe("menú en las demás páginas", () => {
    test.each(["mapa.html", "contaminantes.html", "normativa.html", "consejos.html"])("%s enlaza a Inicio, Mapa, Previsión, Contaminantes, Ayuda y Planes", pagina => {
        cargar(pagina);
        const enlaces = [...document.querySelectorAll("#menu-inicio a")].map(a => a.getAttribute("href"));
        expect(enlaces).toEqual(["index.html", "mapa.html", "prevision.html", "contaminantes.html", "ayuda.html", "index.html#planes"]);
    });
});