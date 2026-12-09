// ------------------------------------------------------------
// inicio.js
// Controlador de la página principal pública (index.html, T012):
// mapa de la calidad del aire, «Tu zona ahora», capas, buscador
// y menú.
// ------------------------------------------------------------

// Consultas del rol (roles.js): globales en el navegador, require en Node
const rolesInicio = typeof module !== "undefined" ? require("./roles") : window;

// Límites de cada nivel (bueno, moderado, malo). Por encima del
// último es «muy malo». Ozono: valor guía de la OMS, umbral de
// información y umbral de alerta. El resto, bandas del índice
// europeo de calidad del aire.
const LIMITES_NIVEL = {
    O3: [100, 180, 240],
    NO2: [40, 90, 230],
    PM10: [20, 50, 100],
    CO: [4, 7, 10]
};

const NIVELES = [
    { texto: "Bueno", clase: "bueno" },
    { texto: "Moderado", clase: "moderado" },
    { texto: "Malo", clase: "malo" },
    { texto: "Muy malo", clase: "muy-malo" }
];

// Temperatura (T032): su propia escala, la misma que la app (EscalaMapa)
const TEMPERATURA = "TEMP";
const LIMITES_TEMPERATURA = [15, 25, 32];
const NIVELES_TEMPERATURA = [
    { texto: "Frío", clase: "frio" },
    { texto: "Templado", clase: "templado" },
    { texto: "Calor", clase: "calor" },
    { texto: "Mucho calor", clase: "mucho-calor" }
];

const COLOR_NIVEL = {
    bueno: "#4E9C83", moderado: "#E3B341", malo: "#D9636B", "muy-malo": "#8E3B5B",
    frio: "#4A7FC9", templado: "#5BAA8C", calor: "#E5A13B", "mucho-calor": "#D2504B"
};

const NOMBRE_CONTAMINANTE = { O3: "Ozono", NO2: "NO₂", PM10: "PM10", CO: "CO", TEMP: "Temperatura" };

// El mapa se vuelve a pedir cada 5 minutos sin recargar la página (T032)
const CADA_5_MINUTOS_MS = 5 * 60 * 1000;
// «Tu zona» usa el municipio de la medición más cercana si está a menos de esto
const DISTANCIA_MUNICIPIO_KM = 15;

// «Tu zona» empieza en Gandia. El buscador la cambia.
const ZONA_POR_DEFECTO = { municipio: "Gandia", lat: 38.967, lon: -0.181 };

// El mapa se abre acercado a Gandia. Se puede alejar hasta ver
// toda España (y un poco más) con el botón − o pellizcando.
const ZOOM_INICIAL = 12;
const ZOOM_MINIMO = 5;
const RADIO_MANCHA_PX = 55;

// Capa interpolada (T036). Igual que la app (MapaActivity, T014):
// solo desde el zoom 13 y con zonas de 0,5° por lado como mucho.
const METROS_POR_GRADO = 111320;
const LADO_MAXIMO_GRADOS = 0.5;
const ZOOM_MINIMO_CAPA = 13;
const OPACIDAD_CELDA = 0.55;
const MAPA_INTERPOLADO_VACIO = { contaminante: "", unidad: "", radioM: 50, tamanoCeldaM: 10, celdas: [] };

const MESES_INICIO = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

// ============================================================
// Funciones sin DOM
// ============================================================

// --------------------------------------------------------
// contaminante: Text, valor: R --> nivelContaminante() --> Nivel
//
// Nivel = ( texto: Text, clase: Text )
// --------------------------------------------------------
function nivelContaminante(contaminante, valor) {
    const temperatura = contaminante === TEMPERATURA;
    const limites = temperatura ? LIMITES_TEMPERATURA : (LIMITES_NIVEL[contaminante] || LIMITES_NIVEL.O3);
    const niveles = temperatura ? NIVELES_TEMPERATURA : NIVELES;
    const indice = limites.findIndex(limite => valor <= limite);
    return niveles[indice === -1 ? niveles.length - 1 : indice];
}

// --------------------------------------------------------
// contaminante: Text --> nivelesDeEscala() --> [ Nivel ]       (T032)
// Los cuatro niveles que enseña la leyenda.
// --------------------------------------------------------
function nivelesDeEscala(contaminante) {
    return contaminante === TEMPERATURA ? NIVELES_TEMPERATURA : NIVELES;
}

// --------------------------------------------------------
// contaminante: Text --> textoSinDatos() --> Text       (T032)
// Igual que la app: la temperatura tiene su propio mensaje.
// --------------------------------------------------------
function textoSinDatos(contaminante) {
    return contaminante === TEMPERATURA
        ? "Todavía no hay mediciones de temperatura de los sensores."
        : "Todavía no hay mediciones de " + NOMBRE_CONTAMINANTE[contaminante] + " en el mapa.";
}

// --------------------------------------------------------
// posicion: Punto, mediciones: [ MedicionMapa ] --> zonaDeUbicacion() --> Zona       (T032)
//
// Zona = ( municipio: Text, lat: R, lon: R )
// La zona del usuario con el nombre del municipio de la medición
// más cercana. Si no hay ninguna a menos de 15 km, «tu ubicación».
// --------------------------------------------------------
function zonaDeUbicacion(posicion, mediciones) {
    const cercana = medicionMasCercana(mediciones, posicion);
    const municipio = cercana && distanciaKm(posicion, cercana) <= DISTANCIA_MUNICIPIO_KM && cercana.municipio
        ? cercana.municipio : "tu ubicación";
    return { municipio, lat: posicion.lat, lon: posicion.lon };
}

// --------------------------------------------------------
// geolocalizacion: Geolocation | undefined, espera_ms: N --> pedirUbicacion() --> Punto | null       (T032)
//
// Si el navegador no la tiene, el usuario no da permiso o tarda
// demasiado, null: el mapa se queda en Gandia.
// --------------------------------------------------------
function pedirUbicacion(geolocalizacion, espera_ms = 8000) {
    if (!geolocalizacion || typeof geolocalizacion.getCurrentPosition !== "function") return Promise.resolve(null);
    return new Promise(resolver => {
        geolocalizacion.getCurrentPosition(
            posicion => resolver({ lat: posicion.coords.latitude, lon: posicion.coords.longitude }),
            () => resolver(null),
            { enableHighAccuracy: false, timeout: espera_ms, maximumAge: 10 * 60 * 1000 }
        );
    });
}

// --------------------------------------------------------
// a: Punto, b: Punto --> distanciaKm() --> R
//
// Punto = ( lat: R, lon: R ). Distancia en línea recta
// (fórmula del haversine).
// --------------------------------------------------------
function distanciaKm(a, b) {
    const rad = g => g * Math.PI / 180;
    const dLat = rad(b.lat - a.lat);
    const dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(h));
}

// --------------------------------------------------------
// mediciones: [ MedicionMapa ], punto: Punto --> medicionMasCercana()
//                                           --> MedicionMapa | null
// --------------------------------------------------------
function medicionMasCercana(mediciones, punto) {
    let mejor = null;
    let mejorDistancia = Infinity;
    for (const m of mediciones) {
        const d = distanciaKm(punto, m);
        if (d < mejorDistancia) {
            mejor = m;
            mejorDistancia = d;
        }
    }
    return mejor;
}

// --------------------------------------------------------
// texto: Text --> normalizar() --> Text
//
// Sin mayúsculas ni tildes, para buscar «castello» y encontrar
// «Castelló de la Plana».
// --------------------------------------------------------
function normalizar(texto) {
    return String(texto).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
}

// --------------------------------------------------------
// texto: Text, mediciones: [ MedicionMapa ] --> buscarMunicipio()
//                                           --> MedicionMapa | null
//
// Primero busca el nombre exacto y después el que empieza
// o contiene lo escrito.
// --------------------------------------------------------
function buscarMunicipio(texto, mediciones) {
    const buscado = normalizar(texto);
    if (!buscado) return null;
    const nombre = m => normalizar(m.municipio);
    return mediciones.find(m => nombre(m) === buscado)
        || mediciones.find(m => nombre(m).startsWith(buscado))
        || mediciones.find(m => nombre(m).includes(buscado))
        || null;
}

// --------------------------------------------------------
// mediciones: [ MedicionMapa ] --> listaMunicipios() --> [ Text ]
//
// Municipios sin repetir y por orden alfabético.
// --------------------------------------------------------
function listaMunicipios(mediciones) {
    return [...new Set(mediciones.map(m => m.municipio))].sort((a, b) => a.localeCompare(b, "es"));
}

// --------------------------------------------------------
// fechaISO: Text, ahora: Fecha --> textoActualizado() --> Text
//
// "Actualizado hoy a las 18:42", "ayer a las 9:05" o "el 3 nov a las 9:05".
// --------------------------------------------------------
function textoActualizado(fechaISO, ahora = new Date()) {
    const f = new Date(fechaISO);
    const hora = f.getHours() + ":" + String(f.getMinutes()).padStart(2, "0");
    const mismoDia = (a, b) => a.toDateString() === b.toDateString();
    const ayer = new Date(ahora.getTime() - 86400000);

    if (mismoDia(f, ahora)) return "Actualizado hoy a las " + hora;
    if (mismoDia(f, ayer)) return "Actualizado ayer a las " + hora;
    return "Actualizado el " + f.getDate() + " " + MESES_INICIO[f.getMonth()] + " a las " + hora;
}

// --------------------------------------------------------
// usuario: Usuario | null --> accesoCabecera() --> Acceso
//
// Acceso = ( texto: Text, url: Text )
// Sin sesión, «Acceder». Con sesión, el acceso a su página.
// --------------------------------------------------------
function accesoCabecera(usuario) {
    const tipo = rolesInicio.tipoDeUsuario(usuario);
    if (tipo === "SIN_SESION") return { texto: "Acceder", url: "login.html" };
    if (tipo === "ADMINISTRADOR" || tipo === "TECNICO") {
        return { texto: "Panel", url: "../web_admin/panel_nodos.html" };
    }
    return { texto: "Mi cuenta", url: "mi_cuenta.html" };
}

// --------------------------------------------------------
// mediciones: [ MedicionMapa ], tipos: [ Text ] --> filtrarPorTipo()
//                                           --> [ MedicionMapa ]
// --------------------------------------------------------
function filtrarPorTipo(mediciones, tipos) {
    return mediciones.filter(m => tipos.includes(m.tipo));
}

// --------------------------------------------------------
// sur: R, norte: R, oeste: R, este: R --> zonaParaPedir() --> Zona | null     (T036)
//
// Zona = ( latMin: R, latMax: R, lngMin: R, lngMax: R )
// La parte visible del mapa como la quiere el servidor. null si un
// lado pasa de 0,5°: tan lejos las celdas de 10 m no se verían y el
// servidor respondería 400.
// --------------------------------------------------------
function zonaParaPedir(sur, norte, oeste, este) {
    const latMin = Math.max(-90, Math.min(sur, norte));
    const latMax = Math.min(90, Math.max(sur, norte));
    const lngMin = Math.max(-180, Math.min(oeste, este));
    const lngMax = Math.min(180, Math.max(oeste, este));
    if (!(latMax > latMin) || !(lngMax > lngMin) ||
        latMax - latMin > LADO_MAXIMO_GRADOS || lngMax - lngMin > LADO_MAXIMO_GRADOS) {
        return null;
    }
    return { latMin, latMax, lngMin, lngMax };
}

// --------------------------------------------------------
// json: Objeto --> mapaInterpoladoDesdeJSON() --> MapaInterpolado     (T036)
//
// Se salta las celdas sin números válidos. Si faltan el radio o el
// tamaño de celda, 50 m y 10 m como en el servidor.
// --------------------------------------------------------
function mapaInterpoladoDesdeJSON(json) {
    if (!json || typeof json !== "object") return { ...MAPA_INTERPOLADO_VACIO, celdas: [] };
    const positivo = (valor, defecto) => (Number.isFinite(valor) && valor > 0 ? valor : defecto);
    const celdas = (Array.isArray(json.celdas) ? json.celdas : []).filter(c =>
        c && Number.isFinite(c.lat) && Number.isFinite(c.lon) && Number.isFinite(c.valor) &&
        Math.abs(c.lat) <= 90 && Math.abs(c.lon) <= 180);
    return {
        contaminante: typeof json.contaminante === "string" ? json.contaminante : "",
        unidad: typeof json.unidad === "string" ? json.unidad : "",
        radioM: positivo(json.radioM, 50),
        tamanoCeldaM: positivo(json.tamanoCeldaM, 10),
        celdas
    };
}

// --------------------------------------------------------
// celda: Celda, tamanoM: R --> limitesCelda() --> [ [ sur, oeste ], [ norte, este ] ]     (T036)
//
// La celda es un cuadrado de tamanoM metros centrado en (lat, lon).
// --------------------------------------------------------
function limitesCelda(celda, tamanoM) {
    const medioAlto = tamanoM / METROS_POR_GRADO / 2;
    const medioAncho = tamanoM / (METROS_POR_GRADO * Math.cos(celda.lat * Math.PI / 180)) / 2;
    return [[celda.lat - medioAlto, celda.lon - medioAncho], [celda.lat + medioAlto, celda.lon + medioAncho]];
}

// --------------------------------------------------------
// datos: MapaInterpolado, lat: R, lon: R --> celdaEn() --> Celda | null     (T036)
//
// La celda que contiene el punto pulsado, o null si ahí no hay
// estimación (a más de 50 m de cualquier medición).
// --------------------------------------------------------
function celdaEn(datos, lat, lon) {
    for (const celda of datos.celdas) {
        const [[sur, oeste], [norte, este]] = limitesCelda(celda, datos.tamanoCeldaM);
        if (lat >= sur && lat <= norte && lon >= oeste && lon <= este) return celda;
    }
    return null;
}

// --------------------------------------------------------
// datos: MapaInterpolado, celda: Celda --> textoFichaEstimada() --> ( valor, detalle, origen: Text )     (T036)
//
// Los mismos textos que la ficha de la app: «≈ 95 µg/m³ · Bueno».
// --------------------------------------------------------
function textoFichaEstimada(datos, celda) {
    const nivel = nivelContaminante(datos.contaminante, celda.valor);
    const valor = formatearValor(celda.valor, datos.contaminante) + (datos.unidad ? " " + datos.unidad : "");
    return {
        valor: "≈ " + valor + " · " + nivel.texto,
        detalle: "Valor estimado (capa interpolada)",
        origen: "Calculado con las mediciones a menos de " + Math.round(datos.radioM) + " m"
    };
}

function formatearValor(valor, contaminante) {
    if (contaminante === TEMPERATURA) return (Math.round(valor * 10) / 10).toString().replace(".", ",");
    return contaminante === "CO" ? String(valor).replace(".", ",") : String(Math.round(valor));
}

// ============================================================
// Página
// ============================================================

const $i = id => document.getElementById(id);

// --------------------------------------------------------
// estado: EstadoInicio --> pintarZona()
//
// EstadoInicio = ( contaminante: Text, mediciones: [ MedicionMapa ],
//                  tipos: [ Text ], zona: ( municipio: Text, lat: R, lon: R ),
//                  ahora: Fecha )
// --------------------------------------------------------
function pintarZona(estado) {
    const visibles = filtrarPorTipo(estado.mediciones, estado.tipos);
    const medicion = medicionMasCercana(visibles, estado.zona);

    $i("titulo-zona").textContent = "Tu zona ahora · " + estado.zona.municipio;
    const nivel = $i("nivel-zona");

    if (!medicion) {
        nivel.textContent = "Sin datos";
        nivel.className = "nivel-zona";
        $i("valor-zona").textContent = textoSinDatos(estado.contaminante);
        $i("hora-zona").textContent = "";
        return;
    }

    const n = nivelContaminante(estado.contaminante, medicion.valor);
    nivel.textContent = n.texto;
    nivel.className = "nivel-zona nivel-" + n.clase;
    const lejos = distanciaKm(estado.zona, medicion) > DISTANCIA_MUNICIPIO_KM ? " (medido en " + medicion.municipio + ")" : "";
    $i("valor-zona").textContent = NOMBRE_CONTAMINANTE[estado.contaminante] + ": " +
        formatearValor(medicion.valor, estado.contaminante) + " " + medicion.unidad + lejos;
    $i("hora-zona").textContent = textoActualizado(medicion.fecha, estado.ahora);
}


// --------------------------------------------------------
// estado: EstadoInicio --> pintarAvisoMapa()
// --------------------------------------------------------
function pintarAvisoMapa(estado, error = "") {
    const aviso = $i("aviso-mapa");
    if (error) {
        aviso.textContent = error;
    } else if (estado.mediciones.length === 0) {
        aviso.textContent = estado.contaminante === TEMPERATURA
            ? textoSinDatos(TEMPERATURA) : "Todavía no hay mediciones para mostrar en el mapa.";
    } else {
        aviso.textContent = "";
    }
    aviso.classList.toggle("oculto", aviso.textContent === "");
}

// --------------------------------------------------------
// contaminante: Text --> pintarLeyenda()       (T032)
// Con la temperatura, la leyenda pasa a Frío … Mucho calor.
// --------------------------------------------------------
function pintarLeyenda(contaminante) {
    const leyenda = document.querySelector(".leyenda-mapa");
    leyenda.setAttribute("aria-label", contaminante === TEMPERATURA ? "Leyenda de la temperatura" : "Leyenda");
    leyenda.replaceChildren(...nivelesDeEscala(contaminante).map(nivel => {
        const elemento = document.createElement("li");
        const punto = document.createElement("span");
        punto.className = "punto punto-" + nivel.clase;
        elemento.append(punto, nivel.texto);
        return elemento;
    }));
}

// --------------------------------------------------------
// mapa: MapaLeaflet | null, capas: Capas, estado: EstadoInicio --> pintarMapa()
//
// Capas = ( zonas: CapaLeaflet, puntos: CapaLeaflet )
// Cada medición es un círculo difuminado de tamaño fijo en pantalla
// (la mancha de color) y un punto pequeño que al pulsarlo enseña el valor.
// --------------------------------------------------------
function pintarMapa(mapa, capas, estado) {
    if (!mapa) return;
    capas.zonas.clearLayers();
    capas.puntos.clearLayers();

    for (const m of filtrarPorTipo(estado.mediciones, estado.tipos)) {
        const n = nivelContaminante(estado.contaminante, m.valor);
        const color = COLOR_NIVEL[n.clase];

        // Radio en píxeles: la mancha mide lo mismo en pantalla con cualquier zoom
        L.circleMarker([m.lat, m.lon], {
            radius: RADIO_MANCHA_PX, stroke: false, fillColor: color, fillOpacity: 0.6, pane: "zonas", interactive: false
        }).addTo(capas.zonas);

        const tipo = m.tipo === "oficial" ? "Estación oficial" : "Sensor ciudadano";
        L.circleMarker([m.lat, m.lon], {
            radius: m.tipo === "oficial" ? 6 : 5,
            color: "#FFFFFF", weight: 2, fillColor: "#3A2853", fillOpacity: 1,
            bubblingMouseEvents: false          // que el clic no llegue también a la capa interpolada
        }).bindPopup(
            `<strong>${m.municipio}</strong><br>${n.texto} · ${formatearValor(m.valor, estado.contaminante)} ${m.unidad}` +
            `<br><span class="popup-detalle">${tipo} · ${textoActualizado(m.fecha, estado.ahora).replace("Actualizado ", "")}</span>`
        ).addTo(capas.puntos);
    }
}

// --------------------------------------------------------
// logica: LogicaMapa, estado: EstadoInicio, contaminante: Text,
// pintar: () --> cambiarContaminante()
// --------------------------------------------------------
async function cambiarContaminante(logica, estado, contaminante, pintar) {
    for (const boton of document.querySelectorAll("[data-contaminante]")) {
        const activo = boton.dataset.contaminante === contaminante;
        boton.classList.toggle("activo", activo);
        boton.setAttribute("aria-pressed", String(activo));
    }
    const resultado = await logica.obtenerMediciones(contaminante);
    estado.contaminante = contaminante;
    estado.mediciones = resultado.correcto ? resultado.mediciones : [];
    rellenarMunicipios(estado.mediciones);
    pintarLeyenda(contaminante);
    pintarAvisoMapa(estado, resultado.correcto ? "" : resultado.error);
    pintarZona(estado);
    pintar();
}

// --------------------------------------------------------
// logica: LogicaMapa, estado: EstadoInicio, pintar: () --> actualizarMapa()       (T032)
//
// Vuelve a pedir lo que se está viendo (cada 5 minutos). Si
// mientras tanto se ha cambiado de contaminante, no toca nada.
// --------------------------------------------------------
async function actualizarMapa(logica, estado, pintar) {
    const contaminante = estado.contaminante;
    const resultado = await logica.obtenerMediciones(contaminante);
    if (contaminante !== estado.contaminante) return false;
    estado.ahora = new Date();
    if (resultado.correcto) {
        estado.mediciones = resultado.mediciones;
        rellenarMunicipios(estado.mediciones);
    }
    // Sin conexión se quedan los puntos que había y sale el aviso
    pintarAvisoMapa(estado, resultado.correcto ? "" : resultado.error);
    pintarZona(estado);
    pintar();
    return true;
}

function rellenarMunicipios(mediciones) {
    $i("lista-municipios").replaceChildren(...listaMunicipios(mediciones).map(nombre => {
        const opcion = document.createElement("option");
        opcion.value = nombre;
        return opcion;
    }));
}

// --------------------------------------------------------
// estado: EstadoInicio, texto: Text, irAPunto: (Punto) --> buscar() --> B
//
// Si encuentra el municipio, lo pone como «Tu zona» y mueve
// el mapa. Si no, avisa.
// --------------------------------------------------------
function buscar(estado, texto, irAPunto) {
    const aviso = $i("aviso-buscar");
    const encontrada = buscarMunicipio(texto, estado.mediciones);
    if (!encontrada) {
        aviso.textContent = texto.trim() ? "No hay mediciones en «" + texto.trim() + "»" : "";
        aviso.classList.toggle("oculto", !texto.trim());
        return false;
    }
    aviso.classList.add("oculto");
    estado.zona = { municipio: encontrada.municipio, lat: encontrada.lat, lon: encontrada.lon };
    pintarZona(estado);
    irAPunto(estado.zona);
    return true;
}

// --------------------------------------------------------
// usuario: Usuario | null --> pintarCabecera()
// --------------------------------------------------------
function pintarCabecera(usuario) {
    const acceso = accesoCabecera(usuario);
    const boton = $i("boton-acceder");
    boton.textContent = acceso.texto;
    boton.href = acceso.url;
}

function conectarMenus() {
    const alternar = (botonId, panelId, etiqueta) => {
        const boton = $i(botonId);
        boton.addEventListener("click", () => {
            const abierto = $i(panelId).classList.toggle("abierto");
            boton.setAttribute("aria-expanded", String(abierto));
            if (etiqueta) boton.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
        });
    };
    alternar("boton-menu-inicio", "menu-inicio", true);
    alternar("boton-capas-movil", "capas", false);
    for (const enlace of document.querySelectorAll("#menu-inicio a")) {
        enlace.addEventListener("click", () => $i("menu-inicio").classList.remove("abierto"));
    }
}

// --------------------------------------------------------
// --> crearMapa() --> ( mapa: MapaLeaflet, capas: Capas ) | null
// --------------------------------------------------------
// --------------------------------------------------------
// busqueda: Text --> puntoDelEnlace() --> ( lat: R, lon: R, texto: Text ) | null     (T028)
//
// Los avisos de Mi cuenta abren el mapa con ?lat=..&lon=..&aviso=..
// para enseñar dónde fue. Si las coordenadas no son válidas, no hay
// punto y el mapa se abre como siempre.
// --------------------------------------------------------
function puntoDelEnlace(busqueda) {
    const parametros = new URLSearchParams(busqueda || "");
    if (!parametros.has("lat") || !parametros.has("lon")) return null;
    const lat = Number(parametros.get("lat"));
    const lon = Number(parametros.get("lon"));
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
    const texto = (parametros.get("aviso") || "").trim().slice(0, 200);
    return { lat, lon, texto };
}

// --------------------------------------------------------
// mapa: L.Map, punto: ( lat, lon, texto ) --> marcarPuntoAviso()      (T028)
// Centra el mapa en el punto y lo marca. El texto va como texto, no como HTML.
// --------------------------------------------------------
function marcarPuntoAviso(mapa, punto) {
    mapa.setView([punto.lat, punto.lon], 15);
    const marca = L.circleMarker([punto.lat, punto.lon], {
        radius: 12, color: "#432E60", weight: 3, fillColor: "#D9636B", fillOpacity: 0.85
    }).addTo(mapa);
    if (punto.texto) {
        const contenido = document.createElement("span");
        contenido.textContent = punto.texto;
        marca.bindPopup(contenido).openPopup();
    }
}

// ============================================================
// Capa interpolada (T036)
// ============================================================
//
// CapaInterpolada = ( visible: B, peticion: N, datos: MapaInterpolado )
// Vista = ( zoom: R, sur: R, norte: R, oeste: R, este: R )
//
// El contador de peticiones sirve para tirar las respuestas que
// llegan tarde (se ha movido el mapa o cambiado el contaminante).

function crearCapaInterpolada() {
    return { visible: true, peticion: 0, datos: { ...MAPA_INTERPOLADO_VACIO, celdas: [] } };
}

// --------------------------------------------------------
// logica: LogicaMapa, capa: CapaInterpolada, estado: EstadoInicio,
// vista: Vista, pintar: () --> cargarInterpolado() --> B
//
// Pide las celdas de la parte visible. Con la capa oculta no hace
// nada. Lejos (zoom < 13 o lado > 0,5°) la vacía. Si falla la
// conexión se queda con las celdas que tenía. Devuelve si ha
// cambiado la capa.
// --------------------------------------------------------
async function cargarInterpolado(logica, capa, estado, vista, pintar) {
    if (!capa.visible) return false;
    const peticion = ++capa.peticion;
    // El servidor todavía no interpola la temperatura (igual que en la app)
    const zona = vista.zoom < ZOOM_MINIMO_CAPA || estado.contaminante === TEMPERATURA
        ? null : zonaParaPedir(vista.sur, vista.norte, vista.oeste, vista.este);
    // Con la temperatura no hay capa, así que tampoco se pide acercarse
    pintarPistaCapa(capa, estado.contaminante === TEMPERATURA ? Infinity : vista.zoom);
    if (!zona) {
        capa.datos = { ...MAPA_INTERPOLADO_VACIO, celdas: [] };
        pintar();
        return true;
    }
    const contaminante = estado.contaminante;
    const resultado = await logica.obtenerInterpolado(contaminante, zona);
    if (peticion !== capa.peticion || !capa.visible || contaminante !== estado.contaminante) return false;
    if (!resultado.correcto) return false;
    capa.datos = mapaInterpoladoDesdeJSON(resultado.datos);
    pintar();
    return true;
}

// --------------------------------------------------------
// capa: CapaInterpolada, recargar: (), pintar: () --> cambiarCapaInterpolada()
//
// El botón de la capa la enseña o la esconde. Escondida, el mapa
// solo tiene los puntos y las manchas.
// --------------------------------------------------------
function cambiarCapaInterpolada(capa, recargar, pintar) {
    capa.visible = !capa.visible;
    pintarBotonCapa(capa);
    if (capa.visible) {
        recargar();
    } else {
        capa.peticion++;                        // descarta la respuesta que esté en camino
        pintar();
    }
}

// --------------------------------------------------------
// capa: CapaInterpolada --> pintarBotonCapa()
// --------------------------------------------------------
function pintarBotonCapa(capa) {
    const boton = $i("boton-capa-interpolada");
    boton.classList.toggle("activo", capa.visible);
    boton.setAttribute("aria-pressed", String(capa.visible));
    $i("texto-capa-interpolada").textContent = capa.visible ? "Ocultar la capa interpolada" : "Mostrar la capa interpolada";
    $i("nota-capa").classList.toggle("oculto", !capa.visible);
    if (!capa.visible) $i("pista-capa").classList.add("oculto");
}

// --------------------------------------------------------
// capa: CapaInterpolada, zoom: R --> pintarPistaCapa()
// Con la capa visible pero el mapa lejos, se pide acercarse.
// --------------------------------------------------------
function pintarPistaCapa(capa, zoom) {
    $i("pista-capa").classList.toggle("oculto", !capa.visible || zoom >= ZOOM_MINIMO_CAPA);
}

// --------------------------------------------------------
// ficha: ( valor, detalle, origen ) --> contenidoFichaEstimada() --> Elemento
// Se monta con textContent: nada de lo que llega se trata como HTML.
// --------------------------------------------------------
function contenidoFichaEstimada(ficha) {
    const contenido = document.createElement("div");
    contenido.className = "ficha-estimada";
    const valor = document.createElement("strong");
    valor.textContent = ficha.valor;
    const detalle = document.createElement("span");
    detalle.className = "popup-detalle";
    detalle.textContent = ficha.detalle;
    const origen = document.createElement("span");
    origen.className = "popup-detalle";
    origen.textContent = ficha.origen;
    contenido.append(valor, detalle, origen);
    return contenido;
}

// --------------------------------------------------------
// creado: ( mapa, capas ), capa: CapaInterpolada --> pintarInterpolado()
//
// Un cuadrado por celda, del color de su nivel y al 55 %. Mientras
// se ven las celdas, las manchas difuminadas se esconden para que
// no las tapen.
// --------------------------------------------------------
function pintarInterpolado(creado, capa) {
    const grupo = creado.capas.interpolado;
    grupo.clearLayers();
    const hayCeldas = capa.visible && capa.datos.celdas.length > 0;
    creado.mapa.getPane("zonas").classList.toggle("oculto", hayCeldas);
    if (!hayCeldas) {
        creado.mapa.closePopup();
        return;
    }
    for (const celda of capa.datos.celdas) {
        const nivel = nivelContaminante(capa.datos.contaminante, celda.valor);
        L.rectangle(limitesCelda(celda, capa.datos.tamanoCeldaM), {
            renderer: creado.lienzo, stroke: false, fillColor: COLOR_NIVEL[nivel.clase],
            fillOpacity: OPACIDAD_CELDA, interactive: false
        }).addTo(grupo);
    }
}

// --------------------------------------------------------
// mapa: L.Map --> vistaDelMapa() --> Vista
// --------------------------------------------------------
function vistaDelMapa(mapa) {
    const caja = mapa.getBounds();
    return { zoom: mapa.getZoom(), sur: caja.getSouth(), norte: caja.getNorth(), oeste: caja.getWest(), este: caja.getEast() };
}

function crearMapa() {
    if (typeof L === "undefined") return null;
    const mapa = L.map("mapa", { zoomControl: false, scrollWheelZoom: false, minZoom: ZOOM_MINIMO })
        .setView([ZONA_POR_DEFECTO.lat, ZONA_POR_DEFECTO.lon], ZOOM_INICIAL);
    L.control.zoom({ position: "bottomright" }).addTo(mapa);
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: "© OpenStreetMap"
    }).addTo(mapa);
    mapa.createPane("zonas");
    mapa.getPane("zonas").classList.add("capa-zonas");
    // Las celdas interpoladas van debajo de los puntos (T036)
    mapa.createPane("interpolado");
    mapa.getPane("interpolado").style.zIndex = "350";
    const lienzo = L.canvas({ pane: "interpolado" });
    return {
        mapa, lienzo,
        capas: { zonas: L.layerGroup().addTo(mapa), puntos: L.layerGroup().addTo(mapa), interpolado: L.layerGroup().addTo(mapa) }
    };
}

async function iniciarPaginaInicio() {
    const logica = crearLogicaMapa();
    const estado = {
        contaminante: "O3", mediciones: [], tipos: ["ciudadano", "oficial"],
        zona: { ...ZONA_POR_DEFECTO }, ahora: new Date()
    };

    pintarCabecera(logica.usuarioActual());
    conectarMenus();

    const creado = crearMapa();
    const pintar = () => creado && pintarMapa(creado.mapa, creado.capas, estado);
    const irAPunto = punto => creado && creado.mapa.flyTo([punto.lat, punto.lon], 10, { duration: 0.8 });

    // Capa interpolada (T036)
    const capa = crearCapaInterpolada();
    const pintarCapa = () => creado && pintarInterpolado(creado, capa);
    const recargarCapa = () => creado && cargarInterpolado(logica, capa, estado, vistaDelMapa(creado.mapa), pintarCapa);
    pintarBotonCapa(capa);
    $i("boton-capa-interpolada").addEventListener("click", () => cambiarCapaInterpolada(capa, recargarCapa, pintarCapa));
    if (creado) {
        creado.mapa.on("moveend", recargarCapa);
        creado.mapa.on("click", evento => {
            const celda = capa.visible ? celdaEn(capa.datos, evento.latlng.lat, evento.latlng.lng) : null;
            if (!celda) return;
            L.popup().setLatLng([celda.lat, celda.lon])
                .setContent(contenidoFichaEstimada(textoFichaEstimada(capa.datos, celda)))
                .openOn(creado.mapa);
        });
    }

    for (const boton of document.querySelectorAll("[data-contaminante]")) {
        boton.addEventListener("click", async () => {
            // Las celdas del contaminante anterior ya no valen
            capa.peticion++;
            capa.datos = { ...MAPA_INTERPOLADO_VACIO, celdas: [] };
            pintarCapa();
            await cambiarContaminante(logica, estado, boton.dataset.contaminante, pintar);
            recargarCapa();
        });
    }
    for (const casilla of document.querySelectorAll("#capas input")) {
        casilla.addEventListener("change", () => {
            estado.tipos = [...document.querySelectorAll("#capas input:checked")].map(c => c.dataset.tipo);
            pintarZona(estado);
            pintar();
        });
    }
    $i("buscador").addEventListener("submit", evento => {
        evento.preventDefault();
        buscar(estado, $i("campo-buscar").value, irAPunto);
    });
    $i("campo-buscar").addEventListener("change", () => buscar(estado, $i("campo-buscar").value, irAPunto));

    await cambiarContaminante(logica, estado, "O3", pintar);
    recargarCapa();

    // Si se viene de un aviso de Mi cuenta, se enseña dónde fue (T028).
    // Si no, el mapa se centra en el usuario si deja ver su ubicación (T032).
    const punto = puntoDelEnlace(window.location.search);
    if (creado && punto) {
        marcarPuntoAviso(creado.mapa, punto);
    } else {
        const zonaInicial = estado.zona;
        pedirUbicacion(navigator.geolocation).then(posicion => {
            // Si mientras tanto ha buscado un municipio, se respeta su búsqueda
            if (!posicion || estado.zona !== zonaInicial) return;
            estado.zona = zonaDeUbicacion(posicion, estado.mediciones);
            pintarZona(estado);
            if (creado) creado.mapa.setView([posicion.lat, posicion.lon], ZOOM_INICIAL);
        });
    }

    // Cada 5 minutos, mediciones y capa al día sin recargar (T032)
    setInterval(() => {
        if (document.hidden) return;
        actualizarMapa(logica, estado, pintar).then(cambiado => { if (cambiado) recargarCapa(); });
    }, CADA_5_MINUTOS_MS);
}

if (typeof module !== "undefined") {
    module.exports = {
        nivelContaminante, distanciaKm, medicionMasCercana, normalizar, buscarMunicipio, listaMunicipios,
        textoActualizado, accesoCabecera, filtrarPorTipo, pintarZona, cambiarContaminante, buscar, pintarCabecera,
        puntoDelEnlace,
        nivelesDeEscala, textoSinDatos, zonaDeUbicacion, pedirUbicacion, pintarLeyenda, actualizarMapa,
        TEMPERATURA, CADA_5_MINUTOS_MS,
        zonaParaPedir, mapaInterpoladoDesdeJSON, limitesCelda, celdaEn, textoFichaEstimada,
        crearCapaInterpolada, cargarInterpolado, cambiarCapaInterpolada, pintarBotonCapa, contenidoFichaEstimada,
        ZOOM_MINIMO_CAPA, LADO_MAXIMO_GRADOS,
        ZONA_POR_DEFECTO, ZOOM_INICIAL, ZOOM_MINIMO, LIMITES_NIVEL, NIVELES
    };
} else {
    // inicio.js también lo cargan las páginas de información para reutilizar
    // los niveles y la cabecera; el mapa solo se arranca en index.html.
    document.addEventListener("DOMContentLoaded", () => {
        if (document.getElementById("mapa")) iniciarPaginaInicio();
    });
}