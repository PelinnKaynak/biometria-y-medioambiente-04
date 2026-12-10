-- T018: ejecutar en la base de datos EXISTENTE tras hacer backup.
-- Si el nombre de la BD de Plesk no es aeris, seleccionarla antes en phpMyAdmin.
-- No altera los avisos ni borra mediciones.
ALTER TABLE Mediciones
    ADD COLUMN IF NOT EXISTS temperatura DOUBLE NULL;
-- Sensores.bateria ya existe (INT NULL con CHECK 0..100); no duplicar.
