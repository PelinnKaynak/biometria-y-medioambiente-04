-- ---------------------------------------------------------------
-- actualizar_S4_T002.sql
-- Proyecto AERIS - SenseTech (Equipo 04)
-- Sprint 4, T002: tabla Suscripciones de AERIS Premium (pago
-- simulado). Usuarios.premiumHasta ya existía y no cambia.
-- No borra ni modifica datos existentes; se puede ejecutar más de una vez.
-- Si se crea la BD desde cero con usuarios.sql no hace falta.
-- ---------------------------------------------------------------

USE aeris;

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
