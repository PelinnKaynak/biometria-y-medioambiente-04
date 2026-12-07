/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de la página Ayuda (T042 · H038)
// Criterios de validación:
// 1. La página muestra las preguntas frecuentes, el formulario y Mis incidencias.
// 2. Con el mensaje vacío no se envía.
// 3. Cada incidencia muestra su estado y la respuesta.
// 4. Sigue los diseños de Figma.
// ------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const { LogicaAyudaFake, CLAVE_SESION_AYUDA } = require("../js/logica_ayuda_fake");
const ayuda = require("../js/ayuda");

const html = fs.readFileSync(path.join(__dirname, "../ayuda.html"), "utf8");

const USUARIO_PRUEBA = {
    id: 2,
    nombre: "Laura Martínez",
    correo: "laura@correo.es",
    rol: "PORTADOR",
    token: "token-de-prueba"
};

beforeEach(() => {
    document.documentElement.innerHTML = html
        .replace(/^[\s\S]*<html[^>]*>/, "")
        .replace(/<\/html>[\s\S]*$/, "");
    sessionStorage.clear();
});

describe("Criterio 1: Estructura de la página Ayuda", () => {
    test("muestra las preguntas frecuentes (FAQ)", () => {
        const seccionFaq = document.querySelector(".seccion-faq");
        expect(seccionFaq).not.toBeNull();
        const items = document.querySelectorAll(".faq-item");
        expect(items.length).toBeGreaterThanOrEqual(4);
    });

    test("muestra el formulario para enviar una incidencia", () => {
        const form = document.getElementById("formulario-incidencia");
        expect(form).not.toBeNull();
        expect(document.getElementById("tipo-incidencia")).not.toBeNull();
        expect(document.getElementById("asunto-incidencia")).not.toBeNull();
        expect(document.getElementById("descripcion-incidencia")).not.toBeNull();
        expect(document.getElementById("boton-enviar")).not.toBeNull();
    });

    test("muestra la sección de Mis incidencias", () => {
        const contenedor = document.getElementById("contenedor-mis-incidencias");
        expect(contenedor).not.toBeNull();
    });
});

describe("Criterio 2: Validación de formulario (Con el mensaje vacío no se envía)", () => {
    test("validarIncidencia() rechaza descripción vacía o de solo espacios", () => {
        const r1 = ayuda.validarIncidencia({ asunto: "Avería", descripcion: "" });
        expect(r1.valido).toBe(false);
        expect(r1.campo).toBe("descripcion");

        const r2 = ayuda.validarIncidencia({ asunto: "Avería", descripcion: "    " });
        expect(r2.valido).toBe(false);
        expect(r2.campo).toBe("descripcion");
    });

    test("validarIncidencia() rechaza asunto vacío", () => {
        const r = ayuda.validarIncidencia({ asunto: "   ", descripcion: "Explicación válida" });
        expect(r.valido).toBe(false);
        expect(r.campo).toBe("asunto");
    });

    test("validarIncidencia() acepta asunto y descripción completos", () => {
        const r = ayuda.validarIncidencia({ asunto: "Avería sensor", descripcion: "No enciende el LED" });
        expect(r.valido).toBe(true);
        expect(r.error).toBe("");
    });

    test("enviarIncidenciaFormulario() no envía si el mensaje está vacío y muestra error", async () => {
        const logica = new LogicaAyudaFake(0);
        sessionStorage.setItem(CLAVE_SESION_AYUDA, JSON.stringify(USUARIO_PRUEBA));

        document.getElementById("asunto-incidencia").value = "Asunto de prueba";
        document.getElementById("descripcion-incidencia").value = "   "; // mensaje vacío

        const enviado = await ayuda.enviarIncidenciaFormulario(null, logica);
        expect(enviado).toBe(false);

        const errorMsg = document.getElementById("error-formulario");
        expect(errorMsg.classList.contains("oculto")).toBe(false);
        expect(document.getElementById("descripcion-incidencia").classList.contains("error")).toBe(true);

        // Comprobar que en la lógica fake no se añadió ninguna incidencia
        const mis = await logica.obtenerMisIncidencias();
        expect(mis.incidencias.some(i => i.asunto === "Asunto de prueba")).toBe(false);
    });

    test("enviarIncidenciaFormulario() envía correctamente cuando los campos son válidos", async () => {
        const logica = new LogicaAyudaFake(0);
        sessionStorage.setItem(CLAVE_SESION_AYUDA, JSON.stringify(USUARIO_PRUEBA));

        document.getElementById("asunto-incidencia").value = "Batería dura poco";
        document.getElementById("descripcion-incidencia").value = "Se descarga en solo 2 horas.";

        const enviado = await ayuda.enviarIncidenciaFormulario(null, logica);
        expect(enviado).toBe(true);

        const exitoMsg = document.getElementById("exito-formulario");
        expect(exitoMsg.classList.contains("oculto")).toBe(false);
        expect(document.getElementById("asunto-incidencia").value).toBe("");
        expect(document.getElementById("descripcion-incidencia").value).toBe("");

        // Comprobar que la nueva incidencia aparece en la lista renderizada
        const contenedor = document.getElementById("contenedor-mis-incidencias");
        expect(contenedor.textContent).toContain("Batería dura poco");
    });
});

describe("Criterio 3: Cada incidencia muestra su estado y la respuesta", () => {
    test("textoEstado() mapea 'abierta', 'en curso' y 'resuelta'", () => {
        expect(ayuda.textoEstado("abierta").texto).toBe("Abierta");
        expect(ayuda.textoEstado("abierta").clase).toBe("abierta");

        expect(ayuda.textoEstado("en curso").texto).toBe("En curso");
        expect(ayuda.textoEstado("en curso").clase).toBe("en-curso");

        expect(ayuda.textoEstado("resuelta").texto).toBe("Resuelta");
        expect(ayuda.textoEstado("resuelta").clase).toBe("resuelta");
    });

    test("pintarIncidencias() renderiza el estado y la respuesta", () => {
        const contenedor = document.createElement("div");
        const lista = [
            {
                idIncidencia: 10,
                tipo: "sensor",
                asunto: "Sensor bloqueado",
                descripcion: "El botón no reacciona.",
                estado: "resuelta",
                respuesta: "Solucionado reiniciando el dispositivo.",
                responsable: { nombre: "Marc", rol: "técnico" },
                fechaCreacion: "2026-11-16T10:00:00Z",
                fechaRespuesta: "2026-11-16T12:00:00Z"
            },
            {
                idIncidencia: 11,
                tipo: "datos",
                asunto: "Duda de calibración",
                descripcion: "¿Cada cuánto se calibra?",
                estado: "en curso",
                respuesta: null,
                responsable: null,
                fechaCreacion: "2026-11-17T09:00:00Z",
                fechaRespuesta: null
            }
        ];

        ayuda.pintarIncidencias(contenedor, lista);

        // Tarjeta 1 (resuelta con respuesta)
        const tarjetaResuelta = contenedor.querySelector('[data-id="10"]');
        expect(tarjetaResuelta).not.toBeNull();
        expect(tarjetaResuelta.querySelector(".etiqueta-estado").textContent).toBe("Resuelta");
        expect(tarjetaResuelta.querySelector(".asunto-incidencia").textContent).toBe("Sensor bloqueado");
        expect(tarjetaResuelta.querySelector(".descripcion-incidencia").textContent).toBe("El botón no reacciona.");

        const bloqueResp = tarjetaResuelta.querySelector(".bloque-respuesta");
        expect(bloqueResp).not.toBeNull();
        expect(bloqueResp.textContent).toContain("Marc (técnico)");
        expect(bloqueResp.textContent).toContain("Solucionado reiniciando el dispositivo.");

        // Tarjeta 2 (en curso sin respuesta)
        const tarjetaEnCurso = contenedor.querySelector('[data-id="11"]');
        expect(tarjetaEnCurso).not.toBeNull();
        expect(tarjetaEnCurso.querySelector(".etiqueta-estado").textContent).toBe("En curso");
        expect(tarjetaEnCurso.querySelector(".pendiente-respuesta")).not.toBeNull();
    });

    test("pintarIncidencias() muestra mensaje si la lista está vacía", () => {
        const contenedor = document.createElement("div");
        ayuda.pintarIncidencias(contenedor, []);
        expect(contenedor.querySelector(".sin-incidencias").textContent)
            .toContain("Aún no has enviado ninguna incidencia");
    });
});

describe("Criterio 4: Comportamiento de sesión y diseño", () => {
    test("cargarMisIncidencias() avisa si el usuario no tiene sesión", async () => {
        const logica = new LogicaAyudaFake(0);
        sessionStorage.clear();

        await ayuda.cargarMisIncidencias(logica);

        const aviso = document.getElementById("aviso-sin-sesion");
        expect(aviso.classList.contains("oculto")).toBe(false);
        const contenedor = document.getElementById("contenedor-mis-incidencias");
        expect(contenedor.textContent).toContain("Inicia sesión");
    });

    test("cargarMisIncidencias() carga las incidencias si hay sesión", async () => {
        const logica = new LogicaAyudaFake(0);
        sessionStorage.setItem(CLAVE_SESION_AYUDA, JSON.stringify(USUARIO_PRUEBA));

        await ayuda.cargarMisIncidencias(logica);

        const aviso = document.getElementById("aviso-sin-sesion");
        expect(aviso.classList.contains("oculto")).toBe(true);

        const contenedor = document.getElementById("contenedor-mis-incidencias");
        const tarjetas = contenedor.querySelectorAll(".tarjeta-incidencia");
        expect(tarjetas.length).toBe(2);
    });
});

// ------------------------------------------------------------
// T024: conversación de cada incidencia y responder al técnico
// Criterios de validación de la tarjeta:
// 1. El usuario ve toda la conversación de cada incidencia.
// 2. Puede contestar al técnico; con el mensaje vacío no se envía.
// 3. Si estaba resuelta y vuelve a escribir, se abre otra vez.
// ------------------------------------------------------------

const { LogicaAyudaReal } = require("../js/logica_ayuda_real");

describe("T024: conversación de cada incidencia", () => {
    const esperar = () => new Promise(resolver => setTimeout(resolver, 0));
    const tarjeta = id => document.querySelector(`.tarjeta-incidencia[data-id="${id}"]`);
    const autores = id => [...tarjeta(id).querySelectorAll(".mensaje strong")].map(e => e.textContent);
    const textos = id => [...tarjeta(id).querySelectorAll(".texto-mensaje")].map(e => e.textContent);

    async function entrar() {
        sessionStorage.setItem(CLAVE_SESION_AYUDA, JSON.stringify(USUARIO_PRUEBA));
        ayuda.pantallaAyuda.abiertas.clear();
        const logica = new LogicaAyudaFake(0);
        await ayuda.cargarMisIncidencias(logica);
        return logica;
    }

    test("la conversación está cerrada hasta que se pulsa «Ver conversación y responder»", async () => {
        await entrar();
        const boton = document.getElementById("boton-conversacion-1");
        expect(boton.getAttribute("aria-expanded")).toBe("false");
        expect(document.getElementById("conversacion-1").classList.contains("oculto")).toBe(true);
        // Mientras tanto la tarjeta sigue enseñando la descripción y la última respuesta
        expect(tarjeta(1).querySelector(".bloque-respuesta")).not.toBeNull();
    });

    test("al abrirla se ve toda la conversación por orden, empezando por lo que escribió el usuario", async () => {
        const logica = await entrar();
        await ayuda.alternarConversacion(1, logica);

        expect(document.getElementById("conversacion-1").classList.contains("oculto")).toBe(false);
        expect(document.getElementById("boton-conversacion-1").getAttribute("aria-expanded")).toBe("true");
        expect(autores(1)).toEqual(["Tú", "Marc · Técnico", "Tú", "Marc · Técnico"]);
        expect(textos(1)[0]).toContain("la luz azul parpadea");
        expect(tarjeta(1).classList.contains("con-conversacion")).toBe(true);

        await ayuda.alternarConversacion(1, logica);
        expect(document.getElementById("conversacion-1").classList.contains("oculto")).toBe(true);
    });

    test("con el mensaje vacío no se envía", async () => {
        const logica = await entrar();
        await ayuda.abrirConversacion(2, logica);
        tarjeta(2).querySelector(".texto-nuevo-mensaje").value = "   ";

        expect(await ayuda.enviarMensajeFormulario(null, logica, 2)).toBe(false);
        expect(tarjeta(2).querySelector(".error-mensaje").textContent).toBe("Escribe un mensaje antes de enviarlo.");
        expect((await logica.obtenerMensajes(2)).mensajes).toEqual([]);
    });

    test("contestar añade el mensaje al final y deja la conversación abierta para seguir escribiendo", async () => {
        const logica = await entrar();
        await ayuda.abrirConversacion(2, logica);
        tarjeta(2).querySelector(".texto-nuevo-mensaje").value = "Era en la avenida del Puerto.";

        expect(await ayuda.enviarMensajeFormulario(null, logica, 2)).toBe(true);
        await esperar();

        expect(autores(2)).toEqual(["Tú", "Tú"]);
        expect(textos(2)[1]).toBe("Era en la avenida del Puerto.");
        expect(document.getElementById("conversacion-2").classList.contains("oculto")).toBe(false);
        expect(tarjeta(2).querySelector(".texto-nuevo-mensaje").value).toBe("");
        expect(tarjeta(2).querySelector(".exito-mensaje").classList.contains("oculto")).toBe(false);
    });

    test("si estaba resuelta y vuelve a escribir, se abre otra vez", async () => {
        const logica = await entrar();
        await ayuda.abrirConversacion(1, logica);
        expect(tarjeta(1).querySelector(".nota-mensaje").textContent).toContain("Si vuelves a escribir, se abrirá otra vez");
        tarjeta(1).querySelector(".texto-nuevo-mensaje").value = "Vuelve a fallar.";

        await ayuda.enviarMensajeFormulario(null, logica, 1);

        expect(tarjeta(1).querySelector(".etiqueta-estado").textContent).toBe("Abierta");
        expect(textos(1)[textos(1).length - 1]).toBe("Vuelve a fallar.");
    });

    test("una incidencia sin mensajes pero con respuesta enseña esa respuesta; si falla la carga, lo avisa", async () => {
        const logica = await entrar();
        logica.obtenerMensajes = async () => ({ correcto: false, mensajes: [], error: "Sin conexión" });
        await ayuda.abrirConversacion(1, logica);
        expect(autores(1)).toEqual(["Tú", "Marc · Técnico"]);
        const error = tarjeta(1).querySelector(".error-conversacion");
        expect(error.classList.contains("oculto")).toBe(false);
        expect(error.textContent).toBe("No se ha podido cargar la conversación: Sin conexión");
    });

    test("etiquetaAutor() y el texto se pinta como texto, no como HTML", () => {
        expect(ayuda.etiquetaAutor({ delUsuario: true })).toBe("Tú");
        expect(ayuda.etiquetaAutor({ delUsuario: false, autor: { nombre: "Alba", rol: "administrador" } })).toBe("Alba · Administrador");
        expect(ayuda.etiquetaAutor({ delUsuario: false, autor: null })).toBe("Equipo de soporte");
        const li = ayuda.crearMensaje({ texto: "<img src=x onerror=alert(1)>", fecha: "2026-11-04T10:00:00Z", delUsuario: true });
        expect(li.querySelector("img")).toBeNull();
        expect(li.querySelector(".texto-mensaje").textContent).toBe("<img src=x onerror=alert(1)>");
    });
});

describe("T024: LogicaAyudaReal con el servidor", () => {
    const respuestaFalsa = (status, cuerpo) => Promise.resolve({
        status, ok: status >= 200 && status < 300, json: async () => cuerpo
    });

    beforeEach(() => {
        sessionStorage.setItem("aeris_usuario", JSON.stringify(USUARIO_PRUEBA));
        global.fetch = jest.fn();
    });

    test("obtenerMensajes() pide /mensajesIncidencia con el token", async () => {
        fetch.mockReturnValue(respuestaFalsa(200, [{ idMensaje: 1, texto: "Hola", delUsuario: false }]));
        const r = await new LogicaAyudaReal("").obtenerMensajes(7);
        expect(fetch.mock.calls[0][0]).toBe("/mensajesIncidencia?id=7");
        expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer token-de-prueba");
        expect(r).toMatchObject({ correcto: true, mensajes: [{ texto: "Hola" }] });
    });

    test("enviarMensaje() manda { idIncidencia, texto } y devuelve el mensaje", async () => {
        fetch.mockReturnValue(respuestaFalsa(201, { idMensaje: 9, texto: "Gracias", delUsuario: true }));
        const r = await new LogicaAyudaReal("").enviarMensaje("7", "  Gracias ");
        expect(fetch.mock.calls[0][0]).toBe("/enviarMensajeIncidencia");
        expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ idIncidencia: 7, texto: "Gracias" });
        expect(r).toMatchObject({ correcto: true, mensaje: { idMensaje: 9 } });
    });

    test("enviarMensaje() no llama al servidor con el texto vacío, y traduce 400, 401 y 404", async () => {
        const logica = new LogicaAyudaReal("");
        expect((await logica.enviarMensaje(7, "  ")).campos).toEqual(["texto"]);
        expect(fetch).not.toHaveBeenCalled();

        fetch.mockReturnValueOnce(respuestaFalsa(400, { error: "Demasiado largo", campos: ["texto"] }));
        expect(await logica.enviarMensaje(7, "x")).toMatchObject({ correcto: false, error: "Demasiado largo", campos: ["texto"] });
        fetch.mockReturnValueOnce(respuestaFalsa(401, {}));
        expect((await logica.enviarMensaje(7, "x")).sinSesion).toBe(true);
        fetch.mockReturnValueOnce(respuestaFalsa(404, {}));
        expect((await logica.enviarMensaje(7, "x")).error).toBe("Esa incidencia ya no existe");
        fetch.mockReturnValueOnce(Promise.reject(new Error("red")));
        expect((await logica.enviarMensaje(7, "x")).error).toBe("No se puede conectar con el servidor");
    });
});
