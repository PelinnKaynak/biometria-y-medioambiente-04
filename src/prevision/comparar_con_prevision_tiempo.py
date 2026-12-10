"""Compara el modelo de ozono con y sin la previsión del tiempo (T011).

Entrena dos veces el mismo HistGradientBoosting (mismos parámetros que
entrenar_modelo_final.py) con el 80 % más antiguo de los datos y evalúa con el
20 % más reciente, en bloques de 48 horas que no se solapan:

  - sin_clima: lo que usa hoy el servicio (48 h de ozono y meteorología
    históricos + hora y día de la semana futuros).
  - con_clima: lo anterior + la meteorología de las 48 horas futuras
    (temperatura, humedad, viento, radiación solar y nubosidad).
  - referencia: repetir las últimas 24 h de ozono.

LIMITACIÓN IMPORTANTE: el CSV solo tiene meteorología observada, no previsiones
pasadas. «con_clima» usa la meteorología real de esas horas como si la
previsión fuera perfecta: su resultado es el MEJOR caso posible. Una previsión
real (Open-Meteo) tendrá algún error y la mejora será menor o igual.

Escribe data/processed/comparacion_prevision_tiempo.json. No toca el modelo
que usa el servicio. Uso (desde src/prevision): python comparar_con_prevision_tiempo.py
"""

import json

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error
from sklearn.multioutput import MultiOutputRegressor

from entrenar_modelo_final import (
    CARPETA_SALIDA,
    HISTORIAL,
    HORIZONTE,
    VARIABLES,
    cargar_datos,
    variables_calendario,
)

FRACCION_ENTRENAMIENTO = 0.80
CLIMA_FUTURO = [
    "temperatura",
    "humedad_relativa",
    "velocidad_viento",
    "radiacion_solar",
    "nubosidad",
]
ARCHIVO_SALIDA = CARPETA_SALIDA / "comparacion_prevision_tiempo.json"


def crear_muestras(df, incluir_clima_futuro):
    """Ventanas (entrada de 48 h -> ozono de las 48 h siguientes) con sus fechas de inicio."""
    matriz = df[VARIABLES].to_numpy(dtype=float)
    clima = df[CLIMA_FUTURO].to_numpy(dtype=float)
    fechas = df.index
    X, y, inicios = [], [], []
    for inicio in range(len(df) - HISTORIAL - HORIZONTE + 1):
        fin_entrada = inicio + HISTORIAL
        fin_objetivo = fin_entrada + HORIZONTE
        entrada = matriz[inicio:fin_entrada]
        objetivo = matriz[fin_entrada:fin_objetivo, 0]
        futuro = clima[fin_entrada:fin_objetivo]
        if not np.isfinite(entrada).all() or not np.isfinite(objetivo).all():
            continue
        if incluir_clima_futuro and not np.isfinite(futuro).all():
            continue
        partes = [entrada.reshape(-1), variables_calendario(fechas[fin_entrada:fin_objetivo])]
        if incluir_clima_futuro:
            partes.append(futuro.reshape(-1))
        X.append(np.concatenate(partes))
        y.append(objetivo)
        inicios.append(inicio)
    return np.asarray(X), np.asarray(y), np.asarray(inicios)


def nuevo_modelo():
    return MultiOutputRegressor(
        HistGradientBoostingRegressor(
            max_iter=150, learning_rate=0.06, max_leaf_nodes=15,
            l2_regularization=1.0, random_state=42,
        ),
        n_jobs=-1,
    )


def metricas(real, predicho):
    return {
        "MAE": float(mean_absolute_error(real.reshape(-1), predicho.reshape(-1))),
        "RMSE": float(np.sqrt(mean_squared_error(real.reshape(-1), predicho.reshape(-1)))),
    }


def main():
    CARPETA_SALIDA.mkdir(parents=True, exist_ok=True)
    datos = cargar_datos()
    corte = int(len(datos) * FRACCION_ENTRENAMIENTO)

    # Mismas ventanas para las dos variantes (solo las completas en las dos)
    X_a, y_a, inicios_a = crear_muestras(datos, False)
    X_b, y_b, inicios_b = crear_muestras(datos, True)
    comunes = np.intersect1d(inicios_a, inicios_b)
    sel_a = np.isin(inicios_a, comunes)
    sel_b = np.isin(inicios_b, comunes)
    X_a, y_a, X_b, y_b, inicios = X_a[sel_a], y_a[sel_a], X_b[sel_b], y_b[sel_b], comunes

    # Entrenamiento: ventanas que acaban antes del corte. Prueba: empiezan después
    # del corte (el 20 % más reciente), cada 48 h para que los objetivos no se solapen.
    entrenar = inicios + HISTORIAL + HORIZONTE <= corte
    probar_todas = np.flatnonzero(inicios >= corte - HISTORIAL)
    probar = []
    ultimo = None
    for i in probar_todas:
        if ultimo is None or inicios[i] - ultimo >= HORIZONTE:
            probar.append(i)
            ultimo = inicios[i]
    probar = np.asarray(probar, dtype=int)
    if entrenar.sum() < 100 or len(probar) < 3:
        raise ValueError("No hay datos suficientes para comparar.")

    resultados = {}
    predicho_a = nuevo_modelo().fit(X_a[entrenar], y_a[entrenar]).predict(X_a[probar])
    predicho_b = nuevo_modelo().fit(X_b[entrenar], y_b[entrenar]).predict(X_b[probar])
    resultados["sin_clima"] = metricas(y_a[probar], predicho_a)
    resultados["con_clima"] = metricas(y_b[probar], predicho_b)

    # Referencia: repetir las últimas 24 h del ozono de la entrada (columna O3 = 0)
    ozono_entrada = X_a[probar][:, : HISTORIAL * len(VARIABLES)].reshape(-1, HISTORIAL, len(VARIABLES))[:, :, 0]
    referencia = np.tile(ozono_entrada[:, -24:], 2)
    resultados["referencia_repetir_24h"] = metricas(y_a[probar], referencia)

    mejora = {
        nombre: 100 * (1 - resultados["con_clima"][nombre] / resultados["sin_clima"][nombre])
        for nombre in ("MAE", "RMSE")
    }
    se_equivoca_menos = bool(mejora["MAE"] > 0)

    informe = {
        "ventanas_entrenamiento": int(entrenar.sum()),
        "bloques_prueba_48h": int(len(probar)),
        "horas_evaluadas": int(len(probar) * HORIZONTE),
        "metricas": resultados,
        "mejora_porcentual_con_clima_frente_a_sin_clima": mejora,
        "con_clima_se_equivoca_menos": se_equivoca_menos,
        "conclusion": (
            "Con la meteorología futura el modelo se equivoca "
            f"{'menos' if se_equivoca_menos else 'igual o más'} "
            f"(MAE {resultados['con_clima']['MAE']:.2f} frente a {resultados['sin_clima']['MAE']:.2f} µg/m³; "
            f"{mejora['MAE']:+.1f} %)."
        ),
        "advertencias": [
            "«con_clima» usa meteorología observada como si fuera una previsión perfecta: es el mejor caso posible.",
            "Un año de datos y pocos bloques de prueba: no es una validación definitiva.",
            "La zona horaria de las mediciones de ozono sigue pendiente de verificar.",
        ],
    }
    ARCHIVO_SALIDA.write_text(json.dumps(informe, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps(informe, ensure_ascii=False, indent=2))
    print(f"Informe guardado en {ARCHIVO_SALIDA}")


if __name__ == "__main__":
    main()
