-- ---------------------------------------------------------------
-- actualizar_T003.sql
-- Proyecto AERIS - SenseTech (Equipo 04)
-- Para bases de datos creadas ANTES de T003: añade a Usuarios la
-- columna fechaAceptacionPrivacidad (cuándo aceptó el usuario la
-- política de privacidad al registrarse). Las cuentas anteriores
-- se quedan en NULL. Si la BD se crea desde cero con usuarios.sql
-- no hace falta. Se puede importar más de una vez.
-- Motor: MariaDB (XAMPP)
-- ---------------------------------------------------------------

USE aeris;

ALTER TABLE Usuarios
  ADD COLUMN IF NOT EXISTS fechaAceptacionPrivacidad DATETIME NULL AFTER premiumHasta;
