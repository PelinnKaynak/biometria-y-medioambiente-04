// ---------------------------------------------------------------------------
// Fichero:     PremiumActivity.java
// Descripción: Pantalla «AERIS Premium» (T003 del Sprint 4), abierta desde
//              Perfil. Enseña lo que da Premium, deja elegir el plan mensual
//              (2,99 €) o el anual (24,99 €) y lo activa con el pago simulado
//              (POST /activarPremium). Después enseña «¡Ya eres Premium!».
//              Si el usuario ya es Premium, dice hasta cuándo y deja alargarlo.
//              Figma: «aeris premium», «aeris premium · anual» y «premium
//              activado». Diseño en doc/app_design.md.
// Autores:     Equipo 04 – SenseTech
// Fecha:       29/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.widget.TextView;

import androidx.appcompat.app.AppCompatActivity;

public class PremiumActivity extends AppCompatActivity {

    private final LogicaFakePremium logica = new LogicaFakePremium();

    private View bloquePlanes, bloqueActivado, planMensual, planAnual;
    private TextView textoPlanActual, tituloTuPlan, errorPremium, botonHaztePremium, textoActivadoHasta;

    private String planElegido = EstadoPremium.PLAN_MENSUAL;
    private boolean pagando = false;
    private boolean yaEsPremium = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_premium);

        bloquePlanes = findViewById(R.id.bloquePlanes);
        bloqueActivado = findViewById(R.id.bloqueActivado);
        planMensual = findViewById(R.id.planMensual);
        planAnual = findViewById(R.id.planAnual);
        textoPlanActual = findViewById(R.id.textoPlanActual);
        tituloTuPlan = findViewById(R.id.tituloTuPlan);
        errorPremium = findViewById(R.id.errorPremium);
        botonHaztePremium = findViewById(R.id.botonHaztePremium);
        textoActivadoHasta = findViewById(R.id.textoActivadoHasta);

        findViewById(R.id.botonVolver).setOnClickListener(vista -> finish());
        planMensual.setOnClickListener(vista -> elegirPlan(EstadoPremium.PLAN_MENSUAL));
        planAnual.setOnClickListener(vista -> elegirPlan(EstadoPremium.PLAN_ANUAL));
        botonHaztePremium.setOnClickListener(vista -> pulsarHaztePremium());
        findViewById(R.id.botonEmpezar).setOnClickListener(vista -> finish());

        elegirPlan(EstadoPremium.PLAN_MENSUAL);
        cargarEstado();
    }

    // -----------------------------------------------------------------------
    // cargarEstado() -->
    // What it does: asks GET /premium. If the user is already Premium, shows
    //               the plan and the end date above the plans. Without
    //               connection it shows the plans anyway (the error appears
    //               if they try to pay).
    // -----------------------------------------------------------------------
    private void cargarEstado() {
        logica.obtenerEstado(Sesion.token(this), new LogicaFakePremium.RespuestaPremium() {
            @Override
            public void estadoObtenido(EstadoPremium estado) {
                mostrarEstado(estado);
            }

            @Override
            public void sesionCaducada() {
                irABienvenida();
            }

            @Override
            public void error(String mensaje) {
                // Se pueden ver los planes igual; el error sale si intenta pagar
            }
        });
    }

    // -----------------------------------------------------------------------
    // estado: EstadoPremium --> mostrarEstado() -->
    // What it does: «Ya eres Premium con el plan anual hasta el …» and the
    //               button says «Alargar Premium». If not Premium, nothing
    //               changes.
    // -----------------------------------------------------------------------
    private void mostrarEstado(EstadoPremium estado) {
        yaEsPremium = estado.premium;
        if (!estado.premium) {
            return;
        }
        textoPlanActual.setText(getString(R.string.premium_ya_eres,
                estado.nombrePlan().toLowerCase(), estado.textoHasta()));
        textoPlanActual.setVisibility(View.VISIBLE);
        tituloTuPlan.setText(R.string.premium_cambiar_plan);
        botonHaztePremium.setText(R.string.premium_alargar);
    }

    // -----------------------------------------------------------------------
    // plan: Text --> elegirPlan() -->
    // What it does: marks the chosen plan with the violet border.
    // -----------------------------------------------------------------------
    private void elegirPlan(String plan) {
        planElegido = plan;
        boolean mensual = EstadoPremium.PLAN_MENSUAL.equals(plan);
        planMensual.setBackgroundResource(mensual ? R.drawable.fondo_plan_elegido : R.drawable.fondo_plan);
        planAnual.setBackgroundResource(mensual ? R.drawable.fondo_plan : R.drawable.fondo_plan_elegido);
        errorPremium.setVisibility(View.GONE);
    }

    // -----------------------------------------------------------------------
    // pulsarHaztePremium() -->
    // What it does: «Hazte Premium»: activates the chosen plan (the payment
    //               is simulated). While waiting the button says «Un
    //               momento…» and cannot be pressed again.
    // -----------------------------------------------------------------------
    private void pulsarHaztePremium() {
        if (pagando) {
            return;
        }
        ponerPagando(true);
        logica.activar(Sesion.token(this), planElegido, new LogicaFakePremium.RespuestaPremium() {
            @Override
            public void estadoObtenido(EstadoPremium estado) {
                ponerPagando(false);
                mostrarActivado(estado);
            }

            @Override
            public void sesionCaducada() {
                irABienvenida();
            }

            @Override
            public void error(String mensaje) {
                ponerPagando(false);
                errorPremium.setText(mensaje);
                errorPremium.setVisibility(View.VISIBLE);
            }
        });
    }

    // -----------------------------------------------------------------------
    // si: B --> ponerPagando() -->
    // -----------------------------------------------------------------------
    private void ponerPagando(boolean si) {
        pagando = si;
        botonHaztePremium.setEnabled(!si);
        botonHaztePremium.setAlpha(si ? 0.6f : 1f);
        if (si) {
            botonHaztePremium.setText(R.string.premium_pagando);
        } else {
            botonHaztePremium.setText(yaEsPremium ? R.string.premium_alargar : R.string.premium_hazte);
        }
    }

    // -----------------------------------------------------------------------
    // estado: EstadoPremium --> mostrarActivado() -->
    // What it does: hides the plans and shows «¡Ya eres Premium!» with the
    //               end date. «Empezar» goes back to Perfil.
    // -----------------------------------------------------------------------
    private void mostrarActivado(EstadoPremium estado) {
        yaEsPremium = true;
        String hasta = estado.textoHasta();
        if (hasta.isEmpty()) {
            textoActivadoHasta.setVisibility(View.GONE);
        } else {
            textoActivadoHasta.setText(getString(R.string.premium_activado_hasta, hasta));
        }
        bloquePlanes.setVisibility(View.GONE);
        bloqueActivado.setVisibility(View.VISIBLE);
    }

    // -----------------------------------------------------------------------
    // irABienvenida() -->
    // What it does: the session is no longer valid (401): closes it and goes
    //               to the welcome screen, like Perfil does.
    // -----------------------------------------------------------------------
    private void irABienvenida() {
        Sesion.cerrar(this);
        Intent intent = new Intent(this, BienvenidaActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        startActivity(intent);
        finish();
    }
}
