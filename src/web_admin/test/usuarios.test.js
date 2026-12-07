/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de la gestión de usuarios (T029 · H018)
// ------------------------------------------------------------

const fs = require("fs");
const path = require("path");
const { LogicaAdminFake } = require("../js/logica_admin_fake");
const usuarios = require("../js/usuarios");

const html = fs.readFileSync(path.join(__dirname, "../usuarios.html"), "utf8");
const AHORA = new Date("2026-11-04T12:00:00Z");
const eventoFalso = () => ({ preventDefault: jest.fn() });
const visible = id => !document.getElementById(id).classList.contains("oculto");

function nuevaLogica() {
    sessionStorage.setItem("aeris_usuario", JSON.stringify({ id: 1, rol: "administrador", correo: "admin@aeris.es" }));
    return new LogicaAdminFake(64, AHORA, 0);
}

function rellenarNuevo(nombre, apellidos, correo, rol = "tecnico") {
    document.getElementById("nuevo-nombre").value = nombre;
    document.getElementById("nuevo-apellidos").value = apellidos;
    document.getElementById("nuevo-correo").value = correo;
    document.getElementById("nuevo-rol").value = rol;
}

beforeEach(() => {
    document.documentElement.innerHTML = new DOMParser()
        .parseFromString(html, "text/html").documentElement.innerHTML;
    sessionStorage.clear();
    usuarios.pantalla.seleccionados.clear();
    Object.assign(usuarios.pantalla.filtro,
        { busqueda: "", grupo: "todos", estado: "todos", orden: "alta", sentido: "desc", pagina: 1 });
});

describe("formatearFecha()", () => {
    test("escribe la fecha como dd/mm/aaaa", () => {
        expect(usuarios.formatearFecha("2026-09-12T10:00:00Z")).toBe("12/09/2026");
    });
});

describe("formatearConexion() (T006)", () => {
    const ahora = new Date("2026-11-04T12:00:00Z");
    const hace = ms => new Date(ahora.getTime() - ms).toISOString();

    test("dice cuánto hace en minutos, horas o días", () => {
        expect(usuarios.formatearConexion(hace(20 * 1000), ahora).texto).toBe("Ahora mismo");
        expect(usuarios.formatearConexion(hace(5 * 60000), ahora).texto).toBe("Hace 5 min");
        expect(usuarios.formatearConexion(hace(3 * 3600000), ahora).texto).toBe("Hace 3 h");
        expect(usuarios.formatearConexion(hace(30 * 3600000), ahora).texto).toBe("Hace 1 día");
        expect(usuarios.formatearConexion(hace(12 * 86400000), ahora)).toMatchObject({ texto: "Hace 12 días", antigua: false });
    });

    test("pasado un mes escribe la fecha y la marca como antigua; sin fecha, «Nunca»", () => {
        expect(usuarios.formatearConexion("2026-09-12T10:00:00Z", ahora)).toMatchObject({ texto: "12/09/2026", antigua: true });
        expect(usuarios.formatearConexion(null, ahora)).toMatchObject({ texto: "Nunca", antigua: true });
    });

    test("la versión completa lleva la fecha y la hora", () => {
        const completa = usuarios.formatearConexion("2026-11-03T09:05:00", ahora).completa;
        expect(completa).toBe("03/11/2026 a las 09:05");
    });
});

describe("validarNuevoUsuario()", () => {
    test("acepta un técnico con datos correctos", () => {
        expect(usuarios.validarNuevoUsuario(
            { nombre: "José Luis", apellidos: "García-Ortega", correo: "jl@gandia.org", rol: "tecnico" })).toEqual([]);
    });

    test("rechaza números en el nombre y un correo mal escrito", () => {
        const errores = usuarios.validarNuevoUsuario(
            { nombre: "Pepe2", apellidos: "Soler", correo: "pepe@", rol: "tecnico" });
        expect(errores.map(e => e.campo)).toEqual(["nuevo-nombre", "nuevo-correo"]);
    });

    test("no deja crear portadores desde el panel", () => {
        const errores = usuarios.validarNuevoUsuario(
            { nombre: "Ana", apellidos: "Ribes", correo: "ana@correo.es", rol: "portador" });
        expect(errores[0].campo).toBe("nuevo-rol");
    });
});

describe("validarAviso() (T007)", () => {
    test("acepta un asunto y un mensaje normales", () => {
        expect(usuarios.validarAviso({ asunto: "Tu sensor", mensaje: "¿Sigues usándolo?" })).toEqual([]);
    });

    test("pide asunto y mensaje, sin contar los espacios", () => {
        const errores = usuarios.validarAviso({ asunto: "   ", mensaje: "\n " });
        expect(errores.map(e => e.campo)).toEqual(["aviso-asunto", "aviso-mensaje"]);
    });

    test("no deja pasar de 120 caracteres el asunto ni de 2000 el mensaje", () => {
        const errores = usuarios.validarAviso({ asunto: "a".repeat(121), mensaje: "b".repeat(2001) });
        expect(errores.map(e => e.campo)).toEqual(["aviso-asunto", "aviso-mensaje"]);
        expect(usuarios.validarAviso({ asunto: "a".repeat(120), mensaje: "b".repeat(2000) })).toEqual([]);
    });
});

describe("LogicaAdminFake: usuarios", () => {
    test("el conteo no incluye a los usuarios de baja", async () => {
        const logica = nuevaLogica();
        const { conteo } = await logica.obtenerConteoUsuarios();
        const enBaja = logica.usuarios.filter(u => u.estado === "baja").length;
        expect(conteo.todos).toBe(logica.usuarios.length - enBaja);
    });

    test("filtra por grupo y busca sin tildes", async () => {
        const logica = nuevaLogica();
        const r = await logica.obtenerUsuarios({ busqueda: "MARTINEZ", grupo: "portadores", estado: "todos", pagina: 1, porPagina: 10 });
        expect(r.usuarios.map(u => u.correo)).toContain("laura@correo.es");
        expect(r.usuarios.every(u => u.rol === "portador")).toBe(true);
    });

    test("ordena por nombre, última conexión y alta como el servidor (T006)", async () => {
        const logica = nuevaLogica();
        const pedir = (orden, sentido) => logica.obtenerUsuarios(
            { busqueda: "", grupo: "todos", estado: "todos", orden, sentido, pagina: 1, porPagina: 100 });

        const porNombre = (await pedir("nombre", "asc")).usuarios.map(u => u.nombre + " " + u.apellidos);
        expect(porNombre).toEqual([...porNombre].sort((a, b) => a.localeCompare(b, "es")));

        const recientes = (await pedir("conexion", "desc")).usuarios;
        const antiguos = (await pedir("conexion", "asc")).usuarios;
        const conFecha = recientes.filter(u => u.ultimaConexion).map(u => Date.parse(u.ultimaConexion));
        expect(conFecha).toEqual([...conFecha].sort((a, b) => b - a));
        // Los que no se han conectado nunca, al final en los dos sentidos
        expect(recientes[recientes.length - 1].ultimaConexion).toBeNull();
        expect(antiguos[antiguos.length - 1].ultimaConexion).toBeNull();
        expect(antiguos[0].ultimaConexion).not.toBeNull();

        const altas = (await pedir("alta", "asc")).usuarios.map(u => Date.parse(u.fechaAlta));
        expect(altas).toEqual([...altas].sort((a, b) => a - b));
    });

    test("no deja crear dos cuentas con el mismo correo", async () => {
        const r = await nuevaLogica().crearUsuario({ nombre: "Otra", apellidos: "Persona", correo: "LAURA@correo.es", rol: "tecnico" });
        expect(r).toEqual({ correcto: false, error: "Ya hay una cuenta con ese correo", campos: ["correo"] });
    });

    test("enviarAviso() apunta un aviso por usuario y comprueba los datos (T007)", async () => {
        const logica = nuevaLogica();
        const laura = logica.usuarios.find(u => u.correo === "laura@correo.es");
        const r = await logica.enviarAviso([laura.idUsuario, laura.idUsuario], " Tu sensor ", "¿Sigues usándolo?");
        expect(r).toEqual({ correcto: true, error: "", campos: [], enviados: 1, fallidos: [] });
        expect(logica.avisosEnviados).toEqual([{ correo: "laura@correo.es", asunto: "Tu sensor", mensaje: "¿Sigues usándolo?" }]);

        expect((await logica.enviarAviso([laura.idUsuario], "", "Hola")).campos).toEqual(["asunto"]);
        expect((await logica.enviarAviso([999999], "Hola", "Hola")).correcto).toBe(false);
    });

    test("un técnico no puede enviar avisos (T007)", async () => {
        const logica = nuevaLogica();
        sessionStorage.setItem("aeris_usuario", JSON.stringify({ id: 5, rol: "tecnico", correo: "tec@aeris.es" }));
        expect((await logica.enviarAviso([2], "Hola", "Hola")).correcto).toBe(false);
    });

    test("un administrador no puede cambiarse su rol ni darse de baja", async () => {
        const logica = nuevaLogica();
        expect((await logica.cambiarRol(1, "portador")).correcto).toBe(false);
        expect((await logica.darDeBaja([1, 2])).correcto).toBe(false);
    });
});

describe("crearFilaUsuario()", () => {
    const usuario = extra => Object.assign({
        idUsuario: 7, nombre: "Pau", apellidos: "Ferrer", correo: "pau@correo.es", rol: "portador",
        premium: true, nodo: "N-0412", estado: "activo", fechaAlta: "2026-10-03T10:00:00Z"
    }, extra);

    test("muestra la última conexión, en rojo si nunca se ha conectado (T006)", () => {
        const reciente = usuarios.crearFilaUsuario(usuario({ ultimaConexion: new Date(Date.now() - 2 * 3600000).toISOString() }), 1);
        expect(reciente.querySelector(".celda-conexion").textContent).toBe("Hace 2 h");
        expect(reciente.querySelector(".celda-conexion").classList.contains("conexion-antigua")).toBe(false);

        const nunca = usuarios.crearFilaUsuario(usuario({ ultimaConexion: null }), 1);
        expect(nunca.querySelector(".celda-conexion").textContent).toBe("Nunca");
        expect(nunca.querySelector(".celda-conexion").classList.contains("conexion-antigua")).toBe(true);
    });

    test("muestra nombre, correo, rol, premium, nodo, estado y alta", () => {
        const fila = usuarios.crearFilaUsuario(usuario(), 1);
        expect(fila.querySelector("strong").textContent).toBe("Pau Ferrer");
        expect(fila.querySelector(".correo").textContent).toBe("pau@correo.es");
        expect(fila.querySelector(".selector-rol").value).toBe("portador");
        expect(fila.querySelector(".etiqueta-premium")).not.toBeNull();
        expect(fila.querySelector(".celda-nodo").textContent).toBe("N-0412");
        expect(fila.querySelector(".celda-estado").textContent).toBe("Activo");
        expect(fila.querySelector(".celda-alta").textContent).toBe("03/10/2026");
    });

    test("el propio administrador no se puede seleccionar ni cambiar de rol", () => {
        const fila = usuarios.crearFilaUsuario(usuario({ idUsuario: 1, rol: "administrador" }), 1);
        expect(fila.querySelector(".casilla").disabled).toBe(true);
        expect(fila.querySelector(".selector-rol").disabled).toBe(true);
    });

    test("un usuario de baja tampoco", () => {
        const fila = usuarios.crearFilaUsuario(usuario({ estado: "baja" }), 1);
        expect(fila.querySelector(".casilla").disabled).toBe(true);
        expect(fila.querySelector(".celda-estado").textContent).toBe("De baja");
    });
});

describe("pantalla", () => {
    test("carga la primera página y los totales", async () => {
        const logica = nuevaLogica();
        await usuarios.recargarUsuarios(logica);

        expect(document.querySelectorAll(".fila-usuario")).toHaveLength(10);
        expect(document.getElementById("conteo-todos").textContent).toMatch(/^\(\d+\)$/);
        expect(document.getElementById("boton-baja").disabled).toBe(true);
    });

    test("pulsar una columna ordena por ella y pulsarla otra vez le da la vuelta (T006)", () => {
        usuarios.cambiarOrden("nombre");
        expect(usuarios.pantalla.filtro).toMatchObject({ orden: "nombre", sentido: "asc" });
        const nombre = document.querySelector('.boton-orden[data-orden="nombre"]');
        expect(nombre.classList.contains("activa")).toBe(true);
        expect(nombre.querySelector(".flecha-orden").textContent).toBe("↑");
        expect(document.getElementById("orden-movil").value).toBe("nombre:asc");

        usuarios.cambiarOrden("nombre");
        expect(usuarios.pantalla.filtro.sentido).toBe("desc");
        expect(nombre.querySelector(".flecha-orden").textContent).toBe("↓");

        // Una columna nueva empieza por las fechas más recientes
        usuarios.cambiarOrden("conexion");
        expect(usuarios.pantalla.filtro).toMatchObject({ orden: "conexion", sentido: "desc" });
        expect(nombre.classList.contains("activa")).toBe(false);
        expect(nombre.querySelector(".flecha-orden").textContent).toBe("");

        // El desplegable del móvil dice el sentido
        usuarios.cambiarOrden("conexion", "asc");
        expect(usuarios.pantalla.filtro.sentido).toBe("asc");
        expect(document.getElementById("orden-movil").value).toBe("conexion:asc");
    });

    test("la lista sale en el orden elegido (T006)", async () => {
        const logica = nuevaLogica();
        usuarios.cambiarOrden("nombre");
        await usuarios.recargarUsuarios(logica);
        const nombres = [...document.querySelectorAll(".fila-usuario strong")].map(n => n.textContent);
        expect(nombres).toEqual([...nombres].sort((a, b) => a.localeCompare(b, "es")));
        expect(document.querySelectorAll(".fila-usuario .celda-conexion")).toHaveLength(10);
    });

    test("crear un técnico cierra el diálogo, avisa y lo añade", async () => {
        const logica = nuevaLogica();
        usuarios.mostrarDialogo("dialogo-nuevo", true);
        rellenarNuevo("Marta", "Pons", "marta.pons@gandia.org");

        await usuarios.enviarNuevoUsuario(eventoFalso(), logica);

        expect(visible("dialogo-nuevo")).toBe(false);
        expect(visible("aviso-ok")).toBe(true);
        const creado = logica.usuarios.find(u => u.correo === "marta.pons@gandia.org");
        expect(creado).toMatchObject({ rol: "tecnico", estado: "pendiente" });
    });

    test("con datos mal escritos marca los campos y no crea nada", async () => {
        const logica = nuevaLogica();
        const antes = logica.usuarios.length;
        rellenarNuevo("", "Pons", "marta");

        await usuarios.enviarNuevoUsuario(eventoFalso(), logica);

        expect(logica.usuarios).toHaveLength(antes);
        expect(document.getElementById("nuevo-nombre").classList.contains("error")).toBe(true);
        expect(document.getElementById("nuevo-correo").classList.contains("error")).toBe(true);
    });

    test("si el servidor rechaza el rol, el selector vuelve a como estaba", async () => {
        const logica = { cambiarRol: async () => ({ correcto: false, error: "No puedes cambiar tu propio rol" }) };
        const fila = usuarios.crearFilaUsuario({
            idUsuario: 3, nombre: "A", apellidos: "B", correo: "a@b.es", rol: "tecnico",
            premium: false, nodo: null, estado: "activo", fechaAlta: "2026-10-01T00:00:00Z"
        }, 1);
        document.getElementById("lista-usuarios").appendChild(fila);
        const selector = fila.querySelector(".selector-rol");
        selector.value = "portador";

        await usuarios.alCambiarRol(logica, selector);

        expect(selector.value).toBe("tecnico");
        expect(document.getElementById("aviso-error").textContent).toBe("No puedes cambiar tu propio rol");
    });

    test("dar de baja pide confirmación y luego marca a los usuarios", async () => {
        const logica = nuevaLogica();
        usuarios.pantalla.seleccionados.add(2);
        usuarios.actualizarSeleccion();
        expect(document.getElementById("texto-seleccion").textContent).toBe("1 seleccionado");

        usuarios.pedirConfirmacionBaja();
        expect(visible("dialogo-baja")).toBe(true);

        await usuarios.confirmarBaja(logica);

        expect(visible("dialogo-baja")).toBe(false);
        expect(logica.usuarios.find(u => u.idUsuario === 2).estado).toBe("baja");
        expect(usuarios.pantalla.seleccionados.size).toBe(0);
    });

    test("«Enviar aviso» se activa al seleccionar y abre el diálogo con el número de usuarios (T007)", () => {
        usuarios.actualizarSeleccion();
        expect(document.getElementById("boton-aviso").disabled).toBe(true);

        usuarios.pantalla.seleccionados.add(2);
        usuarios.pantalla.seleccionados.add(3);
        usuarios.actualizarSeleccion();
        expect(document.getElementById("boton-aviso").disabled).toBe(false);

        usuarios.pedirAviso();
        expect(visible("dialogo-aviso")).toBe(true);
        expect(document.getElementById("texto-aviso").textContent).toContain("los 2 usuarios seleccionados");
    });

    test("un mensaje de ejemplo rellena el asunto y el mensaje (T007)", () => {
        usuarios.usarPlantillaAviso("devolver");
        expect(document.getElementById("aviso-asunto").value).toBe(usuarios.PLANTILLAS_AVISO.devolver.asunto);
        expect(document.getElementById("aviso-mensaje").value).toContain("lo devuelvas");
    });

    test("enviar el aviso sin mensaje marca el campo y no envía nada (T007)", async () => {
        const logica = nuevaLogica();
        usuarios.pantalla.seleccionados.add(2);
        usuarios.pedirAviso();
        document.getElementById("aviso-asunto").value = "Tu sensor";

        await usuarios.enviarAviso(eventoFalso(), logica);

        expect(visible("error-aviso")).toBe(true);
        expect(document.getElementById("aviso-mensaje").classList.contains("error")).toBe(true);
        expect(logica.avisosEnviados).toBeUndefined();
    });

    test("enviar el aviso cierra el diálogo y dice a cuántos ha llegado (T007)", async () => {
        const logica = nuevaLogica();
        usuarios.pantalla.seleccionados.add(2);
        usuarios.pantalla.seleccionados.add(3);
        usuarios.pedirAviso();
        usuarios.usarPlantillaAviso("sin-medir");

        await usuarios.enviarAviso(eventoFalso(), logica);

        expect(visible("dialogo-aviso")).toBe(false);
        expect(document.getElementById("aviso-ok").textContent).toBe("Aviso enviado a 2 usuarios.");
        expect(logica.avisosEnviados).toHaveLength(2);
    });

    test("si algún correo falla, lo dice con su dirección (T007)", async () => {
        const logica = { enviarAviso: jest.fn().mockResolvedValue(
            { correcto: true, error: "", campos: [], enviados: 1, fallidos: [{ idUsuario: 3, correo: "b@c.es" }] }) };
        usuarios.pantalla.seleccionados.add(2);
        usuarios.pantalla.seleccionados.add(3);
        usuarios.pedirAviso();
        usuarios.usarPlantillaAviso("sin-medir");

        await usuarios.enviarAviso(eventoFalso(), logica);

        expect(document.getElementById("aviso-error").textContent)
            .toBe("Aviso enviado a 1 usuario. No ha podido llegar a: b@c.es.");
    });
});