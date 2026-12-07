// ---------------------------------------------------------------------------
// Fichero:     UmbralAlertaActivity.java
// Descripción: Pantalla «Umbral de alerta» (T022 · H015), abierta desde Perfil.
//              Permite elegir entre el valor recomendado en verde (100 µg/m³),
//              el máximo permitido en amarillo (180 µg/m³) o un umbral
//              personalizado validado con ValidadorUmbral.
//              Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       07/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.os.Bundle;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.View;
import android.widget.EditText;
import android.widget.RadioButton;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;

import java.util.Locale;

public class UmbralAlertaActivity extends AppCompatActivity {

    private View tarjetaRecomendado, tarjetaMaximo, tarjetaPersonalizado;
    private RadioButton radioRecomendado, radioMaximo, radioPersonalizado;
    private EditText campoPersonalizado;
    private TextView errorPersonalizado, avisoGuardado;

    private UmbralAlerta.Modo modoSeleccionado = UmbralAlerta.Modo.MAXIMO_PERMITIDO;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_umbral_alerta);

        tarjetaRecomendado = findViewById(R.id.tarjetaRecomendado);
        tarjetaMaximo = findViewById(R.id.tarjetaMaximo);
        tarjetaPersonalizado = findViewById(R.id.tarjetaPersonalizado);
        radioRecomendado = findViewById(R.id.radioRecomendado);
        radioMaximo = findViewById(R.id.radioMaximo);
        radioPersonalizado = findViewById(R.id.radioPersonalizado);
        campoPersonalizado = findViewById(R.id.campoPersonalizado);
        errorPersonalizado = findViewById(R.id.errorPersonalizado);
        avisoGuardado = findViewById(R.id.avisoGuardado);

        findViewById(R.id.botonVolver).setOnClickListener(vista -> finish());
        findViewById(R.id.botonGuardarUmbral).setOnClickListener(vista -> pulsarGuardar());

        tarjetaRecomendado.setOnClickListener(vista -> seleccionarModo(UmbralAlerta.Modo.RECOMENDADO));
        tarjetaMaximo.setOnClickListener(vista -> seleccionarModo(UmbralAlerta.Modo.MAXIMO_PERMITIDO));
        tarjetaPersonalizado.setOnClickListener(vista -> {
            seleccionarModo(UmbralAlerta.Modo.PERSONALIZADO);
            campoPersonalizado.requestFocus();
        });
        campoPersonalizado.setOnFocusChangeListener((vista, conFoco) -> {
            if (conFoco) {
                seleccionarModo(UmbralAlerta.Modo.PERSONALIZADO);
            }
        });
        campoPersonalizado.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) { }
            @Override public void onTextChanged(CharSequence s, int start, int before, int count) { }
            @Override
            public void afterTextChanged(Editable s) {
                limpiarErrorPersonalizado();
                avisoGuardado.setVisibility(View.GONE);
            }
        });

        UmbralAlerta.Configuracion actual = UmbralAlerta.leer(this);
        if (actual.modo == UmbralAlerta.Modo.PERSONALIZADO) {
            campoPersonalizado.setText(formatearNumero(actual.valor));
        }
        seleccionarModo(actual.modo);
    }

    private void seleccionarModo(UmbralAlerta.Modo modo) {
        modoSeleccionado = modo;
        boolean esRec = modo == UmbralAlerta.Modo.RECOMENDADO;
        boolean esMax = modo == UmbralAlerta.Modo.MAXIMO_PERMITIDO;
        boolean esPers = modo == UmbralAlerta.Modo.PERSONALIZADO;

        radioRecomendado.setChecked(esRec);
        radioMaximo.setChecked(esMax);
        radioPersonalizado.setChecked(esPers);

        tarjetaRecomendado.setBackgroundResource(esRec ? R.drawable.fondo_tarjeta_info_abierta : R.drawable.fondo_tarjeta);
        tarjetaMaximo.setBackgroundResource(esMax ? R.drawable.fondo_tarjeta_info_abierta : R.drawable.fondo_tarjeta);
        tarjetaPersonalizado.setBackgroundResource(esPers ? R.drawable.fondo_tarjeta_info_abierta : R.drawable.fondo_tarjeta);

        if (!esPers) {
            limpiarErrorPersonalizado();
        }
        avisoGuardado.setVisibility(View.GONE);
    }

    private void pulsarGuardar() {
        double valorPersonalizado = UmbralAlerta.VALOR_MAXIMO_PERMITIDO;
        if (modoSeleccionado == UmbralAlerta.Modo.PERSONALIZADO) {
            String texto = campoPersonalizado.getText().toString();
            String error = ValidadorUmbral.validar(texto);
            if (error != null) {
                mostrarErrorPersonalizado(error);
                return;
            }
            Double parseado = ValidadorUmbral.parsear(texto);
            if (parseado == null) {
                mostrarErrorPersonalizado("Introduce un número válido.");
                return;
            }
            valorPersonalizado = parseado;
        }

        UmbralAlerta.guardar(this, modoSeleccionado, valorPersonalizado);
        limpiarErrorPersonalizado();
        avisoGuardado.setVisibility(View.VISIBLE);
    }

    private void mostrarErrorPersonalizado(String mensaje) {
        campoPersonalizado.setBackgroundResource(R.drawable.fondo_campo_error);
        errorPersonalizado.setText(mensaje);
        errorPersonalizado.setVisibility(View.VISIBLE);
        avisoGuardado.setVisibility(View.GONE);
    }

    private void limpiarErrorPersonalizado() {
        campoPersonalizado.setBackgroundResource(R.drawable.fondo_campo);
        errorPersonalizado.setVisibility(View.GONE);
    }

    private static String formatearNumero(double valor) {
        if (valor == Math.rint(valor)) {
            return String.format(Locale.ROOT, "%.0f", valor);
        }
        return String.format(Locale.ROOT, "%.1f", valor);
    }
}
