# Diseño de la base de datos (bd)

Motor: **MySQL / MariaDB** (XAMPP en local).
Base de datos: `aeris` (codificación `utf8mb4`).
Script: [`src/bd/usuarios.sql`](../src/bd/usuarios.sql)

Sigue el diagrama de la BD en Figma (enlace en el README). Ahora hay 13 tablas: `Usuarios`, `Contaminantes`, `Sensores`, `Mediciones` (T015), `Incidencias` (T041), `MensajesIncidencia` (T043), `Lugares` (T046), las tres de las alertas, `Avisos`, `EstadoAlertaPersonal` y `EstadoAlertaLugar` (T020), `Huellas` (T023), `MedicionesOficiales` (T033) y `Suscripciones` (T002 del Sprint 4). La solicitud de vinculación va en columnas de `Sensores` (T005) y los roles, en tres columnas de `Usuarios` (roles múltiples, T036). Las sesiones y los enlaces de recuperación de contraseña de T016 son tokens firmados por el servidor, así que no necesitan tablas (ver `logica_design.md`). El resto (MovimientosPuntos, Insignias, UsuarioInsignia, Recompensas, Canjes, Campañas, ZonasSensibles) se añadirá en las tareas correspondientes.

## Tabla `Usuarios`

Personas registradas en la plataforma (app y web). Igual que en el diagrama de Figma.

Un usuario puede tener varios roles a la vez (por ejemplo, administrador y portador), así que los roles son tres columnas BOOLEAN en lugar de una columna `role`. Quien se registra empieza con los tres a FALSE (es un ciudadano). `esPortador` pasa a TRUE cuando el comprador confirma la vinculación de su sensor (T037), y `esAdministrador` y `esTecnico` los asigna un administrador desde el panel.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idUsuario` | INT | PK, AUTO_INCREMENT | Identificador del usuario |
| `esAdministrador` | BOOLEAN | NOT NULL, DEFAULT FALSE | Puede entrar en el panel y gestionar usuarios y nodos |
| `esTecnico` | BOOLEAN | NOT NULL, DEFAULT FALSE | Puede entrar en el panel y responder incidencias |
| `esPortador` | BOOLEAN | NOT NULL, DEFAULT FALSE | Tiene un sensor vinculado. Pasa a TRUE al confirmar la vinculación |
| `nombre` | VARCHAR(50) | NOT NULL | Nombre |
| `apellidos` | VARCHAR(100) | NOT NULL | Apellidos |
| `email` | VARCHAR(255) | NOT NULL, UNIQUE | Correo en minúsculas. Se usa para iniciar sesión |
| `passwordHash` | VARCHAR(255) | NOT NULL | `scrypt$<sal>$<hash>`, nunca la contraseña en claro |
| `fechaAlta` | DATETIME | NOT NULL, DEFAULT UTC_TIMESTAMP | Fecha de creación de la cuenta (UTC) |
| `alertas` | BOOLEAN | NOT NULL, DEFAULT TRUE | Si quiere recibir alertas (lo usa T020) |
| `estado` | VARCHAR(20) | NOT NULL, DEFAULT 'activo' | `activo`, `pendiente` (cuenta creada desde el panel que todavía no tiene contraseña) o `inactivo` (dada de baja: no puede iniciar sesión) |
| `umbralAlerta` | DOUBLE | NULL | Umbral de alerta elegido (perfil); NULL = el de por defecto (180 µg/m³) |
| `premiumHasta` | DATETIME | NULL | Hasta cuándo es premium; NULL = no es premium |
| `foto` | MEDIUMTEXT | NULL | Foto de perfil: JPEG de 256×256 en base64 (unos 30 KB); NULL = sin foto. Añadida en T010 |
| `fechaCambioContrasena` | DATETIME | NULL | Último cambio de contraseña (UTC), desde el perfil o con el enlace de recuperación. Hasta 24 h después no se puede volver a cambiar. NULL = nunca la ha cambiado. Sprint 3, T001 |
| `recuperacionesDesde` | DATETIME | NULL | Primer enlace de recuperación de la hora en curso (UTC). Sprint 3, T001 |
| `recuperacionesEnviadas` | INT | NOT NULL, DEFAULT 0 | Enlaces de recuperación enviados desde `recuperacionesDesde`; como mucho 3 por hora. Sprint 3, T001 |
| `ultimaConexion` | DATETIME | NULL | Última vez que se conectó (UTC): al iniciar sesión en la app o la web, o al llegar una medición de su sensor. Sale en la pantalla Usuarios del panel y se puede ordenar por ella. NULL = nunca. Sprint 3, T005 |

## Tabla `Contaminantes` (T015)

Contaminantes que puede medir AERIS y sus umbrales.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idContaminante` | INT | PK, AUTO_INCREMENT | Identificador |
| `nombre` | VARCHAR(100) | NOT NULL, UNIQUE | Nombre (p. ej. O3) |
| `unidad` | VARCHAR(20) | NOT NULL | Unidad de medida |
| `umbralModerado`, `umbralMalo`, `umbralMuyMalo` | DOUBLE | NULL | Límites de cada nivel |

## Tabla `Sensores` (T015 + T005)

Sensores fabricados. Cada uno está ligado al correo de quien lo compró. La solicitud de vinculación se guarda en la misma fila (no hace falta otra tabla).

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idSensor` | INT | PK, AUTO_INCREMENT | Identificador del sensor |
| `numeroSerie` | VARCHAR(100) | NOT NULL, UNIQUE | Número de serie del código QR |
| `sensibilidad` | DOUBLE | NOT NULL | Sensibilidad del QR (calibración) |
| `correoCompra` | VARCHAR(255) | NOT NULL | Correo de quien lo compró; ahí se manda el correo de confirmación (T005) |
| `idUsuario` | INT | FK → Usuarios, NULL, ON DELETE RESTRICT | Dueño del sensor; NULL = sin vincular |
| `nombre` | VARCHAR(100) | NOT NULL, DEFAULT 'Sensor AERIS' | Nombre que ve el usuario |
| `estado` | VARCHAR(20) | NOT NULL, DEFAULT 'inactivo' | Estado del sensor |
| `bateria` | INT | NULL, CHECK 0–100 | Batería en % |
| `ultimaConexion` | DATETIME | NULL | Última vez que envió datos |
| `necesitaCalibracion`, `luzActiva` | BOOLEAN | NOT NULL, DEFAULT FALSE | Datos del sensor del diagrama |
| `idSolicitante` | INT | FK → Usuarios, NULL, ON DELETE SET NULL | Quién ha pedido vincularlo (T005) |
| `estadoSolicitud` | VARCHAR(20) | NULL, CHECK | 'pendiente', 'confirmada' o 'rechazada' (T005) |
| `fechaSolicitud` | DATETIME | NULL | Cuándo se pidió o se reenvió el correo, UTC (T005) |

`idUsuario` admite NULL porque un sensor recién fabricado todavía no tiene dueño: se rellena cuando el comprador confirma la vinculación.

Como no hay compra en la app, el script mete dos sensores de prueba comprados con `pkaynak@upv.edu.es`: `092021010920` y `092021011003` (el del nodo montado, T004). Si la BD ya estaba creada, `src/bd/actualizar_T004.sql` añade el segundo.

## Tabla `Mediciones` (T015)

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idMedicion` | INT | PK, AUTO_INCREMENT | Identificador |
| `idSensor` | INT | FK → Sensores, NOT NULL | Sensor que midió |
| `idUsuario` | INT | FK → Usuarios, NOT NULL | Usuario que llevaba el sensor |
| `idContaminante` | INT | FK → Contaminantes, NOT NULL | Qué se midió |
| `valorMedicion` | DOUBLE | NOT NULL | Valor medido |
| `ubicacion` | POINT | NOT NULL | Dónde se midió |
| `fechaHora` | TIMESTAMP | NOT NULL, DEFAULT CURRENT_TIMESTAMP | Cuándo se midió (la hora del móvil al recibir la trama) |

Clave única `uk_mediciones_unica (idSensor, idContaminante, fechaHora)`: una medición reenviada por la app (sin conexión) no se guarda dos veces (T017). `ubicacion` es `POINT(longitud, latitud)`.

El script mete en `Contaminantes` el ozono: `O3`, en µg/m³, con los umbrales 100 (valor guía de la OMS), 180 (información) y 240 (alerta).

## Tabla `Incidencias` (T041)

Las que el usuario envía desde Ayuda (app y web). Las reciben y las responden los técnicos y los administradores. Sigue el diagrama de Figma y añade `asunto` e `idResponsable`, que pide el diseño de la pantalla Ayuda (título de cada incidencia y «Respuesta de Marc (técnico)»).

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idIncidencia` | INT | PK, AUTO_INCREMENT | Identificador |
| `idUsuario` | INT | FK → Usuarios, NOT NULL, ON DELETE CASCADE | Quién la envió |
| `idSensor` | INT | FK → Sensores, NULL, ON DELETE SET NULL | Sensor del que se habla; NULL si no va de un sensor (p. ej. la cuenta) |
| `tipo` | VARCHAR(10) | NOT NULL, CHECK | 'sensor', 'datos', 'cuenta' u 'otra' |
| `asunto` | VARCHAR(120) | NOT NULL | Título corto que escribe el usuario (el de la tarjeta en «Mis incidencias») |
| `descripcion` | TEXT | NOT NULL | Lo que escribe el usuario |
| `estado` | VARCHAR(10) | NOT NULL, DEFAULT 'abierta', CHECK | 'abierta', 'en curso' o 'resuelta' |
| `respuesta` | TEXT | NULL | Última respuesta del técnico o administrador (la sigue usando la web; la conversación completa está en `MensajesIncidencia`, T043) |
| `idResponsable` | INT | FK → Usuarios, NULL, ON DELETE SET NULL | Técnico o administrador que respondió (su nombre sale junto a la respuesta) |
| `fechaCreacion` | DATETIME | NOT NULL, DEFAULT UTC_TIMESTAMP | Cuándo se envió (UTC) |
| `fechaRespuesta` | DATETIME | NULL | Cuándo se respondió (UTC) |

## Tabla `MensajesIncidencia` (T043)

La conversación de cada incidencia desde la pantalla Ayuda de la app (y desde el panel): lo que el usuario añade después de enviarla y lo que responden los técnicos y los administradores, por orden de fecha. **No hay una tabla de mensajes distinta**: esta es la única. La descripción de la incidencia es el primer mensaje del usuario y se queda en `Incidencias.descripcion` (no se copia aquí).

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idMensaje` | INT | PK, AUTO_INCREMENT | Identificador |
| `idIncidencia` | INT | FK → Incidencias, NOT NULL, ON DELETE CASCADE | Incidencia a la que pertenece; al borrarla se borran sus mensajes |
| `idAutor` | INT | FK → Usuarios, NULL, ON DELETE SET NULL | Quién lo escribió: el usuario de la incidencia o un técnico o administrador. NULL si se borró su cuenta |
| `texto` | TEXT | NOT NULL | El mensaje (la lógica admite hasta 2000 caracteres) |
| `fecha` | DATETIME | NOT NULL, DEFAULT UTC_TIMESTAMP | Cuándo se escribió (UTC) |

El índice `idx_mensajes_incidencia (idIncidencia, fecha, idMensaje)` sirve para leer la conversación en orden y para la clave foránea. El rol del autor no se guarda: se calcula al leer, con los roles que tenga el usuario (el mismo método que ya usa «Respuesta de Marc (técnico)»).

## Tabla `Lugares` (T046 · H034, H035)

Lugares habituales, privados por usuario. La app envía la dirección y sus coordenadas; el servidor guarda `POINT(longitud, latitud)` y la preferencia de avisos.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idLugar` | INT | PK, AUTO_INCREMENT | Identificador del lugar |
| `idUsuario` | INT | FK → Usuarios, NOT NULL, ON DELETE CASCADE | Propietario |
| `nombre` | VARCHAR(80) | NOT NULL | Nombre elegido por el usuario |
| `tipo` | VARCHAR(20) | NOT NULL, CHECK | `casa`, `trabajo`, `colegio` u `otro` |
| `direccion` | VARCHAR(255) | NOT NULL | Dirección o municipio para mostrar |
| `ubicacion` | POINT | NOT NULL | Coordenadas validadas; se usa para interpolar el ozono |
| `avisosActivos` | BOOLEAN | NOT NULL, DEFAULT TRUE | Preferencia de avisos del lugar |

## Tabla `Huellas` (T023 · H002)

Móviles con «Entrar con huella» activado. La huella no sale nunca del móvil: el móvil guarda una clave aleatoria en el Android Keystore, que solo se abre con la huella, y aquí se guarda el SHA-256 de esa clave. Con él el servidor sabe de qué usuario es la clave cuando la app entra con la huella.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idHuella` | INT | PK, AUTO_INCREMENT | Identificador; la app lo guarda para poder quitar la huella sin el dedo |
| `idUsuario` | INT | FK → Usuarios, NOT NULL, ON DELETE CASCADE | Usuario que la activó con su sesión abierta |
| `claveHash` | CHAR(64) | NOT NULL, UNIQUE | SHA-256 (hex) de la clave del móvil; nunca la clave |
| `dispositivo` | VARCHAR(100) | NOT NULL | Nombre del móvil («Google Pixel 7») |
| `huellaContrasena` | CHAR(16) | NOT NULL | Huella del hash de la contraseña al activarla: si la contraseña cambia, deja de valer (como los tokens) |
| `fechaAlta` | DATETIME(3) | NOT NULL | Cuándo se activó (UTC) |
| `ultimoUso` | DATETIME(3) | NOT NULL | Última vez que se entró con ella; a los 30 días sin usarla caduca |

Como mucho 5 móviles por usuario: al activar el sexto se borra el que lleva más tiempo sin usarse.

## Tabla `Suscripciones` (T002 del Sprint 4)

Cada plan de AERIS Premium que contrata un usuario. El pago es simulado: no se cobra nada. `Usuarios.premiumHasta` guarda el final del último plan y es lo que miran las funciones Premium (avisos en los lugares, rutas limpias, historial…).

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idSuscripcion` | INT | PK, AUTO_INCREMENT | Identificador |
| `idUsuario` | INT | FK → Usuarios, NOT NULL, ON DELETE CASCADE | Quién lo contrata |
| `plan` | VARCHAR(20) | NOT NULL | `mensual` (2,99 €), `anual` (24,99 €) o `recompensa` (meses gratis canjeados con puntos, T005) |
| `inicio` | DATETIME | NOT NULL | Cuándo empieza (UTC). Si ya era Premium, cuando acaba el plan anterior |
| `fin` | DATETIME | NOT NULL | Cuándo acaba (UTC): un mes o un año después de `inicio` |
| `precio` | DECIMAL(6,2) | NOT NULL, DEFAULT 0 | Lo que «pagó» (0 en las recompensas) |
| `estado` | VARCHAR(20) | NOT NULL, DEFAULT `'activa'` | `activa`; se deja para poder cancelar en el futuro |
| `fechaAlta` | DATETIME | NOT NULL, DEFAULT UTC_TIMESTAMP() | Cuándo se contrató |

Índice `(idUsuario, fin)` para encontrar rápido el plan en vigor.

## Tabla `MedicionesOficiales` (T033 · H007, H008, H010)

Mediciones horarias de las estaciones oficiales de la Red Valenciana de Vigilancia y Control de la Contaminación Atmosférica (datos abiertos de la GVA). El servidor las descarga cada hora (`EstacionesOficiales.js`) y el mapa las muestra junto a las de los sensores con `tipo: "oficial"`. No están en `Mediciones` porque allí el sensor y el usuario son obligatorios, y una estación no tiene ninguno de los dos. No tiene claves ajenas: el contaminante se guarda con el código del mapa.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idMedicionOficial` | INT | PK, AUTO_INCREMENT | Identificador (el mapa lo da en negativo) |
| `codigoEstacion` | VARCHAR(8) | NOT NULL | Código de la GVA («46131002» = Gandia) |
| `nombreEstacion` | VARCHAR(100) | NOT NULL | Nombre de la estación («Gandia», «València - Centre») |
| `contaminante` | VARCHAR(10) | NOT NULL | `O3`, `NO2`, `SO2`, `CO`, `PM10` o `PM2.5` |
| `valor` | DOUBLE | NOT NULL | Media horaria: µg/m³; el CO, en mg/m³ |
| `unidad` | VARCHAR(10) | NOT NULL | `µg/m³` o `mg/m³` |
| `ubicacion` | POINT | NOT NULL | `POINT(longitud, latitud)` de la estación |
| `fechaHora` | DATETIME | NOT NULL | Hora de la medición en UTC (la GVA la publica en hora de España) |

Claves: UNIQUE (`codigoEstacion`, `contaminante`, `fechaHora`), así cada estación, contaminante y hora se guarda una sola vez (si la GVA corrige el dato, se actualiza); índice (`contaminante`, `fechaHora`) para el mapa.

## Tabla `Avisos` (T020 · H015)

Avisos que el servidor crea para cada usuario cuando se supera su umbral (aviso personal) o cuando empeora el aire en uno de sus lugares (aviso de lugar). La app y la web leen el mismo estado mediante `GET /avisos`; `leido` permite sincronizar las lecturas entre ambas.

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idAviso` | INT | PK, AUTO_INCREMENT | Identificador |
| `idUsuario` | INT | FK → Usuarios, NOT NULL, ON DELETE CASCADE | A quién va el aviso |
| `tipo` | VARCHAR(10) | NOT NULL, CHECK | `personal` o `lugar` |
| `contaminante` | VARCHAR(50) | NOT NULL | Contaminante (p. ej. O3) |
| `valor` | DOUBLE | NOT NULL | Valor que ha hecho saltar el aviso |
| `unidad` | VARCHAR(20) | NOT NULL | Unidad del valor |
| `zona` | VARCHAR(400) | NOT NULL | Texto de la zona o nombre del lugar |
| `latitud`, `longitud` | DOUBLE | NOT NULL | Dónde se abre el mapa al pulsar el aviso |
| `fechaCreacion` | DATETIME(3) | NOT NULL, DEFAULT UTC_TIMESTAMP(3) | Cuándo se creó (UTC) |
| `leido` | BOOLEAN | NOT NULL, DEFAULT FALSE | Estado compartido entre la app y la web (T012) |

El índice `ix_avisos_usuario (idUsuario, idAviso)` sirve para pedir avisos por páginas (`desdeId`). La ruta `GET /avisos/sinLeer` calcula el contador total sin limitarse a una página.

## Tablas `EstadoAlertaPersonal` y `EstadoAlertaLugar` (T020)

Guardan cuándo se envió el último aviso, para no repetirlo: como máximo un aviso personal por hora y un aviso de lugar cada 3 horas.

`EstadoAlertaPersonal`:

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idUsuario` | INT | PK, FK → Usuarios, ON DELETE CASCADE | Usuario |
| `ultimoEnvio` | DATETIME(3) | NULL | Último aviso personal enviado (UTC) |

`EstadoAlertaLugar`:

| Columna | Tipo | Restricciones | Descripción |
|---|---|---|---|
| `idLugar` | INT | PK, FK → Lugares, ON DELETE CASCADE | Lugar |
| `ultimoNivel` | VARCHAR(20) | NULL | Último nivel calculado del lugar (para saber si ha empeorado) |
| `ultimoEnvio` | DATETIME(3) | NULL | Último aviso de ese lugar (UTC) |

Al borrar un usuario o un lugar se borra también su estado.

## Aclaraciones

- `email` es UNIQUE: si se intenta registrar un correo que ya existe, la BD lo rechaza y el servidor responde **409** a la app.
- La app envía el JSON con las claves `nombre`, `apellidos`, `correo` y `contrasena`. La lógica (`logica_design.md`) las guarda en `nombre`, `apellidos`, `email` y calcula `passwordHash`.
- La foto se guarda en la misma tabla (una columna, no una tabla nueva) para que se vea en cualquier teléfono donde el usuario inicie sesión.
- Premium no es un rol: un usuario es premium mientras `premiumHasta` sea una fecha futura.
- «Ciudadano» tampoco es una columna: es un usuario con los tres roles a FALSE.

## Cómo crear las tablas

1. Abrir XAMPP Control Panel y pulsar **Start** en Apache y MySQL.
2. Abrir `http://localhost/phpmyadmin`.
3. Pestaña **Importar** → seleccionar `src/bd/usuarios.sql` → **Importar**.
4. Debe aparecer la base de datos `aeris` con las 13 tablas: `Avisos`, `Contaminantes`, `EstadoAlertaLugar`, `EstadoAlertaPersonal`, `Huellas`, `Incidencias`, `Lugares`, `Mediciones`, `MedicionesOficiales`, `MensajesIncidencia`, `Sensores`, `Suscripciones` y `Usuarios`.

**Instalación limpia (BD nueva):** basta con `src/bd/usuarios.sql`, que ya incluye todas las tablas y los roles múltiples. No hay que importar ningún `actualizar_*.sql`.

**Si la BD ya estaba creada antes de T010:** importar también `src/bd/actualizar_T010.sql`, que añade la columna `foto` sin borrar los usuarios.

**Si la BD ya estaba creada** (con la tabla `Sensores` antigua de T005 o con la de T015 sin las columnas de vinculación): importar primero `src/bd/usuarios.sql` y después `src/bd/actualizar_T005.sql`. Añade las columnas que falten y el sensor de prueba sin borrar nada. Se puede importar más de una vez. Usa sintaxis de MariaDB (la de XAMPP y la del servidor de la UPV).

**Si la BD ya estaba creada antes de T017:** importar `src/bd/actualizar_T017.sql`, que añade el ozono a `Contaminantes` y la clave única de `Mediciones`. Se puede importar más de una vez.

**Si la BD ya estaba creada antes de T041:** importar `src/bd/actualizar_T041.sql`, que crea la tabla `Incidencias` sin borrar nada. Si ya se había importado una versión anterior (sin `asunto` ni `idResponsable`), borrar antes la tabla con `DROP TABLE Incidencias;`.

**Si la BD ya estaba creada antes de T043:** importar `src/bd/actualizar_T043.sql`, que crea `MensajesIncidencia` y pasa a ella las respuestas que ya había en `Incidencias.respuesta`, para que salgan en la conversación. **No borra ni cambia nada** (solo crea la tabla y añade filas) y se puede importar más de una vez sin duplicar mensajes. Requiere que exista la tabla `Incidencias` (de T041).

**Si la BD ya estaba creada antes de T046:** importar `src/bd/actualizar_T046.sql`, que crea `Lugares` sin borrar nada. Se puede importar más de una vez.

**Si la BD ya estaba creada antes de T020:** importar `src/bd/actualizar_T020.sql`, que crea `Avisos`, `EstadoAlertaPersonal` y `EstadoAlertaLugar` sin borrar nada. Requiere que exista `Lugares` (T046).

**Si la BD ya estaba creada antes de T012:** importar `src/bd/actualizar_S3_T012.sql`, que añade `Avisos.leido` con valor inicial `FALSE` sin borrar avisos.

**Si la BD ya estaba creada antes del Sprint 3 (T001):** importar `src/bd/actualizar_S3_T001.sql`, que añade a `Usuarios` las columnas `fechaCambioContrasena`, `recuperacionesDesde` y `recuperacionesEnviadas` sin borrar nada. Se puede importar más de una vez.

**Si la BD ya estaba creada antes de la T002 del Sprint 4 (AERIS Premium):** importar `src/bd/actualizar_S4_T002.sql`, que crea la tabla `Suscripciones` sin borrar nada. Se puede importar más de una vez.

**Si la BD ya estaba creada antes de la T005 del Sprint 3:** importar `src/bd/actualizar_S3_T005.sql`, que añade a `Usuarios` la columna `ultimaConexion` y la rellena con la fecha de la última medición de cada usuario. No borra nada y se puede importar más de una vez.

**Si la BD ya estaba creada antes de T033 (estaciones oficiales):** importar `src/bd/actualizar_T033.sql`, que crea la tabla `MedicionesOficiales` sin borrar nada. Se puede importar más de una vez.

**Si la BD ya estaba creada antes de T023 (entrar con huella):** importar `src/bd/actualizar_T023.sql`, que crea la tabla `Huellas` sin borrar nada. Se puede importar más de una vez.

**Si la BD todavía tiene la columna `role`:** importar primero `src/bd/actualizar_roles_multiples.sql`, que añade `esAdministrador`, `esTecnico` y `esPortador` y las rellena según el rol que tenía cada usuario, y después `src/bd/actualizar_T036.sql`, que borra la columna `role`. No se pierde ningún usuario.

## Prueba del script

Los tests de `src/logica` (`npm test`) crean la BD `aeris_test` desde cero con este mismo script; si el script tiene un error, los tests fallan.
