/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas del registro de usuario en la web (T034 · H001)
// ------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const { LogicaFake } = require("../js/logica_fake");
const registro = require("../js/registro");

const html = fs.readFileSync(path.join(__dirname, "../registro.html"), "utf8");
const eventoFalso = () => ({ preventDefault: jest.fn() });
const visible = id => !document.getElementById(id).classList.contains("oculto");
const tieneError = id => document.getElementById(id).classList.contains("error");

function rellenar(datos) {
    const completos = Object.assign({
        nombre: "Marta", apellidos: "Ribes Soler", correo: "marta@correo.es",
        contrasena: "Aeris2026!", repetida: "Aeris2026!", privacidad: true, mayor14: true
    }, datos);
    for (const [id, valor] of Object.entries(completos)) {
        if (id === "privacidad" || id === "mayor14") document.getElementById(id).checked = valor;
        else document.getElementById(id).value = valor;
    }
}

beforeEach(() => {
    document.documentElement.innerHTML = new DOMParser()
        .parseFromString(html, "text/html").documentElement.innerHTML;
    sessionStorage.clear();
});

describe("validarRegistro()", () => {
    const datos = extra => Object.assign(
        { nombre: "José Luis", apellidos: "García-Ortega", correo: "jl@correo.es", contrasena: "Aeris2026!",
            privacidadAceptada: true, mayorDe14: true }, extra);

    test("acepta datos correctos", () => {
        expect(registro.validarRegistro(datos(), "Aeris2026!")).toEqual([]);
    });

    test("rechaza números en el nombre y en los apellidos", () => {
        const errores = registro.validarRegistro(datos({ nombre: "Jose2", apellidos: "G_O" }), "Aeris2026!");
        expect(errores.map(e => e.campo)).toEqual(["nombre", "apellidos"]);
    });

    test("rechaza una contraseña sin números", () => {
        const errores = registro.validarRegistro(datos({ contrasena: "sinnumeros" }), "sinnumeros");
        expect(errores).toEqual([{ campo: "contrasena",
            mensaje: "La contraseña debe tener al menos 8 caracteres, con una mayúscula, una minúscula, "
                + "un número y un símbolo, y no puede contener tu nombre ni tu correo." }]);
    });

    test("exige aceptar la política de privacidad (T003)", () => {
        expect(registro.validarRegistro(datos({ privacidadAceptada: false }), "Aeris2026!")).toEqual([
            { campo: "privacidad", mensaje: "Para crear la cuenta tienes que aceptar la política de privacidad" }
        ]);
    });

    test("avisa si las contraseñas no coinciden", () => {
        expect(registro.validarRegistro(datos(), "aeris2027")).toEqual([
            { campo: "repetida", mensaje: "Las dos contraseñas no coinciden" }
        ]);
    });
});

describe("enviarRegistro()", () => {
    test("crea la cuenta, deja la sesión iniciada y lleva a Mi cuenta", async () => {
        const logica = new LogicaFake(0);
        const irA = jest.fn();
        rellenar({});

        await registro.enviarRegistro(eventoFalso(), logica, irA);

        expect(irA).toHaveBeenCalledWith("mi_cuenta.html");
        expect(logica.usuarioActual()).toMatchObject({ correo: "marta@correo.es", rol: "PORTADOR" });
        const login = await logica.iniciarSesion({ correo: "marta@correo.es", contrasena: "Aeris2026!" });
        expect(login.correcto).toBe(true);
    });

    test("sin marcar la casilla de privacidad no crea la cuenta y marca la casilla (T003)", async () => {
        const logica = { registrarUsuario: jest.fn() };
        rellenar({ privacidad: false });

        await registro.enviarRegistro(eventoFalso(), logica, jest.fn());

        expect(logica.registrarUsuario).not.toHaveBeenCalled();
        expect(tieneError("privacidad")).toBe(true);
        expect(document.getElementById("texto-error").textContent)
            .toBe("Para crear la cuenta tienes que aceptar la política de privacidad");
    });

    test("exige confirmar que se tienen 14 años o más", () => {
        const datos = extra => Object.assign({ nombre: "José Luis", apellidos: "García-Ortega", correo: "jl@correo.es",
            contrasena: "Aeris2026!", privacidadAceptada: true, mayorDe14: true }, extra);
        expect(registro.validarRegistro(datos({ mayorDe14: false }), "Aeris2026!")).toEqual([
            { campo: "mayor14", mensaje: "Para crear la cuenta tienes que confirmar que tienes 14 años o más" }
        ]);
        expect(registro.validarRegistro(datos({ mayorDe14: undefined }), "Aeris2026!")).toHaveLength(1);
    });

    test("sin marcar «Tengo 14 años o más» no crea la cuenta y marca la casilla", async () => {
        const logica = { registrarUsuario: jest.fn() };
        rellenar({ mayor14: false });

        await registro.enviarRegistro(eventoFalso(), logica, jest.fn());

        expect(logica.registrarUsuario).not.toHaveBeenCalled();
        expect(tieneError("mayor14")).toBe(true);
        expect(tieneError("privacidad")).toBe(false);
        expect(document.getElementById("texto-error").textContent).toBe("Para crear la cuenta tienes que confirmar que tienes 14 años o más");
    });

    test("la casilla de la edad existe, empieza sin marcar y es obligatoria", () => {
        const casilla = document.getElementById("mayor14");
        expect(casilla.checked).toBe(false);
        expect(casilla.required).toBe(true);
        expect(document.querySelector('label[for="mayor14"]').textContent).toBe("Tengo 14 años o más");
    });

    test("envía mayorDe14: true a la lógica cuando la casilla está marcada", async () => {
        const logica = { registrarUsuario: jest.fn().mockResolvedValue({ correcto: true }) };
        rellenar({});

        await registro.enviarRegistro(eventoFalso(), logica, jest.fn());

        expect(logica.registrarUsuario).toHaveBeenCalledWith(expect.objectContaining({ mayorDe14: true }));
    });

    test("envía privacidadAceptada: true a la lógica cuando la casilla está marcada (T003)", async () => {
        const logica = { registrarUsuario: jest.fn().mockResolvedValue({ correcto: true }) };
        rellenar({});

        await registro.enviarRegistro(eventoFalso(), logica, jest.fn());

        expect(logica.registrarUsuario).toHaveBeenCalledWith(expect.objectContaining({ privacidadAceptada: true }));
    });

    test("el registro enlaza a la política y la casilla empieza sin marcar (T003)", () => {
        const enlace = document.querySelector(".fila-privacidad a");
        expect(enlace.getAttribute("href")).toBe("privacidad.html");
        expect(document.getElementById("privacidad").checked).toBe(false);
    });

    test("con datos mal escritos marca los campos y no llama a la lógica", async () => {
        const logica = { registrarUsuario: jest.fn() };
        rellenar({ nombre: "", correo: "marta@" });

        await registro.enviarRegistro(eventoFalso(), logica, jest.fn());

        expect(logica.registrarUsuario).not.toHaveBeenCalled();
        expect(tieneError("nombre")).toBe(true);
        expect(tieneError("correo")).toBe(true);
        expect(document.getElementById("texto-error").textContent).toBe("Escribe tu nombre");
    });

    test("si el correo ya tiene cuenta, ofrece iniciar sesión o recuperar la contraseña", async () => {
        const irA = jest.fn();
        rellenar({ correo: "laura@correo.es" });

        await registro.enviarRegistro(eventoFalso(), new LogicaFake(0), irA);

        expect(irA).not.toHaveBeenCalled();
        expect(tieneError("correo")).toBe(true);
        expect(visible("ayuda-correo-repetido")).toBe(true);
    });
});

describe("alternarVisibilidadRegistro()", () => {
    test("muestra solo el campo de su botón", () => {
        registro.alternarVisibilidadRegistro(document.querySelector('.boton-ojo[data-campo="contrasena"]'));
        expect(document.getElementById("contrasena").type).toBe("text");
        expect(document.getElementById("repetida").type).toBe("password");
    });
});
describe("página de la política de privacidad (T003)", () => {
    const paginas = ["index", "ayuda", "consejos", "contaminantes", "mapa", "mi_cuenta", "normativa", "vincular"];

    test.each(paginas)("el pie de %s enlaza a privacidad.html", pagina => {
        const texto = fs.readFileSync(path.join(__dirname, "..", pagina + ".html"), "utf8");
        const dom = new DOMParser().parseFromString(texto, "text/html");
        const enlaces = [...dom.querySelectorAll(".pie-web a")].map(a => a.getAttribute("href"));
        expect(enlaces).toContain("privacidad.html");
    });

    test("privacidad.html existe y tiene título y los apartados de la política", () => {
        const texto = fs.readFileSync(path.join(__dirname, "..", "privacidad.html"), "utf8");
        const dom = new DOMParser().parseFromString(texto, "text/html");
        expect(dom.querySelector("h1").textContent).toBe("Política de privacidad de AERIS");
        expect(dom.querySelectorAll("main h2").length).toBe(9);
    });

    test("la política está completa: sin marcas pendientes ni aviso de borrador, con responsable, contacto y edad", () => {
        const texto = fs.readFileSync(path.join(__dirname, "..", "privacidad.html"), "utf8");
        const dom = new DOMParser().parseFromString(texto, "text/html");
        expect(dom.querySelector("mark.pendiente")).toBeNull();
        expect(dom.querySelector(".aviso-borrador")).toBeNull();
        expect(texto).toContain("ifigpar@upv.edu.es");
        expect(texto).toContain("Tengo 14 años o más");
        expect(texto).not.toMatch(/consentimiento para (el )?mapa|retirar.*mapa/i);
    });
});
