// ---------------------------------------------------------------------------
// Fichero:     Autorizacion.js
// Descripción: Middleware de Express que protege las rutas: comprueba el
//              token de sesión (cabecera "Authorization: Bearer <token>") y,
//              si se indican, los roles que pueden usar la ruta.
//              Diseño en doc/servidor_rest_design.md. Tarea T016.
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/11/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
'use strict';


const CAMPOS_ROL = {
    administrador: 'esAdministrador',
    tecnico: 'esTecnico',
    portador: 'esPortador',
    ciudadano: 'esPortador'
};


// ---------------------------------------------------------------------------
// cabecera: Texto --> extraerToken() --> Texto | null
// What it does: returns the token of "Bearer <token>", or null.
// ---------------------------------------------------------------------------
function extraerToken(cabecera) {
    const partes = String(cabecera || '').trim().split(/\s+/);
    return partes.length === 2 && partes[0].toLowerCase() === 'bearer' ? partes[1] : null;
}

// ---------------------------------------------------------------------------
// logica: Logica, rolesPermitidos: Lista<Texto> --> requiereSesion() --> Middleware
// What it does: the route answers 401 if there is no valid session and 403 if
//               the user's rol is not in rolesPermitidos (empty list = any rol).
//               If it is allowed, it saves { idUsuario, rol } in peticion.usuario
//               and the token in peticion.token.
// ---------------------------------------------------------------------------
function requiereSesion(logica, rolesPermitidos = []) {
    return async (peticion, respuesta, siguiente) => {
        try {
            const token = extraerToken(peticion.get('Authorization'));
            const usuario = token ? await logica.comprobarSesion(token) : null;
            if (!usuario) {
                return respuesta.status(401).json({ error: 'Hay que iniciar sesión' });
            }

            const tienePermiso = rolesPermitidos.length === 0 ||
                rolesPermitidos.some(rol => {
                    const campo = CAMPOS_ROL[rol];
                    return campo && usuario[campo] === true;
                });

            if (!tienePermiso) {
                return respuesta.status(403).json({
                    error: 'No tienes permisos para acceder'
                });
            }

            peticion.usuario = usuario;
            peticion.token = token;
            siguiente();
        } catch (error) {
            siguiente(error);
        }
    };
}

// ---------------------------------------------------------------------------
// logica: Logica --> requierePremium() --> Middleware
// What it does: for the routes of AERIS Premium (T002 of Sprint 4). It goes
//               after requiereSesion(): it answers 403 { error, premium:
//               false } if the user of the session is not Premium now.
// ---------------------------------------------------------------------------
function requierePremium(logica) {
    return async (peticion, respuesta, siguiente) => {
        try {
            const premium = await logica.premium.esPremium(peticion.usuario.idUsuario);
            if (!premium) {
                return respuesta.status(403).json({
                    error: 'Esta función es de AERIS Premium',
                    premium: false
                });
            }
            siguiente();
        } catch (error) {
            siguiente(error);
        }
    };
}

// ---------------------------------------------------------------------------
// logica: Logica, peticion: Request --> esPeticionPremium() --> Promesa<V/F>
// What it does: for public routes that give more to Premium users (the
//               48-hour forecast): true only if the request carries a valid
//               session of a Premium user. Never throws.
// ---------------------------------------------------------------------------
async function esPeticionPremium(logica, peticion) {
    try {
        const token = extraerToken(peticion.get('Authorization'));
        const usuario = token ? await logica.comprobarSesion(token) : null;
        return Boolean(usuario) && await logica.premium.esPremium(usuario.idUsuario);
    } catch (error) {
        return false;
    }
}

module.exports = { extraerToken, requiereSesion, requierePremium, esPeticionPremium };
