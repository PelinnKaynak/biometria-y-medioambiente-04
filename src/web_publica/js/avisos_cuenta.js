// ------------------------------------------------------------
// avisos_cuenta.js
// Campana de avisos de Mi cuenta (T028 · H015). Diseño «Mi cuenta ·
// avisos» y «Mi cuenta · móvil · avisos» de Figma.
//
// La campana enseña cuántos avisos hay sin leer. Al pulsarla se abre
// el panel con cada aviso: contaminante y nivel, valor, zona y hora.
// Al abrir un aviso queda leído y se va al mapa en ese punto.
// Los avisos vienen de la lógica de Mi cuenta (obtenerAvisos y
// marcarAvisosLeidos), la fake o la real.
// ------------------------------------------------------------

const NOMBRES_CONTAMINANTE = { O3: "Ozono", NO2: "NO₂", SO2: "SO₂", CO: "CO", PM10: "PM10", "PM2.5": "PM2,5" };
const MESES_AVISO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MINUTO_AVISO = 60000;
// En el panel salen los más recientes, como en la app; la campana cuenta todos
const AVISOS_EN_PANEL = 20;

// Lo que hay en pantalla: los avisos cargados y si el panel está abierto
const estadoAvisos = { avisos: [], sinLeerTotal: null, abierto: false, ahora: null };

// --------------------------------------------------------
// valor: R --> nivelAviso() --> ( clase: Text, palabra: Text )
//
// Los mismos límites del ozono que el resto de la web: hasta 100
// bueno, hasta 180 moderado, hasta 240 malo y, por encima, muy malo.
// --------------------------------------------------------
function nivelAviso(valor) {
    if (valor > 240) return { clase: "muy-malo", palabra: "muy alto" };
    if (valor > 180) return { clase: "malo", palabra: "alto" };
    if (valor > 100) return { clase: "moderado", palabra: "moderado" };
    return { clase: "bueno", palabra: "bajo" };
}

// --------------------------------------------------------
// aviso: Aviso --> partesZona() --> ( lugar: Text | null, sitio: Text )
//
// Un aviso de lugar trae «Casa (Benimaclet, Valencia)»; uno personal,
// las coordenadas de donde se midió.
// --------------------------------------------------------
function partesZona(aviso) {
    const zona = String(aviso.zona || "");
    if (aviso.tipo === "lugar") {
        const abre = zona.indexOf(" (");
        if (abre > 0 && zona.endsWith(")")) return { lugar: zona.slice(0, abre), sitio: zona.slice(abre + 2, -1) };
        return { lugar: zona, sitio: "" };
    }
    const lat = Number(aviso.latitud), lon = Number(aviso.longitud);
    const sitio = Number.isFinite(lat) && Number.isFinite(lon)
        ? "donde estabas (" + lat.toFixed(3) + ", " + lon.toFixed(3) + ")"
        : "donde estabas";
    return { lugar: null, sitio };
}

// --------------------------------------------------------
// aviso: Aviso --> tituloAviso() --> Text        «Ozono alto en Casa»
// --------------------------------------------------------
function tituloAviso(aviso) {
    const nombre = NOMBRES_CONTAMINANTE[aviso.contaminante] || aviso.contaminante || "Ozono";
    const { lugar } = partesZona(aviso);
    return nombre + " " + nivelAviso(Number(aviso.valor)).palabra + " en " + (lugar || "tu zona");
}

// --------------------------------------------------------
// aviso: Aviso --> detalleAviso() --> Text       «196 µg/m³ · Benimaclet»
// --------------------------------------------------------
function detalleAviso(aviso) {
    const valor = Math.round(Number(aviso.valor)) + " " + (aviso.unidad || "µg/m³");
    const { sitio } = partesZona(aviso);
    return sitio ? valor + " · " + sitio : valor;
}

// --------------------------------------------------------
// fechaISO: Text, ahora: Fecha --> horaAviso() --> Text
// «Hoy · 12:10», «Ayer · 17:30» o «3 dic · 16:05»
// --------------------------------------------------------
function horaAviso(fechaISO, ahora = new Date()) {
    const fecha = new Date(fechaISO);
    if (isNaN(fecha.getTime())) return "";
    const dos = n => String(n).padStart(2, "0");
    const hora = dos(fecha.getHours()) + ":" + dos(fecha.getMinutes());
    const dia = f => new Date(f.getFullYear(), f.getMonth(), f.getDate()).getTime();
    const dias = Math.round((dia(ahora) - dia(fecha)) / (24 * 60 * MINUTO_AVISO));
    if (dias === 0) return "Hoy · " + hora;
    if (dias === 1) return "Ayer · " + hora;
    return fecha.getDate() + " " + MESES_AVISO[fecha.getMonth()] + " · " + hora;
}

// --------------------------------------------------------
// aviso: Aviso --> enlaceMapa() --> Text
//
// La página del mapa centra el mapa en lat y lon y marca el punto
// con el texto del aviso (inicio.js, puntoDelEnlace).
// --------------------------------------------------------
function enlaceMapa(aviso) {
    const parametros = new URLSearchParams({
        lat: String(aviso.latitud), lon: String(aviso.longitud), aviso: tituloAviso(aviso) + " · " + detalleAviso(aviso)
    });
    return "mapa.html?" + parametros.toString();
}

// --------------------------------------------------------
// avisos: [ Aviso ] --> ordenarAvisos() --> [ Aviso ]
// El más nuevo primero (el servidor los da del más antiguo al más nuevo).
// --------------------------------------------------------
function ordenarAvisos(avisos) {
    return [...avisos].sort((a, b) => new Date(b.fechaCreacion) - new Date(a.fechaCreacion) || b.idAviso - a.idAviso);
}

// --------------------------------------------------------
// avisos: [ Aviso ] --> contarSinLeer() --> N
// --------------------------------------------------------
function contarSinLeer(avisos) {
    return avisos.filter(a => !a.leido).length;
}

// ============================================================
// Pintar
// ============================================================

const $a = id => document.getElementById(id);

// --------------------------------------------------------
// aviso: Aviso, ahora: Fecha, logica, irA --> crearAviso() --> HTMLLIElement
// Todo con textContent: nada del servidor se mete como HTML.
// --------------------------------------------------------
function crearAviso(aviso, ahora, logica, irA) {
    const li = document.createElement("li");
    li.className = "fila-aviso " + (aviso.leido ? "aviso-leido" : "aviso-sin-leer");
    li.dataset.id = String(aviso.idAviso);

    const nivel = document.createElement("span");
    nivel.className = "nivel-aviso " + nivelAviso(Number(aviso.valor)).clase;
    nivel.setAttribute("aria-hidden", "true");

    const texto = document.createElement("div");
    texto.className = "cuerpo-aviso";
    const titulo = document.createElement("p");
    titulo.className = "asunto-aviso";
    titulo.textContent = tituloAviso(aviso);
    const detalle = document.createElement("p");
    detalle.className = "detalle-aviso";
    detalle.textContent = detalleAviso(aviso);
    const pie = document.createElement("p");
    pie.className = "pie-aviso";
    const hora = document.createElement("time");
    hora.dateTime = aviso.fechaCreacion;
    hora.textContent = horaAviso(aviso.fechaCreacion, ahora);
    const mapa = document.createElement("a");
    mapa.className = "ver-en-mapa";
    mapa.href = enlaceMapa(aviso);
    mapa.textContent = "Ver en el mapa ›";
    mapa.addEventListener("click", evento => {
        evento.preventDefault();
        abrirAviso(logica, aviso.idAviso, irA);
    });
    pie.append(hora, mapa);
    texto.append(titulo, detalle, pie);

    li.append(nivel, texto);
    if (!aviso.leido) {
        const marca = document.createElement("span");
        marca.className = "marca-sin-leer";
        marca.title = "Sin leer";
        li.appendChild(marca);
    }
    return li;
}

// --------------------------------------------------------
// logica, irA --> pintarAvisos()
// La campana con su número y la lista del panel.
// --------------------------------------------------------
function pintarAvisos(logica, irA) {
    const avisos = ordenarAvisos(estadoAvisos.avisos);
    const sinLeer = Number.isSafeInteger(estadoAvisos.sinLeerTotal)
        ? estadoAvisos.sinLeerTotal : contarSinLeer(avisos);

    const insignia = $a("insignia-avisos");
    insignia.textContent = sinLeer > 9 ? "9+" : String(sinLeer);
    insignia.classList.toggle("oculto", sinLeer === 0);
    $a("boton-avisos").setAttribute("aria-label",
        sinLeer === 0 ? "Avisos" : "Avisos, " + sinLeer + " sin leer");

    $a("resumen-avisos").textContent = avisos.length === 0 ? "" : sinLeer === 0 ? "Todos leídos" : sinLeer + " sin leer";
    $a("marcar-leidos").hidden = sinLeer === 0;
    $a("lista-avisos").replaceChildren(...avisos.slice(0, AVISOS_EN_PANEL)
        .map(a => crearAviso(a, estadoAvisos.ahora || new Date(), logica, irA)));
    $a("sin-avisos").classList.toggle("oculto", avisos.length > 0);
}

// --------------------------------------------------------
// logica, irA, ahora? --> cargarAvisos()
// --------------------------------------------------------
async function cargarAvisos(logica, irA, ahora = null) {
    if (typeof logica.obtenerAvisos !== "function") return;
    estadoAvisos.ahora = ahora;
    const resultado = await logica.obtenerAvisos();
    const error = $a("error-avisos");
    error.classList.toggle("oculto", resultado.correcto);
    error.textContent = resultado.correcto ? "" : resultado.error;
    estadoAvisos.avisos = resultado.correcto ? resultado.avisos : [];
    estadoAvisos.sinLeerTotal = resultado.correcto && Number.isSafeInteger(resultado.sinLeer)
        ? resultado.sinLeer : null;
    pintarAvisos(logica, irA);
    if (resultado.sinSesion) {
        if (typeof logica.cerrarSesion === "function") logica.cerrarSesion();
        irA("login.html");
    }
}

// --------------------------------------------------------
// logica, ids: [ N ], irA --> marcarLeidos() --> B
//
// Se marcan enseguida en pantalla; si falla la persistencia, se revierte
// el estado local para no dar por sincronizada una lectura que no se guardó.
// --------------------------------------------------------
async function marcarLeidos(logica, ids, irA) {
    const cambiados = estadoAvisos.avisos.filter(a => ids.includes(a.idAviso) && !a.leido);
    if (cambiados.length === 0) return true;
    for (const aviso of cambiados) aviso.leido = true;
    if (Number.isSafeInteger(estadoAvisos.sinLeerTotal)) {
        estadoAvisos.sinLeerTotal = Math.max(0, estadoAvisos.sinLeerTotal - cambiados.length);
    }
    pintarAvisos(logica, irA);

    const resultado = await logica.marcarAvisosLeidos(cambiados.map(a => a.idAviso));
    if (resultado.correcto) return true;
    for (const aviso of cambiados) aviso.leido = false;
    if (Number.isSafeInteger(estadoAvisos.sinLeerTotal)) {
        estadoAvisos.sinLeerTotal += cambiados.length;
    }
    pintarAvisos(logica, irA);
    const error = $a("error-avisos");
    error.textContent = resultado.error;
    error.classList.remove("oculto");
    if (resultado.sinSesion) {
        if (typeof logica.cerrarSesion === "function") logica.cerrarSesion();
        irA("login.html");
    }
    return false;
}

// --------------------------------------------------------
// logica, id: N, irA --> abrirAviso()
// Lo marca como leído y lleva al mapa en ese punto.
// --------------------------------------------------------
async function abrirAviso(logica, id, irA) {
    const aviso = estadoAvisos.avisos.find(a => a.idAviso === id);
    if (!aviso) return;
    if (!await marcarLeidos(logica, [id], irA)) return;
    irA(enlaceMapa(aviso));
}

// --------------------------------------------------------
// abierto: B --> mostrarPanel()
// --------------------------------------------------------
function mostrarPanel(abierto) {
    estadoAvisos.abierto = abierto;
    $a("panel-avisos").classList.toggle("oculto", !abierto);
    $a("velo-avisos").classList.toggle("oculto", !abierto);
    $a("boton-avisos").setAttribute("aria-expanded", String(abierto));
    if (abierto) $a("panel-avisos").focus();
}

// --------------------------------------------------------
// logica, irA, ahora? --> conectarAvisos()
// --------------------------------------------------------
function conectarAvisos(logica, irA, ahora = null) {
    if (!$a("boton-avisos")) return Promise.resolve();
    $a("boton-avisos").addEventListener("click", evento => {
        evento.stopPropagation();
        mostrarPanel(!estadoAvisos.abierto);
    });
    $a("cerrar-avisos").addEventListener("click", () => {
        mostrarPanel(false);
        $a("boton-avisos").focus();
    });
    $a("marcar-leidos").addEventListener("click", () =>
        marcarLeidos(logica, estadoAvisos.avisos.map(a => a.idAviso), irA));
    $a("velo-avisos").addEventListener("click", () => mostrarPanel(false));
    $a("panel-avisos").addEventListener("click", evento => evento.stopPropagation());
    document.addEventListener("click", () => { if (estadoAvisos.abierto) mostrarPanel(false); });
    document.addEventListener("keydown", evento => {
        if (evento.key === "Escape" && estadoAvisos.abierto) {
            mostrarPanel(false);
            $a("boton-avisos").focus();
        }
    });
    return cargarAvisos(logica, irA, ahora);
}

if (typeof module !== "undefined") {
    module.exports = {
        estadoAvisos, AVISOS_EN_PANEL, nivelAviso, partesZona, tituloAviso, detalleAviso, horaAviso, enlaceMapa,
        ordenarAvisos, contarSinLeer, crearAviso, pintarAvisos, cargarAvisos, marcarLeidos,
        abrirAviso, mostrarPanel, conectarAvisos
    };
}
