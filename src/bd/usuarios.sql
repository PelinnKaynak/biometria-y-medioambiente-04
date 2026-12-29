-- ---------------------------------------------------------------
-- usuarios.sql
-- Proyecto AERIS - SenseTech (Equipo 04)
-- Crea la base de datos del proyecto y sus tablas: Usuarios,
-- Contaminantes, Sensores, Mediciones, Incidencias, Lugares, Huellas
-- y Suscripciones.
-- Sigue el diagrama de la BD en Figma. Diseño en doc/bd_design.md.
-- Motor: MySQL / MariaDB (XAMPP)
-- ---------------------------------------------------------------

CREATE DATABASE IF NOT EXISTS aeris
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE aeris;

-- ---------------------------------------------------------------
-- Tabla: Usuarios
-- Personas registradas en la plataforma (app y web).
-- La contraseña NUNCA se guarda en claro: solo su hash.
-- Las cuentas nuevas se crean sin permisos asignados.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Usuarios (
  
  idUsuario       INT NOT NULL AUTO_INCREMENT,
  -- Roles múltiples (nuevo sistema)
  esAdministrador BOOLEAN NOT NULL DEFAULT FALSE,
  esTecnico       BOOLEAN NOT NULL DEFAULT FALSE,
  esPortador      BOOLEAN NOT NULL DEFAULT FALSE,

  nombre          VARCHAR(50) NOT NULL,
  apellidos     VARCHAR(100)  NOT NULL,
  email         VARCHAR(255)  NOT NULL,
  passwordHash  VARCHAR(255)  NOT NULL,
  fechaAlta     DATETIME      NOT NULL DEFAULT (UTC_TIMESTAMP()),
  alertas       BOOLEAN       NOT NULL DEFAULT TRUE,
  estado        VARCHAR(20)   NOT NULL DEFAULT 'activo',
  umbralAlerta  DOUBLE        NULL,
  premiumHasta  DATETIME      NULL,
  fechaAceptacionPrivacidad DATETIME NULL,   -- cuándo aceptó la política de privacidad (T003)
  foto          MEDIUMTEXT    NULL,   -- foto de perfil: JPEG 256x256 en base64 (T010)
  -- Límites de la contraseña (T001, Sprint 3)
  fechaCambioContrasena  DATETIME NULL,              -- último cambio (UTC): no se puede cambiar otra vez en 24 h
  recuperacionesDesde    DATETIME NULL,              -- primer enlace de recuperación de la hora en curso (UTC)
  recuperacionesEnviadas INT      NOT NULL DEFAULT 0, -- enlaces enviados desde recuperacionesDesde (máximo 3)
  ultimaConexion         DATETIME NULL,              -- último inicio de sesión o última medición recibida (UTC, T005 del Sprint 3)

  PRIMARY KEY (idUsuario),
  UNIQUE KEY uk_usuarios_email (email)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Tabla: Contaminantes
-- Almacena los contaminantes que puede medir AERIS.
-- ---------------------------------------------------------------

CREATE TABLE IF NOT EXISTS Contaminantes (
    idContaminante INT NOT NULL AUTO_INCREMENT,
    nombre VARCHAR(100) NOT NULL,
    unidad VARCHAR(20) NOT NULL,
    umbralModerado DOUBLE NULL,
    umbralMalo DOUBLE NULL,
    umbralMuyMalo DOUBLE NULL,

    PRIMARY KEY (idContaminante),
    UNIQUE KEY uk_contaminantes_nombre (nombre)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Tabla: InformacionContaminantes (T010, Sprint 4)
-- Lo que enseña la pantalla de información (GET /contaminantes): qué es
-- cada contaminante, sus efectos y sus valores recomendado (OMS) y
-- máximo (norma). Los mismos textos que la copia local de la app.
-- ---------------------------------------------------------------

CREATE TABLE IF NOT EXISTS InformacionContaminantes (
    codigo                VARCHAR(10)  NOT NULL,
    nombre                VARCHAR(100) NOT NULL,
    formula               VARCHAR(20)  NOT NULL,
    descripcion           TEXT         NOT NULL,
    fuentes               TEXT         NOT NULL,
    efectosSalud          TEXT         NOT NULL,
    efectosMedioambiente  TEXT         NOT NULL,
    valorRecomendado      DOUBLE       NOT NULL,   -- guía de la OMS (2021)
    periodoRecomendado    VARCHAR(50)  NOT NULL,
    maximoLegal           DOUBLE       NOT NULL,   -- valor límite (Directiva 2008/50/CE, RD 102/2011)
    periodoMaximo         VARCHAR(50)  NOT NULL,
    unidad                VARCHAR(20)  NOT NULL,
    loMideAeris           BOOLEAN      NOT NULL DEFAULT FALSE,
    orden                 INT          NOT NULL,
    PRIMARY KEY (codigo)
) ENGINE = InnoDB;

INSERT IGNORE INTO InformacionContaminantes
    (codigo, nombre, formula, descripcion, fuentes, efectosSalud, efectosMedioambiente,
     valorRecomendado, periodoRecomendado, maximoLegal, periodoMaximo, unidad, loMideAeris, orden)
VALUES
('O3', 'Ozono', 'O₃', 'Un gas que no sale de ningún tubo de escape: se forma en el aire cuando la luz del sol reacciona con los gases del tráfico y de la industria. Es el contaminante que mide tu sensor AERIS.', 'Se forma con el sol a partir de los óxidos de nitrógeno y los compuestos orgánicos volátiles. Sube en primavera y verano y en las horas centrales del día.', 'Irrita los ojos y la garganta, provoca tos y reduce la capacidad de los pulmones, sobre todo al hacer ejercicio. Empeora el asma.', 'Daña las hojas de las plantas y reduce las cosechas y el crecimiento de los bosques.', 100, '8 horas', 180, '1 hora (umbral de información)', 'µg/m³', TRUE, 1),
('NO2', 'Dióxido de nitrógeno', 'NO₂', 'Un gas marrón rojizo que sale de la combustión a alta temperatura.', 'El tráfico, sobre todo los motores diésel, las calefacciones y las centrales térmicas.', 'Inflama las vías respiratorias, empeora el asma y aumenta las infecciones respiratorias, sobre todo en niños.', 'Ayuda a formar ozono y lluvia ácida y aporta un exceso de nitrógeno a ríos y suelos.', 25, '24 horas', 200, '1 hora', 'µg/m³', FALSE, 2),
('SO2', 'Dióxido de azufre', 'SO₂', 'Un gas incoloro de olor fuerte que aparece al quemar combustibles con azufre.', 'Las centrales térmicas, la industria, los barcos y las calefacciones de carbón o gasóleo.', 'Irrita los ojos, la nariz y la garganta y provoca tos y dificultad para respirar, sobre todo en personas con asma.', 'Provoca lluvia ácida, que daña bosques, lagos y edificios.', 40, '24 horas', 350, '1 hora', 'µg/m³', FALSE, 3),
('CO', 'Monóxido de carbono', 'CO', 'Un gas sin color ni olor que se forma cuando algo se quema sin suficiente oxígeno.', 'El tráfico, las calderas y estufas en mal estado y los incendios.', 'Reduce el oxígeno que lleva la sangre: causa dolor de cabeza, mareos y cansancio, y en concentraciones altas puede ser mortal.', 'Ayuda a que se forme ozono en el aire y contribuye al efecto invernadero.', 4, '24 horas', 10, '8 horas', 'mg/m³', FALSE, 4),
('PM10', 'Partículas PM10', 'PM10', 'Partículas sólidas o líquidas de menos de 10 micras (unas siete veces más finas que un pelo) que flotan en el aire.', 'El tráfico (motores, frenos y ruedas), las obras, la industria y el polvo del Sáhara.', 'Entran en la nariz y los pulmones y provocan tos, irritación y crisis de asma.', 'Ensucian edificios y plantas y reducen la visibilidad.', 45, '24 horas', 50, '24 horas', 'µg/m³', FALSE, 5),
('PM2.5', 'Partículas PM2,5', 'PM2,5', 'Partículas de menos de 2,5 micras, tan finas que llegan al fondo de los pulmones y a la sangre.', 'El tráfico, sobre todo diésel, las calefacciones, la industria y la quema de leña.', 'Son las más dañinas: aumentan las enfermedades del corazón y de los pulmones.', 'Reducen la visibilidad (neblina) y, al depositarse, ensucian suelos y aguas.', 15, '24 horas', 25, '1 año (media anual)', 'µg/m³', FALSE, 6);

-- ---------------------------------------------------------------
-- Tabla: Sensores
-- Cada sensor está ligado al correo de quien lo compró
-- (correoCompra). No tiene dueño (idUsuario NULL) hasta que ese
-- correo confirma la vinculación (T005). La solicitud se guarda en
-- la misma fila: quién la pide, su estado y cuándo.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Sensores (
    idSensor INT NOT NULL AUTO_INCREMENT,
    numeroSerie VARCHAR(100) NOT NULL,
    sensibilidad DOUBLE NOT NULL,
    correoCompra VARCHAR(255) NOT NULL,
    idUsuario INT NULL,
    nombre VARCHAR(100) NOT NULL DEFAULT 'Sensor AERIS',
    estado VARCHAR(20) NOT NULL DEFAULT 'inactivo',
    bateria INT NULL,
    ultimaConexion DATETIME NULL,
    necesitaCalibracion BOOLEAN NOT NULL DEFAULT FALSE,
    luzActiva BOOLEAN NOT NULL DEFAULT FALSE,
    idSolicitante INT NULL,
    estadoSolicitud VARCHAR(20) NULL,
    fechaSolicitud DATETIME NULL,
    PRIMARY KEY (idSensor),
    CONSTRAINT uk_sensores_numero_serie
        UNIQUE (numeroSerie),
    CONSTRAINT fk_sensores_usuarios
        FOREIGN KEY (idUsuario)
        REFERENCES Usuarios(idUsuario)
        ON DELETE RESTRICT,
    CONSTRAINT fk_sensores_solicitante
        FOREIGN KEY (idSolicitante)
        REFERENCES Usuarios(idUsuario)
        ON DELETE SET NULL,
    CONSTRAINT ck_sensores_bateria
        CHECK (bateria BETWEEN 0 AND 100),
    CONSTRAINT ck_sensores_estado_solicitud
        CHECK (estadoSolicitud IN ('pendiente', 'confirmada', 'rechazada'))
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Tabla: Mediciones
-- Guarda las mediciones de los sensores ambientales.
-- ---------------------------------------------------------------

CREATE TABLE IF NOT EXISTS Mediciones (
    idMedicion INT NOT NULL AUTO_INCREMENT,
    idSensor INT NOT NULL,
    idUsuario INT NOT NULL,
    idContaminante INT NOT NULL,
    valorMedicion DOUBLE NOT NULL,
    temperatura DOUBLE NULL, -- T018: grados C reales asociados al ozono
    ubicacion POINT NOT NULL,
    fechaHora TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY (idMedicion),

    CONSTRAINT fk_mediciones_sensores
        FOREIGN KEY (idSensor)
        REFERENCES Sensores(idSensor)
        ON DELETE RESTRICT,

    CONSTRAINT fk_mediciones_usuarios
        FOREIGN KEY (idUsuario)
        REFERENCES Usuarios(idUsuario)
        ON DELETE RESTRICT,

    CONSTRAINT fk_mediciones_contaminantes
        FOREIGN KEY (idContaminante)
        REFERENCES Contaminantes(idContaminante)
        ON DELETE RESTRICT,

    -- Una medición se guarda una sola vez aunque la app la reenvíe (T017)
    CONSTRAINT uk_mediciones_unica
        UNIQUE (idSensor, idContaminante, fechaHora)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Tabla: Incidencias (T036/T041)
-- Las que el usuario envía desde Ayuda (app y web). Las reciben y
-- las responden los técnicos y los administradores.
-- idSensor puede ser NULL (por ejemplo, una incidencia de la cuenta).
-- idResponsable es el técnico o administrador que respondió (sale
-- su nombre junto a la respuesta); NULL mientras no hay respuesta.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Incidencias (
    idIncidencia INT NOT NULL AUTO_INCREMENT,
    idUsuario INT NOT NULL,
    idSensor INT NULL,
    tipo VARCHAR(10) NOT NULL,
    asunto VARCHAR(120) NOT NULL,
    descripcion TEXT NOT NULL,
    estado VARCHAR(10) NOT NULL DEFAULT 'abierta',
    respuesta TEXT NULL,
    idResponsable INT NULL,
    fechaCreacion DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
    fechaRespuesta DATETIME NULL,
    PRIMARY KEY (idIncidencia),
    CONSTRAINT fk_incidencias_usuarios
        FOREIGN KEY (idUsuario)
        REFERENCES Usuarios(idUsuario)
        ON DELETE CASCADE,
    CONSTRAINT fk_incidencias_sensores
        FOREIGN KEY (idSensor)
        REFERENCES Sensores(idSensor)
        ON DELETE SET NULL,
    CONSTRAINT fk_incidencias_responsable
        FOREIGN KEY (idResponsable)
        REFERENCES Usuarios(idUsuario)
        ON DELETE SET NULL,
    CONSTRAINT ck_incidencias_tipo
        CHECK (tipo IN ('sensor', 'datos', 'cuenta', 'otra')),
    CONSTRAINT ck_incidencias_estado
        CHECK (estado IN ('abierta', 'en curso', 'resuelta'))
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Tabla: MensajesIncidencia (T043)
-- La conversación de cada incidencia: lo que escribe el usuario y lo
-- que responden los técnicos y los administradores, por orden de
-- fecha. La descripción de la incidencia es el primer mensaje del
-- usuario y no se repite aquí. idAutor es NULL si el autor se borró.
-- Al borrar una incidencia se borran sus mensajes.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS MensajesIncidencia (
    idMensaje INT NOT NULL AUTO_INCREMENT,
    idIncidencia INT NOT NULL,
    idAutor INT NULL,
    texto TEXT NOT NULL,
    fecha DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
    PRIMARY KEY (idMensaje),
    INDEX idx_mensajes_incidencia (idIncidencia, fecha, idMensaje),
    CONSTRAINT fk_mensajes_incidencias
        FOREIGN KEY (idIncidencia)
        REFERENCES Incidencias(idIncidencia)
        ON DELETE CASCADE,
    CONSTRAINT fk_mensajes_autor
        FOREIGN KEY (idAutor)
        REFERENCES Usuarios(idUsuario)
        ON DELETE SET NULL
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Tabla: Lugares (T046 · H034, H035)
-- Ubicaciones habituales de cada usuario. POINT almacena
-- POINT(longitud, latitud); direccion conserva el texto introducido.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Lugares (
    idLugar INT NOT NULL AUTO_INCREMENT,
    idUsuario INT NOT NULL,
    nombre VARCHAR(80) NOT NULL,
    tipo VARCHAR(20) NOT NULL,
    direccion VARCHAR(255) NOT NULL,
    ubicacion POINT NOT NULL,
    avisosActivos BOOLEAN NOT NULL DEFAULT TRUE,
    PRIMARY KEY (idLugar),
    KEY ix_lugares_usuario (idUsuario),
    CONSTRAINT fk_lugares_usuarios
        FOREIGN KEY (idUsuario)
        REFERENCES Usuarios(idUsuario)
        ON DELETE CASCADE,
    CONSTRAINT ck_lugares_tipo
        CHECK (tipo IN ('casa', 'trabajo', 'colegio', 'otro'))
) ENGINE = InnoDB;

-- T020: estado de los avisos personales por ozono.
CREATE TABLE IF NOT EXISTS EstadoAlertaPersonal (
    idUsuario INT NOT NULL,
    ultimoEnvio DATETIME(3) NULL,
    PRIMARY KEY (idUsuario),
    CONSTRAINT fk_estado_alerta_personal_usuario
        FOREIGN KEY (idUsuario) REFERENCES Usuarios(idUsuario)
        ON DELETE CASCADE
) ENGINE = InnoDB;

-- T020: último nivel evaluado y último aviso de cada lugar.
CREATE TABLE IF NOT EXISTS EstadoAlertaLugar (
    idLugar INT NOT NULL,
    ultimoNivel VARCHAR(20) NULL,
    ultimoEnvio DATETIME(3) NULL,
    PRIMARY KEY (idLugar),
    CONSTRAINT fk_estado_alerta_lugar
        FOREIGN KEY (idLugar) REFERENCES Lugares(idLugar)
        ON DELETE CASCADE
) ENGINE = InnoDB;

-- T020: avisos que cada usuario puede consultar desde la app.
CREATE TABLE IF NOT EXISTS Avisos (
    idAviso INT NOT NULL AUTO_INCREMENT,
    idUsuario INT NOT NULL,
    tipo VARCHAR(10) NOT NULL,
    contaminante VARCHAR(50) NOT NULL,
    valor DOUBLE NOT NULL,
    unidad VARCHAR(20) NOT NULL,
    zona VARCHAR(400) NOT NULL,
    latitud DOUBLE NOT NULL,
    longitud DOUBLE NOT NULL,
    fechaCreacion DATETIME(3) NOT NULL DEFAULT (UTC_TIMESTAMP(3)),
    leido BOOLEAN NOT NULL DEFAULT FALSE, -- T012: estado compartido por la app y la web
    PRIMARY KEY (idAviso),
    KEY ix_avisos_usuario (idUsuario, idAviso),
    CONSTRAINT fk_avisos_usuario
        FOREIGN KEY (idUsuario) REFERENCES Usuarios(idUsuario)
        ON DELETE CASCADE,
    CONSTRAINT ck_avisos_tipo CHECK (tipo IN ('personal', 'lugar'))
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Tabla: Huellas (T023 · H002)
-- Móviles con «Entrar con huella» activado. La huella nunca sale
-- del móvil: aquí solo está el SHA-256 de la clave aleatoria que
-- el móvil guarda en el Keystore y abre con la huella.
-- huellaContrasena: si la contraseña cambia, la huella deja de valer.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Huellas (
    idHuella INT NOT NULL AUTO_INCREMENT,
    idUsuario INT NOT NULL,
    claveHash CHAR(64) NOT NULL,
    dispositivo VARCHAR(100) NOT NULL,
    huellaContrasena CHAR(16) NOT NULL,
    fechaAlta DATETIME(3) NOT NULL,
    ultimoUso DATETIME(3) NOT NULL,
    PRIMARY KEY (idHuella),
    UNIQUE KEY uq_huellas_clave (claveHash),
    KEY ix_huellas_usuario (idUsuario),
    CONSTRAINT fk_huellas_usuario
        FOREIGN KEY (idUsuario) REFERENCES Usuarios(idUsuario)
        ON DELETE CASCADE
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Tabla: Suscripciones (T002 del Sprint 4)
-- Cada plan de AERIS Premium que contrata un usuario, con pago
-- simulado (no se cobra nada). plan: 'mensual' (2,99 €), 'anual'
-- (24,99 €) o 'recompensa' (meses gratis canjeados con puntos, T005).
-- Si ya era Premium, el plan nuevo empieza cuando acaba el anterior.
-- Usuarios.premiumHasta guarda el final del último plan: es lo que
-- miran las funciones Premium.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS Suscripciones (
    idSuscripcion INT NOT NULL AUTO_INCREMENT,
    idUsuario INT NOT NULL,
    plan VARCHAR(20) NOT NULL,
    inicio DATETIME NOT NULL,
    fin DATETIME NOT NULL,
    precio DECIMAL(6,2) NOT NULL DEFAULT 0,
    estado VARCHAR(20) NOT NULL DEFAULT 'activa',
    fechaAlta DATETIME NOT NULL DEFAULT (UTC_TIMESTAMP()),
    PRIMARY KEY (idSuscripcion),
    KEY ix_suscripciones_usuario (idUsuario, fin),
    CONSTRAINT fk_suscripciones_usuario
        FOREIGN KEY (idUsuario) REFERENCES Usuarios(idUsuario)
        ON DELETE CASCADE
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Tabla: MedicionesOficiales (T033 · H007, H008, H010)
-- Mediciones horarias de las estaciones oficiales de la Red
-- Valenciana de Vigilancia y Control de la Contaminación
-- Atmosférica (datos abiertos de la GVA). El servidor las descarga
-- cada hora (EstacionesOficiales.js). No tienen sensor ni usuario.
-- contaminante: O3, NO2, SO2, CO, PM10 o PM2.5. valor: µg/m³ (CO en
-- mg/m³). ubicacion: POINT(longitud, latitud) de la estación.
-- fechaHora: hora de la medición en UTC. Una sola fila por estación,
-- contaminante y hora.
-- ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS MedicionesOficiales (
    idMedicionOficial INT NOT NULL AUTO_INCREMENT,
    codigoEstacion VARCHAR(8) NOT NULL,
    nombreEstacion VARCHAR(100) NOT NULL,
    contaminante VARCHAR(10) NOT NULL,
    valor DOUBLE NOT NULL,
    unidad VARCHAR(10) NOT NULL,
    ubicacion POINT NOT NULL,
    fechaHora DATETIME NOT NULL,
    PRIMARY KEY (idMedicionOficial),
    UNIQUE KEY uk_mediciones_oficiales (codigoEstacion, contaminante, fechaHora),
    KEY ix_mediciones_oficiales_fecha (contaminante, fechaHora)
) ENGINE = InnoDB;

-- ---------------------------------------------------------------
-- Contaminantes (T017). Los nodos AERIS miden ozono. Umbrales en
-- µg/m³: valor guía de la OMS (100), umbral de información (180) y
-- umbral de alerta (240), los mismos que el mapa y la app.
-- ---------------------------------------------------------------
INSERT IGNORE INTO Contaminantes (nombre, unidad, umbralModerado, umbralMalo, umbralMuyMalo)
VALUES ('O3', 'µg/m³', 100, 180, 240);

-- ---------------------------------------------------------------
-- Sensores de prueba (T005, T004). En la app no hay compra: se dan
-- de alta como si los hubiera comprado pkaynak@upv.edu.es.
-- Número de serie y sensibilidad del código de su etiqueta.
-- 092021011003 es el sensor del nodo montado (src/arduino).
-- ---------------------------------------------------------------
INSERT IGNORE INTO Sensores (numeroSerie, sensibilidad, correoCompra)
VALUES ('092021010920', -44.75, 'pkaynak@upv.edu.es'),
       ('092021011003', -38.11, 'pkaynak@upv.edu.es');
