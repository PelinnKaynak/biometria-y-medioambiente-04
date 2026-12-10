// ------------------------------------------------------------
// prevision.js
// Controlador de la página Previsión (prevision.html, T026):
// ozono de las próximas 48 horas hora a hora con su clima, la hora
// del pico, el mejor momento para salir y la recomendación de
// limitar el tiempo al aire libre. Es la misma pantalla que la de
// la app (PrevisionActivity, T020), con la misma lógica y los
// mismos textos. Reutiliza los niveles y la cabecera de inicio.js.
// ------------------------------------------------------------

// En el navegador, NIVELES y nivelContaminante() son globales de
// inicio.js (no están en window, así que se nombran directamente).
const basePrevision = typeof module !== "undefined"
    ? require("./inicio")
    : { nivelContaminante, NIVELES, pintarCabecera };

// Mejor momento: de 07:00 a 22:00, ventanas de 2 horas seguidas (igual que la app)
const HORA_INICIO_DIA = 7;
const HORA_FIN_DIA = 22;
const HORAS_FRANJA = 2;
const MS_HORA = 60 * 60 * 1000;

const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const NOMBRE_DIA = ["hoy", "mañana", "pasado mañana"];

// Rangos de la leyenda, los de los niveles del ozono de la web y la app
const RANGOS_OZONO = ["0 – 100 µg/m³", "101 – 180 µg/m³", "181 – 240 µg/m³", "> 240 µg/m³"];

const TEXTO_AVISO_SIMULADO = "Datos simulados";
const TEXTO_AVISO_DEFECTO = "Estos datos son de demostración y no proceden de mediciones actuales.";
const TEXTO_AVISO_NO_REAL = "No es una previsión real.";

// ============================================================
// Funciones sin DOM
// ============================================================

// --------------------------------------------------------
// texto: Text --> leerFechaPrevision() --> Date | null
//
// "2026-12-10T16:00:00" (hora local, sin zona horaria): se lee
// por partes para que el navegador no la mueva de hora.
// --------------------------------------------------------
function leerFechaPrevision(texto) {
    const partes = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(texto || ""));
    if (!partes) return null;
    const [, anyo, mes, dia, hora, minuto] = partes.map(Number);
    const fecha = new Date(anyo, mes - 1, dia, hora, minuto);
    return Number.isNaN(fecha.getTime()) || fecha.getMonth() !== mes - 1 ? null : fecha;
}

// --------------------------------------------------------
// n: N --> dos() --> Text         (5 → "05")
// --------------------------------------------------------
const dos = n => String(n).padStart(2, "0");

// fecha: Date --> textoHora() --> Text        "16:00"
const textoHora = fecha => dos(fecha.getHours()) + ":" + dos(fecha.getMinutes());

// fecha: Date --> textoFechaHora() --> Text   "10/12 11:30"
const textoFechaHora = fecha => fecha.getDate() + "/" + (fecha.getMonth() + 1) + " " + textoHora(fecha);

// --------------------------------------------------------
// valor: cualquiera --> numeroONulo() --> R | null
// --------------------------------------------------------
function numeroONulo(valor) {
    return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
}

// --------------------------------------------------------
// codigo: N --> nombreCielo() --> Text | null
//
// Código de tiempo WMO de Open-Meteo; los mismos nombres que la app.
// --------------------------------------------------------
function nombreCielo(codigo) {
    if (numeroONulo(codigo) === null) return null;
    if (codigo === 0) return "Despejado";
    if (codigo === 1 || codigo === 2) return "Poco nuboso";
    if (codigo === 3) return "Nublado";
    if (codigo === 45 || codigo === 48) return "Niebla";
    if (codigo >= 51 && codigo <= 57) return "Llovizna";
    if ((codigo >= 61 && codigo <= 67) || (codigo >= 80 && codigo <= 82)) return "Lluvia";
    if ((codigo >= 71 && codigo <= 77) || codigo === 85 || codigo === 86) return "Nieve";
    if (codigo >= 95 && codigo <= 99) return "Tormenta";
    return null;
}

// --------------------------------------------------------
// clima: Objeto | null --> leerClima() --> Clima | null
//
// Clima = ( temperatura: R, humedad: R | null, viento: R | null, cielo: Text | null )
// null sin una temperatura válida; el resto de datos son opcionales.
// --------------------------------------------------------
function leerClima(clima) {
    if (!clima || numeroONulo(clima.temperatura) === null) return null;
    return {
        temperatura: clima.temperatura,
        humedad: numeroONulo(clima.humedad),
        viento: numeroONulo(clima.viento),
        cielo: nombreCielo(clima.codigo)
    };
}

// --------------------------------------------------------
// clima: Clima | null --> textoClima() --> Text
//
// «18 °C · Nublado · viento 12 km/h · humedad 70 %», con lo que venga.
// --------------------------------------------------------
function textoClima(clima) {
    if (!clima) return "Clima no disponible";
    const partes = [Math.round(clima.temperatura) + " °C"];
    if (clima.cielo) partes.push(clima.cielo);
    if (clima.viento !== null) partes.push("viento " + Math.round(clima.viento) + " km/h");
    if (clima.humedad !== null) partes.push("humedad " + Math.round(clima.humedad) + " %");
    return partes.join(" · ");
}

// --------------------------------------------------------
// json: Objeto --> leerPrevision() --> Prevision | null
//
// Hora = ( fecha: Date, ozono: R, nivel: Nivel, clima: Clima | null )
// Prevision = ( zona, simulados: B, advertencia, modelo, ultimaObservacion: Date | null,
//               horas: [ Hora ], pico: Hora, mejor: Franja, limitar: B, hayClima: B,
//               explicacion: Text, desactualizada: B, calculadaEn: Date | null )
//
// null si no hay ninguna hora válida. Se saltan las horas con una
// fecha mala o un ozono que no es un número. El nivel se calcula
// siempre aquí con los límites de la web (el «nivel» del servidor
// se ignora, como en la app).
// --------------------------------------------------------
function leerPrevision(json) {
    if (!json || !Array.isArray(json.predicciones)) return null;
    const horas = [];
    for (const item of json.predicciones) {
        const fecha = item ? leerFechaPrevision(item.fecha_hora) : null;
        const ozono = item ? numeroONulo(item.ozono_predicho) : null;
        if (fecha === null || ozono === null) continue;
        horas.push({ fecha, ozono, nivel: basePrevision.nivelContaminante("O3", ozono), clima: leerClima(item.clima) });
    }
    if (horas.length === 0) return null;

    const texto = valor => (typeof valor === "string" && valor.trim().toLowerCase() !== "null" ? valor.trim() : "");
    const calculadaEn = new Date(texto(json.calculada_en));
    return {
        zona: texto(json.zona) || "Gandia",
        simulados: json.simulados === true,
        advertencia: texto(json.advertencia),
        modelo: texto(json.modelo),
        ultimaObservacion: leerFechaPrevision(json.ultima_observacion_utilizada),
        horas,
        pico: horas.reduce((mayor, hora) => (hora.ozono > mayor.ozono ? hora : mayor), horas[0]),
        mejor: mejorMomento(horas),
        limitar: convieneLimitarAireLibre(horas),
        hayClima: horas.some(hora => hora.clima !== null),
        explicacion: texto(json.explicacion),
        desactualizada: json.desactualizada === true,
        calculadaEn: texto(json.calculada_en) && !Number.isNaN(calculadaEn.getTime()) ? calculadaEn : null
    };
}

// fecha: Date --> esHoraDeDia() --> B      de 07:00 a 22:00 (la última hora empieza antes de las 22:00)
const esHoraDeDia = fecha => fecha.getHours() >= HORA_INICIO_DIA && fecha.getHours() < HORA_FIN_DIA;

// --------------------------------------------------------
// horas: [ Hora ] --> mejorMomento() --> Franja
//
// Franja = ( inicio: Date, fin: Date, media: R, indice: N, horas: N )
// Las 2 horas seguidas con la media más baja entre las 07:00 y las 22:00.
// Si no hay ninguna ventana, la hora del día más baja; y si tampoco,
// la más baja de todas. Orientativo. Igual que la app.
// --------------------------------------------------------
function mejorMomento(horas) {
    let mejor = null;
    for (let i = 0; i + HORAS_FRANJA <= horas.length; i++) {
        let valida = true;
        let suma = 0;
        for (let k = 0; k < HORAS_FRANJA; k++) {
            const actual = horas[i + k];
            suma += actual.ozono;
            if (!esHoraDeDia(actual.fecha) || (k > 0 && actual.fecha - horas[i + k - 1].fecha !== MS_HORA)) valida = false;
        }
        if (!valida) continue;
        const media = suma / HORAS_FRANJA;
        if (mejor === null || media < mejor.media) {
            mejor = {
                inicio: horas[i].fecha,
                fin: new Date(horas[i + HORAS_FRANJA - 1].fecha.getTime() + MS_HORA),
                media, indice: i, horas: HORAS_FRANJA
            };
        }
    }
    if (mejor !== null) return mejor;

    let elegida = -1;
    horas.forEach((hora, i) => {
        if (esHoraDeDia(hora.fecha) && (elegida < 0 || hora.ozono < horas[elegida].ozono)) elegida = i;
    });
    if (elegida < 0) horas.forEach((hora, i) => { if (elegida < 0 || hora.ozono < horas[elegida].ozono) elegida = i; });
    return { inicio: horas[elegida].fecha, fin: new Date(horas[elegida].fecha.getTime() + MS_HORA), media: horas[elegida].ozono, indice: elegida, horas: 1 };
}

// --------------------------------------------------------
// horas: [ Hora ] --> convieneLimitarAireLibre() --> B
//
// V si todas las horas son Malo o Muy malo: no hay buen momento para salir.
// --------------------------------------------------------
function convieneLimitarAireLibre(horas) {
    return horas.length > 0 && horas.every(hora => hora.nivel.clase === "malo" || hora.nivel.clase === "muy-malo");
}

// --------------------------------------------------------
// fecha: Date, prevision: Prevision --> diasDesdeHoy() --> N
//
// 0 = hoy, 1 = mañana, 2 = pasado mañana. «Hoy» es el día de la última
// observación utilizada (hora del servidor, la de las fechas de la
// previsión); si no viene, el de la primera hora.
// --------------------------------------------------------
function diasDesdeHoy(fecha, prevision) {
    const referencia = prevision.ultimaObservacion || prevision.horas[0].fecha;
    const dia = f => Date.UTC(f.getFullYear(), f.getMonth(), f.getDate());
    return Math.round((dia(fecha) - dia(referencia)) / (24 * MS_HORA));
}

// --------------------------------------------------------
// fecha: Date, prevision: Prevision --> nombreDia() --> Text
//
// «hoy», «mañana», «pasado mañana» o, si es otro día, «lunes 14».
// --------------------------------------------------------
function nombreDia(fecha, prevision) {
    const dias = diasDesdeHoy(fecha, prevision);
    return dias >= 0 && dias < NOMBRE_DIA.length ? NOMBRE_DIA[dias] : DIAS_SEMANA[fecha.getDay()] + " " + fecha.getDate();
}

const capitalizar = texto => texto.charAt(0).toUpperCase() + texto.slice(1);

// fecha: Date --> textoFechaLarga() --> Text      «jueves 10 de diciembre»
const textoFechaLarga = fecha => DIAS_SEMANA[fecha.getDay()] + " " + fecha.getDate() + " de " + MESES[fecha.getMonth()];

// --------------------------------------------------------
// franja: Franja, prevision: Prevision --> textoFranja() --> Text
//
// «Hoy 19:00–21:00» o, con una sola hora, «Hoy a las 19:00».
// --------------------------------------------------------
function textoFranja(franja, prevision) {
    const dia = capitalizar(nombreDia(franja.inicio, prevision));
    return franja.horas > 1
        ? dia + " " + textoHora(franja.inicio) + "–" + textoHora(franja.fin)
        : dia + " a las " + textoHora(franja.inicio);
}

// --------------------------------------------------------
// prevision: Prevision --> textoAviso() --> Text
//
// El aviso de datos simulados: se enseña siempre que el servidor
// diga que lo son (o mande una advertencia); la web no lo oculta.
// --------------------------------------------------------
function textoAviso(prevision) {
    let texto = prevision.advertencia || TEXTO_AVISO_DEFECTO;
    if (prevision.simulados) texto += " " + TEXTO_AVISO_NO_REAL;
    return texto;
}

// --------------------------------------------------------
// prevision: Prevision --> textoDesactualizada() --> Text
// --------------------------------------------------------
function textoDesactualizada(prevision) {
    const base = "No se ha podido recalcular la previsión. Estás viendo la última que se calculó";
    return prevision.calculadaEn ? base + ", el " + textoFechaHora(prevision.calculadaEn) + "." : base + ".";
}

// --------------------------------------------------------
// prevision: Prevision --> agruparPorDia() --> [ { dias: N, horas: [ Hora ] } ]
// --------------------------------------------------------
function agruparPorDia(prevision) {
    const grupos = [];
    for (const hora of prevision.horas) {
        const dias = diasDesdeHoy(hora.fecha, prevision);
        const ultimo = grupos[grupos.length - 1];
        if (ultimo && ultimo.dias === dias) ultimo.horas.push(hora);
        else grupos.push({ dias, horas: [hora] });
    }
    return grupos;
}

// ============================================================
// Pantalla
// ============================================================

const $p = id => document.getElementById(id);
const SVG_NS = "http://www.w3.org/2000/svg";

// --------------------------------------------------------
// etiqueta: Text, atributos: Objeto --> elementoSvg() --> SVGElement
// --------------------------------------------------------
function elementoSvg(etiqueta, atributos = {}, texto = "") {
    const elemento = document.createElementNS(SVG_NS, etiqueta);
    for (const [clave, valor] of Object.entries(atributos)) elemento.setAttribute(clave, valor);
    if (texto) elemento.textContent = texto;
    return elemento;
}

// --------------------------------------------------------
// estado: "cargando" | "error" | "contenido" --> mostrarEstado()
// --------------------------------------------------------
function mostrarEstado(estado) {
    $p("cargando-prevision").hidden = estado !== "cargando";
    $p("error-prevision").hidden = estado !== "error";
    $p("contenido-prevision").hidden = estado !== "contenido";
}

// --------------------------------------------------------
// mensaje: Text --> mostrarErrorPrevision()
// --------------------------------------------------------
function mostrarErrorPrevision(mensaje) {
    $p("texto-error-prevision").textContent = mensaje;
    mostrarEstado("error");
}

// --------------------------------------------------------
// prevision: Prevision --> pintarResumen()
//
// Subtítulo, avisos, pico, mejor momento y recomendación.
// --------------------------------------------------------
function pintarResumen(prevision) {
    $p("subtitulo-prevision").textContent = prevision.zona + " · próximas 48 horas";

    $p("aviso-simulado").hidden = !(prevision.simulados || prevision.advertencia);
    $p("texto-aviso-simulado").textContent = textoAviso(prevision);

    $p("aviso-desactualizada").hidden = !prevision.desactualizada;
    $p("texto-desactualizada").textContent = textoDesactualizada(prevision);

    const pico = prevision.pico;
    $p("valor-pico").textContent = Math.round(pico.ozono) + " µg/m³";
    $p("hora-pico").textContent = capitalizar(nombreDia(pico.fecha, prevision)) + " a las " + textoHora(pico.fecha);
    $p("nivel-pico").textContent = pico.nivel.texto;
    $p("punto-pico").className = "punto punto-" + pico.nivel.clase;

    const mejor = prevision.mejor;
    $p("franja-mejor").textContent = textoFranja(mejor, prevision);
    const nivelMejor = basePrevision.nivelContaminante("O3", mejor.media);
    $p("media-mejor").textContent = (mejor.horas > 1
        ? "Media " + Math.round(mejor.media) + " µg/m³ · "
        : Math.round(mejor.media) + " µg/m³ · ") + nivelMejor.texto;
    $p("punto-mejor").className = "punto punto-" + nivelMejor.clase;

    $p("tarjeta-limitar").hidden = !prevision.limitar;
    $p("tarjeta-explicacion").hidden = prevision.explicacion === "";
    $p("texto-explicacion").textContent = prevision.explicacion;
}

// --------------------------------------------------------
// prevision: Prevision --> pintarGrafica()
//
// Una barra por hora, del color de su nivel; el mejor momento va
// marcado con una franja detrás y los límites de los niveles con
// líneas de puntos. Cada barra lleva su texto para el lector de
// pantalla y para el ratón.
// --------------------------------------------------------
function pintarGrafica(prevision) {
    const svg = $p("grafica-prevision");
    const ANCHO = 960, ALTO = 280, IZQ = 46, DER = 8, ARRIBA = 14, ABAJO = 34;
    const horas = prevision.horas;
    const maximo = Math.max(260, Math.ceil(prevision.pico.ozono / 20) * 20 + 20);
    const ancho = (ANCHO - IZQ - DER) / horas.length;
    const y = valor => ARRIBA + (ALTO - ARRIBA - ABAJO) * (1 - valor / maximo);

    svg.replaceChildren();
    svg.setAttribute("viewBox", "0 0 " + ANCHO + " " + ALTO);

    const mejor = prevision.mejor;
    svg.append(elementoSvg("rect", {
        class: "franja-mejor", x: IZQ + mejor.indice * ancho, y: ARRIBA,
        width: mejor.horas * ancho, height: ALTO - ARRIBA - ABAJO
    }));

    const limites = [100, 180, 240];
    for (const limite of limites) {
        svg.append(elementoSvg("line", { class: "limite-grafica", x1: IZQ, x2: ANCHO - DER, y1: y(limite), y2: y(limite) }));
        svg.append(elementoSvg("text", { class: "texto-eje", x: IZQ - 6, y: y(limite) + 4, "text-anchor": "end" }, String(limite)));
    }
    svg.append(elementoSvg("text", { class: "texto-eje", x: IZQ - 6, y: y(0) + 4, "text-anchor": "end" }, "0"));

    horas.forEach((hora, i) => {
        const alto = Math.max(1, y(0) - y(hora.ozono));
        const barra = elementoSvg("rect", {
            class: "barra-grafica barra-" + hora.nivel.clase,
            x: IZQ + i * ancho + 1, y: y(0) - alto, width: Math.max(1, ancho - 2), height: alto, rx: 2
        });
        barra.append(elementoSvg("title", {}, capitalizar(nombreDia(hora.fecha, prevision)) + " " + textoHora(hora.fecha)
            + " · " + Math.round(hora.ozono) + " µg/m³ · " + hora.nivel.texto));
        svg.append(barra);

        // Etiqueta cada 6 horas; y el día al empezar cada uno
        if (hora.fecha.getHours() % 6 === 0) {
            svg.append(elementoSvg("text", { class: "texto-eje", x: IZQ + i * ancho + ancho / 2, y: ALTO - 18, "text-anchor": "middle" }, textoHora(hora.fecha)));
        }
        if (i === 0 || hora.fecha.getHours() === 0) {
            svg.append(elementoSvg("text", { class: "texto-dia", x: IZQ + i * ancho, y: ALTO - 3 }, capitalizar(nombreDia(hora.fecha, prevision))));
        }
    });

    const pico = horas.indexOf(prevision.pico);
    svg.setAttribute("aria-label", "Gráfica de ozono previsto en " + prevision.zona + " para las próximas 48 horas. Pico de "
        + Math.round(prevision.pico.ozono) + " µg/m³, " + nombreDia(prevision.pico.fecha, prevision) + " a las "
        + textoHora(horas[pico].fecha) + ". Mejor momento para salir: " + textoFranja(mejor, prevision) + ".");
}

// --------------------------------------------------------
// prevision: Prevision --> pintarHoras()
//
// «Hora a hora»: una tabla por día con la hora, el ozono (con el color
// y el nombre de su nivel) y el clima.
// --------------------------------------------------------
function pintarHoras(prevision) {
    const contenedor = $p("lista-horas");
    contenedor.replaceChildren();
    $p("aviso-sin-clima").hidden = prevision.hayClima;

    for (const grupo of agruparPorDia(prevision)) {
        const primera = grupo.horas[0].fecha;
        const seccion = document.createElement("section");
        seccion.className = "dia-prevision";

        const titulo = document.createElement("h3");
        titulo.textContent = capitalizar(nombreDia(primera, prevision)) + " · " + textoFechaLarga(primera);
        seccion.append(titulo);

        const tabla = document.createElement("table");
        tabla.innerHTML = "<thead><tr><th scope=\"col\">Hora</th><th scope=\"col\">Ozono</th><th scope=\"col\">Clima</th></tr></thead>";
        const cuerpo = document.createElement("tbody");
        for (const hora of grupo.horas) {
            const fila = document.createElement("tr");
            if (hora === prevision.pico) fila.className = "fila-pico";

            const celdaHora = document.createElement("td");
            celdaHora.className = "celda-hora";
            celdaHora.textContent = textoHora(hora.fecha);

            const celdaOzono = document.createElement("td");
            celdaOzono.dataset.etiqueta = "Ozono";
            const punto = document.createElement("span");
            punto.className = "punto punto-" + hora.nivel.clase;
            punto.setAttribute("aria-hidden", "true");
            celdaOzono.append(punto, Math.round(hora.ozono) + " µg/m³ · " + hora.nivel.texto);

            const celdaClima = document.createElement("td");
            celdaClima.dataset.etiqueta = "Clima";
            celdaClima.textContent = textoClima(hora.clima);

            fila.append(celdaHora, celdaOzono, celdaClima);
            cuerpo.append(fila);
        }
        tabla.append(cuerpo);
        seccion.append(tabla);
        contenedor.append(seccion);
    }
}

// --------------------------------------------------------
// --> pintarLeyendaNiveles()
// --------------------------------------------------------
function pintarLeyendaNiveles() {
    $p("leyenda-niveles").replaceChildren(...basePrevision.NIVELES.map((nivel, i) => {
        const item = document.createElement("li");
        const punto = document.createElement("span");
        punto.className = "punto punto-" + nivel.clase;
        punto.setAttribute("aria-hidden", "true");
        const nombre = document.createElement("strong");
        nombre.textContent = nivel.texto;
        item.append(punto, nombre, " " + RANGOS_OZONO[i]);
        return item;
    }));
}

// --------------------------------------------------------
// prevision: Prevision --> pintarPrevision()
// --------------------------------------------------------
function pintarPrevision(prevision) {
    pintarResumen(prevision);
    pintarGrafica(prevision);
    pintarHoras(prevision);
    pintarLeyendaNiveles();

    let pie = prevision.modelo ? "Modelo: " + prevision.modelo : "";
    if (prevision.ultimaObservacion) {
        pie += (pie ? " · " : "") + "Última observación utilizada: " + textoFechaHora(prevision.ultimaObservacion);
    }
    if (prevision.hayClima) pie += (pie ? " · " : "") + "Clima: previsión de Open-Meteo.com";
    $p("pie-prevision").textContent = pie;
    mostrarEstado("contenido");
}

// --------------------------------------------------------
// logica: LogicaPrevisionFake | LogicaPrevisionReal --> cargarPrevision() --> Promise
//
// Pide la previsión y la pinta; si no se puede, enseña el motivo
// con el botón Reintentar.
// --------------------------------------------------------
async function cargarPrevision(logica) {
    mostrarEstado("cargando");
    const resultado = await logica.obtenerPrevision();
    const prevision = resultado.correcto ? leerPrevision(resultado.prevision) : null;
    if (prevision === null) {
        mostrarErrorPrevision(resultado.correcto ? "No hay predicciones disponibles en este momento." : resultado.error);
        return;
    }
    pintarPrevision(prevision);
}

// --------------------------------------------------------
// usuario: Usuario | null --> iniciarCabeceraPrevision()
//
// Botón de acceso según la sesión y menú del móvil (como las
// páginas de información).
// --------------------------------------------------------
function iniciarCabeceraPrevision(usuario) {
    basePrevision.pintarCabecera(usuario);
    const boton = $p("boton-menu-inicio");
    const menu = $p("menu-inicio");
    boton.addEventListener("click", () => {
        const abierto = menu.classList.toggle("abierto");
        boton.setAttribute("aria-expanded", String(abierto));
        boton.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
    });
}

function iniciarPaginaPrevision() {
    iniciarCabeceraPrevision(crearLogicaMapa().usuarioActual());
    const logica = crearLogicaPrevision();
    $p("boton-reintentar-prevision").addEventListener("click", () => cargarPrevision(logica));
    cargarPrevision(logica);
}

if (typeof module !== "undefined") {
    module.exports = {
        leerFechaPrevision, nombreCielo, leerClima, textoClima, leerPrevision, mejorMomento, convieneLimitarAireLibre,
        diasDesdeHoy, nombreDia, textoFranja, textoAviso, textoDesactualizada, agruparPorDia, textoFechaLarga,
        pintarPrevision, cargarPrevision, mostrarErrorPrevision, iniciarCabeceraPrevision
    };
} else {
    document.addEventListener("DOMContentLoaded", iniciarPaginaPrevision);
}
