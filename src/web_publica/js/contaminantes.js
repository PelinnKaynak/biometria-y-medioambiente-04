// Información local sincronizada con ContaminantesLocales de la app y
// InformacionContaminantes de la API. Se usa si GET /contaminantes falla.
const CODIGOS_CONTAMINANTES = ["O3", "NO2", "SO2", "CO", "PM10", "PM2.5"];

const COPIA_LOCAL_CONTAMINANTES = [
    {
        codigo: "O3", nombre: "Ozono", formula: "O₃",
        descripcion: "Un gas que no sale de ningún tubo de escape: se forma en el aire cuando la luz del sol reacciona con los gases del tráfico y de la industria. Es el contaminante que mide tu sensor AERIS.",
        fuentes: "Se forma con el sol a partir de los óxidos de nitrógeno y los compuestos orgánicos volátiles. Sube en primavera y verano y en las horas centrales del día.",
        efectosSalud: "Irrita los ojos y la garganta, provoca tos y reduce la capacidad de los pulmones, sobre todo al hacer ejercicio. Empeora el asma.",
        efectosMedioambiente: "Daña las hojas de las plantas y reduce las cosechas y el crecimiento de los bosques.",
        valorRecomendado: 100, periodoRecomendado: "8 horas", maximoLegal: 180,
        periodoMaximo: "1 hora (umbral de información)", unidad: "µg/m³", loMideAeris: true
    },
    {
        codigo: "NO2", nombre: "Dióxido de nitrógeno", formula: "NO₂",
        descripcion: "Un gas marrón rojizo que sale de la combustión a alta temperatura.",
        fuentes: "El tráfico, sobre todo los motores diésel, las calefacciones y las centrales térmicas.",
        efectosSalud: "Inflama las vías respiratorias, empeora el asma y aumenta las infecciones respiratorias, sobre todo en niños.",
        efectosMedioambiente: "Ayuda a formar ozono y lluvia ácida y aporta un exceso de nitrógeno a ríos y suelos.",
        valorRecomendado: 25, periodoRecomendado: "24 horas", maximoLegal: 200,
        periodoMaximo: "1 hora", unidad: "µg/m³", loMideAeris: false
    },
    {
        codigo: "SO2", nombre: "Dióxido de azufre", formula: "SO₂",
        descripcion: "Un gas incoloro de olor fuerte que aparece al quemar combustibles con azufre.",
        fuentes: "Las centrales térmicas, la industria, los barcos y las calefacciones de carbón o gasóleo.",
        efectosSalud: "Irrita los ojos, la nariz y la garganta y provoca tos y dificultad para respirar, sobre todo en personas con asma.",
        efectosMedioambiente: "Provoca lluvia ácida, que daña bosques, lagos y edificios.",
        valorRecomendado: 40, periodoRecomendado: "24 horas", maximoLegal: 350,
        periodoMaximo: "1 hora", unidad: "µg/m³", loMideAeris: false
    },
    {
        codigo: "CO", nombre: "Monóxido de carbono", formula: "CO",
        descripcion: "Un gas sin color ni olor que se forma cuando algo se quema sin suficiente oxígeno.",
        fuentes: "El tráfico, las calderas y estufas en mal estado y los incendios.",
        efectosSalud: "Reduce el oxígeno que lleva la sangre: causa dolor de cabeza, mareos y cansancio, y en concentraciones altas puede ser mortal.",
        efectosMedioambiente: "Ayuda a que se forme ozono en el aire y contribuye al efecto invernadero.",
        valorRecomendado: 4, periodoRecomendado: "24 horas", maximoLegal: 10,
        periodoMaximo: "8 horas", unidad: "mg/m³", loMideAeris: false
    },
    {
        codigo: "PM10", nombre: "Partículas PM10", formula: "PM10",
        descripcion: "Partículas sólidas o líquidas de menos de 10 micras (unas siete veces más finas que un pelo) que flotan en el aire.",
        fuentes: "El tráfico (motores, frenos y ruedas), las obras, la industria y el polvo del Sáhara.",
        efectosSalud: "Entran en la nariz y los pulmones y provocan tos, irritación y crisis de asma.",
        efectosMedioambiente: "Ensucian edificios y plantas y reducen la visibilidad.",
        valorRecomendado: 45, periodoRecomendado: "24 horas", maximoLegal: 50,
        periodoMaximo: "24 horas", unidad: "µg/m³", loMideAeris: false
    },
    {
        codigo: "PM2.5", nombre: "Partículas PM2,5", formula: "PM2,5",
        descripcion: "Partículas de menos de 2,5 micras, tan finas que llegan al fondo de los pulmones y a la sangre.",
        fuentes: "El tráfico, sobre todo diésel, las calefacciones, la industria y la quema de leña.",
        efectosSalud: "Son las más dañinas: aumentan las enfermedades del corazón y de los pulmones.",
        efectosMedioambiente: "Reducen la visibilidad (neblina) y, al depositarse, ensucian suelos y aguas.",
        valorRecomendado: 15, periodoRecomendado: "24 horas", maximoLegal: 25,
        periodoMaximo: "1 año (media anual)", unidad: "µg/m³", loMideAeris: false
    }
];

const CAMPOS_TEXTO_CONTAMINANTE = [
    "codigo", "nombre", "formula", "descripcion", "fuentes", "efectosSalud",
    "efectosMedioambiente", "periodoRecomendado", "periodoMaximo", "unidad"
];

function respuestaContaminantesValida(datos) {
    if (!Array.isArray(datos) || datos.length !== CODIGOS_CONTAMINANTES.length) return false;
    const codigos = new Set();
    for (const contaminante of datos) {
        if (!contaminante || CAMPOS_TEXTO_CONTAMINANTE.some(campo =>
            typeof contaminante[campo] !== "string" || contaminante[campo].trim() === "")) return false;
        if (codigos.has(contaminante.codigo) || !CODIGOS_CONTAMINANTES.includes(contaminante.codigo)) return false;
        if (!Number.isFinite(contaminante.valorRecomendado) || !Number.isFinite(contaminante.maximoLegal) ||
            typeof contaminante.loMideAeris !== "boolean") return false;
        codigos.add(contaminante.codigo);
    }
    return CODIGOS_CONTAMINANTES.every(codigo => codigos.has(codigo));
}

async function obtenerContaminantes(fetcher = (...args) => fetch(...args), urlServidor = "") {
    const base = String(urlServidor).replace(/\/$/, "");
    try {
        const respuesta = await fetcher(base + "/contaminantes");
        if (!respuesta.ok) throw new Error("La API de contaminantes no respondió correctamente");
        const datos = await respuesta.json();
        if (!respuestaContaminantesValida(datos)) throw new Error("La API de contaminantes devolvió datos incompletos");
        const orden = new Map(CODIGOS_CONTAMINANTES.map((codigo, indice) => [codigo, indice]));
        datos.sort((a, b) => orden.get(a.codigo) - orden.get(b.codigo));
        return { contaminantes: datos, desdeCopiaLocal: false };
    } catch (error) {
        return {
            contaminantes: COPIA_LOCAL_CONTAMINANTES.map(contaminante => ({ ...contaminante })),
            desdeCopiaLocal: true
        };
    }
}

function textoValor(valor, unidad) {
    const numero = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 }).format(valor);
    return `${numero} ${unidad}`;
}

function pintarContaminante(contaminante) {
    document.getElementById("detalle-formula").textContent = contaminante.formula;
    document.getElementById("detalle-codigo").textContent = contaminante.codigo;
    document.getElementById("detalle-nombre").textContent = contaminante.nombre;
    document.getElementById("detalle-origen").textContent = contaminante.loMideAeris
        ? "Lo mide el sensor AERIS"
        : "Datos de estaciones oficiales";
    document.getElementById("detalle-origen").classList.toggle("origen-sensor", contaminante.loMideAeris);
    document.getElementById("detalle-descripcion").textContent = contaminante.descripcion;
    document.getElementById("detalle-fuentes").textContent = contaminante.fuentes;
    document.getElementById("detalle-salud").textContent = contaminante.efectosSalud;
    document.getElementById("detalle-medioambiente").textContent = contaminante.efectosMedioambiente;
    document.getElementById("valor-recomendado").textContent =
        textoValor(contaminante.valorRecomendado, contaminante.unidad);
    document.getElementById("periodo-recomendado").textContent = contaminante.periodoRecomendado;
    document.getElementById("valor-legal").textContent =
        textoValor(contaminante.maximoLegal, contaminante.unidad);
    document.getElementById("periodo-legal").textContent = contaminante.periodoMaximo;

    for (const boton of document.querySelectorAll("[data-contaminante]")) {
        const activa = boton.dataset.contaminante === contaminante.codigo;
        boton.classList.toggle("activa", activa);
        boton.setAttribute("aria-pressed", String(activa));
    }
}

async function iniciarPaginaContaminantes(
    fetcher = (...args) => fetch(...args),
    urlServidor = typeof URL_SERVIDOR === "undefined" ? "" : URL_SERVIDOR
) {
    if (!document.getElementById("detalle-contaminante")) return;
    const detalle = document.getElementById("detalle-contaminante");
    const estado = document.getElementById("estado-contaminantes");
    const resultado = await obtenerContaminantes(fetcher, urlServidor);
    const contaminantes = resultado.contaminantes;

    for (const boton of document.querySelectorAll("[data-contaminante]")) {
        boton.addEventListener("click", () => {
            const elegido = contaminantes.find(item => item.codigo === boton.dataset.contaminante);
            if (elegido) pintarContaminante(elegido);
        });
    }

    pintarContaminante(contaminantes[0]);
    detalle.setAttribute("aria-busy", "false");
    estado.textContent = resultado.desdeCopiaLocal
        ? "No se pudo conectar con el servidor. Mostramos la copia local de esta información."
        : "";
    estado.classList.toggle("estado-contaminantes-fallback", resultado.desdeCopiaLocal);
    return resultado;
}

if (typeof module !== "undefined") {
    module.exports = {
        CODIGOS_CONTAMINANTES,
        COPIA_LOCAL_CONTAMINANTES,
        respuestaContaminantesValida,
        obtenerContaminantes,
        pintarContaminante,
        iniciarPaginaContaminantes,
        textoValor
    };
} else {
    document.addEventListener("DOMContentLoaded", () => iniciarPaginaContaminantes());
}
