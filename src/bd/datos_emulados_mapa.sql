-- ---------------------------------------------------------------
-- Fichero:     datos_emulados_mapa.sql
-- Descripción: Datos EMULADOS para probar el mapa (T013, T014, T015):
--              12 sensores «EMU-…» con mediciones de ozono de los
--              últimos 10 minutos en la playa de Gandia, el campus de la
--              EPSG y el centro de Gandia. El sensor real está
--              estropeado; el profesor nos dijo que siguiéramos con datos
--              emulados.
--              SOLO PARA PROBAR EN LOCAL. No ejecutarlo en la BD de la UPV.
--              Se puede ejecutar las veces que haga falta: cada vez borra
--              las mediciones emuladas anteriores y pone otras con la hora
--              actual (las del mapa son las de las últimas 24 horas).
--              Para quitarlo todo, ejecutar el bloque «BORRAR» del final.
-- Uso:         mysql -u root aeris < src/bd/datos_emulados_mapa.sql
--              (o pegarlo en la pestaña SQL de phpMyAdmin con la BD elegida)
-- Autores:     Equipo 04 – SenseTech
-- Fecha:       07/12/2026
-- ---------------------------------------------------------------

-- Usuario dueño de los sensores emulados. No puede iniciar sesión
-- (su passwordHash no es un hash de bcrypt).
INSERT IGNORE INTO Usuarios (esPortador, nombre, apellidos, email, passwordHash)
VALUES (TRUE, 'Emulador', 'AERIS', 'emulador@aeris.test', 'sin-acceso');

SET @idUsuario = (SELECT idUsuario FROM Usuarios WHERE email = 'emulador@aeris.test');
SET @idO3 = (SELECT idContaminante FROM Contaminantes WHERE nombre = 'O3');
-- La app y el servidor guardan las fechas en UTC
SET @ahora = UTC_TIMESTAMP();

INSERT IGNORE INTO Sensores (numeroSerie, sensibilidad, correoCompra, idUsuario, nombre, estado)
VALUES ('EMU-01', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 01', 'activo'),
       ('EMU-02', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 02', 'activo'),
       ('EMU-03', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 03', 'activo'),
       ('EMU-04', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 04', 'activo'),
       ('EMU-05', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 05', 'activo'),
       ('EMU-06', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 06', 'activo'),
       ('EMU-07', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 07', 'activo'),
       ('EMU-08', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 08', 'activo'),
       ('EMU-09', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 09', 'activo'),
       ('EMU-10', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 10', 'activo'),
       ('EMU-11', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 11', 'activo'),
       ('EMU-12', -40, 'emulador@aeris.test', @idUsuario, 'Sensor emulado 12', 'activo');

DELETE m FROM Mediciones m
  JOIN Sensores s ON s.idSensor = m.idSensor
 WHERE s.numeroSerie LIKE 'EMU-%';

-- Tres lecturas por sensor (hace 2, 5 y 8 minutos) para que el
-- servidor pueda suavizarlas. Los sensores de cada grupo están a
-- unos 30–40 m unos de otros, así se ve la capa interpolada entre
-- ellos. Hay valores de los cuatro niveles.
INSERT INTO Mediciones (idSensor, idUsuario, idContaminante, valorMedicion, ubicacion, fechaHora)
SELECT s.idSensor, @idUsuario, @idO3, d.valor + l.diferencia,
       POINT(d.longitud, d.latitud), @ahora - INTERVAL l.minutos MINUTE
  FROM (
        -- Platja de Gandia, Passeig Marítim (de sur a norte)
        SELECT 'EMU-01' AS serie, 38.99800 AS latitud, -0.16240 AS longitud, 72 AS valor
        UNION ALL SELECT 'EMU-02', 38.99835, -0.16235, 88
        UNION ALL SELECT 'EMU-03', 38.99870, -0.16230, 105
        UNION ALL SELECT 'EMU-04', 38.99905, -0.16225, 128
        UNION ALL SELECT 'EMU-05', 38.99940, -0.16220, 150
        UNION ALL SELECT 'EMU-06', 38.99975, -0.16215, 192
        -- Campus de la EPSG
        UNION ALL SELECT 'EMU-07', 38.99640, -0.16650, 95
        UNION ALL SELECT 'EMU-08', 38.99665, -0.16610, 118
        UNION ALL SELECT 'EMU-09', 38.99620, -0.16600, 60
        -- Centro de Gandia
        UNION ALL SELECT 'EMU-10', 38.96770, -0.18120, 140
        UNION ALL SELECT 'EMU-11', 38.96800, -0.18085, 175
        UNION ALL SELECT 'EMU-12', 38.96745, -0.18080, 250
       ) d
  JOIN Sensores s ON s.numeroSerie = d.serie
 CROSS JOIN (
        SELECT 2 AS minutos, 0 AS diferencia
        UNION ALL SELECT 5, 3
        UNION ALL SELECT 8, -2
       ) l;

UPDATE Sensores SET ultimaConexion = @ahora - INTERVAL 2 MINUTE WHERE numeroSerie LIKE 'EMU-%';

-- ---------------------------------------------------------------
-- BORRAR: para quitar todos los datos emulados, ejecutar solo esto
-- ---------------------------------------------------------------
-- DELETE m FROM Mediciones m JOIN Sensores s ON s.idSensor = m.idSensor WHERE s.numeroSerie LIKE 'EMU-%';
-- DELETE FROM Sensores WHERE numeroSerie LIKE 'EMU-%';
-- DELETE FROM Usuarios WHERE email = 'emulador@aeris.test';
