/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de la lista de normas de la contraseña (T002)
// ------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const { pintarNormas, activarNormas } = require("../js/normas_contrasena");

const html = fs.readFileSync(path.join(__dirname, "../registro.html"), "utf8");

beforeEach(() => {
    document.documentElement.innerHTML = new DOMParser()
        .parseFromString(html, "text/html").documentElement.innerHTML;
});

const lista = () => document.getElementById("normas-contrasena");
const cumplidas = () => [...lista().querySelectorAll("li.cumple")].map(li => li.dataset.norma);

test("registro.html tiene la lista, oculta al principio", () => {
    expect(lista()).not.toBeNull();
    expect(lista().classList.contains("oculto")).toBe(true);
});

test("pintarNormas() marca con ✓ las que se cumplen", () => {
    pintarNormas(lista(), "Aire2026", {});
    expect(lista().querySelectorAll("li")).toHaveLength(6);
    expect(cumplidas()).toEqual(["longitud", "mayuscula", "minuscula", "numero", "datosPersonales"]);
    expect(lista().querySelector('[data-norma="simbolo"]').textContent).toBe("○ Símbolo");
    expect(lista().querySelector('[data-norma="numero"]').textContent).toBe("✓ Número");
});

test("activarNormas(): aparece al entrar, se repinta al escribir y se oculta si sale vacía", () => {
    const campo = document.getElementById("contrasena");
    activarNormas(campo, lista(), () => ({ nombre: "Marta" }));

    campo.dispatchEvent(new Event("focus"));
    expect(lista().classList.contains("oculto")).toBe(false);

    campo.value = "Marta2026!";
    campo.dispatchEvent(new Event("input"));
    expect(cumplidas()).not.toContain("datosPersonales");
    expect(cumplidas()).toHaveLength(5);

    campo.value = "";
    campo.dispatchEvent(new Event("input"));
    campo.dispatchEvent(new Event("blur"));
    expect(lista().classList.contains("oculto")).toBe(true);
});

test("restablecer.html también tiene la lista", () => {
    const otra = fs.readFileSync(path.join(__dirname, "../restablecer.html"), "utf8");
    expect(otra).toContain('id="normas-contrasena"');
    expect(otra).toContain("js/normas_contrasena.js");
});
