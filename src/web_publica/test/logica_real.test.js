/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de LogicaReal con el servidor simulado (fetch falso).
// Comprueban que se usan las rutas y respuestas de la T016
// (doc/servidor_rest_design.md).
// ------------------------------------------------------------

const { LogicaReal } = require("../js/logica_real");

function respuestaFalsa(status, cuerpo) {
    return Promise.resolve({
        status,
        ok: status >= 200 && status < 300,
        json: () => Promise.resolve(cuerpo)
    });
}

beforeEach(() => {
    sessionStorage.clear();
    global.fetch = jest.fn();
});

test("iniciarSesion() llama a POST /iniciarSesion y guarda la sesión", async () => {
    fetch.mockReturnValue(respuestaFalsa(200, { idUsuario: 7, token: "abc", rol: "portador", nombre: "Laura" }));
    const logica = new LogicaReal("");

    const r = await logica.iniciarSesion({ correo: "Laura@Correo.es", contrasena: "laura1234" });

    expect(fetch.mock.calls[0][0]).toBe("/iniciarSesion");
    expect(fetch.mock.calls[0][1].method).toBe("POST");
    expect(r.correcto).toBe(true);
    expect(r.usuario).toEqual({ id: 7, nombre: "Laura", correo: "laura@correo.es", rol: "portador", token: "abc" });
    expect(logica.usuarioActual().token).toBe("abc");
});

test("iniciarSesion() guarda también los roles múltiples que manda el servidor (T048)", async () => {
    fetch.mockReturnValue(respuestaFalsa(200, { idUsuario: 9, token: "t9", rol: "tecnico", nombre: "Marc",
        esAdministrador: false, esTecnico: true, esPortador: true }));
    const logica = new LogicaReal("");
    const r = await logica.iniciarSesion({ correo: "marc@aeris.es", contrasena: "marc1234" });

    expect(r.usuario).toEqual({ id: 9, nombre: "Marc", correo: "marc@aeris.es", rol: "tecnico",
        esAdministrador: false, esTecnico: true, esPortador: true, token: "t9" });
    expect(logica.usuarioActual().esPortador).toBe(true);
});

test("iniciarSesion() con 401 devuelve el error de credenciales", async () => {
    fetch.mockReturnValue(respuestaFalsa(401, { error: "Correo o contraseña incorrectos" }));
    const r = await new LogicaReal("").iniciarSesion({ correo: "a@b.es", contrasena: "mala1234" });

    expect(r.correcto).toBe(false);
    expect(r.error).toBe("Correo o contraseña incorrectos");
});

test("sin conexión devuelve un error claro", async () => {
    fetch.mockRejectedValue(new TypeError("Failed to fetch"));
    const r = await new LogicaReal("").solicitarRecuperacion("a@b.es");

    expect(r).toEqual({ correcto: false, error: "No se puede conectar con el servidor" });
});

test("solicitarRecuperacion() llama a POST /solicitarRecuperacion", async () => {
    fetch.mockReturnValue(respuestaFalsa(200, {}));
    const r = await new LogicaReal("").solicitarRecuperacion("a@b.es");

    expect(fetch.mock.calls[0][0]).toBe("/solicitarRecuperacion");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ correo: "a@b.es" });
    expect(r.correcto).toBe(true);
});

test("restablecerContrasena() llama a POST /restablecerContrasenya", async () => {
    fetch.mockReturnValue(respuestaFalsa(204));
    const r = await new LogicaReal("").restablecerContrasena("tok", "nueva1234");

    expect(fetch.mock.calls[0][0]).toBe("/restablecerContrasenya");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ token: "tok", contrasena: "nueva1234" });
    expect(r.correcto).toBe(true);
});

test("restablecerContrasena() con 400 dice que el enlace no vale", async () => {
    fetch.mockReturnValue(respuestaFalsa(400, { error: "Token no válido" }));
    const r = await new LogicaReal("").restablecerContrasena("tok", "nueva1234");

    expect(r.correcto).toBe(false);
    expect(r.error).toMatch(/enlace/);
});

test("restablecerContrasena() con 400 y campos marca la contraseña", async () => {
    fetch.mockReturnValue(respuestaFalsa(400, { error: "La contraseña nueva no puede ser igual que la actual", campos: ["contrasena"] }));
    const r = await new LogicaReal("").restablecerContrasena("tok", "nueva1234");

    expect(r).toEqual({ correcto: false, error: "La contraseña nueva no puede ser igual que la actual", campos: ["contrasena"] });
});

describe("registrarUsuario()", () => {
    const datos = { nombre: "Marta", apellidos: "Ribes", correo: "Marta@Correo.es", contrasena: "aeris2026",
        privacidadAceptada: true, mayorDe14: true };

    test("hace POST /registrarUsuario y guarda la sesión", async () => {
        fetch.mockReturnValue(respuestaFalsa(201, { idUsuario: 9, token: "t9", rol: "portador", nombre: "Marta" }));
        const logica = new LogicaReal("");
        const r = await logica.registrarUsuario(datos);

        expect(fetch.mock.calls[0][0]).toBe("/registrarUsuario");
        expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual(datos);
        expect(r.correcto).toBe(true);
        expect(logica.usuarioActual()).toEqual({ id: 9, nombre: "Marta", correo: "marta@correo.es", rol: "portador", token: "t9" });
    });

    test("con 409 avisa de que el correo ya tiene cuenta", async () => {
        fetch.mockReturnValue(respuestaFalsa(409, { error: "El correo ya tiene una cuenta" }));
        const r = await new LogicaReal("").registrarUsuario(datos);
        expect(r).toMatchObject({ correcto: false, campos: ["correo"], correoRepetido: true });
    });

    test("con 400 por la contraseña muestra el texto de las normas del servidor (T001)", async () => {
        fetch.mockReturnValue(respuestaFalsa(400, { error: "Datos de registro no válidos", campos: ["contrasena"],
            mensajeContrasena: "La contraseña debe tener al menos 8 caracteres…" }));
        const r = await new LogicaReal("").registrarUsuario(datos);
        expect(r).toMatchObject({ correcto: false, error: "La contraseña debe tener al menos 8 caracteres…",
            campos: ["contrasena"] });
    });

    test("con 400 por la privacidad marca la casilla y explica el motivo (T003)", async () => {
        fetch.mockReturnValue(respuestaFalsa(400, { error: "Datos de registro no válidos", campos: ["privacidadAceptada"] }));
        const r = await new LogicaReal("").registrarUsuario({ ...datos, privacidadAceptada: false });
        expect(r).toMatchObject({ correcto: false, campos: ["privacidad"],
            error: "Para crear la cuenta tienes que aceptar la política de privacidad" });
    });

    test("con 400 por la edad marca la casilla y explica el motivo", async () => {
        fetch.mockReturnValue(respuestaFalsa(400, { error: "Datos de registro no válidos", campos: ["mayorDe14"] }));
        const r = await new LogicaReal("").registrarUsuario({ ...datos, mayorDe14: false });
        expect(r).toMatchObject({ correcto: false, campos: ["mayor14"],
            error: "Para crear la cuenta tienes que confirmar que tienes 14 años o más" });
    });

    test("con 400 por la privacidad y la edad a la vez explica primero la privacidad", async () => {
        fetch.mockReturnValue(respuestaFalsa(400, { campos: ["privacidadAceptada", "mayorDe14"] }));
        const r = await new LogicaReal("").registrarUsuario(datos);
        expect(r.campos).toEqual(["privacidad", "mayor14"]);
        expect(r.error).toBe("Para crear la cuenta tienes que aceptar la política de privacidad");
    });

    test("con 400 devuelve los campos que marca el servidor", async () => {
        fetch.mockReturnValue(respuestaFalsa(400, { error: "Datos de registro no válidos", campos: ["nombre", "contrasena"] }));
        const r = await new LogicaReal("").registrarUsuario(datos);
        expect(r.campos).toEqual(["nombre", "contrasena"]);
    });
});

test("solicitarRecuperacion() con 429 muestra el aviso del servidor con la hora (T001)", async () => {
    fetch.mockReturnValue(respuestaFalsa(429, { error: "Ya hemos enviado varios enlaces a este correo. Podrás pedir otro a las 18:42.",
        disponibleDesde: "2026-12-03T17:42:00.000Z" }));
    const r = await new LogicaReal("").solicitarRecuperacion("laura@correo.es");
    expect(r).toEqual({ correcto: false, error: "Ya hemos enviado varios enlaces a este correo. Podrás pedir otro a las 18:42." });
});

test("restablecerContrasena() con 429 muestra el aviso del servidor (T001)", async () => {
    fetch.mockReturnValue(respuestaFalsa(429, { error: "Ya has cambiado la contraseña hace poco. Podrás volver a cambiarla el 04/12/2026 a las 18:42." }));
    const r = await new LogicaReal("").restablecerContrasena("tok", "Nueva1234!");
    expect(r).toEqual({ correcto: false, campos: [],
        error: "Ya has cambiado la contraseña hace poco. Podrás volver a cambiarla el 04/12/2026 a las 18:42." });
});

test("solicitarRecuperacion() avisa si el correo no tiene cuenta (404)", async () => {
    fetch.mockReturnValue(respuestaFalsa(404, { error: "No existe" }));
    const r = await new LogicaReal("").solicitarRecuperacion("nadie@correo.es");
    expect(r).toEqual({ correcto: false, error: "No hay ninguna cuenta con ese correo" });
});