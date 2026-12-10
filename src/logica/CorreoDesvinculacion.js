// ---------------------------------------------------------------------------
// Fichero:     CorreoDesvinculacion.js
// Descripción: Correo que recibe quien compró un sensor cuando la persona que
//              lo tenía vinculado lo desvincula desde «Mi sensor» en la app:
//              quién lo ha hecho, qué sensor y cuándo, y que el sensor queda
//              sin asignar en «Mis sensores». Mismo marco que el resto de
//              correos. Diseño en doc/logica_design.md. Tarea T017 (Sprint 4).
// Autores:     Equipo 04 – SenseTech
// Fecha:       06/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';

const { marcoCorreo, escaparHTML, LOGOS } = require('./PlantillaCorreo');
const { fechaLegible } = require('./CorreoVinculacion');

// ---------------------------------------------------------------------------
// datos: { nombreUsuario: Texto, correoUsuario: Texto, numeroSerie: Texto, fecha: Date,
//          porAdministrador: V/F (opcional) }
//     --> crearCorreoDesvinculacion() --> Correo
// Correo = ( asunto: Texto, texto: Texto, html: Texto, adjuntos: Lista<Adjunto> )
// What it does: builds the e-mail in plain text and HTML. Every user value is
//               escaped in the HTML.
// ---------------------------------------------------------------------------
function crearCorreoDesvinculacion(datos) {
    const { nombreUsuario, correoUsuario, numeroSerie, fecha, porAdministrador } = datos;
    const asunto = porAdministrador
        ? `AERIS · Un administrador ha desvinculado tu sensor ${numeroSerie}`
        : `AERIS · ${nombreUsuario} ha desvinculado tu sensor ${numeroSerie}`;
    const cuando = fechaLegible(fecha);
    const quien = porAdministrador
        ? `Un administrador de AERIS ha desvinculado el sensor de la cuenta de ${nombreUsuario} (${correoUsuario})`
        : `${nombreUsuario} (${correoUsuario}) ha desvinculado el sensor de su cuenta`;

    const texto =
        'Hola:\n\n' +
        `El sensor AERIS ${numeroSerie} se compró con este correo. ${quien} el ${cuando}.\n\n` +
        'El sensor ha quedado sin asignar en «Mis sensores»: puedes vincularlo de nuevo a tu cuenta ' +
        'o a la de otra persona escaneando su código.\n\n' +
        'El equipo de AERIS';

    const fila = (etiqueta, valor) => `
              <tr>
                <td style="padding:7px 8px 7px 0;width:38%;vertical-align:top;font-size:14px;line-height:20px;color:#6A6585;">${escaparHTML(etiqueta)}</td>
                <td style="padding:7px 0;vertical-align:top;word-break:break-word;font-size:14px;line-height:20px;color:#432E60;">${escaparHTML(valor)}</td>
              </tr>`;

    const html = marcoCorreo(escaparHTML(asunto), `
        <tr><td style="padding:20px 24px 0 24px;font-family:Arial,sans-serif;">
          <div style="font-size:12px;line-height:18px;font-weight:bold;letter-spacing:1px;color:#7958A7;text-align:center;">SENSOR DESVINCULADO</div>
          <h1 style="margin:8px 0 0;font-size:23px;line-height:29px;color:#432E60;text-align:center;">Tu sensor ya no está vinculado</h1>
          <p style="margin:14px 0 0;font-size:15px;line-height:23px;color:#5C5478;word-break:break-word;">
            Hola. ${escaparHTML(quien)}. Es el sensor AERIS que compraste con este correo.
          </p>
          <p style="margin:10px 0 0;font-size:15px;line-height:23px;color:#5C5478;">
            El sensor ha quedado sin asignar en «Mis sensores». Puedes vincularlo de nuevo a tu cuenta o a la de otra persona escaneando su código.
          </p>
        </td></tr>
        <tr><td style="padding:18px 24px 0;font-family:Arial,sans-serif;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5F6FA;border:1px solid #E3E5EF;border-radius:12px;">
            <tr><td style="padding:10px 14px;">
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
              ${fila('Sensor AERIS', numeroSerie)}
              ${fila(porAdministrador ? 'Cuenta' : 'Desvinculado por', `${nombreUsuario} · ${correoUsuario}`)}
              ${fila('Fecha', cuando)}
            </table>
            </td></tr>
          </table>
        </td></tr>`);

    return { asunto, texto, html, adjuntos: LOGOS };
}

module.exports = { crearCorreoDesvinculacion };
