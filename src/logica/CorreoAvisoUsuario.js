// ---------------------------------------------------------------------------
// Fichero:     CorreoAvisoUsuario.js
// Descripción: Correo que recibe un usuario cuando un administrador le
//              escribe desde la pantalla Usuarios del panel (por ejemplo,
//              para avisarle de que lleva tiempo sin usar el sensor o
//              pedirle que lo devuelva). Mismo marco que el resto de
//              correos. Diseño en doc/logica_design.md. Tarea T007 (H043).
// Autores:     Equipo 04 – SenseTech
// Fecha:       02/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const { marcoCorreo, escaparHTML, LOGOS } = require('./PlantillaCorreo');

// ---------------------------------------------------------------------------
// datos: { nombre: Texto, asunto: Texto, mensaje: Texto, remitente: Texto | null }
//     --> crearCorreoAvisoUsuario() --> Correo
// Correo = ( asunto: Texto, texto: Texto, html: Texto, adjuntos: Lista<Adjunto> )
// What it does: builds the e-mail with the administrator's message, in plain
//               text and HTML. remitente is the administrator's name; without
//               it the message is signed by «el equipo de AERIS».
// ---------------------------------------------------------------------------
function crearCorreoAvisoUsuario(datos) {
    const { nombre, asunto: asuntoAviso, mensaje, remitente } = datos;
    const asunto = `AERIS · ${asuntoAviso}`;
    const firma = remitente ? `${remitente}, del equipo de AERIS` : 'El equipo de AERIS';

    const texto =
        `Hola, ${nombre}:\n\n` +
        `${mensaje}\n\n` +
        `${firma}\n\n` +
        'Si tienes cualquier duda, puedes escribirnos desde Ayuda, en la app o en la web.';

    const html = marcoCorreo(escaparHTML(asunto), `
        <tr><td style="padding:16px 32px 0 32px;font-family:Arial,sans-serif;">
          <h1 style="margin:0;font-size:24px;line-height:30px;color:#432E60;text-align:center;">${escaparHTML(asuntoAviso)}</h1>
          <p style="margin:12px 0 0 0;font-size:15px;line-height:22px;color:#432E60;text-align:center;">
            Hola, ${escaparHTML(nombre)}: te escribimos desde AERIS.
          </p>
        </td></tr>
        <tr><td style="padding:22px 32px 0 32px;font-family:Arial,sans-serif;">
          <div style="padding:14px 16px;border-radius:12px;background:#F1ECF8;font-size:15px;line-height:22px;color:#432E60;white-space:pre-line;">${escaparHTML(mensaje)}</div>
          <div style="margin-top:10px;font-size:14px;line-height:20px;color:#8992B8;text-align:right;">${escaparHTML(firma)}</div>
        </td></tr>
        <tr><td style="padding:16px 32px 0 32px;font-family:Arial,sans-serif;font-size:14px;line-height:20px;color:#8992B8;text-align:center;">
          Si tienes cualquier duda, puedes escribirnos desde <b style="color:#432E60;">Ayuda</b>, en la app o en la web.
        </td></tr>`);

    return { asunto, texto, html, adjuntos: LOGOS };
}

module.exports = { crearCorreoAvisoUsuario };
