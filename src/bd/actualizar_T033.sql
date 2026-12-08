-- ---------------------------------------------------------------
-- actualizar_T033.sql
-- Proyecto AERIS - SenseTech (Equipo 04)
-- Añade la tabla MedicionesOficiales (T033) a bases de datos ya
-- creadas: las mediciones de las estaciones oficiales de la GVA que
-- el servidor descarga cada hora.
-- No borra ni modifica datos existentes; se puede ejecutar más de una vez.
-- Si se crea la BD desde cero con usuarios.sql no hace falta.
-- En la BD de la UPV, cambiar «aeris» por el nombre de la BD o
-- quitar la línea USE y elegir la BD en phpMyAdmin.
-- ---------------------------------------------------------------

USE aeris;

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
