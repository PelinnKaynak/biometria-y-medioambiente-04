/** @jest-environment jsdom */

// ------------------------------------------------------------
// Pruebas de LogicaCuentaReal con fetch falso.
// /usuarioActual y /actualizarDatos son rutas del servidor
// (T016, T010); /miCuenta y /miExposicion son las propuestas
// para T024.
// ------------------------------------------------------------

const { LogicaCuentaReal } = require("../js/logica_cuenta_real");

function respuestaFalsa(status, cuerpo) {
    return Promise.resolve({ status, ok: status >= 200 && status < 300, json: () => Promise.resolve(cuerpo) });
}

const SESION = { id: 7, nombre: "Laura", correo: "laura@correo.es", rol: "portador", token: "abc" };

beforeEach(() => {
    sessionStorage.clear();
    sessionStorage.setItem("aeris_usuario", JSON.stringify(SESION));
    global.fetch = jest.fn();
});

test("obtenerPerfil() llama a GET /usuarioActual con el token", async () => {
    fetch.mockReturnValue(respuestaFalsa(200, {
        idUsuario: 7, nombre: "Laura", apellidos: "Martínez", correo: "laura@correo.es",
        rol: "portador", alertas: 1, premiumHasta: null, foto: null
    }));

    const r = await new LogicaCuentaReal("").obtenerPerfil();

    expect(fetch.mock.calls[0][0]).toBe("/usuarioActual");
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer abc");
    expect(r.correcto).toBe(true);
    expect(r.perfil).toMatchObject({ nombre: "Laura", apellidos: "Martínez", alertas: true });
});

test("obtenerPerfil() con 401 indica que no hay sesión", async () => {
    fetch.mockReturnValue(respuestaFalsa(401, {}));
    const r = await new LogicaCuentaReal("").obtenerPerfil();
    expect(r).toMatchObject({ correcto: false, sinSesion: true });
});

test("obtenerPerfil() sin sesión guardada no llama al servidor", async () => {
    sessionStorage.clear();
    const r = await new LogicaCuentaReal("").obtenerPerfil();
    expect(fetch).not.toHaveBeenCalled();
    expect(r.sinSesion).toBe(true);
});

test("obtenerResumen() con 404 sin sensor o mediciones devuelve resumen vacío", async () => {
    fetch.mockReturnValue(respuestaFalsa(404, { error: "Ruta no encontrada" }));
    const r = await new LogicaCuentaReal("").obtenerResumen();
    expect(fetch.mock.calls[0][0]).toBe("/miCuenta");
    expect(r).toEqual({ correcto: true, resumen: null, error: "" });
});

test("obtenerResumen() con 401 indica que la sesión ha caducado", async () => {
    fetch.mockReturnValue(respuestaFalsa(401, {}));
    const r = await new LogicaCuentaReal("").obtenerResumen();
    expect(r).toMatchObject({ correcto: false, sinSesion: true });
});

test("obtenerExposicion() pasa el periodo en la dirección", async () => {
    fetch.mockReturnValue(respuestaFalsa(200, [{ fecha: "2026-11-01T12:00:00Z", ozono: 90 }]));
    const r = await new LogicaCuentaReal("").obtenerExposicion("semana");
    expect(fetch.mock.calls[0][0]).toBe("/miExposicion?periodo=semana");
    expect(r.puntos).toHaveLength(1);
});

test("obtenerMedicionesPeriodo() envía el intervalo y el token de sesión", async () => {
    fetch.mockReturnValue(respuestaFalsa(200, [{ fecha: "2026-11-08T10:00:00Z", valor: 84, unidad: "µg/m³" }]));
    const desde = new Date("2026-11-08T09:00:00Z");
    const hasta = new Date("2026-11-08T10:00:00Z");

    const r = await new LogicaCuentaReal("").obtenerMedicionesPeriodo(desde, hasta);

    expect(fetch.mock.calls[0][0]).toBe(`/misDatos?desde=${desde.getTime()}&hasta=${hasta.getTime()}`);
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer abc");
    expect(r).toMatchObject({ correcto: true, mediciones: [{ valor: 84 }] });
});

test("actualizarDatos() llama a POST /actualizarDatos y actualiza la sesión", async () => {
    fetch.mockReturnValue(respuestaFalsa(200, { nombre: "Lara", apellidos: "Pons", correo: "lara@correo.es" }));

    const r = await new LogicaCuentaReal("").actualizarDatos({ nombre: "Lara", apellidos: "Pons", correo: "lara@correo.es" });

    expect(fetch.mock.calls[0][0]).toBe("/actualizarDatos");
    expect(fetch.mock.calls[0][1].method).toBe("POST");
    expect(r.correcto).toBe(true);
    expect(JSON.parse(sessionStorage.getItem("aeris_usuario"))).toMatchObject({ nombre: "Lara", correo: "lara@correo.es", token: "abc" });
});

test("actualizarDatos() con 409 marca el correo", async () => {
    fetch.mockReturnValue(respuestaFalsa(409, { error: "Correo en uso" }));
    const r = await new LogicaCuentaReal("").actualizarDatos({ nombre: "Lara", apellidos: "Pons", correo: "admin@aeris.es" });
    expect(r).toMatchObject({ correcto: false, error: "Ya hay otra cuenta con ese correo", campos: ["correo"] });
});

test("sin conexión lo dice", async () => {
    fetch.mockRejectedValue(new Error("red"));
    const r = await new LogicaCuentaReal("").obtenerPerfil();
    expect(r.error).toBe("No se puede conectar con el servidor");
});
// ---------- Avisos de la campana (T028) ----------

test("obtenerAvisos() usa el contador global y normaliza «leido»", async () => {
    fetch.mockReturnValueOnce(respuestaFalsa(200, { sinLeer: 1 }))
        .mockReturnValueOnce(respuestaFalsa(200, [
            { idAviso: 1, tipo: "personal", valor: 200, leido: 1 },
            { idAviso: 2, tipo: "lugar", valor: 190 }
        ]));
    const r = await new LogicaCuentaReal("").obtenerAvisos();
    expect(fetch.mock.calls.map(c => c[0])).toEqual(["/avisos/sinLeer", "/avisos?desdeId=0"]);
    expect(fetch.mock.calls[0][1].headers.Authorization).toBe("Bearer abc");
    expect(r.correcto).toBe(true);
    expect(r.sinLeer).toBe(1);
    expect(r.avisos.map(a => a.leido)).toEqual([true, false]);
});

test("obtenerAvisos() con la sesión caducada o sin servidor", async () => {
    fetch.mockReturnValueOnce(respuestaFalsa(401, {}));
    expect(await new LogicaCuentaReal("").obtenerAvisos()).toMatchObject({ correcto: false, sinSesion: true });
    fetch.mockReturnValueOnce(Promise.reject(new Error("red")));
    expect((await new LogicaCuentaReal("").obtenerAvisos()).error).toBe("No se puede conectar con el servidor");
});

test("marcarAvisosLeidos() manda POST /marcarAvisosLeidos con los ids", async () => {
    fetch.mockReturnValue(respuestaFalsa(204, null));
    const r = await new LogicaCuentaReal("").marcarAvisosLeidos([3, 4]);
    expect(fetch.mock.calls[0][0]).toBe("/marcarAvisosLeidos");
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ ids: [3, 4] });
    expect(r).toEqual({ correcto: true, error: "", sinSesion: false });
});

test("marcarAvisosLeidos() informa del 404 en vez de simular la sincronización", async () => {
    fetch.mockReturnValue(respuestaFalsa(404, {}));
    expect(await new LogicaCuentaReal("").marcarAvisosLeidos([3]))
        .toEqual({ correcto: false, error: "No se han podido marcar como leídos", sinSesion: false });
});

test("obtenerAvisos() sigue pidiendo mientras lleguen 100, con desdeId = el último", async () => {
    const pagina = (desde, n) => Array.from({ length: n }, (_, i) => ({ idAviso: desde + i + 1, valor: 200 }));
    fetch.mockReturnValueOnce(respuestaFalsa(200, { sinLeer: 130 }))
        .mockReturnValueOnce(respuestaFalsa(200, pagina(0, 100)))
        .mockReturnValueOnce(respuestaFalsa(200, pagina(100, 30)));
    const r = await new LogicaCuentaReal("").obtenerAvisos();
    expect(fetch.mock.calls.map(c => c[0])).toEqual([
        "/avisos/sinLeer", "/avisos?desdeId=0", "/avisos?desdeId=100"
    ]);
    expect(r.avisos).toHaveLength(130);
});
