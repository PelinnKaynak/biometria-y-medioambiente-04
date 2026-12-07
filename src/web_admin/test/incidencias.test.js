/** @jest-environment jsdom */

const fs = require("fs");
const path = require("path");
const { LogicaAdminFake } = require("../js/logica_admin_fake");
const comun = require("../js/admin_comun");
const incidencias = require("../js/incidencias");

const AHORA = new Date("2026-11-04T12:00:00Z");
const html = fs.readFileSync(path.join(__dirname, "../incidencias.html"), "utf8");

function cargarPagina() {
    document.documentElement.innerHTML = new DOMParser()
        .parseFromString(html, "text/html").documentElement.innerHTML;
    Object.assign(incidencias.pantallaIncidencias, {
        incidencias: [], idSeleccionada: null, solicitudLista: 0, solicitudDetalle: 0
    });
}

function crearLogica(rol = "tecnico") {
    sessionStorage.setItem("aeris_usuario", JSON.stringify({
        id: 8, rol, nombre: "Marta", correo: "marta@aeris.es"
    }));
    return new LogicaAdminFake(5, AHORA, 0);
}

const eventoFalso = () => ({ preventDefault: jest.fn() });

beforeEach(() => {
    sessionStorage.clear();
    cargarPagina();
});

test("solo técnicos y administradores pueden acceder a la pantalla", () => {
    const irA = jest.fn();
    expect(comun.comprobarAcceso(crearLogica("tecnico"), irA)).toBe(true);
    expect(comun.comprobarAcceso(crearLogica("administrador"), irA)).toBe(true);
    expect(comun.comprobarAcceso(crearLogica("portador"), irA)).toBe(false);
    expect(irA).toHaveBeenCalledWith(comun.PAGINA_LOGIN);
});

test("la lista respeta ambos filtros y muestra los datos del sensor", async () => {
    const logica = crearLogica();
    await incidencias.cargarIncidencias(logica);
    expect(document.querySelectorAll(".boton-incidencia")).toHaveLength(4);
    expect(document.getElementById("usuario-incidencia").textContent).toBe("Laura Martínez");
    expect(document.getElementById("bateria-incidencia").textContent).toBe("Batería: 72%");
    expect(document.getElementById("conexion-incidencia").textContent).toContain("Última conexión:");

    document.getElementById("filtro-estado").value = "abierta";
    document.getElementById("filtro-tipo").value = "cuenta";
    await incidencias.cargarIncidencias(logica);
    expect(document.querySelectorAll(".boton-incidencia")).toHaveLength(1);
    expect(document.getElementById("asunto-incidencia").textContent).toBe("No puedo cambiar mi correo");
});

test("no guarda una respuesta vacía si tampoco cambia el estado", async () => {
    const logica = crearLogica();
    await incidencias.cargarIncidencias(logica);
    document.getElementById("texto-respuesta").value = "   ";

    await incidencias.enviarRespuestaIncidencia(eventoFalso(), logica);

    expect(document.getElementById("error-respuesta").textContent)
        .toBe("Escribe un mensaje o cambia el estado antes de guardar.");
    expect((await logica.obtenerIncidencia(101)).incidencia.respuesta).toBeNull();
});

test("responder guarda el texto y estado, y actualiza el contador del menú", async () => {
    const logica = crearLogica();
    await incidencias.cargarIncidencias(logica);
    document.getElementById("texto-respuesta").value = "Estamos revisando el sensor.";
    document.getElementById("nuevo-estado").value = "en curso";

    await incidencias.enviarRespuestaIncidencia(eventoFalso(), logica);

    expect((await logica.obtenerIncidencia(101)).incidencia).toMatchObject({
        respuesta: "Estamos revisando el sensor.", estado: "en curso"
    });
    expect(document.getElementById("aviso-ok").textContent)
        .toBe("Mensaje guardado en datos de prueba; no se envió correo.");
    await comun.actualizarContadorIncidencias(logica);
    expect(document.getElementById("contador-incidencias").textContent).toBe("1");
});

test("el contador informa el número abierto y señala si falla", async () => {
    const contador = document.getElementById("contador-incidencias");
    await comun.actualizarContadorIncidencias({
        obtenerNumeroIncidenciasAbiertas: async () => ({ correcto: true, abiertas: 2 })
    });
    expect(contador.textContent).toBe("2");

    await comun.actualizarContadorIncidencias({
        obtenerNumeroIncidenciasAbiertas: async () => ({ correcto: false, error: "Servidor no disponible" })
    });
    expect(contador.textContent).toBe("!");
    expect(contador.title).toBe("Servidor no disponible");
});

test("la lógica fake también bloquea a los portadores", async () => {
    const resultado = await crearLogica("portador").obtenerIncidencias();
    expect(resultado.correcto).toBe(false);
    expect(resultado.incidencias).toEqual([]);
});

// --- Conversación de cada incidencia (T043, T025) ----------------------------

const mensajesPintados = () => [...document.querySelectorAll("#lista-mensajes .mensaje")];
const autores = () => mensajesPintados().map(m => m.querySelector("strong").textContent);
const textos = () => mensajesPintados().map(m => m.querySelector(".texto-mensaje").textContent);

test("lo que envió el usuario es el primer mensaje de la conversación", async () => {
    const logica = crearLogica();
    await incidencias.cargarIncidencias(logica);      // abre la 101, sin más mensajes
    expect(document.getElementById("conversacion-panel").classList.contains("oculto")).toBe(false);
    expect(autores()).toEqual(["Laura · Usuario"]);
    expect(textos()).toEqual(["El sensor dejó de encender después de cargarlo."]);
    expect(mensajesPintados()[0].classList.contains("mensaje-usuario")).toBe(true);
    expect(document.getElementById("numero-mensajes").textContent).toBe("(1)");
});

test("enseña la conversación completa, por orden y cada mensaje con su autor", async () => {
    const logica = crearLogica();
    await incidencias.cargarIncidencias(logica);
    await incidencias.cargarDetalleIncidencia(logica, 102);       // han hablado varias veces

    expect(autores()).toEqual(["Pau · Usuario", "Marc · Técnico", "Pau · Usuario", "Marc · Técnico"]);
    expect(mensajesPintados().map(m => m.classList.contains("mensaje-equipo"))).toEqual([false, true, false, true]);
    expect(document.getElementById("numero-mensajes").textContent).toBe("(4)");

    await incidencias.cargarDetalleIncidencia(logica, 103);       // la usuaria escribió otra vez
    expect(autores()).toEqual(["Lucía · Usuario", "Lucía · Usuario"]);
    expect(textos()[1]).toContain("Sigue sin dejarme guardar el correo");
});

test("se puede escribir varias veces y cada mensaje se añade al final (T025)", async () => {
    const logica = crearLogica();
    await incidencias.cargarIncidencias(logica);                  // abre la 101
    const escribir = async (texto, estado) => {
        document.getElementById("texto-respuesta").value = texto;
        document.getElementById("nuevo-estado").value = estado;
        await incidencias.enviarRespuestaIncidencia(eventoFalso(), logica);
    };

    await escribir("¿Has probado con otro cargador?", "en curso");
    await escribir("Si sigue igual, te mandamos uno nuevo.", "en curso");

    expect(textos()).toEqual(["El sensor dejó de encender después de cargarlo.",
        "¿Has probado con otro cargador?", "Si sigue igual, te mandamos uno nuevo."]);
    expect(autores().slice(1)).toEqual(["Marta · Técnico", "Marta · Técnico"]);
    // Sigue abierta la misma incidencia, con el estado elegido y el campo vacío para otro mensaje
    expect(document.getElementById("asunto-incidencia").textContent).toBe("El sensor no enciende");
    expect(document.getElementById("nuevo-estado").value).toBe("en curso");
    expect(document.getElementById("texto-respuesta").value).toBe("");
    expect((await logica.obtenerIncidencia(101)).incidencia.estado).toBe("en curso");
});

test("«Sin responder» sale mientras lo último sea del usuario y se quita al contestarle (T025)", async () => {
    const logica = crearLogica();
    await incidencias.cargarIncidencias(logica);
    const sinResponder = () => [...document.querySelectorAll(".boton-incidencia")]
        .filter(b => b.querySelector(".etiqueta-sin-responder")).map(b => Number(b.dataset.id));
    expect(sinResponder()).toEqual([101, 103]);    // la 102 ya está contestada y la 104 resuelta

    document.getElementById("texto-respuesta").value = "Lo revisamos hoy mismo.";
    await incidencias.enviarRespuestaIncidencia(eventoFalso(), logica);
    expect(sinResponder()).toEqual([103]);
});

test("el botón dice «Guardar estado» si solo se cambia el estado (T025)", async () => {
    const logica = crearLogica();
    await incidencias.cargarIncidencias(logica);
    const boton = document.getElementById("boton-guardar-respuesta");
    expect(boton.textContent).toBe("Enviar mensaje");

    document.getElementById("nuevo-estado").value = "en curso";
    incidencias.actualizarBotonEnviar();
    expect(boton.textContent).toBe("Guardar estado");

    document.getElementById("texto-respuesta").value = "Hola";
    incidencias.actualizarBotonEnviar();
    expect(boton.textContent).toBe("Enviar mensaje");
});

test("si no se puede cargar la conversación, lo avisa y enseña lo que envió y la última respuesta", async () => {
    const logica = crearLogica();
    logica.obtenerMensajesIncidencia = async () => ({ correcto: false, mensajes: [], error: "Sin conexión" });
    await incidencias.cargarIncidencias(logica);
    await incidencias.cargarDetalleIncidencia(logica, 104);

    const error = document.getElementById("error-conversacion");
    expect(error.classList.contains("oculto")).toBe(false);
    expect(error.textContent).toBe("No se ha podido cargar la conversación: Sin conexión");
    expect(autores()).toEqual(["Andrés · Usuario", "Administración · Administrador"]);
    expect(textos()[1]).toContain("ya está solucionado");
});

test("una incidencia anterior a la conversación (con respuesta pero sin mensajes) enseña su respuesta", async () => {
    const logica = crearLogica();
    logica.obtenerMensajesIncidencia = async () => ({ correcto: true, mensajes: [], error: "" });
    await incidencias.cargarIncidencias(logica);
    await incidencias.cargarDetalleIncidencia(logica, 104);

    expect(document.getElementById("error-conversacion").classList.contains("oculto")).toBe(true);
    expect(autores()).toEqual(["Andrés · Usuario", "Administración · Administrador"]);
});

test("la conversación de otra incidencia no pisa a la que se abrió después", async () => {
    const logica = crearLogica();
    await incidencias.cargarIncidencias(logica);
    const original = logica.obtenerMensajesIncidencia.bind(logica);
    let soltarPrimera;
    logica.obtenerMensajesIncidencia = (id) => id === 103
        ? new Promise(resolver => { soltarPrimera = () => original(id).then(resolver); })
        : original(id);

    const lenta = incidencias.cargarDetalleIncidencia(logica, 103);     // su conversación tarda
    while (!soltarPrimera) await new Promise(resolver => setTimeout(resolver, 0));   // ya la ha pedido
    await incidencias.cargarDetalleIncidencia(logica, 104);             // se abre otra y llega antes
    soltarPrimera();
    await lenta;

    expect(document.getElementById("asunto-incidencia").textContent).toBe("Consulta sobre el servicio");
    expect(autores()).toEqual(["Andrés · Usuario", "Administración · Administrador"]);
});

test("etiquetaAutorMensaje: usuario, técnico, administrador y autor borrado", () => {
    const etiqueta = incidencias.etiquetaAutorMensaje;
    expect(etiqueta({ delUsuario: true, autor: { nombre: "Ana", rol: "ciudadano" } })).toBe("Ana · Usuario");
    expect(etiqueta({ delUsuario: false, autor: { nombre: "Marc", rol: "tecnico" } })).toBe("Marc · Técnico");
    expect(etiqueta({ delUsuario: false, autor: { nombre: "Alba", rol: "administrador" } })).toBe("Alba · Administrador");
    expect(etiqueta({ delUsuario: false, autor: { nombre: "Eva", rol: "otro" } })).toBe("Eva · Equipo");
    expect(etiqueta({ delUsuario: false, autor: null })).toBe("Equipo de soporte");
});

test("el texto de los mensajes se pinta como texto, no como HTML", () => {
    const li = incidencias.crearMensajeIncidencia({
        idMensaje: 1, texto: "<img src=x onerror=alert(1)>", fecha: "2026-11-04T10:00:00Z",
        delUsuario: true, autor: { nombre: "<b>Ana</b>", rol: "ciudadano" }
    });
    expect(li.querySelector("img")).toBeNull();
    expect(li.querySelector("b")).toBeNull();
    expect(li.querySelector(".texto-mensaje").textContent).toBe("<img src=x onerror=alert(1)>");
});

test("la lógica fake da la conversación al equipo y la niega a los portadores", async () => {
    const equipo = await crearLogica("tecnico").obtenerMensajesIncidencia(103);
    expect(equipo.correcto).toBe(true);
    expect(equipo.mensajes).toHaveLength(1);
    expect((await crearLogica("tecnico").obtenerMensajesIncidencia(999)).correcto).toBe(false);

    const portador = await crearLogica("portador").obtenerMensajesIncidencia(103);
    expect(portador.correcto).toBe(false);
    expect(portador.mensajes).toEqual([]);
});
