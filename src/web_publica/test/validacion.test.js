// ------------------------------------------------------------
// Pruebas de las reglas de formato del correo y la contraseña
// ------------------------------------------------------------

const v = require("../js/validacion");

describe("esCorreoValido()", () => {
  test.each([
    "laura@correo.es",
    "j.beltran@upv.es",
    "nombre+aeris@alumnos.upv.es",
    "ADMIN@AERIS.ES",
    "  laura@correo.es  "
  ])("acepta %s", correo => {
    expect(v.esCorreoValido(correo)).toBe(true);
  });

  test.each([
    "",
    "   ",
    "lauracorreo.es",
    "laura@",
    "@correo.es",
    "laura@correo",
    "laura@correo.e",
    "laura@@correo.es",
    "laura correo@correo.es",
    "laura@correo.es1",
    "a".repeat(251) + "@c.es"
  ])("rechaza «%s»", correo => {
    expect(v.esCorreoValido(correo)).toBe(false);
  });
});

describe("esContrasenaValida()", () => {
  test.each([
    "Laura123!",
    "Aeris2026!",
    "Contraseña1€",
    "Mi clave 12$",
    "x".repeat(97) + "A1#"
  ])("acepta %s", contrasena => {
    expect(v.esContrasenaValida(contrasena)).toBe(true);
  });

  test.each([
    ["con menos de 8 caracteres", "Ab1!"],
    ["sin mayúscula", "aeris2026!"],
    ["sin minúscula", "AERIS2026!"],
    ["sin números", "AerisLimpio!"],
    ["sin símbolo", "Aeris2026"],
    ["sin letras", "12345678!"],
    ["vacía", ""]
  ])("rechaza una contraseña %s", (_, contrasena) => {
    expect(v.esContrasenaValida(contrasena)).toBe(false);
  });

  test("rechaza una contraseña con el nombre, los apellidos o el correo (como el servidor)", () => {
    const datos = { nombre: "María José", apellidos: "García-López", correo: "mjgarcia@aeris.es" };
    expect(v.esContrasenaValida("Maria2026!", datos)).toBe(false);
    expect(v.esContrasenaValida("2026!LOPEZx", datos)).toBe(false);
    expect(v.esContrasenaValida("Mjgarcia1!", datos)).toBe(false);
    expect(v.esContrasenaValida("Aeris2026!", datos)).toBe(true);
    expect(v.esContrasenaValida("Aeris2026!Li", { nombre: "Li" })).toBe(true);
  });

  test("el mensaje es el mismo texto que envía el servidor", () => {
    expect(v.MENSAJE_CONTRASENA_INVALIDA).toBe(
        "La contraseña debe tener al menos 8 caracteres, con una mayúscula, una minúscula, "
        + "un número y un símbolo, y no puede contener tu nombre ni tu correo.");
    expect(v.errorContrasena("Pelin2026!", { nombre: "Pelin" })).toBe(v.MENSAJE_CONTRASENA_INVALIDA);
  });
});

describe("mensajes de error", () => {
  test("distingue el correo vacío del correo mal escrito", () => {
    expect(v.errorCorreo("")).toBe("Escribe tu correo electrónico");
    expect(v.errorCorreo("laura@")).toBe(v.MENSAJE_CORREO_INVALIDO);
    expect(v.errorCorreo("laura@correo.es")).toBe("");
  });

  test("distingue la contraseña vacía de la que no cumple el formato", () => {
    expect(v.errorContrasena("")).toBe("Escribe tu contraseña");
    expect(v.errorContrasena("corta1")).toBe(v.MENSAJE_CONTRASENA_INVALIDA);
    expect(v.errorContrasena("Laura123!")).toBe("");
    expect(v.errorContrasenaLogin("")).toBe("Escribe tu contraseña");
    expect(v.errorContrasenaLogin("laura1234")).toBe("");   // al iniciar sesión no se piden las normas
  });
});

describe("esNombreValido() y mensajes de nombre", () => {
  test.each(["Laura", "José Luis", "García-Ortega", "D'Alessandro", "Núria"])("acepta %s", nombre => {
    expect(v.esNombreValido(nombre, 50)).toBe(true);
  });

  test.each(["", "   ", "Laura2", "laura_m", "laura@", "Laura  Martínez", "-Laura"])("rechaza «%s»", nombre => {
    expect(v.esNombreValido(nombre, 50)).toBe(false);
  });

  test("respeta la longitud máxima", () => {
    expect(v.esNombreValido("a".repeat(51), 50)).toBe(false);
  });

  test("distingue el campo vacío del que tiene caracteres no permitidos", () => {
    expect(v.errorNombre("")).toBe("Escribe tu nombre");
    expect(v.errorNombre("Ana1")).toBe("El nombre solo puede tener letras");
    expect(v.errorApellidos("")).toBe("Escribe tus apellidos");
    expect(v.errorApellidos("Pons")).toBe("");
  });
});
// --- Normas que se ven mientras se escribe (T002) ---------------------------
describe("normasContrasena()", () => {
    const { normasContrasena } = require("../js/validacion");
    const cumplidas = (contrasena, datos) =>
        normasContrasena(contrasena, datos).filter(n => n.cumple).map(n => n.clave);

    test("vacía: no se cumple ninguna", () => {
        expect(cumplidas("", {})).toEqual([]);
        expect(normasContrasena("", {}).map(n => n.clave)).toEqual(
            ["longitud", "mayuscula", "minuscula", "numero", "simbolo", "datosPersonales"]);
    });

    test("se van cumpliendo una a una", () => {
        expect(cumplidas("a", {})).toEqual(["minuscula", "datosPersonales"]);
        expect(cumplidas("aire2026", {})).toEqual(["longitud", "minuscula", "numero", "datosPersonales"]);
        expect(cumplidas("Aire2026!", {})).toHaveLength(6);
    });

    test("con el nombre o el correo, esa norma no se cumple", () => {
        const datos = { nombre: "Marta", apellidos: "Ribes", correo: "mribes@correo.es" };
        expect(cumplidas("Marta2026!", datos)).not.toContain("datosPersonales");
        expect(cumplidas("Mribes26!x", datos)).not.toContain("datosPersonales");
        expect(cumplidas("Ozono2026!", datos)).toContain("datosPersonales");
    });

    test("sin datos (restablecer) no sale la norma del nombre", () => {
        expect(normasContrasena("Aire2026!", null).map(n => n.clave)).not.toContain("datosPersonales");
    });
});
