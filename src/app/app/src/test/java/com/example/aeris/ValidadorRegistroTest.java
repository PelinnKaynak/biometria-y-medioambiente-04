// ---------------------------------------------------------------------------
// Fichero:     ValidadorRegistroTest.java
// Descripción: Tests JUnit de ValidadorRegistro (criterios de T002 / H001).
//              Se ejecutan sin teléfono: ./gradlew test desde src/app.
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// ---------------------------------------------------------------------------
package com.example.aeris;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.Map;

public class ValidadorRegistroTest {

    private static Map<String, String> validarCon(String nombre, String apellidos, String correo,
                                                  String contrasena, String confirmacion) {
        return ValidadorRegistro.validar(nombre, apellidos, correo, contrasena, confirmacion);
    }

    @Test
    public void datosValidos_noHayErrores() {
        assertTrue(validarCon("Pelin", "Kaynak", "pelin@aeris.es", "Aire2026!", "Aire2026!").isEmpty());
    }

    @Test
    public void camposVacios_indicaCadaCampoQueFalta() {
        Map<String, String> errores = validarCon("", "  ", "", "", "");
        assertEquals(5, errores.size());
        assertTrue(errores.containsKey(ValidadorRegistro.CAMPO_NOMBRE));
        assertTrue(errores.containsKey(ValidadorRegistro.CAMPO_APELLIDOS));
        assertTrue(errores.containsKey(ValidadorRegistro.CAMPO_CORREO));
        assertTrue(errores.containsKey(ValidadorRegistro.CAMPO_CONTRASENA));
        assertTrue(errores.containsKey(ValidadorRegistro.CAMPO_CONFIRMACION));
    }

    @Test
    public void soloFaltaUnCampo_soloHayUnError() {
        Map<String, String> errores = validarCon("Pelin", "", "pelin@aeris.es", "Aire2026!", "Aire2026!");
        assertEquals(1, errores.size());
        assertTrue(errores.containsKey(ValidadorRegistro.CAMPO_APELLIDOS));
    }

    @Test
    public void contrasenasDistintas_errorEnConfirmacion() {
        Map<String, String> errores = validarCon("Pelin", "Kaynak", "pelin@aeris.es", "Aire2026!", "Aire2027!");
        assertEquals(1, errores.size());
        assertEquals("Las contraseñas no coinciden.", errores.get(ValidadorRegistro.CAMPO_CONFIRMACION));
    }

    @Test
    public void contrasenaCorta_noEsSegura() {
        assertFalse(ValidadorRegistro.esContrasenaSegura("Aire26!"));
    }

    @Test
    public void contrasenaSinNumero_noEsSegura() {
        assertFalse(ValidadorRegistro.esContrasenaSegura("AireLimpio!"));
    }

    @Test
    public void contrasenaSinLetra_noEsSegura() {
        assertFalse(ValidadorRegistro.esContrasenaSegura("12345678!"));
    }

    // --- Normas nuevas (T002, iguales que el servidor) ----------------------

    @Test
    public void contrasenaSinMayusculaMinusculaOSimbolo_noEsSegura() {
        assertFalse(ValidadorRegistro.esContrasenaSegura("aire2026!"));   // sin mayúscula
        assertFalse(ValidadorRegistro.esContrasenaSegura("AIRE2026!"));   // sin minúscula
        assertFalse(ValidadorRegistro.esContrasenaSegura("Aire2026"));    // sin símbolo
        assertFalse(ValidadorRegistro.esContrasenaSegura("Aire 2026"));   // el espacio no es símbolo
        assertFalse(ValidadorRegistro.esContrasenaSegura(null));
    }

    @Test
    public void contrasenaConTodo_esSegura() {
        assertTrue(ValidadorRegistro.esContrasenaSegura("Aire2026!"));
        assertTrue(ValidadorRegistro.esContrasenaSegura("Ñandú2026_"));   // letras con tilde y ñ
    }

    @Test
    public void contrasenaConElNombreLosApellidosOElCorreo_noEsSegura() {
        assertFalse(NormasContrasena.esSegura("Pelin2026!", "Pelin", "Kaynak", "pk@aeris.es"));
        assertFalse(NormasContrasena.esSegura("xKAYNAK#26", "Pelin", "Kaynak", "pk@aeris.es"));
        assertFalse(NormasContrasena.esSegura("Mi-Garcia1!", "Ana", "García López", "x@a.es"));  // sin tildes
        assertFalse(NormasContrasena.esSegura("Ozono.pkay9", "Ana", "Ruiz", "pkay@aeris.es"));    // parte del correo
        // Las partes de menos de 3 letras no cuentan
        assertTrue(NormasContrasena.esSegura("Aire2026!li", "Li", "De", "li@aeris.es"));
        assertTrue(NormasContrasena.esSegura("Aire2026!", "Pelin", "Kaynak", "pelin@aeris.es"));
    }

    @Test
    public void estado_dicePorSeparadoQueNormasSeCumplen() {
        assertArrayEquals(new boolean[] {false, false, false, false, false, false},
                NormasContrasena.estado("", "Pelin", "Kaynak", "pelin@aeris.es"));
        assertArrayEquals(new boolean[] {true, false, true, true, false, true},
                NormasContrasena.estado("aire2026", "Pelin", "Kaynak", "pelin@aeris.es"));
        assertArrayEquals(new boolean[] {true, true, true, true, true, false},
                NormasContrasena.estado("Pelin2026!", "Pelin", "Kaynak", "pelin@aeris.es"));
        assertArrayEquals(new boolean[] {true, true, true, true, true, true},
                NormasContrasena.estado("Ozono2026!", "Pelin", "Kaynak", "pelin@aeris.es"));
        assertEquals(NormasContrasena.TEXTOS_NORMAS.length,
                NormasContrasena.estado("x", null, null, null).length);
    }

    @Test
    public void registroConLaContrasenaConElNombre_errorConElTextoDelServidor() {
        Map<String, String> errores = validarCon("Pelin", "Kaynak", "pelin@aeris.es", "Pelin2026!", "Pelin2026!");
        assertEquals(1, errores.size());
        assertEquals("La contraseña debe tener al menos 8 caracteres, con una mayúscula, una minúscula, "
                        + "un número y un símbolo, y no puede contener tu nombre ni tu correo.",
                errores.get(ValidadorRegistro.CAMPO_CONTRASENA));
    }

    @Test
    public void correosValidosEInvalidos() {
        assertTrue(ValidadorRegistro.esCorreoValido("pelin@aeris.es"));
        assertTrue(ValidadorRegistro.esCorreoValido("  pelin.kaynak@upv.edu.es  "));
        assertFalse(ValidadorRegistro.esCorreoValido("pelin@aeris"));
        assertFalse(ValidadorRegistro.esCorreoValido("pelinaeris.es"));
        assertFalse(ValidadorRegistro.esCorreoValido("pelin @aeris.es"));
    }

    @Test
    public void correoMalEscrito_errorEnCorreo() {
        Map<String, String> errores = validarCon("Pelin", "Kaynak", "pelin@", "Aire2026!", "Aire2026!");
        assertEquals("El correo no tiene un formato válido.", errores.get(ValidadorRegistro.CAMPO_CORREO));
    }

    @Test
    public void nombresConTildesEspaciosGuionesYApostrofos_sonValidos() {
        assertTrue(ValidadorRegistro.esNombreValido("María José", 50));
        assertTrue(ValidadorRegistro.esNombreValido("Núñez García-López", 100));
        assertTrue(ValidadorRegistro.esNombreValido("O'Connor", 100));
        assertTrue(ValidadorRegistro.esNombreValido("  Pelin  ", 50));
    }

    @Test
    public void nombresConNumerosOSimbolos_noSonValidos() {
        assertFalse(ValidadorRegistro.esNombreValido("Pelin2", 50));
        assertFalse(ValidadorRegistro.esNombreValido("Pe_lin", 50));
        assertFalse(ValidadorRegistro.esNombreValido("Pelin@", 50));
        assertFalse(ValidadorRegistro.esNombreValido("Pelin.", 50));
        assertFalse(ValidadorRegistro.esNombreValido("-Pelin", 50));
        assertFalse(ValidadorRegistro.esNombreValido("Ana  María", 50));
        assertFalse(ValidadorRegistro.esNombreValido("a".repeat(51), 50));
    }

    @Test
    public void nombreYApellidosConNumeros_errorEnCadaCampo() {
        Map<String, String> errores = validarCon("Pelin3", "Kay_nak", "pelin@aeris.es", "Aire2026!", "Aire2026!");
        assertEquals(2, errores.size());
        assertEquals("El nombre solo puede tener letras, espacios, guiones o apóstrofos.",
                errores.get(ValidadorRegistro.CAMPO_NOMBRE));
        assertTrue(errores.containsKey(ValidadorRegistro.CAMPO_APELLIDOS));
    }

    @Test
    public void correoMalFormado_errorEnCorreo() {
        Map<String, String> errores = validarCon("Pelin", "Kaynak", "pelin@aeris", "Aire2026!", "Aire2026!");
        assertEquals(1, errores.size());
        assertEquals("El correo no tiene un formato válido.", errores.get(ValidadorRegistro.CAMPO_CORREO));
    }

    // --- Política de privacidad (T004) --------------------------------------

    @Test
    public void privacidadNoAceptada_impideCrearLaCuenta() {
        Map<String, String> errores = ValidadorRegistro.validar(
                "Pelin", "Kaynak", "pelin@aeris.es", "Aire2026!", "Aire2026!", false);
        assertEquals(1, errores.size());
        assertEquals("Debes aceptar la política de privacidad.",
                errores.get(ValidadorRegistro.CAMPO_PRIVACIDAD));
    }

    // --- Edad mínima de 14 años ---------------------------------------------

    @Test
    public void sinConfirmarLosCatorceAnios_impideCrearLaCuenta() {
        Map<String, String> errores = ValidadorRegistro.validar(
                "Pelin", "Kaynak", "pelin@aeris.es", "Aire2026!", "Aire2026!", true, false);
        assertEquals(1, errores.size());
        assertEquals("Confirma que tienes 14 años o más.", errores.get(ValidadorRegistro.CAMPO_EDAD));
    }

    @Test
    public void sinPrivacidadNiEdad_danLosDosErrores() {
        Map<String, String> errores = ValidadorRegistro.validar(
                "Pelin", "Kaynak", "pelin@aeris.es", "Aire2026!", "Aire2026!", false, false);
        assertEquals(2, errores.size());
    }

    @Test
    public void conPrivacidadYEdad_noHayErrores() {
        assertTrue(ValidadorRegistro.validar(
                "Pelin", "Kaynak", "pelin@aeris.es", "Aire2026!", "Aire2026!", true, true).isEmpty());
    }

    @Test
    public void privacidadAceptada_noHayErrores() {
        Map<String, String> errores = ValidadorRegistro.validar(
                "Pelin", "Kaynak", "pelin@aeris.es", "Aire2026!", "Aire2026!", true);
        assertTrue(errores.isEmpty());
    }
}
