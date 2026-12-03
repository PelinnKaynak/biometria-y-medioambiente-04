// ---------------------------------------------------------------------------
// Fichero:     ListaNormasContrasena.java
// Descripción: Una línea pequeña debajo del campo de la contraseña con las
//              normas (NormasContrasena): cada una se pone en verde con ✓ en
//              cuanto se cumple, mientras se escribe. Aparece al entrar en el
//              campo y se oculta si se sale con el campo vacío. La usan el
//              registro y «Editar mis datos». Tarea T002 (Sprint 3).
// Autores:     Equipo 04 – SenseTech
// Fecha:       03/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.text.Editable;
import android.text.SpannableStringBuilder;
import android.text.Spanned;
import android.text.TextWatcher;
import android.text.style.ForegroundColorSpan;
import android.view.View;
import android.widget.EditText;
import android.widget.TextView;

import androidx.core.content.ContextCompat;

// ListaNormasContrasena class: keeps the rules line of one password field up to date.
public final class ListaNormasContrasena {

    // Datos del usuario para la norma «sin tu nombre ni correo» (se leen en cada tecla)
    public interface DatosPersonales {
        String nombre();
        String apellidos();
        String correo();
    }

    private ListaNormasContrasena() {
    }

    // -----------------------------------------------------------------------
    // campo: EditText, lista: TextView, datos: DatosPersonales --> activar() -->
    // What it does: repaints the line on every key and shows it when the field
    //               gets the focus; hides it again if the field is left empty.
    // -----------------------------------------------------------------------
    public static void activar(EditText campo, TextView lista, DatosPersonales datos) {
        campo.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int inicio, int cuenta, int despues) { }
            @Override public void onTextChanged(CharSequence s, int inicio, int antes, int cuenta) { }
            @Override public void afterTextChanged(Editable texto) {
                pintar(lista, texto.toString(), datos);
                if (texto.length() > 0) {
                    lista.setVisibility(View.VISIBLE);
                }
            }
        });
        View.OnFocusChangeListener anterior = campo.getOnFocusChangeListener();
        campo.setOnFocusChangeListener((vista, conFoco) -> {
            if (anterior != null) {
                anterior.onFocusChange(vista, conFoco);
            }
            if (conFoco) {
                pintar(lista, campo.getText().toString(), datos);
                lista.setVisibility(View.VISIBLE);
            } else if (campo.getText().length() == 0) {
                lista.setVisibility(View.GONE);
            }
        });
    }

    // -----------------------------------------------------------------------
    // lista: TextView, contrasena: Text, datos: DatosPersonales --> pintar() -->
    // What it does: «✓ 8 caracteres   ○ Mayúscula ...»: green the rules
    //               already met, grey the others.
    // -----------------------------------------------------------------------
    static void pintar(TextView lista, String contrasena, DatosPersonales datos) {
        boolean[] cumple = NormasContrasena.estado(contrasena,
                datos.nombre(), datos.apellidos(), datos.correo());
        int verde = ContextCompat.getColor(lista.getContext(), R.color.verde_ok);
        int gris = ContextCompat.getColor(lista.getContext(), R.color.texto_secundario);

        SpannableStringBuilder texto = new SpannableStringBuilder();
        for (int i = 0; i < cumple.length; i++) {
            if (i > 0) {
                texto.append("   ");
            }
            int inicio = texto.length();
            // Espacio sin salto entre la marca y el texto, para que no se separen
            texto.append(cumple[i] ? "✓" : "○").append('\u00A0')
                    .append(NormasContrasena.TEXTOS_NORMAS[i].replace(' ', '\u00A0'));
            texto.setSpan(new ForegroundColorSpan(cumple[i] ? verde : gris),
                    inicio, texto.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        }
        lista.setText(texto);
    }
}
