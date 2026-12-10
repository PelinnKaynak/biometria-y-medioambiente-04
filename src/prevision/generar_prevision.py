"""Calcula la previsión de ozono y la guarda o la envía al servidor (T011).

El servidor de la UPV no puede ejecutar Python, así que este script hace el
cálculo en otro equipo y le entrega el resultado: el servidor solo lo guarda y
lo sirve en GET /api/prevision/ozono. Con --cada-hora se recalcula al principio
de cada hora con los datos más recientes.

Ejemplos (desde la carpeta src/prevision):
  python generar_prevision.py                        # guarda data/prevision/ultima_prevision.json
  python generar_prevision.py --enviar http://localhost:8080/api/prevision/ozono
  python generar_prevision.py --enviar https://servidor/api/prevision/ozono --cada-hora

El token del envío se lee de la variable de entorno PREVISION_TOKEN (la misma
que lleva el servidor); nunca se pasa por línea de comandos.

Los datos de ozono siguen siendo simulados (ver servicio_prediccion_api.py).
"""

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

from servicio_prediccion_api import generar_respuesta

ROOT = Path(__file__).resolve().parents[2]
ARCHIVO_POR_DEFECTO = ROOT / "data" / "prevision" / "ultima_prevision.json"
MINUTOS_DESPUES_DE_LA_HORA = 2     # margen para que lleguen las mediciones de la hora
TIEMPO_ESPERA_ENVIO_S = 30


def calcular():
    """Previsión de 48 h con la fecha en que se calculó (UTC, ISO 8601)."""
    resultado = generar_respuesta()
    resultado["calculada_en"] = datetime.now(timezone.utc).isoformat()
    return resultado


def guardar(resultado, archivo):
    """Escribe el JSON de forma atómica: nunca queda un fichero a medias."""
    archivo = Path(archivo)
    archivo.parent.mkdir(parents=True, exist_ok=True)
    temporal = archivo.with_name(archivo.name + ".tmp")
    temporal.write_text(json.dumps(resultado, ensure_ascii=False), encoding="utf-8")
    temporal.replace(archivo)


def enviar(resultado, url, token):
    """POST al servidor con el token; devuelve el código HTTP."""
    peticion = urllib.request.Request(
        url,
        data=json.dumps(resultado, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {token}",
        },
        method="POST",
    )
    with urllib.request.urlopen(peticion, timeout=TIEMPO_ESPERA_ENVIO_S) as respuesta:
        return respuesta.status


def segundos_hasta_la_proxima_hora(ahora=None):
    ahora = ahora or datetime.now()
    proxima = (ahora + timedelta(hours=1)).replace(
        minute=MINUTOS_DESPUES_DE_LA_HORA, second=0, microsecond=0
    )
    return max((proxima - ahora).total_seconds(), 60)


def una_vez(args, token):
    """Calcula y entrega una previsión. Devuelve True si todo salió bien."""
    try:
        resultado = calcular()
    except Exception as error:      # el cálculo falla: se conserva la última guardada
        print(f"No se ha podido calcular la previsión: {error}", file=sys.stderr)
        return False

    if args.enviar:
        try:
            codigo = enviar(resultado, args.enviar, token)
            print(f"Previsión enviada a {args.enviar} (HTTP {codigo}).")
        except urllib.error.HTTPError as error:
            print(f"El servidor ha rechazado la previsión (HTTP {error.code}).", file=sys.stderr)
            return False
        except Exception as error:
            print(f"No se ha podido enviar la previsión: {error}", file=sys.stderr)
            return False
    if args.salida:
        guardar(resultado, args.salida)
        print(f"Previsión guardada en {args.salida}.")
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--salida", default=None,
                        help=f"fichero donde guardarla (por defecto {ARCHIVO_POR_DEFECTO} si no se usa --enviar)")
    parser.add_argument("--enviar", metavar="URL",
                        help="URL de POST /api/prevision/ozono del servidor")
    parser.add_argument("--cada-hora", action="store_true",
                        help="repetir al principio de cada hora hasta que se pare con Ctrl+C")
    args = parser.parse_args()

    if not args.enviar and not args.salida:
        args.salida = str(ARCHIVO_POR_DEFECTO)
    token = os.environ.get("PREVISION_TOKEN", "")
    if args.enviar and not token:
        parser.error("con --enviar hace falta la variable de entorno PREVISION_TOKEN")

    if not args.cada_hora:
        sys.exit(0 if una_vez(args, token) else 1)

    while True:
        una_vez(args, token)        # un fallo no para el bucle: se reintenta la hora siguiente
        espera = segundos_hasta_la_proxima_hora()
        print(f"Próximo cálculo en {espera / 60:.0f} minutos.")
        time.sleep(espera)


if __name__ == "__main__":
    main()
