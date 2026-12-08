-- T012 - API de avisos sincronizados entre app y web.
-- Ejecutar solo en una BD AERIS ya existente, tras hacer copia de seguridad.
-- No borra avisos: los anteriores quedan como no leidos.
USE aeris;
ALTER TABLE Avisos
    ADD COLUMN IF NOT EXISTS leido BOOLEAN NOT NULL DEFAULT FALSE;
