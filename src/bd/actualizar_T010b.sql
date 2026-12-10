-- ---------------------------------------------------------------
-- actualizar_T010b.sql
-- Proyecto AERIS - SenseTech (Equipo 04)
-- Para bases de datos creadas ANTES de T010 (Sprint 4): crea la tabla
-- InformacionContaminantes (qué es, fuentes, efectos y valores de los
-- seis contaminantes) que sirve GET /contaminantes. Los mismos textos
-- que la copia local de la app (ContaminantesLocales.java). Si la BD
-- se crea desde cero con usuarios.sql no hace falta. Se puede importar
-- más de una vez.
-- Motor: MariaDB (XAMPP)
-- ---------------------------------------------------------------

USE aeris;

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
