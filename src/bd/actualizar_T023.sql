-- ---------------------------------------------------------------
-- actualizar_T023.sql
-- Proyecto AERIS - SenseTech (Equipo 04)
-- Añade la tabla Huellas (inicio de sesión con huella, T023) a bases
-- de datos ya creadas. No borra ni modifica datos existentes; se puede
-- ejecutar más de una vez. Si se crea la BD desde cero con usuarios.sql
-- no hace falta.
-- ---------------------------------------------------------------

USE aeris;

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
