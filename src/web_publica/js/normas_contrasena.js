// ------------------------------------------------------------
// normas_contrasena.js
// Lista pequeña con las normas de la contraseña debajo del campo:
// cada norma se pone en verde (✓) en cuanto se cumple mientras se
// escribe. Aparece al entrar en el campo o cuando ya tiene texto.
// La usan registro.html y restablecer.html (T002).
// ------------------------------------------------------------

const reglasNormas = typeof module !== "undefined" ? require("./validacion") : window;

// --------------------------------------------------------
// lista: HTMLElement, contrasena: Text,
// datos: { nombre?, apellidos?, correo? } | null --> pintarNormas()
//
// Rellena la lista con un <li> por norma: clase «cumple» y ✓ si
// se cumple, ○ si no.
// --------------------------------------------------------
function pintarNormas(lista, contrasena, datos) {
    lista.innerHTML = "";
    for (const norma of reglasNormas.normasContrasena(contrasena, datos)) {
        const elemento = document.createElement("li");
        elemento.dataset.norma = norma.clave;
        elemento.classList.toggle("cumple", norma.cumple);
        const marca = document.createElement("span");
        marca.setAttribute("aria-hidden", "true");
        marca.textContent = norma.cumple ? "✓" : "○";
        elemento.append(marca, " " + norma.texto);
        lista.appendChild(elemento);
    }
}

// --------------------------------------------------------
// campo: HTMLInputElement, lista: HTMLElement,
// leerDatos: () --> { nombre?, apellidos?, correo? } | null
//     --> activarNormas()
//
// Repinta la lista con cada tecla y la muestra al entrar en el
// campo; si se sale del campo vacío, se vuelve a ocultar.
// --------------------------------------------------------
function activarNormas(campo, lista, leerDatos) {
    const repintar = () => pintarNormas(lista, campo.value, leerDatos());
    campo.addEventListener("input", repintar);
    campo.addEventListener("focus", () => {
        repintar();
        lista.classList.remove("oculto");
    });
    campo.addEventListener("blur", () => {
        if (campo.value.length === 0) lista.classList.add("oculto");
    });
    repintar();
}

if (typeof module !== "undefined") {
    module.exports = { pintarNormas, activarNormas };
}
