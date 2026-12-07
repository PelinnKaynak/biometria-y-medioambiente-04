// ------------------------------------------------------------
// mis_lugares.js
// Página Mis lugares de la web (T027 · H034), como la de la app.
// Diseño «Mis lugares» y «Mis lugares · móvil» de Figma.
//
// El portador guarda hasta 5 lugares habituales (nombre, dirección,
// tipo y posición en el mapa), ve el ozono actual de cada uno y puede
// editarlos, borrarlos y activar o desactivar sus avisos. Lo que se
// guarda aquí es lo mismo que ve la app, porque las dos usan /lugares.
// ------------------------------------------------------------

const LIMITE_LUGARES = 5;
// Si el lugar no tiene posición todavía, el mapa empieza en Gandia
const CENTRO_POR_DEFECTO = { lat: 38.9681, lon: -0.1811 };

// Lo que hay en pantalla
const estadoLugares = { lugares: [], editando: null, posicion: null, borrando: null };

// ============================================================
// Funciones sin pantalla (se prueban solas)
// ============================================================

// --------------------------------------------------------
// valor: R | null --> nivelLugar() --> ( texto: Text, clase: Text )
// Los mismos límites del ozono que el resto de la web.
// --------------------------------------------------------
function nivelLugar(valor) {
    if (valor === null || valor === undefined || !Number.isFinite(Number(valor))) {
        return { texto: "Sin datos recientes", clase: "sin-datos" };
    }
    const v = Number(valor);
    const nivel = v > 240 ? ["Muy malo", "muy-malo"] : v > 180 ? ["Malo", "malo"] : v > 100 ? ["Moderado", "moderado"] : ["Bueno", "bueno"];
    return { texto: Math.round(v) + " µg/m³ · " + nivel[0], clase: nivel[1] };
}

// --------------------------------------------------------
// n: N --> textoContador() --> Text      «3 de 5 lugares guardados»
// --------------------------------------------------------
function textoContador(n) {
    return n + " de " + LIMITE_LUGARES + " lugares guardados";
}

// --------------------------------------------------------
// datos: ( nombre, direccion, tipo, posicion ) --> validarLugar()
//   --> ( valido: B, error: Text, campo: Text )
// Los mismos mensajes que la app.
// --------------------------------------------------------
function validarLugar(datos) {
    const nombre = (datos.nombre || "").trim();
    const direccion = (datos.direccion || "").trim();
    if (!nombre) return { valido: false, error: "Escribe un nombre para el lugar", campo: "nombre" };
    if (nombre.length > 80) return { valido: false, error: "El nombre puede tener como mucho 80 caracteres", campo: "nombre" };
    if (!direccion) return { valido: false, error: "Escribe una dirección para el lugar", campo: "direccion" };
    if (direccion.length > 255) return { valido: false, error: "La dirección puede tener como mucho 255 caracteres", campo: "direccion" };
    if (!datos.posicion) return { valido: false, error: "Selecciona la posición del lugar en el mapa.", campo: "posicion" };
    return { valido: true, error: "", campo: "" };
}

// --------------------------------------------------------
// posicion: ( lat, lon ) | null --> textoPosicion() --> Text
// --------------------------------------------------------
function textoPosicion(posicion) {
    return posicion
        ? "Posición: " + posicion.lat.toFixed(5) + ", " + posicion.lon.toFixed(5)
        : "Pulsa en el mapa para colocar el marcador";
}

// ============================================================
// Pantalla
// ============================================================

const $l = id => document.getElementById(id);

// Mapa del formulario (Leaflet). Si Leaflet no carga, se sigue sin mapa.
const mapaLugar = { mapa: null, marcador: null };

// --------------------------------------------------------
// posicion: ( lat, lon ) | null --> ponerPosicion()
// Guarda la posición elegida, mueve el marcador y lo escribe debajo.
// --------------------------------------------------------
function ponerPosicion(posicion) {
    estadoLugares.posicion = posicion;
    $l("texto-posicion").textContent = textoPosicion(posicion);
    if (!mapaLugar.mapa || typeof L === "undefined") return;
    if (!posicion) {
        if (mapaLugar.marcador) { mapaLugar.marcador.remove(); mapaLugar.marcador = null; }
        return;
    }
    if (!mapaLugar.marcador) {
        // La chincheta morada del diseño, en lugar del icono de Leaflet
        const icono = L.divIcon({
            className: "marcador-lugar",
            html: '<svg width="32" height="32" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z" fill="#7958A7" stroke="#5E3F8C" stroke-width="1.5"/><circle cx="12" cy="10" r="2.5" fill="#FFFFFF"/></svg>',
            iconSize: [32, 32],
            iconAnchor: [16, 30]
        });
        mapaLugar.marcador = L.marker([posicion.lat, posicion.lon], { draggable: true, icon: icono, keyboard: false })
            .addTo(mapaLugar.mapa);
        mapaLugar.marcador.on("dragend", () => {
            const p = mapaLugar.marcador.getLatLng();
            ponerPosicion({ lat: p.lat, lon: p.lng });
        });
    } else {
        mapaLugar.marcador.setLatLng([posicion.lat, posicion.lon]);
    }
}

// --------------------------------------------------------
// crearMapaLugar()
// --------------------------------------------------------
function crearMapaLugar() {
    if (typeof L === "undefined" || !$l("mapa-lugar")) return;
    mapaLugar.mapa = L.map("mapa-lugar", { scrollWheelZoom: false })
        .setView([CENTRO_POR_DEFECTO.lat, CENTRO_POR_DEFECTO.lon], 12);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18, attribution: "© OpenStreetMap"
    }).addTo(mapaLugar.mapa);
    mapaLugar.mapa.on("click", evento => ponerPosicion({ lat: evento.latlng.lat, lon: evento.latlng.lng }));
}

// --------------------------------------------------------
// usarMiUbicacion()
// --------------------------------------------------------
function usarMiUbicacion() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(p => {
        const posicion = { lat: p.coords.latitude, lon: p.coords.longitude };
        ponerPosicion(posicion);
        if (mapaLugar.mapa) mapaLugar.mapa.setView([posicion.lat, posicion.lon], 15);
    }, () => mostrarErrorFormulario("No se ha podido saber dónde estás. Marca el sitio en el mapa.", "posicion"));
}

// --------------------------------------------------------
// texto: Text, campo: Text --> mostrarErrorFormulario()
// --------------------------------------------------------
function mostrarErrorFormulario(texto, campo) {
    const error = $l("error-lugar");
    error.textContent = texto;
    error.classList.toggle("oculto", !texto);
    for (const id of ["campo-nombre", "campo-direccion"]) $l(id).classList.remove("error");
    $l("mapa-lugar").classList.remove("error");
    if (campo === "nombre") $l("campo-nombre").classList.add("error");
    if (campo === "direccion") $l("campo-direccion").classList.add("error");
    if (campo === "posicion") $l("mapa-lugar").classList.add("error");
}

// --------------------------------------------------------
// lugar: Lugar | null --> prepararFormulario()
// Vacío para añadir; con los datos del lugar para editarlo.
// --------------------------------------------------------
function prepararFormulario(lugar) {
    estadoLugares.editando = lugar ? lugar.idLugar : null;
    $l("titulo-formulario").textContent = lugar ? "Editar «" + lugar.nombre + "»" : "Añadir nuevo lugar";
    $l("boton-guardar-lugar").textContent = lugar ? "Guardar cambios" : "Guardar lugar";
    $l("cancelar-edicion").classList.toggle("oculto", !lugar);
    $l("campo-nombre").value = lugar ? lugar.nombre : "";
    $l("campo-direccion").value = lugar ? lugar.direccion : "";
    $l("campo-tipo").value = lugar ? lugar.tipo : "casa";
    mostrarErrorFormulario("", "");
    $l("exito-lugar").classList.add("oculto");
    ponerPosicion(lugar ? { lat: lugar.latitud, lon: lugar.longitud } : null);
    if (lugar && mapaLugar.mapa) mapaLugar.mapa.setView([lugar.latitud, lugar.longitud], 15);
    pintarLimite();
}

// --------------------------------------------------------
// pintarLimite()
// Con 5 lugares no se pueden añadir más (pero sí editar).
// --------------------------------------------------------
function pintarLimite() {
    const lleno = estadoLugares.lugares.length >= LIMITE_LUGARES;
    const bloqueado = lleno && estadoLugares.editando === null;
    $l("texto-contador").textContent = textoContador(estadoLugares.lugares.length);
    $l("aviso-limite").classList.toggle("oculto", !lleno);
    $l("formulario-lugar").classList.toggle("bloqueado", bloqueado);
    for (const control of $l("formulario-lugar").querySelectorAll("input, select, button")) {
        if (control.id !== "cancelar-edicion") control.disabled = bloqueado;
    }
}

// --------------------------------------------------------
// lugar: Lugar, logica --> crearTarjetaLugar() --> HTMLLIElement
// Como la tarjeta de la app, con un lápiz para editar. Todo con
// textContent: nada del servidor entra como HTML.
// --------------------------------------------------------
function crearTarjetaLugar(lugar, logica) {
    const li = document.createElement("li");
    li.className = "tarjeta tarjeta-lugar";
    li.dataset.id = String(lugar.idLugar);

    const cabecera = document.createElement("div");
    cabecera.className = "cabecera-lugar";
    const icono = document.createElement("span");
    icono.className = "icono-lugar";
    icono.setAttribute("aria-hidden", "true");
    const textos = document.createElement("div");
    textos.className = "textos-lugar";
    const nombre = document.createElement("h3");
    nombre.className = "nombre-lugar";
    nombre.textContent = lugar.nombre;
    const direccion = document.createElement("p");
    direccion.className = "direccion-lugar";
    direccion.textContent = lugar.direccion;
    textos.append(nombre, direccion);

    const editar = document.createElement("button");
    editar.type = "button";
    editar.className = "boton-icono-lugar editar-lugar";
    editar.setAttribute("aria-label", "Editar «" + lugar.nombre + "»");
    editar.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg>';
    editar.addEventListener("click", () => {
        prepararFormulario(lugar);
        const tarjeta = $l("tarjeta-formulario");
        if (typeof tarjeta.scrollIntoView === "function") tarjeta.scrollIntoView({ behavior: "smooth", block: "start" });
        $l("campo-nombre").focus();
    });

    const borrar = document.createElement("button");
    borrar.type = "button";
    borrar.className = "boton-icono-lugar eliminar-lugar";
    borrar.setAttribute("aria-label", "Eliminar «" + lugar.nombre + "»");
    borrar.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 13h10l1-13"/><path d="M9 7V4h6v3"/></svg>';
    borrar.addEventListener("click", () => pedirBorrado(lugar));
    cabecera.append(icono, textos, editar, borrar);

    const nivel = nivelLugar(lugar.ozonoActual);
    const filaNivel = document.createElement("p");
    filaNivel.className = "nivel-lugar " + nivel.clase;
    const punto = document.createElement("span");
    punto.className = "punto-nivel";
    punto.setAttribute("aria-hidden", "true");
    filaNivel.append(punto, nivel.texto);

    const filaAvisos = document.createElement("label");
    filaAvisos.className = "avisos-lugar";
    const textoAvisos = document.createElement("span");
    textoAvisos.textContent = lugar.avisosActivos ? "Avisos activados" : "Avisos desactivados";
    const interruptor = document.createElement("input");
    interruptor.type = "checkbox";
    interruptor.className = "interruptor";
    interruptor.setAttribute("role", "switch");
    interruptor.checked = Boolean(lugar.avisosActivos);
    interruptor.setAttribute("aria-label", "Avisos de «" + lugar.nombre + "»");
    interruptor.addEventListener("change", () => cambiarAvisosLugar(logica, lugar.idLugar, interruptor.checked));
    filaAvisos.append(textoAvisos, interruptor);

    li.append(cabecera, filaNivel, filaAvisos);
    return li;
}

// --------------------------------------------------------
// logica --> pintarLugares()
// --------------------------------------------------------
function pintarLugares(logica) {
    const lista = $l("lista-mis-lugares");
    lista.replaceChildren(...estadoLugares.lugares.map(l => crearTarjetaLugar(l, logica)));
    $l("sin-lugares").classList.toggle("oculto", estadoLugares.lugares.length > 0);
    pintarLimite();
}

// --------------------------------------------------------
// texto: Text --> mostrarErrorLista()
// --------------------------------------------------------
function mostrarErrorLista(texto) {
    $l("error-lugares").textContent = texto;
    $l("error-lugares").classList.toggle("oculto", !texto);
}

// --------------------------------------------------------
// logica, irA --> cargarLugares() --> B
// --------------------------------------------------------
async function cargarLugares(logica, irA) {
    const resultado = await logica.obtenerLugares();
    $l("cargando-lugares").classList.add("oculto");
    if (!resultado.correcto) {
        if (resultado.sinSesion) { irA("login.html"); return false; }
        mostrarErrorLista(resultado.error);
        return false;
    }
    mostrarErrorLista("");
    estadoLugares.lugares = resultado.lugares;
    pintarLugares(logica);
    return true;
}

// --------------------------------------------------------
// evento, logica, irA --> guardarLugar() --> B
// Añade uno nuevo o guarda los cambios del que se está editando.
// --------------------------------------------------------
async function guardarLugar(evento, logica, irA) {
    if (evento) evento.preventDefault();
    const datos = {
        nombre: $l("campo-nombre").value,
        direccion: $l("campo-direccion").value,
        tipo: $l("campo-tipo").value,
        posicion: estadoLugares.posicion
    };
    const validacion = validarLugar(datos);
    if (!validacion.valido) {
        mostrarErrorFormulario(validacion.error, validacion.campo);
        return false;
    }
    const cuerpo = {
        nombre: datos.nombre.trim(), direccion: datos.direccion.trim(), tipo: datos.tipo,
        latitud: datos.posicion.lat, longitud: datos.posicion.lon
    };
    const editando = estadoLugares.editando;
    $l("boton-guardar-lugar").disabled = true;
    const resultado = editando === null
        ? await logica.crearLugar({ ...cuerpo, avisosActivos: true })
        : await logica.editarLugar(editando, cuerpo);
    $l("boton-guardar-lugar").disabled = false;
    if (!resultado.correcto) {
        if (resultado.sinSesion) { irA("login.html"); return false; }
        const campo = (resultado.campos || []).find(c => ["nombre", "direccion"].includes(c))
            || ((resultado.campos || []).some(c => ["latitud", "longitud"].includes(c)) ? "posicion" : "");
        mostrarErrorFormulario(resultado.error, campo);
        return false;
    }
    await cargarLugares(logica, irA);
    prepararFormulario(null);
    $l("exito-lugar").textContent = editando === null ? "Lugar guardado." : "Cambios guardados.";
    $l("exito-lugar").classList.remove("oculto");
    return true;
}

// --------------------------------------------------------
// logica, id: N, activos: B --> cambiarAvisosLugar() --> B
// Cambia enseguida y, si el servidor falla, lo deja como estaba.
// --------------------------------------------------------
async function cambiarAvisosLugar(logica, id, activos) {
    const lugar = estadoLugares.lugares.find(l => l.idLugar === id);
    if (!lugar) return false;
    lugar.avisosActivos = activos;
    pintarLugares(logica);
    const resultado = await logica.cambiarAvisos(id, activos);
    if (resultado.correcto) {
        mostrarErrorLista("");
        return true;
    }
    lugar.avisosActivos = !activos;
    pintarLugares(logica);
    mostrarErrorLista(resultado.error);
    return false;
}

// --------------------------------------------------------
// lugar: Lugar --> pedirBorrado()
// Abre el diálogo de la app: «¿Eliminar lugar?»
// --------------------------------------------------------
function pedirBorrado(lugar) {
    estadoLugares.borrando = lugar.idLugar;
    $l("texto-borrar").textContent = "¿Seguro que deseas eliminar «" + lugar.nombre + "» de tus lugares habituales?";
    $l("dialogo-borrar").classList.remove("oculto");
    $l("confirmar-borrar").focus();
}

// --------------------------------------------------------
// cerrarBorrado()
// --------------------------------------------------------
function cerrarBorrado() {
    estadoLugares.borrando = null;
    $l("dialogo-borrar").classList.add("oculto");
}

// --------------------------------------------------------
// logica, irA --> confirmarBorrado() --> B
// --------------------------------------------------------
async function confirmarBorrado(logica, irA) {
    const id = estadoLugares.borrando;
    if (id === null) return false;
    const resultado = await logica.eliminarLugar(id);
    cerrarBorrado();
    if (!resultado.correcto) {
        if (resultado.sinSesion) { irA("login.html"); return false; }
        mostrarErrorLista(resultado.error);
        return false;
    }
    if (estadoLugares.editando === id) prepararFormulario(null);
    await cargarLugares(logica, irA);
    return true;
}

// --------------------------------------------------------
// logica, irA --> conectarCabeceraLugares()
// La cabecera de Mi cuenta: nombre, menú del móvil y Salir.
// --------------------------------------------------------
function conectarCabeceraLugares(logica, irA) {
    const usuario = logica.usuarioActual() || {};
    const nombre = String(usuario.nombre || "").trim();
    $l("avatar").textContent = nombre.charAt(0).toUpperCase();
    $l("nombre-cabecera").textContent = nombre;
    const roles = typeof module !== "undefined" ? require("./roles") : window;
    const enlacePanel = $l("enlace-panel");
    if (enlacePanel && typeof roles.tieneAccesoPanel === "function") enlacePanel.hidden = !roles.tieneAccesoPanel(usuario);
    const botonMenu = $l("boton-menu");
    botonMenu.addEventListener("click", () => {
        const abierto = $l("menu-cuenta").classList.toggle("abierto");
        botonMenu.setAttribute("aria-expanded", String(abierto));
        botonMenu.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
    });
    for (const enlace of document.querySelectorAll("[data-salir]")) {
        enlace.addEventListener("click", evento => {
            evento.preventDefault();
            logica.cerrarSesion();
            irA("login.html");
        });
    }
}

// --------------------------------------------------------
// logica, irA --> conectarMisLugares() --> Promesa
// --------------------------------------------------------
function conectarMisLugares(logica, irA) {
    $l("formulario-lugar").addEventListener("submit", evento => guardarLugar(evento, logica, irA));
    $l("cancelar-edicion").addEventListener("click", () => prepararFormulario(null));
    $l("usar-ubicacion").addEventListener("click", usarMiUbicacion);
    $l("cancelar-borrar").addEventListener("click", cerrarBorrado);
    $l("confirmar-borrar").addEventListener("click", () => confirmarBorrado(logica, irA));
    document.addEventListener("keydown", evento => {
        if (evento.key === "Escape" && estadoLugares.borrando !== null) cerrarBorrado();
    });
    prepararFormulario(null);
    return cargarLugares(logica, irA);
}

// --------------------------------------------------------
// iniciarMisLugares()
// --------------------------------------------------------
async function iniciarMisLugares() {
    const logica = crearLogicaLugares();
    const irA = url => window.location.assign(url);
    if (!logica.usuarioActual()) { irA("login.html"); return; }
    conectarCabeceraLugares(logica, irA);
    crearMapaLugar();
    await conectarMisLugares(logica, irA);
    // Campana de avisos de la cabecera (avisos_cuenta.js, T028)
    if (typeof conectarAvisos === "function" && typeof crearLogicaCuenta === "function") {
        conectarAvisos(crearLogicaCuenta(), irA);
    }
}

if (typeof module !== "undefined") {
    module.exports = {
        LIMITE_LUGARES, estadoLugares, nivelLugar, textoContador, validarLugar, textoPosicion,
        ponerPosicion, prepararFormulario, pintarLugares, cargarLugares, guardarLugar,
        cambiarAvisosLugar, pedirBorrado, cerrarBorrado, confirmarBorrado, conectarMisLugares
    };
} else {
    document.addEventListener("DOMContentLoaded", iniciarMisLugares);
}
