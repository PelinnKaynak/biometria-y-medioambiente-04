// ------------------------------------------------------------
// validacion.js
// Reglas de formato del nombre, el correo y la contraseña. Son las
// mismas que usan el servidor (src/logica/ValidadorUsuario.js)
// y la app (ValidadorRegistro.java), para que una cuenta creada
// en la app siempre pueda entrar en la web.
// ------------------------------------------------------------

const LONGITUD_MAXIMA_CORREO = 255;
const LONGITUD_MINIMA_CONTRASENA = 8;

const LONGITUD_MAXIMA_NOMBRE = 50;
const LONGITUD_MAXIMA_APELLIDOS = 100;
// Letras (con tildes, ñ…) separadas por un espacio, guion o apóstrofo
const PATRON_NOMBRE_PERSONA = /^\p{L}+([ '’-]\p{L}+)*$/u;

const PATRON_CORREO = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
// Normas de la contraseña (T002): las mismas que el servidor (ValidadorUsuario.js, T001)
const PATRON_MAYUSCULA = /\p{Lu}/u;
const PATRON_MINUSCULA = /\p{Ll}/u;
const PATRON_NUMERO = /[0-9]/;
const PATRON_SIMBOLO = /[^\p{L}0-9\s]/u;
const LONGITUD_MINIMA_PARTE = 3;   // partes del nombre o del correo que se comprueban

const MENSAJE_CORREO_VACIO = "Escribe tu correo electrónico";
const MENSAJE_CORREO_INVALIDO = "Escribe un correo válido, por ejemplo nombre@dominio.es";
const MENSAJE_CONTRASENA_VACIA = "Escribe tu contraseña";
// El mismo texto que devuelve el servidor (mensajeContrasena) y que muestra la app
const MENSAJE_CONTRASENA_INVALIDA =
    "La contraseña debe tener al menos 8 caracteres, con una mayúscula, una minúscula, " +
    "un número y un símbolo, y no puede contener tu nombre ni tu correo.";

// --------------------------------------------------------
// correo: Text --> esCorreoValido() --> B
//
// Un correo es válido si, sin los espacios del principio y
// del final, tiene como mucho 255 caracteres y la forma
// nombre@dominio.ext: antes de la @ letras, números y
// . _ % + -; después un dominio con punto y una terminación
// de al menos dos letras.
// --------------------------------------------------------
function esCorreoValido(correo) {
  const texto = correo.trim();
  return texto.length > 0 &&
      texto.length <= LONGITUD_MAXIMA_CORREO &&
      PATRON_CORREO.test(texto);
}

// --------------------------------------------------------
// contrasena: Text, datos: { nombre?, apellidos?, correo? }
//     --> esContrasenaValida() --> B
//
// Una contraseña es válida si tiene al menos 8 caracteres,
// una mayúscula, una minúscula, un número y un símbolo, y no
// contiene el nombre, los apellidos ni la parte del correo
// antes de la @ (partes de 3 letras o más, sin mirar
// mayúsculas ni tildes). Igual que el servidor (T001).
// --------------------------------------------------------
function esContrasenaValida(contrasena, datos = {}) {
  return typeof contrasena === "string" &&
      contrasena.length >= LONGITUD_MINIMA_CONTRASENA &&
      PATRON_MAYUSCULA.test(contrasena) &&
      PATRON_MINUSCULA.test(contrasena) &&
      PATRON_NUMERO.test(contrasena) &&
      PATRON_SIMBOLO.test(contrasena) &&
      !contieneDatosPersonales(contrasena, datos || {});
}

// --------------------------------------------------------
// contrasena: Text, datos: { nombre?, apellidos?, correo? }
//     --> contieneDatosPersonales() --> B
// --------------------------------------------------------
function contieneDatosPersonales(contrasena, { nombre, apellidos, correo }) {
  const texto = sinTildes(contrasena);
  const partes = [];
  for (const valor of [nombre, apellidos]) {
    if (typeof valor === "string") partes.push(...valor.split(/[\s'’-]+/));
  }
  if (typeof correo === "string" && correo.includes("@")) {
    partes.push(correo.trim().split("@")[0]);
  }
  return partes
      .map(sinTildes)
      .some(parte => parte.length >= LONGITUD_MINIMA_PARTE && texto.includes(parte));
}

function sinTildes(texto) {
  return String(texto).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

// --------------------------------------------------------
// texto: Text, longitud_maxima: N --> esNombreValido() --> B
//
// Un nombre o unos apellidos son válidos si solo tienen
// letras (con tildes) separadas por un espacio, guion o
// apóstrofo y no pasan de la longitud máxima. Sin números
// ni símbolos como _ @ .
// --------------------------------------------------------
function esNombreValido(texto, longitud_maxima) {
  const limpio = texto.trim();
  return limpio.length > 0 && limpio.length <= longitud_maxima && PATRON_NOMBRE_PERSONA.test(limpio);
}

// --------------------------------------------------------
// nombre: Text --> errorNombre() --> Text
// apellidos: Text --> errorApellidos() --> Text
//
// Devuelven el mensaje de error, o "" si el dato es válido.
// --------------------------------------------------------
function errorNombre(nombre) {
  if (nombre.trim().length === 0) return "Escribe tu nombre";
  if (!esNombreValido(nombre, LONGITUD_MAXIMA_NOMBRE)) return "El nombre solo puede tener letras";
  return "";
}

function errorApellidos(apellidos) {
  if (apellidos.trim().length === 0) return "Escribe tus apellidos";
  if (!esNombreValido(apellidos, LONGITUD_MAXIMA_APELLIDOS)) return "Los apellidos solo pueden tener letras";
  return "";
}

// --------------------------------------------------------
// correo: Text --> errorCorreo() --> Text
//
// Devuelve el mensaje de error del correo, o "" si es válido.
// --------------------------------------------------------
function errorCorreo(correo) {
  if (correo.trim().length === 0) return MENSAJE_CORREO_VACIO;
  if (!esCorreoValido(correo)) return MENSAJE_CORREO_INVALIDO;
  return "";
}

// --------------------------------------------------------
// contrasena: Text, datos: { nombre?, apellidos?, correo? }
//     --> errorContrasena() --> Text
//
// Devuelve el mensaje de error de la contraseña, o "" si es
// válida. Con «datos» también comprueba que no contenga el
// nombre ni el correo.
// --------------------------------------------------------
function errorContrasena(contrasena, datos = {}) {
  if (contrasena.length === 0) return MENSAJE_CONTRASENA_VACIA;
  if (!esContrasenaValida(contrasena, datos)) return MENSAJE_CONTRASENA_INVALIDA;
  return "";
}

// --------------------------------------------------------
// contrasena: Text, datos: { nombre?, apellidos?, correo? } | null
//     --> normasContrasena() --> [ { clave: Text, texto: Text, cumple: B } ]
//
// Cada norma de la contraseña y si ya se cumple, para la lista
// que se ve mientras se escribe (registro y restablecer). Sin
// «datos» (null) no sale la norma del nombre y el correo.
// --------------------------------------------------------
function normasContrasena(contrasena, datos = {}) {
  const texto = typeof contrasena === "string" ? contrasena : "";
  const normas = [
    { clave: "longitud", texto: "8 caracteres", cumple: texto.length >= LONGITUD_MINIMA_CONTRASENA },
    { clave: "mayuscula", texto: "Mayúscula", cumple: PATRON_MAYUSCULA.test(texto) },
    { clave: "minuscula", texto: "Minúscula", cumple: PATRON_MINUSCULA.test(texto) },
    { clave: "numero", texto: "Número", cumple: PATRON_NUMERO.test(texto) },
    { clave: "simbolo", texto: "Símbolo", cumple: PATRON_SIMBOLO.test(texto) }
  ];
  if (datos) {
    normas.push({ clave: "datosPersonales", texto: "Sin tu nombre ni correo",
                  cumple: texto.length > 0 && !contieneDatosPersonales(texto, datos) });
  }
  return normas;
}

// --------------------------------------------------------
// contrasena: Text --> errorContrasenaLogin() --> Text
//
// Al iniciar sesión solo se comprueba que no esté vacía: las
// cuentas creadas con las normas antiguas también deben poder
// entrar. Las normas se aplican al crear o cambiar la
// contraseña (T002).
// --------------------------------------------------------
function errorContrasenaLogin(contrasena) {
  return contrasena.length === 0 ? MENSAJE_CONTRASENA_VACIA : "";
}

if (typeof module !== "undefined") {
  module.exports = {
    errorContrasenaLogin,
    esCorreoValido,
    esContrasenaValida,
    esNombreValido,
    errorNombre,
    errorApellidos,
    errorCorreo,
    errorContrasena,
    normasContrasena,
    MENSAJE_CORREO_INVALIDO,
    MENSAJE_CONTRASENA_INVALIDA
  };
}