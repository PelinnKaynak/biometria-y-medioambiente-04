// ------------------------------------------------------------
// historial.js
// Controlador del historial privado de mediciones del portador (T029 · H013).
// ------------------------------------------------------------

const rolesHistorial = typeof module !== "undefined" ? require("./roles") : window;
const MAX_HORAS_PERIODO = 26;
const MEDICIONES_POR_PAGINA = 25;
const SVG_NS = "http://www.w3.org/2000/svg";

const $historial = id => document.getElementById(id);

function mostrarHistorial(id, visible = true) {
    $historial(id).classList.toggle("oculto", !visible);
}

function fechaLocalParaInput(fecha) {
    const desplazamiento = fecha.getTimezoneOffset() * 60000;
    return new Date(fecha.getTime() - desplazamiento).toISOString().slice(0, 16);
}

function leerPeriodo(desdeTexto, hastaTexto) {
    const desdeMs = new Date(desdeTexto).getTime();
    const hastaMs = new Date(hastaTexto).getTime();
    if (!Number.isFinite(desdeMs) || !Number.isFinite(hastaMs)) {
        return { correcto: false, error: "Elige la fecha y hora de inicio y de fin." };
    }
    if (desdeMs >= hastaMs) {
        return { correcto: false, error: "La fecha y hora de inicio deben ser anteriores a las de fin." };
    }
    if (hastaMs - desdeMs > MAX_HORAS_PERIODO * 60 * 60 * 1000) {
        return { correcto: false, error: "El periodo no puede superar las 26 horas." };
    }
    return { correcto: true, desde: new Date(desdeMs), hasta: new Date(hastaMs), error: "" };
}

function formatearInstante(fecha) {
    return new Intl.DateTimeFormat("es-ES", {
        day: "2-digit", month: "short", year: "numeric",
        hour: "2-digit", minute: "2-digit"
    }).format(new Date(fecha));
}

function formatearConteo(cantidad) {
    return new Intl.NumberFormat("es-ES").format(cantidad);
}

function datosGrafica(mediciones) {
    const puntos = mediciones.map(medicion => ({
        fecha: new Date(medicion.fecha).getTime(),
        valor: Number(medicion.valor)
    })).filter(punto => Number.isFinite(punto.fecha) && Number.isFinite(punto.valor));
    if (puntos.length === 0) return null;

    const valores = puntos.reduce((r, punto) => ({
        minimo: Math.min(r.minimo, punto.valor),
        maximo: Math.max(r.maximo, punto.valor)
    }), { minimo: Infinity, maximo: -Infinity });
    const minimo = valores.minimo;
    const maximo = valores.maximo;
    const rango = Math.max(10, maximo - minimo);
    const primeraFecha = puntos[0].fecha;
    const ultimaFecha = puntos[puntos.length - 1].fecha;
    const duracion = Math.max(1, ultimaFecha - primeraFecha);
    const paso = Math.max(1, Math.ceil(puntos.length / 1000));
    const indices = new Set([0, puntos.length - 1]);
    for (let indice = 0; indice < puntos.length; indice += paso) indices.add(indice);
    puntos.forEach((punto, indice) => {
        if (punto.valor === minimo || punto.valor === maximo) indices.add(indice);
    });
    const coordenadas = [...indices].sort((a, b) => a - b).map(indice => {
        const punto = puntos[indice];
        return {
            x: puntos.length === 1 ? 500 : 24 + (punto.fecha - primeraFecha) / duracion * 952,
            y: 276 - (punto.valor - minimo) / rango * 240
        };
    });
    return { puntos: coordenadas, minimo, maximo };
}

function pintarGrafica(mediciones, desde, hasta) {
    const grafica = $historial("grafica-mediciones");
    const ejeY = $historial("eje-y");
    grafica.replaceChildren();
    ejeY.replaceChildren();
    $historial("etiqueta-inicio").textContent = formatearInstante(desde);
    $historial("etiqueta-fin").textContent = formatearInstante(hasta);

    const datos = datosGrafica(mediciones);
    const vacia = !datos;
    mostrarHistorial("sin-mediciones", vacia);
    mostrarHistorial("zona-grafica", !vacia);
    if (vacia) return;

    const linea = document.createElementNS(SVG_NS, "polyline");
    linea.setAttribute("class", "linea-historial");
    linea.setAttribute("points", datos.puntos.map(punto => `${punto.x},${punto.y}`).join(" "));
    grafica.appendChild(linea);
    const saltoMarcas = Math.max(1, Math.ceil(datos.puntos.length / 50));
    for (let indice = 0; indice < datos.puntos.length; indice += saltoMarcas) {
        const punto = datos.puntos[indice];
        const circulo = document.createElementNS(SVG_NS, "circle");
        circulo.setAttribute("class", "punto-historial");
        circulo.setAttribute("cx", String(punto.x));
        circulo.setAttribute("cy", String(punto.y));
        circulo.setAttribute("r", "4");
        grafica.appendChild(circulo);
    }

    for (const valor of [datos.maximo, (datos.maximo + datos.minimo) / 2, datos.minimo]) {
        const marca = document.createElement("span");
        marca.textContent = Math.round(valor);
        ejeY.appendChild(marca);
    }
}

function pintarTabla(mediciones, pagina) {
    const filas = $historial("filas-mediciones");
    filas.replaceChildren();
    const inicio = (pagina - 1) * MEDICIONES_POR_PAGINA;
    const visibles = mediciones.slice(inicio, inicio + MEDICIONES_POR_PAGINA);
    for (const medicion of visibles) {
        const fila = document.createElement("tr");
        const fecha = document.createElement("td");
        const valor = document.createElement("td");
        fecha.textContent = formatearInstante(medicion.fecha);
        valor.textContent = `${Number(medicion.valor)} ${medicion.unidad || "µg/m³"}`;
        fila.append(fecha, valor);
        filas.appendChild(fila);
    }

    const paginas = Math.max(1, Math.ceil(mediciones.length / MEDICIONES_POR_PAGINA));
    mostrarHistorial("paginacion", paginas > 1);
    $historial("pagina-actual").textContent = `Página ${pagina} de ${paginas}`;
    $historial("pagina-anterior").disabled = pagina <= 1;
    $historial("pagina-siguiente").disabled = pagina >= paginas;
    $historial("resumen-lista").textContent =
        `${formatearConteo(mediciones.length)} ${mediciones.length === 1 ? "medición" : "mediciones"}`;
}

function pintarMediciones(mediciones, desde, hasta, pagina = 1) {
    const ordenadas = [...mediciones].sort((a, b) => new Date(a.fecha) - new Date(b.fecha));
    $historial("total-periodo").textContent = formatearConteo(ordenadas.length);
    pintarGrafica(ordenadas, desde, hasta);
    pintarTabla(ordenadas, pagina);
    return ordenadas;
}

async function cargarPeriodo(logica, periodo, irA, estado) {
    $historial("error-periodo").textContent = "";
    mostrarHistorial("error-periodo", false);
    if (!periodo.correcto) {
        $historial("error-periodo").textContent = periodo.error;
        mostrarHistorial("error-periodo");
        return false;
    }

    const boton = $historial("boton-consultar");
    boton.disabled = true;
    boton.textContent = "Consultando…";
    const resultado = await logica.obtenerMedicionesPeriodo(periodo.desde, periodo.hasta);
    boton.disabled = false;
    boton.textContent = "Consultar";

    if (resultado.sinSesion) {
        logica.cerrarSesion();
        irA("login.html");
        return false;
    }
    if (!resultado.correcto) {
        $historial("error-periodo").textContent = resultado.error;
        mostrarHistorial("error-periodo");
        return false;
    }
    estado.mediciones = pintarMediciones(resultado.mediciones, periodo.desde, periodo.hasta);
    estado.pagina = 1;
    return true;
}

async function cargarHistorial(logica, irA, ahora = new Date()) {
    if (!logica.usuarioActual()) {
        irA("login.html");
        return null;
    }
    const sesion = logica.usuarioActual();
    if (!rolesHistorial.esPortador(sesion)) {
        mostrarHistorial("cargando", false);
        $historial("error-carga").textContent = "Esta página está disponible para cuentas con un sensor vinculado.";
        mostrarHistorial("error-carga");
        return null;
    }

    const resultadoPerfil = await logica.obtenerPerfil();
    if (!resultadoPerfil.correcto) {
        if (resultadoPerfil.sinSesion) {
            logica.cerrarSesion();
            irA("login.html");
            return null;
        }
        mostrarHistorial("cargando", false);
        $historial("error-carga").textContent = resultadoPerfil.error;
        mostrarHistorial("error-carga");
        return null;
    }

    const resultadoResumen = await logica.obtenerResumen();
    if (!resultadoResumen.correcto) {
        if (resultadoResumen.sinSesion) {
            logica.cerrarSesion();
            irA("login.html");
            return null;
        }
        mostrarHistorial("cargando", false);
        $historial("error-carga").textContent = resultadoResumen.error;
        mostrarHistorial("error-carga");
        return null;
    }

    const perfil = resultadoPerfil.perfil;
    $historial("nombre-cabecera").textContent =
        perfil.nombre + (perfil.apellidos ? " " + perfil.apellidos.trim().charAt(0).toUpperCase() + "." : "");
    $historial("avatar").textContent = String(perfil.nombre || "?").charAt(0).toUpperCase();
    $historial("total-historico").textContent =
        formatearConteo(resultadoResumen.resumen ? Number(resultadoResumen.resumen.medicionesTotal || 0) : 0);

    const hasta = new Date(ahora);
    hasta.setSeconds(0, 0);
    let desde = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate());
    if (desde >= hasta) desde = new Date(hasta.getTime() - 60 * 60 * 1000);
    $historial("fecha-desde").value = fechaLocalParaInput(desde);
    $historial("fecha-hasta").value = fechaLocalParaInput(hasta);
    mostrarHistorial("cargando", false);
    mostrarHistorial("historial");

    const estado = { perfil, mediciones: [], pagina: 1 };
    const periodo = leerPeriodo($historial("fecha-desde").value, $historial("fecha-hasta").value);
    await cargarPeriodo(logica, periodo, irA, estado);
    return estado;
}

function conectarCabecera(logica) {
    const enlacePanel = $historial("enlace-panel");
    enlacePanel.hidden = !rolesHistorial.tieneAccesoPanel(logica.usuarioActual());
    const botonMenu = $historial("boton-menu");
    botonMenu.addEventListener("click", () => {
        const abierto = $historial("menu-cuenta").classList.toggle("abierto");
        botonMenu.setAttribute("aria-expanded", String(abierto));
        botonMenu.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
    });
    for (const enlace of document.querySelectorAll("[data-salir]")) {
        enlace.addEventListener("click", evento => {
            evento.preventDefault();
            logica.cerrarSesion();
            window.location.assign("login.html");
        });
    }
}

async function iniciarHistorial() {
    const logica = crearLogicaCuenta();
    const irA = url => window.location.assign(url);
    conectarCabecera(logica);
    const estado = await cargarHistorial(logica, irA);
    if (!estado) return;

    $historial("formulario-periodo").addEventListener("submit", async evento => {
        evento.preventDefault();
        const periodo = leerPeriodo($historial("fecha-desde").value, $historial("fecha-hasta").value);
        await cargarPeriodo(logica, periodo, irA, estado);
    });
    $historial("pagina-anterior").addEventListener("click", () => {
        if (estado.pagina <= 1) return;
        estado.pagina--;
        pintarTabla(estado.mediciones, estado.pagina);
    });
    $historial("pagina-siguiente").addEventListener("click", () => {
        if (estado.pagina >= Math.ceil(estado.mediciones.length / MEDICIONES_POR_PAGINA)) return;
        estado.pagina++;
        pintarTabla(estado.mediciones, estado.pagina);
    });
}

if (typeof module !== "undefined") {
    module.exports = {
        MAX_HORAS_PERIODO, MEDICIONES_POR_PAGINA, leerPeriodo, datosGrafica,
        pintarGrafica, pintarTabla, pintarMediciones, cargarPeriodo, cargarHistorial
    };
} else {
    document.addEventListener("DOMContentLoaded", iniciarHistorial);
}
