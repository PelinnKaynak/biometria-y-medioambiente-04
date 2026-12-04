// ---------------------------------------------------------------------------
// Fichero:     LoginActivity.java
// Descripción: Pantalla de inicio de sesión (Figma: «login»). Se abre desde la
//              bienvenida (T001) o desde el registro. Comprueba el
//              formulario con ValidadorLogin y pide a LogicaFakeSesion que
//              inicie la sesión. Desde T023 también se puede entrar con la
//              huella (botón «Entrar con huella», solo si este móvil la tiene
//              activada) y, después de entrar con la contraseña, se ofrece
//              activarla una vez. Diseño en doc/app_design.md. Tareas T003, T023 · H002.
// Autores:     Equipo 04 – SenseTech
// Fecha:       04/11/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.content.Intent;
import android.os.Bundle;
import android.text.method.HideReturnsTransformationMethod;
import android.text.method.PasswordTransformationMethod;
import android.view.View;
import android.widget.EditText;
import android.widget.ImageView;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AlertDialog;
import androidx.appcompat.app.AppCompatActivity;

import java.util.Map;

import javax.crypto.Cipher;

// LoginActivity class: the log-in screen. It only shows things and reacts to taps;
// the checks are in ValidadorLogin and the server call in LogicaFakeSesion.
public class LoginActivity extends AppCompatActivity {

    private EditText campoCorreo, campoContrasena;
    private View marcoCorreo, marcoContrasena;
    private TextView errorCorreo, errorContrasena, errorGeneral, botonAcceder;
    private View botonHuella;
    private boolean huellaPendiente = false;     // el permiso de red se pidió para entrar con la huella
    private ProgressBar progreso;
    private ImageView botonVerContrasena;
    private boolean contrasenaVisible = false;

    private final LogicaFakeSesion logica = new LogicaFakeSesion();
    private final LogicaFakeHuella logicaHuella = new LogicaFakeHuella();

    // Pregunta el permiso de red local (Android 17) y, si se concede, envía el formulario
    private final ActivityResultLauncher<String> pedirPermisoRedLocal =
            registerForActivityResult(new ActivityResultContracts.RequestPermission(), concedido -> {
                if (concedido && huellaPendiente) {
                    huellaPendiente = false;
                    pedirHuella();
                } else if (concedido) {
                    enviarInicioSesion();
                } else {
                    huellaPendiente = false;
                    mostrarErrorGeneral(getString(R.string.permiso_red_denegado));
                }
            });

    // -----------------------------------------------------------------------
    // onCreate() -->       (lo llama Android al abrir la pantalla)
    // What it does: shows the form and connects the buttons.
    // -----------------------------------------------------------------------
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        setContentView(R.layout.activity_login);

        campoCorreo = findViewById(R.id.campoCorreo);
        campoContrasena = findViewById(R.id.campoContrasena);
        marcoCorreo = findViewById(R.id.marcoCorreo);
        marcoContrasena = findViewById(R.id.marcoContrasena);
        errorCorreo = findViewById(R.id.errorCorreo);
        errorContrasena = findViewById(R.id.errorContrasena);
        errorGeneral = findViewById(R.id.errorGeneral);
        botonAcceder = findViewById(R.id.botonAcceder);
        progreso = findViewById(R.id.progreso);

        findViewById(R.id.botonVolver).setOnClickListener(vista -> finish());
        botonVerContrasena = findViewById(R.id.botonVerContrasena);
        botonVerContrasena.setOnClickListener(vista -> cambiarVisibilidadContrasena());
        findViewById(R.id.enlaceRecuperar).setOnClickListener(vista ->
                startActivity(new Intent(this, RecuperarContrasenaActivity.class)));
        // Si el registro ya está abierto debajo, se vuelve a él en lugar de abrir otro
        findViewById(R.id.enlaceRegistrate).setOnClickListener(vista -> abrirSinRepetir(RegistroActivity.class));
        botonAcceder.setOnClickListener(vista -> pulsarAcceder());
        TeclaEnter.pulsaBoton(campoContrasena, botonAcceder);   // Enter en la contraseña = «Acceder»

        // Entrar con huella (T023): solo si este móvil la tiene activada y tiene lector
        botonHuella = findViewById(R.id.botonHuella);
        botonHuella.setOnClickListener(vista -> pulsarHuella());
        actualizarBotonHuella();
        if (savedInstanceState == null && botonHuella.getVisibility() == View.VISIBLE) {
            // Al abrir el login se pide el dedo directamente; «Usar contraseña» lo cierra
            botonHuella.post(this::pulsarHuella);
        }
    }

    // -----------------------------------------------------------------------
    // actualizarBotonHuella() -->
    // What it does: shows «Entrar con huella» if this phone has the
    //               fingerprint on and a reader with a finger saved.
    // -----------------------------------------------------------------------
    private void actualizarBotonHuella() {
        boolean hay = CajaHuella.activada(this) && CajaHuella.hayLector(this);
        botonHuella.setVisibility(hay ? View.VISIBLE : View.GONE);
    }

    // -----------------------------------------------------------------------
    // pulsarHuella() -->
    // What it does: asks for the local network permission if needed and
    //               then for the finger.
    // -----------------------------------------------------------------------
    private void pulsarHuella() {
        errorGeneral.setVisibility(View.GONE);
        if (PermisoRedLocal.hayQuePedirlo(this)) {
            huellaPendiente = true;
            pedirPermisoRedLocal.launch(PermisoRedLocal.PERMISO);
        } else {
            pedirHuella();
        }
    }

    // -----------------------------------------------------------------------
    // pedirHuella() -->
    // What it does: opens the saved key with the finger and sends it to
    //               POST /entrarConHuella. The server finds whose key it is
    //               and opens his session. If the phone's fingerprints have
    //               changed or the server says it no longer works, the
    //               fingerprint is forgotten and the password is asked.
    // -----------------------------------------------------------------------
    private void pedirHuella() {
        Cipher cifrador;
        try {
            cifrador = CajaHuella.cifradorParaAbrir(this);
        } catch (CajaHuella.HuellaAnulada anulada) {
            actualizarBotonHuella();
            mostrarErrorGeneral(getString(R.string.huella_anulada));
            return;
        } catch (Exception error) {
            mostrarErrorGeneral(getString(R.string.huella_error));
            return;
        }
        String nombre = CajaHuella.nombre(this);
        DialogoHuella.pedir(this, getString(R.string.huella_entrar_titulo),
                nombre == null || nombre.isEmpty() ? getString(R.string.huella_entrar_subtitulo)
                        : getString(R.string.huella_entrar_subtitulo_nombre, nombre),
                cifrador, new DialogoHuella.Resultado() {
                    @Override
                    public void correcta(Cipher abierto) {
                        String clave;
                        try {
                            clave = CajaHuella.abrir(LoginActivity.this, abierto);
                        } catch (Exception error) {
                            CajaHuella.borrar(LoginActivity.this);
                            actualizarBotonHuella();
                            mostrarErrorGeneral(getString(R.string.huella_anulada));
                            return;
                        }
                        enviarHuella(clave);
                    }

                    @Override
                    public void cancelada() {
                        campoCorreo.requestFocus();      // quiere escribir la contraseña
                    }

                    @Override
                    public void error(String mensaje) {
                        mostrarErrorGeneral(mensaje);
                    }
                });
    }

    // -----------------------------------------------------------------------
    // clave: Text --> enviarHuella() -->
    // What it does: POST /entrarConHuella; if it works, saves the session
    //               (with the email of the account of the fingerprint) and
    //               opens the home screen.
    // -----------------------------------------------------------------------
    private void enviarHuella(String clave) {
        mostrarEnviando(true);
        logicaHuella.entrar(clave, new LogicaFakeHuella.RespuestaEntrar() {
            @Override
            public void sesionIniciada(DatosSesion datos) {
                mostrarEnviando(false);
                Sesion.iniciar(LoginActivity.this, CajaHuella.correo(LoginActivity.this), datos);
                abrirInicio();
            }

            @Override
            public void huellaNoValida(String mensaje) {
                mostrarEnviando(false);
                CajaHuella.borrar(LoginActivity.this);
                actualizarBotonHuella();
                mostrarErrorGeneral(mensaje);
            }

            @Override
            public void error(String mensaje) {
                mostrarEnviando(false);
                mostrarErrorGeneral(mensaje);
            }
        });
    }

    // -----------------------------------------------------------------------
    // pulsarAcceder() -->
    // What it does: checks the form; if it is correct, asks for the local
    //               network permission if needed and sends it to the server.
    // -----------------------------------------------------------------------
    private void pulsarAcceder() {
        Map<String, String> errores = ValidadorLogin.validar(
                campoCorreo.getText().toString(), campoContrasena.getText().toString());
        mostrarErrores(errores);
        if (!errores.isEmpty()) {
            return;
        }
        if (PermisoRedLocal.hayQuePedirlo(this)) {
            pedirPermisoRedLocal.launch(PermisoRedLocal.PERMISO);
        } else {
            enviarInicioSesion();
        }
    }

    // -----------------------------------------------------------------------
    // enviarInicioSesion() -->
    // What it does: sends email and password; if they are right, saves the
    //               session and opens the home screen; if not, shows
    //               «Correo o contraseña incorrectos» and does not let the user in.
    // -----------------------------------------------------------------------
    private void enviarInicioSesion() {
        final String correo = LogicaFakeRegistro.normalizarCorreo(campoCorreo.getText().toString());
        mostrarEnviando(true);
        logica.iniciarSesion(correo, campoContrasena.getText().toString(),
                new LogicaFakeSesion.RespuestaInicioSesion() {
                    @Override
                    public void sesionIniciada(DatosSesion datos) {
                        mostrarEnviando(false);
                        Sesion.iniciar(LoginActivity.this, correo, datos);
                        ofrecerHuellaYEntrar(correo, datos);
                    }

                    @Override
                    public void credencialesIncorrectas() {
                        mostrarEnviando(false);
                        campoContrasena.setText("");
                        mostrarErrorGeneral(LogicaFakeSesion.MENSAJE_CREDENCIALES_INCORRECTAS);
                    }

                    @Override
                    public void error(String mensaje) {
                        mostrarEnviando(false);
                        mostrarErrorGeneral(mensaje);
                    }
                });
    }

    // -----------------------------------------------------------------------
    // correo: Text, datos: DatosSesion --> ofrecerHuellaYEntrar() -->
    // What it does: the first time this account enters with the password on
    //               this phone, asks «¿Entrar con huella la próxima vez?»
    //               (only once; it can be changed later in Perfil). Then, or
    //               if it is not asked, opens the home screen.
    // -----------------------------------------------------------------------
    private void ofrecerHuellaYEntrar(String correo, DatosSesion datos) {
        if (!CajaHuella.hayLector(this) || CajaHuella.activadaPara(this, correo)
                || CajaHuella.yaPreguntado(this, correo)) {
            abrirInicio();
            return;
        }
        CajaHuella.marcarPreguntado(this, correo);
        new AlertDialog.Builder(this)
                .setTitle(R.string.huella_ofrecer_titulo)
                .setMessage(R.string.huella_ofrecer_texto)
                .setCancelable(false)
                .setPositiveButton(R.string.huella_ofrecer_si, (dialogo, boton) ->
                        ActivadorHuella.activar(this, datos.token, correo, datos.nombre, new ActivadorHuella.Fin() {
                            @Override public void huellaActivada() { abrirInicio(); }
                            @Override public void noActivada(String mensaje) { abrirInicio(); }
                            @Override public void sesionCaducada() { abrirInicio(); }
                        }))
                .setNegativeButton(R.string.huella_ofrecer_no, (dialogo, boton) -> abrirInicio())
                .show();
    }

    // -----------------------------------------------------------------------
    // Lista<( campo: Text, mensaje: Text )> --> mostrarErrores() -->
    // What it does: clears the old errors and shows each new one under its field.
    // -----------------------------------------------------------------------
    private void mostrarErrores(Map<String, String> errores) {
        marcarCampo(marcoCorreo, errorCorreo, errores.get(ValidadorLogin.CAMPO_CORREO));
        marcarCampo(marcoContrasena, errorContrasena, errores.get(ValidadorLogin.CAMPO_CONTRASENA));
        errorGeneral.setVisibility(View.GONE);
    }

    // -----------------------------------------------------------------------
    // marco: View, etiquetaError: TextView, mensaje: Text | null --> marcarCampo() -->
    // What it does: red border and message if there is an error; normal if null.
    // -----------------------------------------------------------------------
    private void marcarCampo(View marco, TextView etiquetaError, String mensaje) {
        marco.setBackgroundResource(mensaje == null ? R.drawable.fondo_campo : R.drawable.fondo_campo_error);
        etiquetaError.setText(mensaje);
        etiquetaError.setVisibility(mensaje == null ? View.GONE : View.VISIBLE);
    }

    // -----------------------------------------------------------------------
    // mensaje: Text --> mostrarErrorGeneral() -->
    // What it does: shows a message above the «Acceder» button.
    // -----------------------------------------------------------------------
    private void mostrarErrorGeneral(String mensaje) {
        errorGeneral.setText(mensaje);
        errorGeneral.setVisibility(View.VISIBLE);
    }

    // -----------------------------------------------------------------------
    // cambiarVisibilidadContrasena() -->
    // What it does: the eye icon shows or hides the password. The icon says
    //               how the password is now: crossed-out eye = hidden,
    //               open eye = visible.
    // -----------------------------------------------------------------------
    private void cambiarVisibilidadContrasena() {
        contrasenaVisible = !contrasenaVisible;
        campoContrasena.setTransformationMethod(contrasenaVisible
                ? HideReturnsTransformationMethod.getInstance()
                : PasswordTransformationMethod.getInstance());
        campoContrasena.setSelection(campoContrasena.getText().length());
        botonVerContrasena.setImageResource(contrasenaVisible
                ? R.drawable.ic_ver_contrasena : R.drawable.ic_ocultar_contrasena);
        botonVerContrasena.setContentDescription(getString(contrasenaVisible
                ? R.string.login_ocultar_contrasena : R.string.login_ver_contrasena));
    }

    // -----------------------------------------------------------------------
    // enviando: B --> mostrarEnviando() -->
    // What it does: while the request is running, disables the button and shows the spinner.
    // -----------------------------------------------------------------------
    private void mostrarEnviando(boolean enviando) {
        botonAcceder.setEnabled(!enviando);
        botonHuella.setEnabled(!enviando);
        botonAcceder.setAlpha(enviando ? 0.6f : 1f);
        botonAcceder.setText(enviando ? R.string.login_entrando : R.string.login_acceder);
        progreso.setVisibility(enviando ? View.VISIBLE : View.GONE);
    }

    // -----------------------------------------------------------------------
    // pantalla: Clase --> abrirSinRepetir() -->
    // What it does: opens that screen; if it is already open below this one,
    //               goes back to it instead of opening a second copy.
    // -----------------------------------------------------------------------
    private void abrirSinRepetir(Class<?> pantalla) {
        Intent intent = new Intent(this, pantalla);
        intent.addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        startActivity(intent);
    }

    // -----------------------------------------------------------------------
    // abrirInicio() -->
    // What it does: opens the home screen and closes all the others
    //               (bienvenida and login), so «back» does not return to them.
    // -----------------------------------------------------------------------
    private void abrirInicio() {
        Intent intent = new Intent(this, InicioActivity.class);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);
        startActivity(intent);
        finish();
    }
}
