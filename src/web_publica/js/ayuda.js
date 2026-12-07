// ------------------------------------------------------------
// ayuda.js
// Controlador de la pantalla Ayuda (ayuda.html, T042 · H038).
// Gestiona las preguntas frecuentes, el formulario de incidencias
// y la lista de Mis incidencias con su estado y respuesta.
// Cada incidencia abre su conversación con el equipo y se puede
// contestar desde aquí, como en la app (T024 · H038).
// ------------------------------------------------------------

// Consultas de los roles (roles.js): globales en el navegador, require en Node
const rolesAyuda = typeof module !== "undefined" ? require("./roles") : window;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MENSAJE_MAXIMO = 2000;
const ROLES_EQUIPO = { tecnico: "Técnico", "técnico": "Técnico", administrador: "Administrador" };

// Conversaciones abiertas (siguen abiertas al recargar la lista) y la
// última petición de cada una, para que una respuesta lenta no pise
// a otra más nueva
const pantallaAyuda = { abiertas: new Set(), solicitudes: new Map() };

// --------------------------------------------------------
// isoString: Text, conHora: B --> formatearFecha() --> Text
// --------------------------------------------------------
function formatearFecha(isoString, conHora = false) {
    if (!isoString) return "";
    const fecha = new Date(isoString);
    if (isNaN(fecha.getTime())) return isoString;

    const dia = fecha.getDate();
    const mes = MESES[fecha.getMonth()];
    if (!conHora) return `${dia} ${mes}`;

    const horas = String(fecha.getHours()).padStart(2, "0");
    const minutos = String(fecha.getMinutes()).padStart(2, "0");
    return `${dia} ${mes} · ${horas}:${minutos}`;
}

// --------------------------------------------------------
// estado: Text --> textoEstado() --> { texto: Text, clase: Text }
// --------------------------------------------------------
function textoEstado(estado) {
    const est = (estado || "").toLowerCase().trim();
    if (est === "resuelta") {
        return { texto: "Resuelta", clase: "resuelta" };
    }
    if (est === "en curso" || est === "en_curso") {
        return { texto: "En curso", clase: "en-curso" };
    }
    return { texto: "Abierta", clase: "abierta" };
}

// --------------------------------------------------------
// tipo: Text --> textoTipo() --> Text
// --------------------------------------------------------
function textoTipo(tipo) {
    const t = (tipo || "").toLowerCase().trim();
    switch (t) {
        case "sensor": return "Sensor";
        case "datos": return "Mediciones";
        case "cuenta": return "Cuenta";
        default: return "Consulta";
    }
}

// --------------------------------------------------------
// datos: { asunto, descripcion } --> validarIncidencia() --> { valido: B, error: Text, campo: Text }
//
// Validación obligatoria: Con el mensaje vacío no se envía.
// --------------------------------------------------------
function validarIncidencia(datos) {
    const asunto = (datos.asunto || "").trim();
    const descripcion = (datos.descripcion || "").trim();

    if (!asunto) {
        return { valido: false, error: "Escribe un asunto para la incidencia", campo: "asunto" };
    }
    if (!descripcion) {
        return { valido: false, error: "Escribe un mensaje explicando tu incidencia", campo: "descripcion" };
    }
    return { valido: true, error: "", campo: "" };
}

// --------------------------------------------------------
// contenedor: HTMLElement, lista: [ Incidencia ], logica?: LogicaAyuda --> pintarIncidencias()
//
// Con logica, cada tarjeta tiene además «Ver conversación» para
// leer y contestar (T024).
// --------------------------------------------------------
function pintarIncidencias(contenedor, lista, logica) {
    contenedor.innerHTML = "";

    if (!lista || lista.length === 0) {
        const vacio = document.createElement("p");
        vacio.className = "sin-incidencias";
        vacio.id = "texto-sin-incidencias";
        vacio.textContent = "Aún no has enviado ninguna incidencia.";
        contenedor.appendChild(vacio);
        return;
    }

    const listaElemento = document.createElement("div");
    listaElemento.className = "lista-incidencias";

    for (const item of lista) {
        const est = textoEstado(item.estado);
        const tipoLabel = textoTipo(item.tipo);
        const fechaTxt = formatearFecha(item.fechaCreacion, true);

        const tarjeta = document.createElement("article");
        tarjeta.className = "tarjeta-incidencia";
        tarjeta.dataset.id = String(item.idIncidencia);

        // Cabecera de la tarjeta
        const cabecera = document.createElement("div");
        cabecera.className = "cabecera-incidencia";

        const tipoYFecha = document.createElement("div");
        tipoYFecha.className = "tipo-y-fecha";
        tipoYFecha.innerHTML = `<span class="etiqueta-tipo">${tipoLabel}</span><span>${fechaTxt}</span>`;

        const badgeEstado = document.createElement("span");
        badgeEstado.className = `etiqueta-estado ${est.clase}`;
        badgeEstado.textContent = est.texto;

        cabecera.appendChild(tipoYFecha);
        cabecera.appendChild(badgeEstado);

        // Asunto y descripción
        const asunto = document.createElement("h3");
        asunto.className = "asunto-incidencia";
        asunto.textContent = item.asunto;

        const desc = document.createElement("p");
        desc.className = "descripcion-incidencia";
        desc.textContent = item.descripcion;

        tarjeta.appendChild(cabecera);
        tarjeta.appendChild(asunto);
        tarjeta.appendChild(desc);

        // Bloque de respuesta o aviso de pendiente
        if (item.respuesta) {
            const respBloque = document.createElement("div");
            respBloque.className = "bloque-respuesta";

            const respCabecera = document.createElement("div");
            respCabecera.className = "cabecera-respuesta";

            const nombreResp = item.responsable && item.responsable.nombre
                ? `${item.responsable.nombre} (${item.responsable.rol || "soporte"})`
                : "Equipo de soporte";
            const fechaResp = item.fechaRespuesta ? ` · ${formatearFecha(item.fechaRespuesta)}` : "";

            respCabecera.textContent = `Respuesta de ${nombreResp}${fechaResp}`;

            const respTexto = document.createElement("p");
            respTexto.className = "texto-respuesta";
            respTexto.textContent = item.respuesta;

            respBloque.appendChild(respCabecera);
            respBloque.appendChild(respTexto);
            tarjeta.appendChild(respBloque);
        } else {
            const pendiente = document.createElement("p");
            pendiente.className = "pendiente-respuesta";
            pendiente.textContent = "⏳ Tu incidencia está siendo revisada por nuestro equipo técnico.";
            tarjeta.appendChild(pendiente);
        }

        if (logica) tarjeta.append(...crearZonaConversacion(item, logica));
        listaElemento.appendChild(tarjeta);
    }

    contenedor.appendChild(listaElemento);
}

// --------------------------------------------------------
// mensaje: Mensaje --> etiquetaAutor() --> Text                    (T024)
// «Tú» para lo que escribe el usuario; del equipo, su nombre y
// su rol.
// --------------------------------------------------------
function etiquetaAutor(mensaje) {
    if (mensaje.delUsuario) return "Tú";
    if (!mensaje.autor || !mensaje.autor.nombre) return "Equipo de soporte";
    const rol = ROLES_EQUIPO[(mensaje.autor.rol || "").toLowerCase()] || "Equipo";
    return mensaje.autor.nombre + " · " + rol;
}

// --------------------------------------------------------
// mensaje: Mensaje --> crearMensaje() --> HTMLLIElement            (T024)
// Todo como texto, nunca como HTML.
// --------------------------------------------------------
function crearMensaje(mensaje) {
    const li = document.createElement("li");
    li.className = "mensaje " + (mensaje.delUsuario ? "mensaje-tuyo" : "mensaje-equipo");

    const cabecera = document.createElement("div");
    cabecera.className = "cabecera-mensaje";
    const autor = document.createElement("strong");
    autor.textContent = etiquetaAutor(mensaje);
    const hora = document.createElement("time");
    hora.dateTime = mensaje.fecha || "";
    hora.textContent = formatearFecha(mensaje.fecha, true);
    cabecera.append(autor, hora);

    const texto = document.createElement("p");
    texto.className = "texto-mensaje";
    texto.textContent = mensaje.texto;

    li.append(cabecera, texto);
    return li;
}

// --------------------------------------------------------
// incidencia: Incidencia, resultado: ResultadoMensajes --> mensajesConversacion() --> [ Mensaje ]   (T024)
//
// La conversación entera: lo que escribió el usuario al enviarla
// es el primer mensaje. Si no hay mensajes (incidencias de antes de
// la conversación) o no se han podido cargar, sale al menos la
// última respuesta del equipo.
// --------------------------------------------------------
function mensajesConversacion(incidencia, resultado) {
    const mensajes = [{
        idMensaje: "inicial", texto: incidencia.descripcion, fecha: incidencia.fechaCreacion, delUsuario: true, autor: null
    }];
    if (resultado.correcto) mensajes.push(...resultado.mensajes);
    if ((!resultado.correcto || resultado.mensajes.length === 0) && incidencia.respuesta) {
        mensajes.push({
            idMensaje: "respuesta", texto: incidencia.respuesta, fecha: incidencia.fechaRespuesta,
            delUsuario: false, autor: incidencia.responsable
        });
    }
    return mensajes;
}

// --------------------------------------------------------
// incidencia: Incidencia, logica: LogicaAyuda --> crearZonaConversacion() --> [ HTMLElement ]   (T024)
//
// El botón «Ver conversación» y, oculta debajo, la conversación con
// el campo para contestar.
// --------------------------------------------------------
function crearZonaConversacion(incidencia, logica) {
    const id = incidencia.idIncidencia;

    const boton = document.createElement("button");
    boton.type = "button";
    boton.className = "boton-conversacion";
    boton.id = "boton-conversacion-" + id;
    boton.setAttribute("aria-expanded", "false");
    boton.setAttribute("aria-controls", "conversacion-" + id);
    boton.textContent = "Ver conversación y responder";
    boton.addEventListener("click", () => alternarConversacion(id, logica));

    const zona = document.createElement("div");
    zona.className = "conversacion-incidencia oculto";
    zona.id = "conversacion-" + id;

    const lista = document.createElement("ol");
    lista.className = "lista-mensajes";
    lista.setAttribute("aria-live", "polite");
    lista.setAttribute("aria-label", "Conversación de la incidencia");

    const error = document.createElement("p");
    error.className = "aviso-error error-conversacion oculto";
    error.setAttribute("role", "alert");

    const formulario = document.createElement("form");
    formulario.className = "formulario-mensaje";
    formulario.noValidate = true;

    const etiqueta = document.createElement("label");
    etiqueta.htmlFor = "texto-mensaje-" + id;
    etiqueta.textContent = "Responder al equipo";

    const texto = document.createElement("textarea");
    texto.id = "texto-mensaje-" + id;
    texto.className = "campo campo-texto texto-nuevo-mensaje";
    texto.rows = 3;
    texto.maxLength = MENSAJE_MAXIMO;
    texto.placeholder = "Escribe tu mensaje";
    // Ctrl + Enter (o Cmd + Enter) envía
    texto.addEventListener("keydown", evento => {
        if (evento.key === "Enter" && (evento.ctrlKey || evento.metaKey)) {
            evento.preventDefault();
            formulario.requestSubmit();
        }
    });

    const nota = document.createElement("p");
    nota.className = "nota-mensaje";
    nota.textContent = incidencia.estado === "resuelta"
        ? "Esta incidencia está resuelta. Si vuelves a escribir, se abrirá otra vez."
        : "El técnico verá tu mensaje en el panel y te contestará aquí y por correo.";

    const errorMensaje = document.createElement("p");
    errorMensaje.className = "aviso-error error-mensaje oculto";
    errorMensaje.setAttribute("role", "alert");

    const exito = document.createElement("p");
    exito.className = "aviso-exito exito-mensaje oculto";
    exito.setAttribute("role", "status");
    exito.textContent = "Mensaje enviado.";

    const enviar = document.createElement("button");
    enviar.type = "submit";
    enviar.className = "boton boton-enviar-mensaje";
    enviar.textContent = "Enviar mensaje";

    formulario.append(etiqueta, texto, nota, errorMensaje, exito, enviar);
    formulario.addEventListener("submit", evento => enviarMensajeFormulario(evento, logica, id));

    zona.append(lista, error, formulario);
    zona.incidencia = incidencia;
    return [boton, zona];
}

// --------------------------------------------------------
// id_incidencia: N, logica: LogicaAyuda --> alternarConversacion()   (T024)
// --------------------------------------------------------
async function alternarConversacion(id_incidencia, logica) {
    if (pantallaAyuda.abiertas.has(id_incidencia)) {
        cerrarConversacion(id_incidencia);
        return;
    }
    await abrirConversacion(id_incidencia, logica);
}

// --------------------------------------------------------
// id_incidencia: N --> cerrarConversacion()                         (T024)
// --------------------------------------------------------
function cerrarConversacion(id_incidencia) {
    pantallaAyuda.abiertas.delete(id_incidencia);
    const zona = document.getElementById("conversacion-" + id_incidencia);
    const boton = document.getElementById("boton-conversacion-" + id_incidencia);
    if (zona) {
        zona.classList.add("oculto");
        zona.closest(".tarjeta-incidencia").classList.remove("con-conversacion");
    }
    if (boton) {
        boton.setAttribute("aria-expanded", "false");
        boton.textContent = "Ver conversación y responder";
    }
}

// --------------------------------------------------------
// id_incidencia: N, logica: LogicaAyuda --> abrirConversacion()     (T024)
//
// Enseña la conversación (en cuanto se abre ya se ve lo que escribió
// el usuario) y pide el resto al servidor. Baja hasta el último
// mensaje.
// --------------------------------------------------------
async function abrirConversacion(id_incidencia, logica) {
    const zona = document.getElementById("conversacion-" + id_incidencia);
    const boton = document.getElementById("boton-conversacion-" + id_incidencia);
    if (!zona) return;
    const incidencia = zona.incidencia;

    pantallaAyuda.abiertas.add(id_incidencia);
    zona.classList.remove("oculto");
    zona.closest(".tarjeta-incidencia").classList.add("con-conversacion");
    if (boton) {
        boton.setAttribute("aria-expanded", "true");
        boton.textContent = "Ocultar conversación";
    }

    const lista = zona.querySelector(".lista-mensajes");
    const error = zona.querySelector(".error-conversacion");
    lista.replaceChildren(crearMensaje(mensajesConversacion(incidencia, { correcto: true, mensajes: [] })[0]));

    const solicitud = (pantallaAyuda.solicitudes.get(id_incidencia) || 0) + 1;
    pantallaAyuda.solicitudes.set(id_incidencia, solicitud);
    const resultado = await logica.obtenerMensajes(id_incidencia);
    if (pantallaAyuda.solicitudes.get(id_incidencia) !== solicitud || !document.body.contains(zona)) return;

    lista.replaceChildren(...mensajesConversacion(incidencia, resultado).map(crearMensaje));
    error.classList.toggle("oculto", resultado.correcto);
    error.textContent = resultado.correcto ? "" : "No se ha podido cargar la conversación: " + resultado.error;
    lista.scrollTop = lista.scrollHeight;
}

// --------------------------------------------------------
// evento: Event, logica: LogicaAyuda, id_incidencia: N --> enviarMensajeFormulario() --> B   (T024)
//
// Con el mensaje vacío no se envía. Al enviarlo se vuelve a cargar la
// lista (por si la incidencia resuelta se ha vuelto a abrir) con la
// conversación abierta y el mensaje nuevo al final.
// --------------------------------------------------------
async function enviarMensajeFormulario(evento, logica, id_incidencia) {
    if (evento) evento.preventDefault();
    const zona = document.getElementById("conversacion-" + id_incidencia);
    if (!zona) return false;
    const campo = zona.querySelector(".texto-nuevo-mensaje");
    const error = zona.querySelector(".error-mensaje");
    const boton = zona.querySelector(".boton-enviar-mensaje");

    error.classList.add("oculto");
    campo.classList.remove("error");
    const texto = campo.value.trim();
    if (!texto) {
        error.textContent = "Escribe un mensaje antes de enviarlo.";
        error.classList.remove("oculto");
        campo.classList.add("error");
        campo.focus();
        return false;
    }

    boton.disabled = true;
    const resultado = await logica.enviarMensaje(id_incidencia, texto);
    boton.disabled = false;
    if (!resultado.correcto) {
        error.textContent = resultado.error || "No se ha podido enviar el mensaje.";
        error.classList.remove("oculto");
        return false;
    }

    pantallaAyuda.abiertas.add(id_incidencia);
    await cargarMisIncidencias(logica);
    const zonaNueva = document.getElementById("conversacion-" + id_incidencia);
    if (zonaNueva) {
        zonaNueva.querySelector(".exito-mensaje").classList.remove("oculto");
        zonaNueva.querySelector(".texto-nuevo-mensaje").focus();
    }
    return true;
}

// --------------------------------------------------------
// logica: LogicaAyudaFake | LogicaAyudaReal --> cargarMisIncidencias()
//
// Las conversaciones que estaban abiertas se vuelven a abrir (T024).
// --------------------------------------------------------
async function cargarMisIncidencias(logica) {
    const contenedor = document.getElementById("contenedor-mis-incidencias");
    if (!contenedor) return;

    const usuario = logica.usuarioActual();
    const avisoSinSesion = document.getElementById("aviso-sin-sesion");

    if (!usuario) {
        if (avisoSinSesion) avisoSinSesion.classList.remove("oculto");
        contenedor.innerHTML = '<p class="sin-incidencias" id="texto-sin-sesion">Inicia sesión para consultar tus incidencias y respuestas de soporte.</p>';
        return;
    }

    if (avisoSinSesion) avisoSinSesion.classList.add("oculto");

    const resultado = await logica.obtenerMisIncidencias();
    if (!resultado.correcto) {
        contenedor.innerHTML = `<p class="aviso-error">${resultado.error || "Error al cargar incidencias"}</p>`;
        return;
    }

    pintarIncidencias(contenedor, resultado.incidencias, logica);
    const abiertas = [...pantallaAyuda.abiertas];
    pantallaAyuda.abiertas.clear();
    await Promise.all(abiertas.map(id => abrirConversacion(id, logica)));
}

// --------------------------------------------------------
// evento: Event, logica: LogicaAyuda --> enviarIncidenciaFormulario()
// --------------------------------------------------------
async function enviarIncidenciaFormulario(evento, logica) {
    if (evento) evento.preventDefault();

    const campoAsunto = document.getElementById("asunto-incidencia");
    const campoDesc = document.getElementById("descripcion-incidencia");
    const campoTipo = document.getElementById("tipo-incidencia");
    const errorMsg = document.getElementById("error-formulario");
    const exitoMsg = document.getElementById("exito-formulario");
    const botonEnviar = document.getElementById("boton-enviar");

    if (errorMsg) errorMsg.classList.add("oculto");
    if (exitoMsg) exitoMsg.classList.add("oculto");
    if (campoAsunto) campoAsunto.classList.remove("error");
    if (campoDesc) campoDesc.classList.remove("error");

    const asunto = campoAsunto ? campoAsunto.value : "";
    const descripcion = campoDesc ? campoDesc.value : "";
    const tipo = campoTipo ? campoTipo.value : "otra";

    // Validación obligatoria: Con el mensaje vacío no se envía
    const validacion = validarIncidencia({ asunto, descripcion });
    if (!validacion.valido) {
        if (errorMsg) {
            errorMsg.textContent = validacion.error;
            errorMsg.classList.remove("oculto");
        }
        if (validacion.campo === "asunto" && campoAsunto) {
            campoAsunto.classList.add("error");
            campoAsunto.focus();
        } else if (validacion.campo === "descripcion" && campoDesc) {
            campoDesc.classList.add("error");
            campoDesc.focus();
        }
        return false;
    }

    if (botonEnviar) botonEnviar.disabled = true;

    const resultado = await logica.crearIncidencia({ tipo, asunto, descripcion });

    if (botonEnviar) botonEnviar.disabled = false;

    if (!resultado.correcto) {
        if (errorMsg) {
            errorMsg.textContent = resultado.error || "No se ha podido enviar la incidencia.";
            errorMsg.classList.remove("oculto");
        }
        return false;
    }

    // Éxito: limpiar campos y recargar lista
    if (campoAsunto) campoAsunto.value = "";
    if (campoDesc) campoDesc.value = "";
    if (exitoMsg) exitoMsg.classList.remove("oculto");

    await cargarMisIncidencias(logica);
    return true;
}

// --------------------------------------------------------
// iniciarPantallaAyuda()
// --------------------------------------------------------
function iniciarPantallaAyuda() {
    const logica = typeof crearLogicaAyuda === "function" ? crearLogicaAyuda() : new LogicaAyudaFake();

    // Conectar menú responsive
    const botonMenu = document.getElementById("boton-menu-inicio");
    const menu = document.getElementById("menu-inicio");
    if (botonMenu && menu) {
        botonMenu.addEventListener("click", () => {
            const abierto = menu.classList.toggle("abierto");
            botonMenu.setAttribute("aria-expanded", String(abierto));
            botonMenu.setAttribute("aria-label", abierto ? "Cerrar menú" : "Abrir menú");
        });
    }

    // Conectar estado de usuario en cabecera
    const usuario = logica.usuarioActual();
    const botonAcceder = document.getElementById("boton-acceder");
    if (botonAcceder) {
        if (usuario) {
            const esAdmin = rolesAyuda.tieneAccesoPanel(usuario);
            botonAcceder.textContent = esAdmin ? "Panel" : "Mi cuenta";
            botonAcceder.href = esAdmin ? "../web_admin/panel_nodos.html" : "mi_cuenta.html";
        } else {
            botonAcceder.textContent = "Acceder";
            botonAcceder.href = "login.html";
        }
    }

    // Conectar formulario
    const formulario = document.getElementById("formulario-incidencia");
    if (formulario) {
        formulario.addEventListener("submit", evento => enviarIncidenciaFormulario(evento, logica));
    }

    // Cargar incidencias al entrar
    cargarMisIncidencias(logica);
}

if (typeof module !== "undefined") {
    module.exports = {
        formatearFecha,
        textoEstado,
        textoTipo,
        validarIncidencia,
        pintarIncidencias,
        cargarMisIncidencias,
        enviarIncidenciaFormulario,
        pantallaAyuda,
        etiquetaAutor,
        crearMensaje,
        mensajesConversacion,
        alternarConversacion,
        abrirConversacion,
        cerrarConversacion,
        enviarMensajeFormulario
    };
} else {
    document.addEventListener("DOMContentLoaded", iniciarPantallaAyuda);
}
