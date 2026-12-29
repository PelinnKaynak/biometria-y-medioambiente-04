# Diseño del componente: servidor REST

**Equipo:** 04 – SenseTech · **Sprint:** 2 · **Implementación:** `src/servidor_rest/` (Node.js con Express)

---

## 1. API de usuarios y autenticación (T016 · H001, H002; T027 · H018)

```text
App / Web --HTTP JSON--> ServidorREST (Express) --> ReglasREST --> Logica (logica_design.md)
                                       |--> Autorizacion.requiereSesion()  (token y rol)
mainServidorREST --> .env, Logica.crear(), EnviadorCorreo, listen(8080)
```

### Contrato REST

Todas las peticiones y respuestas son JSON (`Content-Type: application/json`). Las rutas con 🔒 necesitan la cabecera `Authorization: Bearer <token>`.

| Método y ruta | Cuerpo | Respuestas |
|---|---|---|
| `POST /registrarUsuario` | `{ nombre, apellidos, correo, contrasena }` | **201** `{ idUsuario, token, rol, nombre }` · **400** `{ error, campos }` (si falla la contraseña, también `mensajeContrasena` con las normas, T001) · **409** correo ya registrado |
| `POST /iniciarSesion` | `{ correo, contrasena }` | **200** `{ idUsuario, token, rol, nombre }` · **401** correo o contraseña incorrectos |
| `GET /premium` 🔒 | — | **200** `{ premium, plan, desde, hasta, planes: [ { plan, meses, precio } ] }` · **401** — plan del usuario: `gratuito`, `mensual`, `anual` o `recompensa` (T002 del Sprint 4) |
| `POST /activarPremium` 🔒 | `{ plan: "mensual" \| "anual" }` | **201** `{ premium: true, plan, desde, hasta }` · **400** `{ error, campos: ["plan"] }` · **401** — «Hazte Premium» con pago simulado; si ya era Premium, el plan nuevo empieza al acabar el actual (T002 del Sprint 4) |
| `POST /activarHuella` 🔒 | `{ clave, dispositivo }` | **201** `{ idHuella, fechaAlta }` · **400** `{ error, campos }` · **401** — une la clave aleatoria del móvil al usuario de la sesión (T023) |
| `POST /entrarConHuella` | `{ clave }` | **200** `{ idUsuario, token, rol, nombre }` · **401** la huella ya no vale (clave desconocida, 30 días sin usarla o contraseña cambiada): hay que entrar con la contraseña (T023) |
| `POST /desactivarHuella` 🔒 | `{ idHuella }` | **204** quitada (también si no estaba o es de otro usuario) · **400** · **401** — interruptor «Entrar con huella» de Perfil (T023) |
| `GET /huellas` 🔒 | — | **200** `[ { idHuella, dispositivo, fechaAlta, ultimoUso } ]` · **401** — móviles con la huella activada, sin la clave (T023) |
| `GET /usuarioActual` 🔒 | — | **200** `{ idUsuario, nombre, apellidos, correo, rol, fechaAlta, alertas, premiumHasta, foto, sensor, numeroSerie }` · **401** — `sensor` (nombre) y `numeroSerie` del sensor vinculado, o `null` (T017) |
| `GET /miSensor` 🔒 | — | **200** `{ nombre, numeroSerie, bateria, ultimaConexion }` · **404** sin sensor · **401** — información del sensor de la cuenta (T011); batería y última conexión pueden ser `null` |
| `DELETE /miSensor` 🔒 | — | **204** desvinculado · **404** sin sensor · **401** — quita la asociación y, si era su último sensor, pone `esPortador` a falso (T011) |
| `GET /avisos?desdeId=N` 🔒 | — | **200** `[ Aviso ]` del usuario (máx. 100 por llamada, de menor a mayor `idAviso`; cada aviso incluye `leido`; `desdeId` es el cursor: devuelve los de `idAviso` mayor, 0 si no se dice) · **400** `desdeId` no es un entero ≥ 0 · **401** — avisos de contaminación que guarda el servidor al recibir una medición O3 (personal) o al empeorar el ozono de un lugar. Lo usan la app (T008) y la campana de Mi cuenta web (T028) |
| `GET /avisos/sinLeer` 🔒 | — | **200** `{ sinLeer: N }` con el total de avisos no leídos del usuario autenticado, sin límite de paginación · **401** — contador de la campana web (T028) |
| `POST /marcarAvisosLeidos` 🔒 | `{ ids: [ N ] }` | **204** marcado (solo modifica avisos del usuario autenticado) · **400** ids no válidos (lista de hasta 1000 enteros positivos) · **401** — sincroniza las lecturas hechas en web o app (T012, T028); al volver a consultar `GET /avisos`, ambas reciben el mismo `leido` |
| `POST /cambiarAlertas` 🔒 | `{ alertas: true \| false }` | **204** guardado · **400** valor no válido · **401** — interruptor «Notificaciones» del perfil (T010) |
| `POST /actualizarDatos` 🔒 | `{ nombre, apellidos, correo }` | **200** `{ nombre, apellidos, correo }` · **400** `{ error, campos }` · **409** el correo es de otra cuenta · **401** — «Editar mis datos» (T010) |
| `POST /cambiarContrasenya` 🔒 | `{ contrasenaActual, contrasenaNueva }` | **200** `{ idUsuario, token, rol, nombre }` (sesión nueva) · **400** contraseña débil (`error` con las normas) · **403** la contraseña actual no es correcta · **429** `{ error, disponibleDesde }` ya la cambió hace menos de 24 h (T001) · **401** (T010) |
| `POST /cambiarFoto` 🔒 | `{ foto: base64 \| null }` | **204** · **400** no es una imagen JPEG/PNG válida · **401** — foto de perfil (T010). El cuerpo puede ocupar hasta 300 KB |
| `POST /solicitarRecuperacion` | `{ correo }` | **200** enlace enviado · **400** correo no válido · **404** el correo no tiene cuenta (no se envía nada) · **429** `{ error, disponibleDesde }` ya se han enviado 3 enlaces en la última hora (T001) |
| `GET /restablecer.html` | — | **200** página de `src/web_publica` para crear la contraseña nueva (la abre el enlace del correo) |
| `POST /restablecerContrasenya` | `{ token, contrasena }` | **204** · **400** enlace no válido o caducado, o contraseña débil · **429** `{ error, disponibleDesde }` ya la cambió hace menos de 24 h (T001) |
| `POST /solicitarVinculacion` 🔒 | `{ numeroSerie, sensibilidad }` | **201** `{ numeroSerie, correoComprador (oculto), estado: "pendiente", fecha }` y correo a quien lo compró · **200** `estado: "confirmada"` si ya era suyo · **400** · **404** sensor no registrado · **409** vinculado a otra cuenta · **401** (T005) |
| `GET /estadoVinculacion` 🔒 | — | **200** `{ numeroSerie, correoComprador, estado: pendiente \| confirmada \| rechazada, fecha }` · **404** sin solicitud · **401** (T005) |
| `POST /reenviarCorreoVinculacion` 🔒 | — | **200** `{ mensaje }` · **404** no hay ninguna pendiente · **401** (T005) |
| `GET /responderVinculacion?token=…&respuesta=si\|no` | — | **200** HTML «¿Vinculamos el sensor?» con un botón · **400** HTML enlace no válido — lo abren los botones del correo (T005) |
| `POST /responderVinculacion` | formulario `token`, `respuesta` | **200** HTML «Sensor vinculado» o «Vinculación rechazada» · **400** HTML «Enlace no válido»; al confirmar, asigna el sensor y activa el rol de portador (T037) |
| `GET /miCuenta` 🔒 | — | **200** `Resumen`, incluidos los lugares del usuario con ozono actual o `null` si no hay mediciones recientes · **404** sin sensor vinculado o sin mediciones todavía · **401** — página Mi cuenta de la web |
| `GET /miExposicion?periodo=semana\|mes\|3meses` 🔒 | — | **200** `[ { fecha, ozono } ]` media de cada día · **400** periodo no válido (`campos: ["periodo"]`) · **404** sin sensor vinculado · **401** — gráfica de Mi cuenta (T024) |
| `GET /lugares` 🔒 | — | **200** `[ Lugar ]` del usuario, aunque no tenga sensor · **401** — los usan la pantalla Mis lugares de la app y la página Mis lugares de la web (T027), que también crea, edita (`PUT`), cambia los avisos (`PATCH { avisosActivos }`) y borra |
| `POST /lugares` 🔒 | `{ nombre, tipo, direccion, latitud, longitud, avisosActivos? }` | **201** `Lugar` · **400** `{ error, campos }` · **409** límite de cinco · **401**. Tipo: `casa`, `trabajo`, `colegio` u `otro` (T046) |
| `PUT /lugares/:idLugar` 🔒 | Todos los campos de `Lugar` | **200** `Lugar` actualizado · **400** `{ error, campos }` · **404** no existe o no pertenece al usuario · **401** (T046) |
| `PATCH /lugares/:idLugar` 🔒 | Uno o más campos de `Lugar` | **200** `Lugar` actualizado · **400** `{ error, campos }` · **404** no existe o no pertenece al usuario · **401** (T046) |
| `DELETE /lugares/:idLugar` 🔒 | — | **204** eliminado · **404** no existe o no pertenece al usuario · **401** (T046) |
| `POST /crearIncidencia` 🔒 | `{ tipo, asunto, descripcion, idSensor? }` | **201** `Incidencia` · **400** `{ error, campos }` · **401** — Ayuda de la app y de la web (T041). `tipo`: sensor, datos, cuenta, otra. Sin `idSensor`, las de tipo sensor o datos llevan el sensor del usuario |
| `GET /misIncidencias` 🔒 | — | **200** `[ Incidencia ]` del usuario, con la respuesta, la más nueva primero · **401** (T041) |
| `GET /incidencias?estado=…&tipo=…` 🔒👷 | — | **200** `[ IncidenciaGestion ]` · **400** filtro no válido · **401** · **403** — pantalla Incidencias del panel (T041, T044) |
| `GET /numeroIncidenciasAbiertas` 🔒👷 | — | **200** `{ abiertas: N }` (número del menú del panel) · **401** · **403** (T041) |
| `GET /incidencia?id=N` 🔒👷 | — | **200** `IncidenciaGestion` · **404** no existe · **401** · **403** (T041) |
| `POST /guardarMedicion` 🔒 | `{ numeroSerie, contaminante?, valor, latitud, longitud, fecha }` | **201** `{ medicion: Medicion, nueva: true }` · **200** `{ medicion, nueva: false }` ya estaba guardada · **400** `{ error, campos }` · **403** el sensor no es suyo · **404** sensor no registrado · **401** — la app, con lo que recibe del nodo por Bluetooth (T017) |
| `GET /ultimasMediciones?cantidad=N` 🔒 | — | **200** `[ Medicion ]` del usuario, la más nueva primero (5 si no se dice, como mucho 100) · **400** cantidad no válida · **401** — pantalla de inicio de la app (T017) |
| `GET /misDatos?desde=<epoch-ms>&hasta=<epoch-ms>` 🔒 | — | **200** `[ Medicion ]` de ozono del usuario en el periodo `[desde, hasta)` (máximo 26 h, con latitud/longitud) · **400** fechas no válidas · **404** sin sensor · **401** — resumen diario de la app (T007) |
| `GET /ultimaMedicion` | — | **200** `Medicion` (la más nueva de todos los sensores) · **404** aún no hay — pública (T017, H006) |
| `GET /mediciones?contaminante=O3&horas=24&calculo=ultima` | — | **200** `[ { id, lat, lon, valor, unidad, tipo: "ciudadano" \| "oficial", fecha, municipio } ]`: la última medición de cada sensor, sin datos del portador, y detrás la última de cada estación oficial de la GVA de las últimas 72 h, o de `horas` si es mayor (`tipo: "oficial"`, `municipio` = nombre de la estación, `id` negativo, T033) (`[]` si no hay) · **400** `{ error, campos }` contaminante (O3, NO2, SO2, CO, PM10, PM2.5) u horas (1..720) o calculo (`ultima` o `media`; con `media`, el valor es la media de cada sensor en esas horas y se añade `mediciones`) no válidos — pública, mapa de la app y de la web (T009) |
| `GET /mapa/interpolado?contaminante=O3&latMin=&latMax=&lngMin=&lngMax=&horas=24&calculo=ultima` | — | **200** `{ contaminante, unidad, radioM, tamanoCeldaM, celdas: [ { lat, lon, valor } ] }`: solo las celdas (unos 10 m) a menos de `radioM` (50 m) de alguna medición · **400** `{ error, campos }` zona que falta, mal escrita o de más de 0,5° por lado — pública; con `calculo=media` interpola las medias de cada sensor (T009) |
| `GET /nodos/resumen` 🔒👷 | — | **200** `{ total, activos, inactivos24h, inactivos7d, porCalibrar, umbralHoras }` · **401** · **403** — números de arriba de la página Nodos del panel (T021). `inactivos24h` son los que pasan del umbral de inactividad, `UMBRAL_INACTIVO_HORAS` en el `.env` (24 por defecto, T022) |
| `GET /nodos?busqueda=&estado=todos\|activos\|inactivos\|calibrar&pagina=1&porPagina=20` 🔒👷 | — | **200** `{ nodos: [ Nodo ], total }` (total sin paginar; `porPagina` máx. 100) · **400** filtro no válido (`campos`) · **401** · **403** — lista del panel (T021) |
| `GET /nodos/mapa?busqueda=&estado=` 🔒👷 | — | **200** `{ nodos: [ Nodo ], total }` sin paginar, solo los que tienen ubicación · **400** · **401** · **403** — mapa del panel (T021) |
| `POST /nodos/:numeroSerie/desvincular` 🔒👑 | — | **200** `{ numeroSerie }` · **404** el sensor no existe o no está vinculado · **401** · **403** — botón «Desvincular» del panel de Nodos. Quita el sensor a su portador igual que `DELETE /miSensor`; el sensor y sus mediciones se conservan y se puede volver a vincular desde la app |
| `POST /responderIncidencia` 🔒👷 | `{ idIncidencia, respuesta?, estado? }` | **200** `IncidenciaGestion` · **400** `{ error, campos }` · **404** · **401** · **403** — con respuesta se guarda quién responde (el usuario de la sesión), se manda por correo al usuario y, si no se indica estado, pasa a «resuelta» (T041). Desde T043 la respuesta también queda en la conversación |
| `GET /mensajesIncidencia?id=N` 🔒 | — | **200** `[ Mensaje ]` (la conversación, el más antiguo primero; la descripción de la incidencia es el primer mensaje y no se repite) · **401** · **404** no existe, o no es del usuario y este no es técnico ni administrador — Ayuda de la app, Ayuda de la web (T024) y panel (T043) |
| `POST /enviarMensajeIncidencia` 🔒 | `{ idIncidencia, texto, estado? }` | **201** `Mensaje` · **400** `{ error, campos }` (texto vacío o de más de 2000 caracteres, estado no válido) · **401** · **404** — quien envió la incidencia: su mensaje (si estaba «resuelta» vuelve a «abierta»; `estado` se ignora, no manda correo). Técnico o administrador: la respuesta del equipo, igual que `/responderIncidencia` con `respuesta` (un solo correo al usuario). T043; desde la web lo usa Ayuda para contestar al técnico (T024) |
| `GET /api/prevision/ozono?zona=Gandia` | — (pública, sin sesión) | **200** `{ zona, simulados, advertencia, modelo, ultima_observacion_utilizada, predicciones: [{ fecha_hora, ozono_predicho, nivel, clima: { temperatura, humedad, viento, codigo, nubes, sol } \| null }] × 48, hora_pico, valor_pico, nivel_pico, clima_fuente?, explicacion?, calculada_en?, desactualizada?, motivo_desactualizada? }` · **400** `{ error, zona_solicitada, zona_disponible }` zona sin modelo · **503** `{ error, motivo }` con `motivo` = `no_disponible` (servicio caído o error interno) o `desactivada` (`PREVISION_ACTIVA=0`); los servidores anteriores a T032 también respondían 503 con «ocupado» · **504** `{ error, motivo: "tiempo_agotado" }` — previsión de 48 h (T031 · T032). El texto de `error` es siempre genérico: nunca lleva trazas ni mensajes internos de Python |
| `GET /usuarios/conteo` 🔒👑 | — | **200** `{ todos, portadores, premium, administradores, tecnicos }` (números de las pestañas de Usuarios del panel; por los tres campos de roles) · **401** · **403** (T027) |
| `GET /usuarios?busqueda=&grupo=todos\|portadores\|premium\|administradores\|tecnicos&rol=todos\|administrador\|tecnico\|portador\|ciudadano&estado=todos\|activo\|pendiente\|inactivo&orden=alta\|nombre\|conexion&sentido=asc\|desc&pagina=1&porPagina=20` 🔒👑 | — | **200** `{ usuarios: [ UsuarioAdmin ], total }` (máx. 100 por página) · **400** filtro no válido · **401** · **403** — `grupo` son las pestañas del panel y usa los tres campos de roles (quien es técnico y portador sale en las dos); `rol` filtra por el rol más alto (T027). `orden` es `alta` (por defecto), `nombre` o `conexion`, y `sentido` `asc` o `desc` (por defecto `desc`, salvo con `nombre`, que es `asc`); quien no se ha conectado nunca sale siempre al final (T005) |
| `POST /usuarios` 🔒👑 | `{ nombre, apellidos, correo, contrasena?, rol: administrador\|tecnico }` | **201** `UsuarioAdmin` · **400** datos no válidos · **409** correo ya registrado · **401** · **403** — sin `contrasena` (así lo hace el panel) la cuenta queda `pendiente` y se le envía el correo de restablecer contraseña para que elija la suya; al elegirla pasa a `activo` (T027) |
| `PATCH /usuarios/:idUsuario/rol` 🔒👑 | `{ rol: administrador\|tecnico\|portador\|ciudadano }` | **200** `UsuarioAdmin` · **400** datos no válidos · **403** no puede quitarse el rol de administrador · **404** usuario no existe · **401** (T027) Quien tiene un sensor vinculado sigue siendo portador (`esPortador`) con cualquier rol. |
| `DELETE /usuarios/:idUsuario` 🔒👑 | — | **204** baja lógica · **400** identificador no válido · **404** usuario no existe · **401** · **403** (T027) |
| `POST /usuarios/baja` 🔒👑 | `{ ids: [ N ] }` | **200** `{ bajas }` · **400** lista no válida · **403** se incluye a sí mismo · **404** algún usuario no existe · **401** — botón «Dar de baja» del panel; todos o ninguno (T027) |
| `POST /usuarios/aviso` 🔒👑 | `{ ids: [ N ], asunto, mensaje }` | **200** `{ enviados, fallidos: [ { idUsuario, correo } ] }` · **400** `{ error, campos }` (asunto de 1 a 120 caracteres, mensaje de 1 a 2000) · **404** algún usuario no existe · **502** no se ha podido enviar ningún correo · **401** — botón «Enviar aviso» del panel: correo firmado por el administrador a cada usuario seleccionado (T007) |

👷 = solo técnicos y administradores (rol `tecnico` o `administrador`).
👑 = solo administradores.

`Incidencia = { idIncidencia, tipo, asunto, descripcion, estado, respuesta, responsable: { nombre, rol } | null, fechaCreacion, fechaRespuesta, sensor: { idSensor, numeroSerie } | null }` — `responsable` es quien respondió (para «Respuesta de Marc (técnico)»).
`IncidenciaGestion = Incidencia + usuario: { idUsuario, nombre, apellidos, correo }`, en `responsable` también `idUsuario` y, en `sensor`, también `nombre, estado, bateria, ultimaConexion, necesitaCalibracion`. También lleva `esperaRespuesta`: `true` si no está resuelta y lo último lo ha escrito el usuario (no hay mensajes ni respuesta, o el último mensaje es suyo). Es la etiqueta «Sin responder» del panel (T025).
`Aviso = { idAviso, tipo: 'personal' \| 'lugar', contaminante, valor, unidad, zona, latitud, longitud, fechaCreacion }` — `zona`: nombre del lugar («Casa (Gandía)») o, en los personales, las coordenadas en texto; `fechaCreacion` en ISO (UTC). No hay «leído»: la app lo guarda en el teléfono (T008).
`Mensaje = { idMensaje, idIncidencia, texto, fecha, autor: { idUsuario, nombre, rol } | null, delUsuario }` — `fecha` en ISO (UTC); `delUsuario` es `true` si lo escribió quien envió la incidencia («Tú» en la app) y `false` si lo escribió el equipo; `autor` es `null` si su cuenta se borró.
Los tests automáticos de las rutas REST están en `src/servidor_rest/test/test_api.js`; usan la base de pruebas `aeris_test` y no envían correos.
`UsuarioAdmin = { idUsuario, nombre, apellidos, correo, rol, esAdministrador, esTecnico, esPortador, premium, nodo, estado, fechaAlta, ultimaConexion }` — nunca incluye el hash de contraseña. `rol` es el más alto (administrador, técnico, portador, ciudadano); `premium` es `premiumHasta` en el futuro; `nodo` es el número de serie de su sensor vinculado o `null`; `estado` es `activo`, `pendiente` (creada desde el panel, aún sin contraseña) o `inactivo` (de baja); `ultimaConexion` es la última vez que inició sesión o que llegó una medición de su sensor (UTC), o `null` si nunca (T005). Una baja anula las sesiones existentes.
`Medicion = { idMedicion, contaminante, valor, unidad, fecha, latitud, longitud }` — `fecha` en ISO (UTC); nunca dice quién la tomó.
`Lugar = { id, idLugar, idUsuario, nombre, tipo, direccion, zona, latitud, longitud, avisosActivos, ozonoActual, ozono }`. La exposición usa la interpolación inversa al cuadrado de la distancia de mediciones O3 de las últimas 24 horas; si no hay, devuelve `null`. Todas las operaciones filtran por el usuario de la sesión.

Errores comunes: **400** JSON mal formado · **401** sin sesión · **403** el rol no tiene permiso · **404** ruta que no existe · **500** error del servidor (sin detalles).

### Módulo ServidorREST (NUEVO)

```text
  logica: Logica                --> crearServidor() -->
  reglasExtra: (Express) -->        |     (reglasExtra es opcional: otras tareas y los tests)
  Express                       <-- |
```

### Módulo ReglasREST (NUEVO)

```text
                                    --------- ReglasREST -----------------------------
                                    |
  servidor: Express             --> cargarReglasREST() -->
  logica: Logica                    |
                                    |
  error: Error                  --> responderError() -->
  respuesta: Response               |     ErrorLogica --> 400 / 401 / 404 / 409; otro --> 500
                                    |
  funcion: (peticion, respuesta) --> Promesa
                                --> envolver() --> Middleware
                                    |
                                    -------------------------------------------------
```

### Módulo Autorizacion (NUEVO)

```text
                                    --------- Autorizacion ---------------------------
                                    |
  cabecera: Texto               --> extraerToken() --x
  Texto | null                  <-- |
                                    |
  logica: Logica                --> requiereSesion() --x
  rolesPermitidos: Lista<Texto>     |     lista vacía = cualquier rol con sesión
  Middleware                    <-- |     401 sin sesión · 403 rol sin permiso;
                                    |     si pasa: peticion.usuario = UsuarioSesion
                                    -------------------------------------------------
```

Otras tareas protegen sus rutas así:

```js
servidor.get('/usuarios', requiereSesion(logica, ['administrador', 'tecnico']), ...);
```

### Módulo EnviadorCorreo (NUEVO)

```text
  config: ( host, puerto, usuario, contrasenya, remitente )
                                --> crearEnviadorCorreo() -->
  (destinatario: Texto, asunto: Texto, texto: Texto) --> Promesa   <--
```

### Módulo ServicioPrediccion (NUEVO, T032)

```text
                                    --------- ServicioPrediccion ----------------------
                                    |
                                    | TTL_CACHE_MS = 5 min · TIEMPO_ESPERA_MS = 10 s · TIEMPO_ARRANQUE_MS = 20 s (solo la 1ª vez)
                                    | ESPERA_REINICIO_MS = 5 s · GRACIA_SALIDA_MS = 100 ms
                                    |
                                --> predecir() -->
  Promise<Resultado>            <-- |     (rechaza siempre con ErrorPrevision { motivo })
                                    |     caché < 5 min --> la devuelve; cálculo en curso --> lo comparte;
                                    |     si no, lanza el worker (si hace falta) y le pide una predicción
                                    |
                                --> detener() -->     para el worker (y todo su árbol de procesos) y vacía la caché
                                    |
                                    |    --> obtenerProceso() --x    lanza el worker; falla si estamos en la espera de reinicio
                                    |    linea: Text --> alRecibirLinea() --x    JSON de la respuesta; «error» de Python --> solo al log
                                    |    proceso: ChildProcess, causa: Text --> descartar() --x
                                    |         error / close / exit / timeout / error de stdin·stdout·stderr
                                    |         --> lo mata (árbol), falla la petición en curso y fija la espera de reinicio
                                    |
                                    -------------------------------------------------

  servidor: Express,
  opciones: { activa: B, servicio: ServicioPrediccion }
                                --> cargarRutasPrevision() --> ServicioPrediccion       (RutasPrevision.js)
  servidor: Express,
  logica: Logica,
  reglasExtra, opciones: { prevision: B, servicioPrevision }
                                --> crearServidor() --> Express                          (ServidorREST.js)
```

---

## 2. Aclaraciones del diseño

- **Cerrar sesión:** no hay ruta; el cliente borra su token (las sesiones son tokens firmados, ver `logica_design.md`).
- **AERIS Premium (T002 del Sprint 4):** `Autorizacion.requierePremium(logica)` va después de `requiereSesion()` en las rutas que son solo de Premium y responde **403** `{ error: "Esta función es de AERIS Premium", premium: false }` si el usuario no lo es; la app y la web lo usan para llevar a la pantalla de planes. `GET /api/prevision/ozono` sigue siendo pública, pero si la petición no trae la sesión de un usuario Premium (`esPeticionPremium()`) devuelve solo las horas de hoy en España, con su pico, `premium: false` y `solo_hoy: true` (`recortarAHoy()`); con Premium, las 48 horas con `premium: true` y `solo_hoy: false`. Para que un usuario Premium vea las 48 horas, la app y la web tienen que enviar `Authorization: Bearer <token>` también en esta petición. Tests: `test/test_api_premium.js` y `src/logica/test/test_premium.js`.
- **Entrar con huella (T023):** la huella **nunca llega al servidor**. El móvil la comprueba con `BiometricPrompt` y, si es correcta, abre una clave aleatoria de 256 bits guardada en el Android Keystore. El servidor solo recibe esa clave y guarda su SHA-256 en la tabla `Huellas`, unido al usuario que la activó con su sesión abierta. Así sabe de quién es: `POST /entrarConHuella` busca el hash y abre la sesión de ese usuario, como `/iniciarSesion`. Es el esquema del profesor: `obtenerHuella()` lo hace el móvil, `altaUsuario(TextoHuella, idUsuario)` es `/activarHuella` y `comprobarContraseña(TextoHuella)` es `/entrarConHuella`.
- **Configuración** en `src/servidor_rest/.env` (copiar de `.env.ejemplo`; `.env` no se sube a GitHub): puerto, conexión a MySQL, `CLAVE_TOKENS` (clave secreta que firma los tokens; sin ella se usa una de desarrollo y se avisa en la consola), URL de la página de restablecer contraseña y SMTP.
- **Páginas estáticas:** el servidor sirve la carpeta `src/web_publica` (`express.static`). Por ahora solo `restablecer.html` (ver `web_publica_design.md`).
- **Sin SMTP** (`SMTP_HOST` vacío) el correo de recuperación se muestra en la consola del servidor en lugar de enviarse. Así se puede probar en local sin una cuenta de correo.
- **Vinculación por correo (T005/T037, diseño T038):** el GET del enlace del correo **no cambia nada**: solo enseña la pregunta con un botón, y el botón hace el POST. Así, si el programa de correo (por ejemplo, Outlook de la UPV) abre los enlaces solo para revisarlos, no se vincula ni se rechaza nada sin que la persona pulse. La respuesta válida y de un solo uso se procesa en una transacción; al confirmar asigna el sensor, activa `esPortador` y cambia `role` de `ciudadano` a `portador`. Las páginas las monta `PaginaVinculacion.js`, con el logotipo, los colores y el diseño adaptable de AERIS; el resultado confirma «Sensor vinculado», «Vinculación rechazada» o «Enlace no válido».
- **`URL_VINCULACION`** (en `.env`, opcional): dirección que llevan los botones del correo. Si no se pone, se usa el mismo servidor que `URL_RESTABLECER` + `/responderVinculacion`. En local es `http://localhost:8080/…` (el correo hay que abrirlo en el ordenador del servidor); en el servidor de la UPV es `https://pfermar1.upv.edu.es/responderVinculacion`, así que el correo se puede abrir desde cualquier sitio, también desde el móvil.
- **Mediciones (T017):** la app recibe las tramas del nodo (`doc/arduino_design.md`), se queda con las de `numeroSerie` de `/usuarioActual`, les pone la hora y la ubicación del móvil y las envía con `POST /guardarMedicion`. `numeroSerie` son las 12 cifras que van detrás de «AERI» en el UUID. Si no hay conexión, las guarda y las reenvía después: el servidor no duplica una medición del mismo sensor, contaminante y segundo, y responde **200** con `nueva: false` para que la app la borre igualmente. Se rechazan (y se apuntan en la consola) las que tienen datos que faltan o fuera de rango: valor de 0 a 2000 µg/m³, latitud y longitud válidas y fecha de los últimos 7 días (con 5 min de margen hacia el futuro).
- **Incidencias (T041):** la misma API sirve a la app (pantalla Ayuda, T043) y a la web (página Ayuda, T042, y pantalla Incidencias del panel, T044). Los técnicos y los administradores ven todas; cada usuario solo las suyas (`/misIncidencias`). En `/incidencias` un parámetro vacío cuenta como no enviado y uno repetido da 400. Con la palabra «en curso» hay que codificar el espacio (`estado=en%20curso`).
- **Puerto 8080:** la app lo usa en el emulador como `http://10.0.2.2:8080` (`LogicaFakeRegistro.URL_SERVIDOR`).
- **El registro abre sesión:** `POST /registrarUsuario` ya devuelve el token, para que la app no tenga que iniciar sesión justo después de registrarse.
- **Previsión de ozono (T032):** `ServidorREST` monta `cargarRutasPrevision()` (`RutasPrevision.js`) y `ServicioPrediccion.js` gestiona el proceso Python persistente `src/prevision/worker_prediccion.py` (una petición por línea de JSON). La app llama a esta ruta en el **puerto 8080**; `mainServidorPrevision.js` (puerto 8081, `PUERTO_PREVISION`) es un servidor independiente solo para pruebas (`test/test_prevision_api.js`). Los datos son **de demostración** (`simulados: true`): el servicio reutiliza 48 horas históricas con las fechas desplazadas, y la app lo indica siempre. Solo hay modelo para Gandia.
- **Arranque perezoso:** Python **no se lanza al crear el servidor**, sino en la primera petición de previsión (la primera tarda unos 5 s en cargar el modelo; por eso tiene 20 s de margen extra). Si Python, el modelo o los datos no están disponibles, el servidor REST arranca igual y solo la previsión responde 503.
- **Clima de cada hora (T020 · H036):** `ClimaPrevision.js` (clase `ServicioClima`) pide a Open-Meteo la previsión horaria de Gandia (temperatura °C, humedad %, viento km/h y código de tiempo WMO) y `anadirClima()` pone en cada hora su `clima`. La respuesta se guarda 30 minutos y se espera como mucho 4 s; si falla, la previsión sale igual con `clima: null` y no se vuelve a intentar hasta pasado 1 minuto. El clima es una previsión real; el ozono sigue siendo simulado. `PREVISION_CLIMA=0` en `.env` lo quita. Tests: `test/test_clima_prevision.js` (sin red).
- **Última previsión guardada y sin Python (T011):** `AlmacenPrevision.js` guarda en `data/prevision/ultima_prevision.json` (o `PREVISION_ARCHIVO`) la última previsión calculada, con `calculada_en`. Si Python falla (o `PREVISION_PYTHON=0`, como en la UPV, donde no se puede ejecutar), `GET /api/prevision/ozono` devuelve esa previsión con `desactualizada` (`true` si no se pudo calcular o tiene más de 2 h) y `motivo_desactualizada` (`no_se_pudo_calcular` o `antigua`); sin ninguna guardada, 503 como antes. `POST /api/prevision/ozono` (cabecera `Authorization: Bearer <PREVISION_TOKEN>`, cuerpo = la previsión) la recibe del script `src/prevision/generar_prevision.py --enviar … --cada-hora`, que la recalcula al principio de cada hora: **200** `{ guardada, calculada_en }` · **400** `{ error, campos }` · **401** token incorrecto · **503** `recepcion_no_configurada` si el servidor no tiene `PREVISION_TOKEN`. El clima añade `nubes` (%) y `sol` (W/m²) y la respuesta lleva `explicacion` (por qué sube el ozono a la hora del pico). Tests: `test/test_prevision_almacen.js`; script: `src/prevision/test/test_generar_prevision.py`; comparación con y sin previsión del tiempo: `src/prevision/comparar_con_prevision_tiempo.py`.
- **Desactivar la previsión:** `PREVISION_ACTIVA=0` en `.env` (o `crearServidor(logica, reglasExtra, { prevision: false })` en los tests): la ruta responde 503 con `motivo: "desactivada"` y Python no se lanza nunca. Los tests de las demás rutas no necesitan Python.
- **Caché y peticiones simultáneas:** el último resultado válido se reutiliza **5 minutos** (los errores no se guardan). El worker atiende una predicción a la vez, pero las peticiones que lleguen mientras hay un cálculo en curso **comparten ese cálculo**: ya no hay respuestas 503 «ocupado».
- **Caída y recuperación del worker:** error de arranque, de `stdin`/`stdout`/`stderr`, `exit`/`close` o tiempo agotado descartan el worker: se mata **todo su árbol de procesos** (el predictor crea decenas de subprocesos `joblib/loky`; en Windows `kill()` solo mataría el principal y los demás quedarían huérfanos, por eso se usa `taskkill /T`), la petición en curso falla enseguida (503, o 504 si fue por tiempo) y no se vuelve a lanzar hasta pasados 5 s. La primera petición posterior lo lanza de nuevo. Un worker colgado se mata para que su respuesta tardía no llegue a otra petición.
- **Sin filtrar nada interno:** el cliente solo recibe `{ error, motivo }` con textos genéricos. Las trazas, rutas y mensajes de Python (stderr, `{"error": …}`) se escriben en la consola del servidor con el prefijo `[previsión]`.
- **Niveles de la previsión:** el campo `nivel` usa los mismos límites y nombres que `NivelOzono` de la app (`bueno` ≤ 100, `moderado` ≤ 180, `malo` ≤ 240 y `muy_malo`, en µg/m³; `clasificar_nivel()` en `servicio_prediccion_api.py`). La app, aun así, clasifica cada hora con `NivelOzono.desdeValor()` a partir de `ozono_predicho`, para tener una única fuente de verdad.
- **JSON de la app:** las claves son las de `LogicaFakeRegistro.crearJSON()` (`nombre`, `apellidos`, `correo`, `contrasena`). En la BD se guardan en `nombre`, `apellidos`, `email` y `passwordHash`.

---

## 3. Reglas generales

- **Lenguaje:** JavaScript (Node.js 18 o superior), Express 4.
- **Cabecera de fichero** y **cabecera de cada función** con su diseño lógico y una línea `What it does:`.
- **Tests automáticos (mocha):** `npm test` desde `src/servidor_rest`. Arrancan el servidor en un puerto libre con la BD de pruebas `aeris_test` y hacen peticiones HTTP reales a cada ruta (códigos 200/201/204/400/401/403/404/409). La vinculación, las incidencias, las mediciones y los lugares tienen sus propios ficheros: `test_api_vinculacion.js`, `test_api_incidencias.js`, `test_api_mediciones.js` y `test_api_lugares.js`.
- **Tests de la previsión (T032):** `test/test_servicio_prediccion.js` (mocha, **sin MySQL ni Python**): arranque perezoso, desactivación, caché de 5 minutos, peticiones simultáneas, errores de spawn/stdin/stdout/stderr/exit, caída y recuperación, tiempo agotado, que no se filtren mensajes internos y que no queden procesos huérfanos (con procesos falsos y con un worker real hecho con Node). `test/test_prevision_api.js` exige el servidor de previsión en el puerto 8081.
