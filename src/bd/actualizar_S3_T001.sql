-- ---------------------------------------------------------------
-- actualizar_S3_T001.sql
-- Proyecto AERIS - SenseTech (Equipo 04)
-- Sprint 3, T001: columnas para que la contraseña no se pueda cambiar
-- continuamente (una vez cada 24 horas) y para enviar como mucho 3
-- enlaces de recuperación por hora a un mismo correo.
-- No borra ni modifica datos existentes; se puede ejecutar más de una vez.
-- Si se crea la BD desde cero con usuarios.sql no hace falta.
-- ---------------------------------------------------------------

USE aeris;

ALTER TABLE Usuarios
    ADD COLUMN IF NOT EXISTS fechaCambioContrasena  DATETIME NULL,
    ADD COLUMN IF NOT EXISTS recuperacionesDesde    DATETIME NULL,
    ADD COLUMN IF NOT EXISTS recuperacionesEnviadas INT      NOT NULL DEFAULT 0;
