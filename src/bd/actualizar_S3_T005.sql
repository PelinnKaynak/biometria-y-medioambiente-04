-- ---------------------------------------------------------------
-- actualizar_S3_T005.sql
-- Proyecto AERIS - SenseTech (Equipo 04)
-- Sprint 3, T005: fecha de la última conexión de cada usuario, que
-- se ve y se puede ordenar en la pantalla Usuarios del panel (T006).
-- Se actualiza al iniciar sesión y al llegar una medición de su sensor.
-- No borra ni modifica datos existentes; se puede ejecutar más de una vez.
-- Si se crea la BD desde cero con usuarios.sql no hace falta.
-- ---------------------------------------------------------------

USE aeris;

ALTER TABLE Usuarios
    ADD COLUMN IF NOT EXISTS ultimaConexion DATETIME NULL;

-- Para no empezar con todo vacío: la última medición de cada usuario
UPDATE Usuarios u
   SET u.ultimaConexion = (SELECT MAX(m.fechaHora) FROM Mediciones m WHERE m.idUsuario = u.idUsuario)
 WHERE u.ultimaConexion IS NULL;
