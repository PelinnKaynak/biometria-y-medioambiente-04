// ------------------------------------------------------------
// informacion.js
// Controlador de las páginas de información (T012):
// contaminantes.html, normativa.html y consejos.html.
// Reutiliza la cabecera de inicio.js.
// ------------------------------------------------------------

const baseInfo = typeof module !== "undefined"
    ? require("./inicio")
    : { pintarCabecera };

const INFO_CONTAMINANTES = {
    O3: {
        consejos: [
            "Disfruta del aire libre con normalidad.",
            "Personas sensibles: reduce el esfuerzo intenso.",
            "Evita el ejercicio intenso al aire libre.",
            "Permanece en interiores y ventila poco."
        ]
    }
};

// --------------------------------------------------------
// usuario: Usuario | null --> iniciarCabeceraInfo()
//
// Botón de acceso según la sesión y menú del móvil.
// --------------------------------------------------------
function iniciarCabeceraInfo(usuario) {
    baseInfo.pintarCabecera(usuario);
    const boton = document.getElementById("boton-menu-inicio");
    const menu = document.getElementById("menu-inicio");
    boton.addEventListener("click", () => {
        const abierto = menu.classList.toggle("abierto");
        boton.setAttribute("aria-expanded", String(abierto));
        boton.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
    });
}

function iniciarPaginaInfo() {
    iniciarCabeceraInfo(crearLogicaMapa().usuarioActual());
}

if (typeof module !== "undefined") {
    module.exports = { iniciarCabeceraInfo, INFO_CONTAMINANTES };
} else {
    document.addEventListener("DOMContentLoaded", iniciarPaginaInfo);
}