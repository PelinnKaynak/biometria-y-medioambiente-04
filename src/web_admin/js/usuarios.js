// ------------------------------------------------------------
// usuarios.js
// Controlador de la gestión de usuarios (usuarios.html, T029).
// Lista los usuarios por tipo, permite crear cuentas de
// técnico y administrador, cambiar el rol, dar de baja y
// enviar un aviso por correo a los seleccionados (T007).
// Muestra la última conexión de cada usuario y la lista se
// ordena pulsando en las columnas (T006).
// ------------------------------------------------------------

const enNodeUsuarios = typeof module !== "undefined";
const comunUsuarios = enNodeUsuarios ? require("./admin_comun") : window;
const reglasUsuarios = enNodeUsuarios ? require("../../web_publica/js/validacion") : window;
const formatoUsuarios = enNodeUsuarios ? require("./nodos") : window;

const USUARIOS_POR_PAGINA = 10;
const PATRON_NOMBRE = /^\p{L}+([ '’-]\p{L}+)*$/u;
const TEXTO_ROL = { portador: "Portador", tecnico: "Técnico", administrador: "Administrador", ciudadano: "Ciudadano" };
const TEXTO_ESTADO = { activo: "Activo", pendiente: "Pendiente", baja: "De baja" };
// Aviso por correo (T007): mismos límites que el servidor
const ASUNTO_AVISO_MAXIMO = 120;
const MENSAJE_AVISO_MAXIMO = 2000;
// Mensajes de ejemplo para no empezar de cero (lo que pidió el product owner)
const PLANTILLAS_AVISO = {
    "sin-medir": {
        asunto: "Hace tiempo que no recibimos datos de tu sensor",
        mensaje: "Hola:\n\nHemos visto que tu sensor lleva un tiempo sin enviar mediciones. " +
            "¿Sigues usándolo? Si tienes algún problema con él o con la app, cuéntanoslo y te ayudamos.\n\n" +
            "Gracias por ayudarnos a medir el aire de la ciudad."
    },
    "devolver": {
        asunto: "Devolución de tu sensor AERIS",
        mensaje: "Hola:\n\nComo hace tiempo que no usas tu sensor, te pedimos que lo devuelvas " +
            "para que otra persona pueda seguir midiendo. Responde a este correo o escríbenos " +
            "desde Ayuda y te diremos cómo hacerlo.\n\nGracias por tu colaboración."
    }
};

// Orden de la lista (T006). Al pulsar una columna nueva se
// empieza por lo más útil: nombre de la A a la Z y fechas de la
// más reciente a la más antigua. Si se vuelve a pulsar, se da
// la vuelta.
const SENTIDO_INICIAL = { nombre: "asc", conexion: "desc", alta: "desc" };
const TEXTO_ORDEN = {
    nombre: { asc: "de la A a la Z", desc: "de la Z a la A" },
    conexion: { asc: "primero quien lleva más tiempo sin conectarse", desc: "primero quien se ha conectado hace poco" },
    alta: { asc: "primero las altas más antiguas", desc: "primero las altas más recientes" }
};
// A partir de estos días sin conectarse la fecha sale en rojo
const DIAS_CONEXION_ANTIGUA = 30;
const MINUTO_MS = 60000;
const HORA_MS = 60 * MINUTO_MS;
const DIA_MS = 24 * HORA_MS;

const pantalla = {
    filtro: {
        busqueda: "", grupo: "todos", estado: "todos", orden: "alta", sentido: "desc",
        pagina: 1, porPagina: USUARIOS_POR_PAGINA
    },
    total: 0,
    seleccionados: new Set()
};

// --------------------------------------------------------
// fecha_iso: Text --> formatearFecha() --> Text
//
// "2026-09-12T08:00:00Z" → "12/09/2026"
// --------------------------------------------------------
function formatearFecha(fecha_iso) {
    const fecha = new Date(fecha_iso);
    const dos = n => String(n).padStart(2, "0");
    return dos(fecha.getDate()) + "/" + dos(fecha.getMonth() + 1) + "/" + fecha.getFullYear();
}

// --------------------------------------------------------
// fecha_iso: Text | null, ahora: Date --> formatearConexion()
//   --> ( texto: Text, antigua: B, completa: Text )
//
// Última conexión en corto: "Ahora mismo", "Hace 5 min",
// "Hace 3 h", "Hace 1 día", "Hace 12 días" y, pasado un mes,
// la fecha. Sin fecha: "Nunca". antigua es true si hace más
// de 30 días o nunca; completa lleva también la hora (para el
// title de la celda).
// --------------------------------------------------------
function formatearConexion(fecha_iso, ahora = new Date()) {
    if (!fecha_iso) return { texto: "Nunca", antigua: true, completa: "No se ha conectado nunca" };
    const fecha = new Date(fecha_iso);
    const pasado = Math.max(0, ahora - fecha);
    const dos = n => String(n).padStart(2, "0");
    const completa = formatearFecha(fecha_iso) + " a las " + dos(fecha.getHours()) + ":" + dos(fecha.getMinutes());
    const dias = Math.floor(pasado / DIA_MS);
    let texto;
    if (pasado < MINUTO_MS) texto = "Ahora mismo";
    else if (pasado < HORA_MS) texto = "Hace " + Math.floor(pasado / MINUTO_MS) + " min";
    else if (pasado < DIA_MS) texto = "Hace " + Math.floor(pasado / HORA_MS) + " h";
    else if (dias <= DIAS_CONEXION_ANTIGUA) texto = dias === 1 ? "Hace 1 día" : "Hace " + dias + " días";
    else texto = formatearFecha(fecha_iso);
    return { texto, antigua: dias > DIAS_CONEXION_ANTIGUA, completa };
}

// --------------------------------------------------------
// datos: NuevoUsuario --> validarNuevoUsuario()
//                     --> errores: [ ErrorCampo ]
//
// Nombre y apellidos: solo letras (con tildes), separadas por
// un espacio, guion o apóstrofo, como en el servidor y la app.
// Correo: las reglas de web_publica/js/validacion.js.
// Rol: técnico o administrador.
// --------------------------------------------------------
function validarNuevoUsuario(datos) {
    const errores = [];
    if (!PATRON_NOMBRE.test(datos.nombre.trim())) {
        errores.push({ campo: "nuevo-nombre", mensaje: "Escribe un nombre válido (solo letras)" });
    }
    if (!PATRON_NOMBRE.test(datos.apellidos.trim())) {
        errores.push({ campo: "nuevo-apellidos", mensaje: "Escribe unos apellidos válidos (solo letras)" });
    }
    const errorCorreo = reglasUsuarios.errorCorreo(datos.correo);
    if (errorCorreo) errores.push({ campo: "nuevo-correo", mensaje: errorCorreo });
    if (!["tecnico", "administrador"].includes(datos.rol)) {
        errores.push({ campo: "nuevo-rol", mensaje: "Elige técnico o administrador" });
    }
    return errores;
}

// --------------------------------------------------------
// datos: { asunto: Text, mensaje: Text } --> validarAviso()
//                                        --> errores: [ ErrorCampo ]
//
// Asunto y mensaje obligatorios, con los mismos límites que
// el servidor (120 y 2000 caracteres sin contar espacios al
// principio y al final).
// --------------------------------------------------------
function validarAviso(datos) {
    const errores = [];
    const asunto = datos.asunto.trim();
    const mensaje = datos.mensaje.trim();
    if (asunto.length === 0) {
        errores.push({ campo: "aviso-asunto", mensaje: "Escribe el asunto del aviso" });
    } else if (asunto.length > ASUNTO_AVISO_MAXIMO) {
        errores.push({ campo: "aviso-asunto", mensaje: "El asunto puede tener " + ASUNTO_AVISO_MAXIMO + " caracteres como máximo" });
    }
    if (mensaje.length === 0) {
        errores.push({ campo: "aviso-mensaje", mensaje: "Escribe el mensaje del aviso" });
    } else if (mensaje.length > MENSAJE_AVISO_MAXIMO) {
        errores.push({ campo: "aviso-mensaje", mensaje: "El mensaje puede tener " + MENSAJE_AVISO_MAXIMO + " caracteres como máximo" });
    }
    return errores;
}

// --------------------------------------------------------
// conteo: ConteoUsuarios --> pintarConteo()
// --------------------------------------------------------
function pintarConteo(conteo) {
    for (const grupo of ["todos", "portadores", "premium", "administradores", "tecnicos"]) {
        document.getElementById("conteo-" + grupo).textContent =
            "(" + formatoUsuarios.formatearNumero(conteo[grupo]) + ")";
    }
}

// --------------------------------------------------------
// usuario: UsuarioAdmin, id_actual: N --> crearFilaUsuario()
//                                     --> Elemento
//
// Crea la fila con la casilla de selección, el nombre y el
// correo, el selector de rol, el nodo, el estado y la fecha de
// alta. El propio administrador y los usuarios de baja no se
// pueden seleccionar ni cambiar de rol.
// --------------------------------------------------------
function crearFilaUsuario(usuario, id_actual) {
    const fila = document.createElement("li");
    fila.className = "fila-usuario";
    fila.dataset.id = usuario.idUsuario;
    const bloqueado = usuario.idUsuario === id_actual || usuario.estado === "baja";
    if (usuario.estado === "baja") fila.classList.add("de-baja");

    const casilla = document.createElement("input");
    casilla.type = "checkbox";
    casilla.className = "casilla";
    casilla.disabled = bloqueado;
    casilla.checked = pantalla.seleccionados.has(usuario.idUsuario);
    casilla.setAttribute("aria-label", "Seleccionar a " + usuario.nombre + " " + usuario.apellidos);

    const persona = document.createElement("span");
    persona.className = "celda-persona";
    const nombre = document.createElement("strong");
    nombre.textContent = usuario.nombre + " " + usuario.apellidos;
    const correo = document.createElement("span");
    correo.className = "correo";
    correo.textContent = usuario.correo;
    persona.append(nombre, correo);

    const celdaRol = document.createElement("span");
    celdaRol.className = "celda-rol";
    const selector = document.createElement("select");
    selector.className = "selector-rol";
    selector.disabled = bloqueado;
    selector.setAttribute("aria-label", "Rol de " + usuario.nombre);
    // Ciudadano: cuenta sin sensor ni permisos (se registró y aún no ha vinculado)
    for (const rol of ["ciudadano", "portador", "tecnico", "administrador"]) {
        const opcion = new Option(TEXTO_ROL[rol], rol, false, usuario.rol === rol);
        selector.add(opcion);
    }
    selector.dataset.rolAnterior = usuario.rol;
    celdaRol.appendChild(selector);
    if (usuario.premium) {
        const premium = document.createElement("span");
        premium.className = "etiqueta etiqueta-premium";
        premium.textContent = "Premium";
        celdaRol.appendChild(premium);
    }

    const nodo = document.createElement("span");
    nodo.className = "celda-nodo";
    nodo.textContent = usuario.nodo || "Sin nodo";

    const estado = document.createElement("span");
    estado.className = "celda-estado";
    estado.innerHTML = '<span class="etiqueta etiqueta-' + usuario.estado + '"></span>';
    estado.firstChild.textContent = TEXTO_ESTADO[usuario.estado] || usuario.estado;

    const conexion = document.createElement("span");
    const ultima = formatearConexion(usuario.ultimaConexion);
    conexion.className = "celda-conexion" + (ultima.antigua ? " conexion-antigua" : "");
    conexion.textContent = ultima.texto;
    conexion.title = ultima.completa;

    const alta = document.createElement("span");
    alta.className = "celda-alta";
    alta.textContent = formatearFecha(usuario.fechaAlta);

    fila.append(casilla, persona, celdaRol, nodo, estado, conexion, alta);
    return fila;
}

// --------------------------------------------------------
// actualizarSeleccion()
//
// Escribe cuántos usuarios hay seleccionados y activa los
// botones «Enviar aviso» y «Dar de baja» solo si hay alguno.
// --------------------------------------------------------
function actualizarSeleccion() {
    const n = pantalla.seleccionados.size;
    document.getElementById("texto-seleccion").textContent =
        n === 0 ? "Ningún usuario seleccionado" : n === 1 ? "1 seleccionado" : n + " seleccionados";
    document.getElementById("boton-baja").disabled = n === 0;
    document.getElementById("boton-aviso").disabled = n === 0;
}

// --------------------------------------------------------
// usuarios: [ UsuarioAdmin ], id_actual: N, anadir: B
//   --> pintarListaUsuarios()
// --------------------------------------------------------
function pintarListaUsuarios(usuarios, id_actual, anadir) {
    const lista = document.getElementById("lista-usuarios");
    if (!anadir) lista.innerHTML = "";
    for (const usuario of usuarios) {
        lista.appendChild(crearFilaUsuario(usuario, id_actual));
    }
    document.getElementById("sin-resultados").classList.toggle("oculto", lista.children.length > 0);
}

// --------------------------------------------------------
// pintarPaginacionUsuarios()
// --------------------------------------------------------
function pintarPaginacionUsuarios() {
    const { pagina, porPagina } = pantalla.filtro;
    const total = pantalla.total;
    const hayMas = pagina * porPagina < total;
    const desde = total === 0 ? 0 : (pagina - 1) * porPagina + 1;
    const hasta = Math.min(pagina * porPagina, total);

    document.getElementById("texto-paginacion").textContent =
        total === 0 ? "0 de 0" : desde + "-" + hasta + " de " + formatoUsuarios.formatearNumero(total);
    document.getElementById("boton-anterior").disabled = pagina <= 1;
    document.getElementById("boton-siguiente").disabled = !hayMas;
    document.getElementById("boton-ver-mas").classList.toggle("oculto", !hayMas);
}

// --------------------------------------------------------
// pintarOrden()
//
// Marca la columna por la que está ordenada la lista con su
// flecha (↑ de menos a más, ↓ de más a menos), y pone el
// mismo orden en el desplegable del móvil.
// --------------------------------------------------------
function pintarOrden() {
    const { orden, sentido } = pantalla.filtro;
    for (const boton of document.querySelectorAll(".boton-orden")) {
        const activa = boton.dataset.orden === orden;
        boton.classList.toggle("activa", activa);
        boton.querySelector(".flecha-orden").textContent = activa ? (sentido === "asc" ? "↑" : "↓") : "";
        const columna = boton.firstChild.textContent;
        boton.setAttribute("aria-label", activa
            ? columna + ": ordenado " + TEXTO_ORDEN[orden][sentido] + ". Pulsa para darle la vuelta"
            : "Ordenar por " + columna.toLowerCase());
    }
    const movil = document.getElementById("orden-movil");
    if (movil) movil.value = orden + ":" + sentido;
}

// --------------------------------------------------------
// orden: Text, sentido: Text | undefined --> cambiarOrden()
//
// Sin sentido (al pulsar una columna): si ya estaba ordenada
// por esa columna le da la vuelta; si no, usa su sentido
// inicial. No recarga: eso lo hace quien la llama.
// --------------------------------------------------------
function cambiarOrden(orden, sentido) {
    const filtro = pantalla.filtro;
    if (sentido) filtro.sentido = sentido;
    else if (filtro.orden === orden) filtro.sentido = filtro.sentido === "asc" ? "desc" : "asc";
    else filtro.sentido = SENTIDO_INICIAL[orden];
    filtro.orden = orden;
    pintarOrden();
}

// --------------------------------------------------------
// mensaje: Text, tipo: Text --> mostrarAviso()
//
// tipo "ok" muestra el aviso verde y "error" el rojo. Un
// mensaje vacío lo esconde.
// --------------------------------------------------------
function mostrarAviso(mensaje, tipo) {
    const ok = document.getElementById("aviso-ok");
    const error = document.getElementById("aviso-error");
    ok.classList.add("oculto");
    error.classList.add("oculto");
    if (!mensaje) return;
    const aviso = tipo === "ok" ? ok : error;
    aviso.textContent = mensaje;
    aviso.classList.remove("oculto");
}

// --------------------------------------------------------
// logica: LogicaAdmin, anadir: B --> cargarUsuarios()
// --------------------------------------------------------
async function cargarUsuarios(logica, anadir = false) {
    const resultado = await logica.obtenerUsuarios(pantalla.filtro);
    if (!resultado.correcto) {
        mostrarAviso(resultado.error, "error");
        return;
    }
    pantalla.total = resultado.total;
    const actual = logica.usuarioActual();
    pintarListaUsuarios(resultado.usuarios, actual ? actual.id : null, anadir);
    pintarPaginacionUsuarios();
}

// --------------------------------------------------------
// logica: LogicaAdmin --> cargarConteo()
// --------------------------------------------------------
async function cargarConteo(logica) {
    const resultado = await logica.obtenerConteoUsuarios();
    if (resultado.correcto) pintarConteo(resultado.conteo);
}

// --------------------------------------------------------
// logica: LogicaAdmin --> recargarUsuarios()
//
// Vuelve a la página 1, vacía la selección y recarga la lista
// y los totales.
// --------------------------------------------------------
async function recargarUsuarios(logica) {
    pantalla.filtro.pagina = 1;
    pantalla.seleccionados.clear();
    actualizarSeleccion();
    await Promise.all([cargarUsuarios(logica), cargarConteo(logica)]);
}

// --------------------------------------------------------
// id: Text, abierto: B --> mostrarDialogo()
// --------------------------------------------------------
function mostrarDialogo(id, abierto) {
    document.getElementById(id).classList.toggle("oculto", !abierto);
    document.body.classList.toggle("sin-scroll", abierto);
    if (abierto) {
        const primero = document.querySelector("#" + id + " input, #" + id + " textarea, #" + id + " button");
        if (primero) primero.focus();
    }
}

// --------------------------------------------------------
// evento: Evento, logica: LogicaAdmin --> enviarNuevoUsuario()
//
// Valida el formulario del diálogo y crea la cuenta. Si va
// bien, cierra el diálogo, avisa y recarga la lista.
// --------------------------------------------------------
async function enviarNuevoUsuario(evento, logica) {
    evento.preventDefault();
    const error = document.getElementById("error-nuevo");
    error.classList.add("oculto");
    for (const campo of document.querySelectorAll("#formulario-nuevo .campo")) {
        campo.classList.remove("error");
    }

    const datos = {
        nombre: document.getElementById("nuevo-nombre").value,
        apellidos: document.getElementById("nuevo-apellidos").value,
        correo: document.getElementById("nuevo-correo").value.trim(),
        rol: document.getElementById("nuevo-rol").value
    };

    const marcar = (mensaje, campos) => {
        error.textContent = mensaje;
        error.classList.remove("oculto");
        for (const id of campos) document.getElementById(id).classList.add("error");
    };

    const errores = validarNuevoUsuario(datos);
    if (errores.length > 0) {
        marcar(errores[0].mensaje, errores.map(e => e.campo));
        return;
    }

    const resultado = await logica.crearUsuario({
        nombre: datos.nombre.trim(), apellidos: datos.apellidos.trim(), correo: datos.correo, rol: datos.rol
    });
    if (!resultado.correcto) {
        marcar(resultado.error, (resultado.campos || []).map(c => "nuevo-" + c));
        return;
    }

    document.getElementById("formulario-nuevo").reset();
    mostrarDialogo("dialogo-nuevo", false);
    mostrarAviso("Cuenta creada. Hemos enviado a " + datos.correo + " un correo para que elija su contraseña.", "ok");
    await recargarUsuarios(logica);
}

// --------------------------------------------------------
// logica: LogicaAdmin, selector: Elemento --> alCambiarRol()
//
// Cambia el rol del usuario de esa fila. Si el servidor no lo
// permite, deja el selector como estaba.
// --------------------------------------------------------
async function alCambiarRol(logica, selector) {
    const id = Number(selector.closest(".fila-usuario").dataset.id);
    const rol = selector.value;
    const resultado = await logica.cambiarRol(id, rol);

    if (!resultado.correcto) {
        selector.value = selector.dataset.rolAnterior;
        mostrarAviso(resultado.error, "error");
        return;
    }
    selector.dataset.rolAnterior = rol;
    mostrarAviso("Rol cambiado a " + TEXTO_ROL[rol].toLowerCase() + ".", "ok");
    await cargarConteo(logica);
}

// --------------------------------------------------------
// pedirConfirmacionBaja()
//
// Abre el diálogo de confirmación con el número de usuarios.
// --------------------------------------------------------
function pedirConfirmacionBaja() {
    const n = pantalla.seleccionados.size;
    document.getElementById("texto-baja").textContent =
        (n === 1 ? "El usuario seleccionado" : "Los " + n + " usuarios seleccionados") +
        " ya no podrán iniciar sesión ni en la web ni en la app.";
    mostrarDialogo("dialogo-baja", true);
}

// --------------------------------------------------------
// logica: LogicaAdmin --> confirmarBaja()
// --------------------------------------------------------
async function confirmarBaja(logica) {
    const ids = [...pantalla.seleccionados];
    const resultado = await logica.darDeBaja(ids);
    mostrarDialogo("dialogo-baja", false);

    if (!resultado.correcto) {
        mostrarAviso(resultado.error, "error");
        return;
    }
    mostrarAviso(ids.length === 1 ? "Usuario dado de baja." : ids.length + " usuarios dados de baja.", "ok");
    await recargarUsuarios(logica);
}

// --------------------------------------------------------
// pedirAviso()
//
// Abre el diálogo «Enviar un aviso» vacío, diciendo a cuántos
// usuarios le llegará.
// --------------------------------------------------------
function pedirAviso() {
    const n = pantalla.seleccionados.size;
    document.getElementById("formulario-aviso").reset();
    document.getElementById("error-aviso").classList.add("oculto");
    for (const campo of document.querySelectorAll("#formulario-aviso .campo")) {
        campo.classList.remove("error");
    }
    document.getElementById("texto-aviso").textContent =
        (n === 1 ? "Le llegará por correo al usuario seleccionado" : "Les llegará por correo a los " + n + " usuarios seleccionados") +
        ", firmado con tu nombre.";
    mostrarDialogo("dialogo-aviso", true);
}

// --------------------------------------------------------
// clave: Text --> usarPlantillaAviso()
//
// Rellena el asunto y el mensaje con un ejemplo, que se
// puede cambiar antes de enviarlo.
// --------------------------------------------------------
function usarPlantillaAviso(clave) {
    const plantilla = PLANTILLAS_AVISO[clave];
    if (!plantilla) return;
    document.getElementById("aviso-asunto").value = plantilla.asunto;
    document.getElementById("aviso-mensaje").value = plantilla.mensaje;
    document.getElementById("aviso-mensaje").focus();
}

// --------------------------------------------------------
// evento: Evento, logica: LogicaAdmin --> enviarAviso()
//
// Valida el diálogo y envía el aviso a los seleccionados. Si
// va bien, cierra el diálogo y dice a cuántos ha llegado; si
// algún correo ha fallado, lo dice con sus direcciones.
// --------------------------------------------------------
async function enviarAviso(evento, logica) {
    evento.preventDefault();
    const error = document.getElementById("error-aviso");
    const boton = document.getElementById("boton-enviar-aviso");
    error.classList.add("oculto");
    for (const campo of document.querySelectorAll("#formulario-aviso .campo")) {
        campo.classList.remove("error");
    }

    const datos = {
        asunto: document.getElementById("aviso-asunto").value,
        mensaje: document.getElementById("aviso-mensaje").value
    };
    const marcar = (mensaje, campos) => {
        error.textContent = mensaje;
        error.classList.remove("oculto");
        for (const id of campos) document.getElementById(id).classList.add("error");
    };

    const errores = validarAviso(datos);
    if (errores.length > 0) {
        marcar(errores[0].mensaje, errores.map(e => e.campo));
        return;
    }

    boton.disabled = true;
    const resultado = await logica.enviarAviso([...pantalla.seleccionados], datos.asunto.trim(), datos.mensaje.trim());
    boton.disabled = false;
    if (!resultado.correcto) {
        marcar(resultado.error, (resultado.campos || []).map(c => "aviso-" + c));
        return;
    }

    mostrarDialogo("dialogo-aviso", false);
    const enviados = resultado.enviados === 1 ? "Aviso enviado a 1 usuario." : "Aviso enviado a " + resultado.enviados + " usuarios.";
    if (resultado.fallidos.length > 0) {
        mostrarAviso(enviados + " No ha podido llegar a: " + resultado.fallidos.map(f => f.correo).join(", ") + ".", "error");
    } else {
        mostrarAviso(enviados, "ok");
    }
}

// --------------------------------------------------------
// iniciarPantallaUsuarios()
// --------------------------------------------------------
function iniciarPantallaUsuarios() {
    const logica = crearLogicaAdmin();
    const irA = url => window.location.assign(url);
    // Solo el administrador gestiona cuentas: a un técnico lo manda a Nodos
    if (!comunUsuarios.comprobarAcceso(logica, irA, true)) return;
    comunUsuarios.conectarMenu(logica, irA);

    let espera;
    document.getElementById("buscador").addEventListener("input", evento => {
        clearTimeout(espera);
        espera = setTimeout(() => { pantalla.filtro.busqueda = evento.target.value; recargarUsuarios(logica); }, 300);
    });
    document.getElementById("filtro-estado").addEventListener("change", evento => {
        pantalla.filtro.estado = evento.target.value;
        recargarUsuarios(logica);
    });
    for (const boton of document.querySelectorAll(".boton-orden")) {
        boton.addEventListener("click", () => {
            cambiarOrden(boton.dataset.orden);
            recargarUsuarios(logica);
        });
    }
    document.getElementById("orden-movil").addEventListener("change", evento => {
        const [orden, sentido] = evento.target.value.split(":");
        cambiarOrden(orden, sentido);
        recargarUsuarios(logica);
    });
    for (const boton of document.querySelectorAll(".grupo")) {
        boton.addEventListener("click", () => {
            document.querySelectorAll(".grupo").forEach(b => b.classList.toggle("activo", b === boton));
            pantalla.filtro.grupo = boton.dataset.grupo;
            recargarUsuarios(logica);
        });
    }

    const lista = document.getElementById("lista-usuarios");
    lista.addEventListener("change", evento => {
        const elemento = evento.target;
        if (elemento.classList.contains("casilla")) {
            const id = Number(elemento.closest(".fila-usuario").dataset.id);
            if (elemento.checked) pantalla.seleccionados.add(id);
            else pantalla.seleccionados.delete(id);
            actualizarSeleccion();
        } else if (elemento.classList.contains("selector-rol")) {
            alCambiarRol(logica, elemento);
        }
    });

    document.getElementById("boton-anterior").addEventListener("click", () => {
        pantalla.filtro.pagina--;
        cargarUsuarios(logica);
    });
    document.getElementById("boton-siguiente").addEventListener("click", () => {
        pantalla.filtro.pagina++;
        cargarUsuarios(logica);
    });
    document.getElementById("boton-ver-mas").addEventListener("click", () => {
        pantalla.filtro.pagina++;
        cargarUsuarios(logica, true);
    });

    document.getElementById("boton-anadir").addEventListener("click", () => mostrarDialogo("dialogo-nuevo", true));
    document.getElementById("formulario-nuevo").addEventListener("submit", evento => enviarNuevoUsuario(evento, logica));
    document.getElementById("boton-baja").addEventListener("click", pedirConfirmacionBaja);
    document.getElementById("boton-confirmar-baja").addEventListener("click", () => confirmarBaja(logica));
    document.getElementById("boton-aviso").addEventListener("click", pedirAviso);
    document.getElementById("formulario-aviso").addEventListener("submit", evento => enviarAviso(evento, logica));
    for (const boton of document.querySelectorAll(".plantilla-aviso")) {
        boton.addEventListener("click", () => usarPlantillaAviso(boton.dataset.plantilla));
    }
    for (const boton of document.querySelectorAll("[data-cerrar]")) {
        boton.addEventListener("click", () => mostrarDialogo(boton.dataset.cerrar, false));
    }
    document.addEventListener("keydown", evento => {
        if (evento.key === "Escape") {
            mostrarDialogo("dialogo-nuevo", false);
            mostrarDialogo("dialogo-baja", false);
            mostrarDialogo("dialogo-aviso", false);
        }
    });

    pintarOrden();
    recargarUsuarios(logica);
}

if (enNodeUsuarios) {
    module.exports = {
        pantalla, formatearFecha, formatearConexion, pintarOrden, cambiarOrden, validarNuevoUsuario, crearFilaUsuario, actualizarSeleccion,
        cargarUsuarios, recargarUsuarios, enviarNuevoUsuario, alCambiarRol,
        pedirConfirmacionBaja, confirmarBaja, mostrarDialogo,
        validarAviso, pedirAviso, usarPlantillaAviso, enviarAviso, PLANTILLAS_AVISO
    };
} else {
    document.addEventListener("DOMContentLoaded", iniciarPantallaUsuarios);
}