// ------------------------------------------------------------
// incidencias.js · gestión de incidencias del panel (T044)
// Conversación completa con el usuario y mensajes tantas veces
// como haga falta (T043, T025)
// ------------------------------------------------------------

const enNodeIncidencias = typeof module !== "undefined" && module.exports;
const comunIncidencias = typeof module !== "undefined" ? require("./admin_comun") : window;
const TIPOS_INCIDENCIA = {
    sensor: "Sensor",
    datos: "Datos",
    cuenta: "Cuenta",
    otra: "Otra"
};
const ESTADOS_INCIDENCIA = {
    abierta: "Abierta",
    "en curso": "En curso",
    resuelta: "Resuelta"
};

// Cómo se llama en la conversación a quien escribió cada mensaje (T043)
const ROLES_MENSAJE = {
    administrador: "Administrador",
    tecnico: "Técnico",
    portador: "Portador",
    ciudadano: "Usuario"
};

const pantallaIncidencias = {
    incidencias: [],
    idSeleccionada: null,
    solicitudLista: 0,
    solicitudDetalle: 0
};

function mostrarAvisoIncidencias(id, texto) {
    const aviso = document.getElementById(id);
    aviso.textContent = texto;
    aviso.classList.toggle("oculto", !texto);
}

function formatearFechaIncidencia(fecha) {
    if (!fecha) return "Sin fecha";
    const fechaValida = new Date(fecha);
    if (Number.isNaN(fechaValida.getTime())) return "Sin fecha";
    return new Intl.DateTimeFormat("es-ES", {
        day: "2-digit", month: "2-digit", year: "numeric",
        hour: "2-digit", minute: "2-digit"
    }).format(fechaValida);
}

function crearBotonIncidencia(incidencia, seleccionada) {
    const elemento = document.createElement("li");
    elemento.className = "incidencia-lista-item";
    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "boton-incidencia";
    boton.dataset.id = String(incidencia.idIncidencia);
    boton.setAttribute("aria-current", String(seleccionada));

    const etiquetas = document.createElement("span");
    etiquetas.className = "fila-etiquetas";
    const tipo = document.createElement("span");
    tipo.className = "etiqueta-tipo";
    tipo.textContent = TIPOS_INCIDENCIA[incidencia.tipo] || incidencia.tipo;
    const estado = document.createElement("span");
    estado.className = "etiqueta-estado " + claseEstado(incidencia.estado);
    estado.textContent = ESTADOS_INCIDENCIA[incidencia.estado] || incidencia.estado;
    etiquetas.append(tipo, estado);
    // Lo último lo ha escrito el usuario y nadie le ha contestado (T025)
    if (incidencia.esperaRespuesta) {
        const sinResponder = document.createElement("span");
        sinResponder.className = "etiqueta-sin-responder";
        sinResponder.textContent = "Sin responder";
        etiquetas.insertBefore(sinResponder, estado);
    }

    const asunto = document.createElement("span");
    asunto.className = "asunto-lista";
    asunto.textContent = incidencia.asunto;
    const fecha = document.createElement("span");
    fecha.className = "fecha-lista";
    fecha.textContent = formatearFechaIncidencia(incidencia.fechaCreacion);
    boton.append(etiquetas, asunto, fecha);
    elemento.appendChild(boton);
    return elemento;
}

function pintarListaIncidencias() {
    const lista = document.getElementById("lista-incidencias");
    lista.replaceChildren();
    for (const incidencia of pantallaIncidencias.incidencias) {
        lista.appendChild(crearBotonIncidencia(
            incidencia, incidencia.idIncidencia === pantallaIncidencias.idSeleccionada));
    }
    document.getElementById("total-incidencias").textContent = String(pantallaIncidencias.incidencias.length);
    document.getElementById("sin-incidencias").classList.toggle("oculto", pantallaIncidencias.incidencias.length > 0);
}

async function cargarIncidencias(logica) {
    const solicitud = ++pantallaIncidencias.solicitudLista;
    mostrarAvisoIncidencias("aviso-error", "");
    mostrarAvisoIncidencias("aviso-ok", "");
    const resultado = await logica.obtenerIncidencias({
        estado: document.getElementById("filtro-estado").value,
        tipo: document.getElementById("filtro-tipo").value
    });
    if (solicitud !== pantallaIncidencias.solicitudLista) return;
    if (!resultado.correcto) {
        pantallaIncidencias.incidencias = [];
        pantallaIncidencias.idSeleccionada = null;
        pintarListaIncidencias();
        mostrarDetalleVacio();
        mostrarAvisoIncidencias("aviso-error", resultado.error);
        return;
    }

    pantallaIncidencias.incidencias = resultado.incidencias;
    const seleccionadaExiste = pantallaIncidencias.incidencias.some(
        incidencia => incidencia.idIncidencia === pantallaIncidencias.idSeleccionada);
    if (!seleccionadaExiste) {
        pantallaIncidencias.idSeleccionada = pantallaIncidencias.incidencias.length
            ? pantallaIncidencias.incidencias[0].idIncidencia : null;
    }
    pintarListaIncidencias();
    if (pantallaIncidencias.idSeleccionada === null) mostrarDetalleVacio();
    else await cargarDetalleIncidencia(logica, pantallaIncidencias.idSeleccionada);
}

function mostrarDetalleVacio() {
    document.getElementById("detalle-vacio").classList.remove("oculto");
    document.getElementById("detalle-contenido").classList.add("oculto");
}

function claseEstado(estado) {
    return estado === "en curso" ? "en-curso" : estado;
}

function pintarDetalleIncidencia(incidencia) {
    document.getElementById("detalle-vacio").classList.add("oculto");
    document.getElementById("detalle-contenido").classList.remove("oculto");
    document.getElementById("detalle-tipo").textContent = TIPOS_INCIDENCIA[incidencia.tipo] || incidencia.tipo;
    const estado = document.getElementById("detalle-estado");
    estado.textContent = ESTADOS_INCIDENCIA[incidencia.estado] || incidencia.estado;
    estado.className = "etiqueta-estado " + claseEstado(incidencia.estado);
    document.getElementById("asunto-incidencia").textContent = incidencia.asunto;
    document.getElementById("usuario-incidencia").textContent =
        [incidencia.usuario.nombre, incidencia.usuario.apellidos].filter(Boolean).join(" ");
    document.getElementById("correo-incidencia").textContent = incidencia.usuario.correo || "Sin correo";

    const sensor = incidencia.sensor;
    document.getElementById("sensor-incidencia").textContent = sensor
        ? [sensor.nombre, sensor.numeroSerie].filter(Boolean).join(" · ")
        : "Sin sensor asociado";
    document.getElementById("bateria-incidencia").textContent = sensor
        ? "Batería: " + (sensor.bateria === null || sensor.bateria === undefined ? "Sin dato" : sensor.bateria + "%")
        : "Batería: —";
    document.getElementById("conexion-incidencia").textContent = sensor
        ? "Última conexión: " + formatearFechaIncidencia(sensor.ultimaConexion)
        : "Última conexión: —";

    // El resto de la conversación llega aparte (pintarConversacion); mientras tanto ya se
    // ve lo que envió el usuario, que es su primer mensaje
    document.getElementById("lista-mensajes").replaceChildren(crearMensajeIncidencia(mensajeInicial(incidencia)));
    document.getElementById("numero-mensajes").textContent = "";
    document.getElementById("error-conversacion").classList.add("oculto");
    document.getElementById("nuevo-estado").value = incidencia.estado;
    document.getElementById("texto-respuesta").value = "";
    document.getElementById("error-respuesta").classList.add("oculto");
    actualizarBotonEnviar();
}

// ------------------------------------------------------------
// incidencia: IncidenciaGestion --> mensajeInicial() --> Mensaje      (T025)
// Lo que escribió el usuario al enviar la incidencia, como primer
// mensaje de la conversación (el servidor no lo repite en la lista).
// ------------------------------------------------------------
function mensajeInicial(incidencia) {
    return {
        idMensaje: "inicial", texto: incidencia.descripcion, fecha: incidencia.fechaCreacion,
        delUsuario: true, autor: { nombre: incidencia.usuario && incidencia.usuario.nombre, rol: "ciudadano" }
    };
}

// ------------------------------------------------------------
// incidencia: IncidenciaGestion --> respuestaAnterior() --> Mensaje   (T025)
// La última respuesta guardada en la incidencia, para las de antes de
// la conversación o si la conversación no se puede cargar.
// ------------------------------------------------------------
function respuestaAnterior(incidencia) {
    return {
        idMensaje: "respuesta", texto: incidencia.respuesta, fecha: incidencia.fechaRespuesta,
        delUsuario: false, autor: incidencia.responsable
    };
}

// ------------------------------------------------------------
// actualizarBotonEnviar()                                         (T025)
// «Enviar mensaje» si hay algo escrito; «Guardar estado» si solo se
// ha cambiado el estado.
// ------------------------------------------------------------
function actualizarBotonEnviar() {
    const incidencia = pantallaIncidencias.incidencias.find(
        item => item.idIncidencia === pantallaIncidencias.idSeleccionada);
    const hayTexto = document.getElementById("texto-respuesta").value.trim().length > 0;
    const cambiaEstado = Boolean(incidencia) && document.getElementById("nuevo-estado").value !== incidencia.estado;
    document.getElementById("boton-guardar-respuesta").textContent =
        !hayTexto && cambiaEstado ? "Guardar estado" : "Enviar mensaje";
}

async function cargarDetalleIncidencia(logica, idIncidencia) {
    pantallaIncidencias.idSeleccionada = idIncidencia;
    const solicitud = ++pantallaIncidencias.solicitudDetalle;
    pintarListaIncidencias();
    const resultado = await logica.obtenerIncidencia(idIncidencia);
    if (solicitud !== pantallaIncidencias.solicitudDetalle ||
        idIncidencia !== pantallaIncidencias.idSeleccionada) return;
    if (!resultado.correcto) {
        mostrarDetalleVacio();
        mostrarAvisoIncidencias("aviso-error", resultado.error);
        return;
    }
    pintarDetalleIncidencia(resultado.incidencia);

    const conversacion = await logica.obtenerMensajesIncidencia(idIncidencia);
    if (solicitud !== pantallaIncidencias.solicitudDetalle ||
        idIncidencia !== pantallaIncidencias.idSeleccionada) return;
    pintarConversacion(conversacion, resultado.incidencia);
}

// ------------------------------------------------------------
// mensaje: Mensaje --> etiquetaAutorMensaje() --> Text            (T043)
// «Lucía · Usuario» si lo escribió quien envió la incidencia;
// «Marc · Técnico» (o Administrador) si lo escribió el equipo.
// ------------------------------------------------------------
function etiquetaAutorMensaje(mensaje) {
    const autor = mensaje.autor;
    if (mensaje.delUsuario) {
        return (autor && autor.nombre ? autor.nombre + " · " : "") + ROLES_MENSAJE.ciudadano;
    }
    if (!autor) return "Equipo de soporte";
    return [autor.nombre, ROLES_MENSAJE[autor.rol] || "Equipo"].filter(Boolean).join(" · ");
}

// ------------------------------------------------------------
// mensaje: Mensaje --> crearMensajeIncidencia() --> <li>          (T043)
// ------------------------------------------------------------
function crearMensajeIncidencia(mensaje) {
    const elemento = document.createElement("li");
    elemento.className = "mensaje " + (mensaje.delUsuario ? "mensaje-usuario" : "mensaje-equipo");
    elemento.dataset.id = String(mensaje.idMensaje);

    const cabecera = document.createElement("div");
    cabecera.className = "cabecera-mensaje";
    const autor = document.createElement("strong");
    autor.textContent = etiquetaAutorMensaje(mensaje);
    const fecha = document.createElement("time");
    fecha.textContent = formatearFechaIncidencia(mensaje.fecha);
    cabecera.append(autor, fecha);

    const texto = document.createElement("p");
    texto.className = "texto-mensaje";
    texto.textContent = mensaje.texto;
    elemento.append(cabecera, texto);
    return elemento;
}

// ------------------------------------------------------------
// resultado: ResultadoMensajes, incidencia: IncidenciaGestion --> pintarConversacion()   (T043, T025)
//
// La conversación entera, de la más antigua a la más nueva: primero lo que
// envió el usuario y después todos los mensajes. Si la incidencia es de antes
// de la conversación (tiene respuesta pero ningún mensaje) o la conversación
// no se puede cargar, se enseña al menos la última respuesta del equipo.
// Baja hasta el último mensaje.
// ------------------------------------------------------------
function pintarConversacion(resultado, incidencia) {
    const lista = document.getElementById("lista-mensajes");
    const error = document.getElementById("error-conversacion");
    const mensajes = [mensajeInicial(incidencia)];
    if (resultado.correcto) mensajes.push(...resultado.mensajes);
    if ((!resultado.correcto || resultado.mensajes.length === 0) && incidencia.respuesta) {
        mensajes.push(respuestaAnterior(incidencia));
    }
    lista.replaceChildren(...mensajes.map(crearMensajeIncidencia));
    document.getElementById("numero-mensajes").textContent = "(" + mensajes.length + ")";

    error.classList.toggle("oculto", resultado.correcto);
    error.textContent = resultado.correcto ? "" : "No se ha podido cargar la conversación: " + resultado.error;
    lista.scrollTop = lista.scrollHeight;
}

async function enviarRespuestaIncidencia(evento, logica) {
    evento.preventDefault();
    const error = document.getElementById("error-respuesta");
    const boton = document.getElementById("boton-guardar-respuesta");
    const respuesta = document.getElementById("texto-respuesta").value.trim();
    const estado = document.getElementById("nuevo-estado").value;
    const incidencia = pantallaIncidencias.incidencias.find(
        item => item.idIncidencia === pantallaIncidencias.idSeleccionada);
    if (!incidencia) return;
    if (!respuesta && estado === incidencia.estado) {
        error.textContent = "Escribe un mensaje o cambia el estado antes de guardar.";
        error.classList.remove("oculto");
        return;
    }

    error.classList.add("oculto");
    boton.disabled = true;
    const cambios = { idIncidencia: incidencia.idIncidencia, estado };
    if (respuesta) cambios.respuesta = respuesta;
    const resultado = await logica.responderIncidencia(cambios);
    boton.disabled = false;
    if (!resultado.correcto) {
        error.textContent = resultado.error;
        error.classList.remove("oculto");
        return;
    }

    // Se vuelve a cargar todo (la lista, por si cambia el estado y deja de ser
    // «Sin responder», y la conversación con el mensaje nuevo) y se deja listo
    // para escribir otro mensaje
    await cargarIncidencias(logica);
    await comunIncidencias.actualizarContadorIncidencias(logica);
    mostrarAvisoIncidencias("aviso-ok", respuesta
        ? (resultado.modoDemo
            ? "Mensaje guardado en datos de prueba; no se envió correo."
            : "Mensaje enviado. También le llega por correo.")
        : "Se actualizó el estado de la incidencia.");
}

function iniciarPantallaIncidencias() {
    const logica = crearLogicaAdmin();
    const irA = url => window.location.assign(url);
    if (!comunIncidencias.comprobarAcceso(logica, irA)) return;
    comunIncidencias.conectarMenu(logica, irA);

    document.getElementById("filtro-estado").addEventListener("change", () => cargarIncidencias(logica));
    document.getElementById("filtro-tipo").addEventListener("change", () => cargarIncidencias(logica));
    document.getElementById("lista-incidencias").addEventListener("click", evento => {
        const boton = evento.target.closest(".boton-incidencia");
        if (boton) cargarDetalleIncidencia(logica, Number(boton.dataset.id));
    });
    const formulario = document.getElementById("formulario-respuesta");
    formulario.addEventListener("submit", evento => {
        enviarRespuestaIncidencia(evento, logica);
    });
    document.getElementById("texto-respuesta").addEventListener("input", actualizarBotonEnviar);
    document.getElementById("nuevo-estado").addEventListener("change", actualizarBotonEnviar);
    // Ctrl + Enter (o Cmd + Enter) envía el mensaje
    document.getElementById("texto-respuesta").addEventListener("keydown", evento => {
        if (evento.key === "Enter" && (evento.ctrlKey || evento.metaKey)) {
            evento.preventDefault();
            formulario.requestSubmit();
        }
    });
    cargarIncidencias(logica);
}

if (enNodeIncidencias) {
    module.exports = {
        pantallaIncidencias, formatearFechaIncidencia, crearBotonIncidencia,
        pintarListaIncidencias, cargarIncidencias, cargarDetalleIncidencia,
        pintarDetalleIncidencia, enviarRespuestaIncidencia, claseEstado,
        etiquetaAutorMensaje, crearMensajeIncidencia, pintarConversacion,
        mensajeInicial, respuestaAnterior, actualizarBotonEnviar
    };
} else {
    document.addEventListener("DOMContentLoaded", iniciarPantallaIncidencias);
}
