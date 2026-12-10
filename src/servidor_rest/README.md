# src/servidor_rest

Servidor REST: Node.js con Express. Recibe las peticiones de la app y de la web y llama a la lógica de negocio.

Diseño: `doc/servidor_rest_design.md`

## Cómo arrancarlo

1. XAMPP: **Start** en MySQL. La BD `aeris` tiene que existir (importar `src/bd/usuarios.sql` en phpMyAdmin).
2. Instalar dependencias (solo la primera vez):
   ```
   cd src/logica
   npm install
   cd ../servidor_rest
   npm install
   ```
3. Copiar `.env.ejemplo` como `.env` (con XAMPP no hace falta cambiar nada).
4. `npm start` → `Servidor REST de AERIS escuchando en http://localhost:8080`

## Tests

Con MySQL en marcha: `npm test` aquí y en `src/logica`. Usan la BD `aeris_test`, nunca `aeris`.

Sin MySQL ni Python se pueden ejecutar los tests de la previsión de ozono (T032): `npx mocha --exit test/test_servicio_prediccion.js`.

## Previsión de ozono (T032)

`GET /api/prevision/ozono?zona=Gandia` usa un proceso Python (`src/prevision/worker_prediccion.py`) que **se lanza en la primera petición**, no al arrancar el servidor (la primera tarda unos 5 s). Si Python o el modelo fallan, el resto de la API sigue funcionando y solo la previsión responde 503. El resultado se guarda 5 minutos. Cada hora lleva además el clima previsto de Open-Meteo (T020; `PREVISION_CLIMA=0` lo quita). Para desactivarla, `PREVISION_ACTIVA=0` en `.env`; para usar otro Python, `PYTHON`. Detalles en `doc/servidor_rest_design.md`.

**Sin Python (servidor de la UPV, T011).** Con `PREVISION_PYTHON=0` y `PREVISION_TOKEN=<clave>` en `.env`, el servidor no lanza Python: sirve la última previsión guardada. Esa previsión la calcula en otro equipo `src/prevision/generar_prevision.py`, que la envía por `POST /api/prevision/ozono`:

```
set PREVISION_TOKEN=<clave>
python generar_prevision.py --enviar https://<servidor>/api/prevision/ozono --cada-hora
```

Con Python, si el cálculo falla, también se devuelve la última guardada (`desactualizada: true`). Tests sin MySQL ni Python: `npx mocha --exit test/test_prevision_almacen.js test/test_clima_prevision.js`.

## Enviar de verdad el correo de recuperar contraseña

Sin configuración, el enlace aparece en esta consola. Para enviarlo por correo con Gmail:

1. En la cuenta de Gmail del equipo, activar la **verificación en dos pasos**.
2. Cuenta de Google → Seguridad → **Contraseñas de aplicaciones** → crear una (nombre: AERIS). Copiar el código de 16 letras.
3. Copiar `env.ejemplo` como `.env` y rellenar `SMTP_HOST=smtp.gmail.com`, `SMTP_PUERTO=587`, `SMTP_USUARIO` (el correo) y `SMTP_CONTRASENYA` (el código de 16 letras). `.env` no se sube a GitHub.
4. Reiniciar el servidor (`npm start`).

El enlace abre `http://localhost:8080/restablecer.html?token=...` (página de `src/web_publica`), así que hay que abrirlo en el ordenador donde corre el servidor. Cuando el servidor esté desplegado (T026), `URL_RESTABLECER` será su dirección pública.
