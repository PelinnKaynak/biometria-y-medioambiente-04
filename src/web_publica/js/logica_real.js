// ------------------------------------------------------------
// logica_real.js
// Lógica del navegador que habla con el servidor REST de AERIS
// (src/servidor_rest, T016). Tiene la misma interfaz que
// LogicaFake (logica_fake.js).
// Rutas y respuestas según doc/servidor_rest_design.md.
// ------------------------------------------------------------

const CLAVE_SESION_REAL = "aeris_usuario";

// --------------------------------------------------------
// sesion: Objeto --> rolesDeSesion() --> Objeto
//
// Los campos de roles múltiples (T048) que mande el servidor
// en el login o en el registro: esAdministrador, esTecnico y
// esPortador. Los que no vengan no se guardan, y entonces
// roles.js sigue mirando «rol».
// --------------------------------------------------------
function rolesDeSesion(sesion) {
  const roles = {};
  for (const campo of ["esAdministrador", "esTecnico", "esPortador"]) {
    if (typeof sesion[campo] === "boolean") roles[campo] = sesion[campo];
  }
  return roles;
}

class LogicaReal {

  // --------------------------------------------------------
  // url_servidor: Text --> LogicaReal() -->
  //
  // url_servidor vacío ("") significa que la web la sirve el
  // mismo servidor REST, así que las peticiones van a la misma
  // dirección que la página.
  // --------------------------------------------------------
  constructor(url_servidor) {
    this.url_servidor = url_servidor;
  }

  // --------------------------------------------------------
  // ruta: Text, cuerpo: Objeto --> enviarPost() --> Respuesta
  //
  // Hace un POST con el cuerpo en JSON. Si no hay conexión,
  // devuelve null.
  // --------------------------------------------------------
  async enviarPost(ruta, cuerpo) {
    try {
      return await fetch(this.url_servidor + ruta, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(cuerpo)
      });
    } catch (e) {
      return null;
    }
  }

  // --------------------------------------------------------
  // credenciales: Credenciales --> iniciarSesion() -->
  //                r: ResultadoSesion <--
  //
  // POST /iniciarSesion { correo, contrasena }
  //   200 { idUsuario, token, rol, esAdministrador, esTecnico, esPortador, nombre }
  //   401 { error }
  // --------------------------------------------------------
  async iniciarSesion(credenciales) {
    const respuesta = await this.enviarPost("/iniciarSesion", credenciales);

    if (respuesta === null) {
      return { correcto: false, usuario: null, error: "No se puede conectar con el servidor" };
    }
    if (respuesta.status === 401) {
      return { correcto: false, usuario: null, error: "Correo o contraseña incorrectos" };
    }
    if (!respuesta.ok) {
      return { correcto: false, usuario: null, error: "Ha habido un error. Inténtalo de nuevo" };
    }

    const sesion = await respuesta.json();
    const usuario = {
      id: sesion.idUsuario,
      nombre: sesion.nombre,
      correo: credenciales.correo.trim().toLowerCase(),
      rol: sesion.rol,
      ...rolesDeSesion(sesion),
      token: sesion.token
    };
    sessionStorage.setItem(CLAVE_SESION_REAL, JSON.stringify(usuario));
    return { correcto: true, usuario, error: "" };
  }

  // --------------------------------------------------------
  // datos: DatosRegistro --> registrarUsuario() -->
  //       r: ResultadoRegistro <--
  //
  // POST /registrarUsuario { nombre, apellidos, correo, contrasena, privacidadAceptada, mayorDe14 }
  //   201 { idUsuario, token, rol, esAdministrador, esTecnico, esPortador, nombre }
  //   400 { error, campos } · 409 { error } (correo ya registrado)
  // --------------------------------------------------------
  async registrarUsuario(datos) {
    const respuesta = await this.enviarPost("/registrarUsuario", datos);
    const fallo = (error, campos = [], correoRepetido = false) =>
        ({ correcto: false, usuario: null, error, campos, correoRepetido });

    if (respuesta === null) return fallo("No se puede conectar con el servidor");
    if (respuesta.status === 409) return fallo("Ya hay una cuenta con ese correo", ["correo"], true);
    if (respuesta.status === 400) {
      const cuerpo = await respuesta.json();
      // Los campos del servidor «privacidadAceptada» y «mayorDe14» son las casillas «privacidad» y
      // «mayor14» de la web (T003)
      const casillas = { privacidadAceptada: "privacidad", mayorDe14: "mayor14" };
      const campos = (cuerpo.campos || []).map(c => casillas[c] || c);
      if (campos.length > 0 && campos.every(c => c === "privacidad" || c === "mayor14")) {
        return fallo(campos.includes("privacidad")
          ? "Para crear la cuenta tienes que aceptar la política de privacidad"
          : "Para crear la cuenta tienes que confirmar que tienes 14 años o más", campos);
      }
      // Si falla la contraseña, el servidor manda el texto de las normas (T001)
      return fallo(cuerpo.mensajeContrasena || "Revisa los datos marcados", campos);
    }
    if (!respuesta.ok) return fallo("Ha habido un error. Inténtalo de nuevo");

    const sesion = await respuesta.json();
    const usuario = {
      id: sesion.idUsuario,
      nombre: sesion.nombre,
      correo: datos.correo.trim().toLowerCase(),
      rol: sesion.rol,
      ...rolesDeSesion(sesion),
      token: sesion.token
    };
    sessionStorage.setItem(CLAVE_SESION_REAL, JSON.stringify(usuario));
    return { correcto: true, usuario, error: "", campos: [], correoRepetido: false };
  }

  // --------------------------------------------------------
  // correo: Text --> solicitarRecuperacion() -->
  //       r: ResultadoOperacion <--
  //
  // POST /solicitarRecuperacion { correo }
  //   200 enlace enviado · 400 correo no válido
  //   404 el correo no tiene cuenta (no se envía nada)
  // --------------------------------------------------------
  async solicitarRecuperacion(correo) {
    const respuesta = await this.enviarPost("/solicitarRecuperacion", { correo });

    if (respuesta === null) {
      return { correcto: false, error: "No se puede conectar con el servidor" };
    }
    if (respuesta.status === 404) {
      return { correcto: false, error: "No hay ninguna cuenta con ese correo" };
    }
    if (respuesta.status === 400) {
      return { correcto: false, error: "Escribe un correo válido, por ejemplo nombre@dominio.es" };
    }
    if (respuesta.status === 429) {
      // Más de 3 enlaces en una hora (T001): el servidor dice a qué hora se puede pedir otro
      const cuerpo = await respuesta.json().catch(() => ({}));
      return { correcto: false, error: cuerpo.error || "Has pedido demasiados enlaces. Espera un poco." };
    }
    if (!respuesta.ok) {
      return { correcto: false, error: "Ha habido un error. Inténtalo de nuevo" };
    }
    return { correcto: true, error: "" };
  }

  // --------------------------------------------------------
  // token: Text, contrasena: Text --> restablecerContrasena() -->
  //       r: ResultadoOperacion <--
  //
  // POST /restablecerContrasenya { token, contrasena }
  //   204 · 400 { error } enlace caducado o ya usado
  //   400 { error, campos: ["contrasena"] } contraseña débil o
  //   igual que la actual
  //
  // ResultadoRestablecer = ( correcto: B, error: Text, campos: [ Text ] )
  // --------------------------------------------------------
  async restablecerContrasena(token, contrasena) {
    const respuesta = await this.enviarPost("/restablecerContrasenya", { token, contrasena });

    if (respuesta === null) {
      return { correcto: false, error: "No se puede conectar con el servidor", campos: [] };
    }
    if (respuesta.status === 400) {
      const cuerpo = await respuesta.json().catch(() => ({}));
      if (Array.isArray(cuerpo.campos) && cuerpo.campos.includes("contrasena")) {
        return { correcto: false, error: cuerpo.error || "Revisa la contraseña", campos: ["contrasena"] };
      }
      return { correcto: false, error: "El enlace no es válido o ha caducado. Pide uno nuevo", campos: [] };
    }
    if (respuesta.status === 429) {
      // La contraseña se cambió hace menos de 24 horas (T001)
      const cuerpo = await respuesta.json().catch(() => ({}));
      return { correcto: false, error: cuerpo.error || "Ya has cambiado la contraseña hace poco.", campos: [] };
    }
    if (!respuesta.ok) {
      return { correcto: false, error: "Ha habido un error. Inténtalo de nuevo", campos: [] };
    }
    return { correcto: true, error: "", campos: [] };
  }

  // --------------------------------------------------------
  // cerrarSesion() -->
  // --------------------------------------------------------
  cerrarSesion() {
    sessionStorage.removeItem(CLAVE_SESION_REAL);
  }

  // --------------------------------------------------------
  // r: Usuario <-- usuarioActual() <--
  // --------------------------------------------------------
  usuarioActual() {
    const guardado = sessionStorage.getItem(CLAVE_SESION_REAL);
    return guardado ? JSON.parse(guardado) : null;
  }
}

if (typeof module !== "undefined") {
  module.exports = { LogicaReal };
}