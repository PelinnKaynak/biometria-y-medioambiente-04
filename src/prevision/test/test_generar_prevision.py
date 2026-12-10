"""Tests de generar_prevision.py (T011): la hora del siguiente cálculo, el guardado
atómico y que un fallo de cálculo o de envío no deje al script en un estado roto.
No usan el modelo ni la red."""

import json
import sys
from argparse import Namespace
from datetime import datetime
from pathlib import Path

RUTA_PREVISION = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RUTA_PREVISION))

import generar_prevision as gen


def test_el_siguiente_calculo_es_al_principio_de_la_hora_siguiente():
    espera = gen.segundos_hasta_la_proxima_hora(datetime(2026, 12, 10, 10, 30, 0))
    assert espera == 32 * 60            # hasta las 11:02


def test_nunca_espera_menos_de_un_minuto():
    espera = gen.segundos_hasta_la_proxima_hora(datetime(2026, 12, 10, 10, 59, 59))
    assert espera >= 60


def test_guardar_crea_la_carpeta_y_no_deja_temporales(tmp_path):
    archivo = tmp_path / "a" / "b" / "ultima.json"
    gen.guardar({"zona": "Gandia", "calculada_en": "x"}, archivo)
    assert json.loads(archivo.read_text(encoding="utf-8"))["zona"] == "Gandia"
    assert [p.name for p in archivo.parent.iterdir()] == ["ultima.json"]


def test_si_el_calculo_falla_no_se_toca_lo_guardado(tmp_path, monkeypatch, capsys):
    archivo = tmp_path / "ultima.json"
    archivo.write_text('{"anterior": true}', encoding="utf-8")

    def falla():
        raise ValueError("sin datos")

    monkeypatch.setattr(gen, "calcular", falla)
    ok = gen.una_vez(Namespace(enviar=None, salida=str(archivo)), "")
    assert ok is False
    assert json.loads(archivo.read_text(encoding="utf-8")) == {"anterior": True}
    assert "sin datos" in capsys.readouterr().err


def test_si_el_envio_falla_devuelve_false_sin_lanzar(monkeypatch):
    monkeypatch.setattr(gen, "calcular", lambda: {"zona": "Gandia"})

    def sin_red(*args, **kwargs):
        raise OSError("sin red")

    monkeypatch.setattr(gen, "enviar", sin_red)
    ok = gen.una_vez(Namespace(enviar="http://x/api", salida=None), "token")
    assert ok is False


def test_envia_y_guarda_cuando_se_piden_las_dos_cosas(tmp_path, monkeypatch):
    enviados = []
    monkeypatch.setattr(gen, "calcular", lambda: {"zona": "Gandia"})
    monkeypatch.setattr(gen, "enviar", lambda r, url, token: enviados.append((url, token)) or 200)
    archivo = tmp_path / "u.json"
    assert gen.una_vez(Namespace(enviar="http://x/api", salida=str(archivo)), "tok") is True
    assert enviados == [("http://x/api", "tok")]
    assert archivo.exists()
