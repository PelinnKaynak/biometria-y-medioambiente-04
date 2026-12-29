// ---------------------------------------------------------------------------
// Fichero:     MapaActivity.java
// Descripción: Pantalla Mapa (pestaña «Mapa» de la barra). Muestra la última
//              medición de cada sensor (GET /mediciones, T009) como un punto
//              oscuro con una mancha difuminada del color de su nivel, como
//              en la web (CapaManchas), sobre OpenStreetMap (osmdroid) un poco
//              apagado, con la
//              leyenda, el selector de contaminante y de temperatura, el
//              botón «Mi ubicación», la ficha de cada punto y «Tu zona
//              ahora». Se abre centrada en la ubicación del usuario (o en
//              Gandia si no la da) y se actualiza cada 5 minutos mientras se
//              ve. Debajo de los puntos, la capa interpolada (T014): la zona
//              a menos de 50 m de una medición, coloreada con el valor que
//              estima el servidor (GET /mapa/interpolado); se puede ocultar.
//              Las estaciones oficiales de la GVA (T033) salen como cuadrados;
//              dos botones muestran u ocultan los sensores
//              ciudadanos y las estaciones oficiales (CapasMapa); sin los
//              ciudadanos tampoco se ve la capa interpolada (se hace con ellos).
//              El botón del periodo (PeriodoMapa): «Ahora» enseña la última
//              medición de cada sensor; «24 h», «3 días», «7 días» y «1 mes»,
//              la media de cada sensor en ese periodo.
//              También es el mapa sin cuenta (T015): desde la bienvenida se
//              abre sin la barra, con «volver» y con la tarjeta para
//              registrarse o iniciar sesión (ModoMapa).
//              Arriba, un buscador de municipio como el de la web
//              (BuscadorMunicipio): lleva el mapa al municipio y «Tu zona»
//              pasa a ser ese municipio hasta que se borra o se pulsa «Mi
//              ubicación».
//              Diseño en doc/app_design.md. Tarea T013, T014, T015, T033 · H007, H008, H010, H014, H022.
// Autores:     Equipo 04 – SenseTech
// Fecha:       05/12/2026
// Copyright:   (c) 2026 Equipo 04 - Proyecto Biometría y Medio Ambiente, EPSG-UPV
// ---------------------------------------------------------------------------
package com.example.aeris;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.ColorMatrix;
import android.graphics.ColorMatrixColorFilter;
import android.graphics.drawable.GradientDrawable;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.TextWatcher;
import android.view.KeyEvent;
import android.view.MotionEvent;
import android.view.View;
import android.view.inputmethod.EditorInfo;
import android.view.inputmethod.InputMethodManager;
import android.widget.ArrayAdapter;
import android.widget.AutoCompleteTextView;
import android.widget.ImageView;
import android.widget.PopupMenu;
import android.widget.ProgressBar;
import android.widget.TextView;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.content.ContextCompat;
import androidx.core.widget.ImageViewCompat;

import org.osmdroid.config.Configuration;
import org.osmdroid.events.DelayedMapListener;
import org.osmdroid.events.MapEventsReceiver;
import org.osmdroid.events.MapListener;
import org.osmdroid.events.ScrollEvent;
import org.osmdroid.events.ZoomEvent;
import org.osmdroid.tileprovider.tilesource.TileSourceFactory;
import org.osmdroid.util.BoundingBox;
import org.osmdroid.util.GeoPoint;
import org.osmdroid.views.MapView;
import org.osmdroid.views.overlay.MapEventsOverlay;
import org.osmdroid.views.overlay.Marker;
import org.osmdroid.views.overlay.mylocation.GpsMyLocationProvider;
import org.osmdroid.views.overlay.mylocation.MyLocationNewOverlay;

import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

// MapaActivity class: the Map screen with the sensors' measurements.
public class MapaActivity extends AppCompatActivity {

    static final GeoPoint GANDIA = new GeoPoint(38.9967, -0.1664);
    static final double ZOOM_INICIAL = 14.0;
    static final float SATURACION_MAPA_BASE = 0.35f;     // como la web (css/inicio.css)
    static final float BRILLO_MAPA_BASE = 1.05f;
    static final double ZOOM_UBICACION = 16.0;
    static final double RADIO_ZONA_M = 2000;            // «Tu zona ahora»: la medición más cercana a menos de 2 km
    static final long CADA_5_MINUTOS_MS = 5 * 60 * 1000;
    static final int TAMANO_PUNTO_DP = 11;              // punto oscuro pequeño, como en la web
    static final int TAMANO_ESTACION_DP = 13;           // las estaciones oficiales, algo más grandes (T033)
    static final int COLOR_PUNTO = 0xFF3A2853;          // el mismo que la web (inicio.js)
    static final double ZOOM_MINIMO_CAPA = 13.0;        // más lejos, las celdas de 10 m no se verían
    static final long ESPERA_TRAS_MOVER_MS = 400;       // pide la capa cuando el mapa deja de moverse

    // Contaminantes del selector, en el orden de «Información»
    static final EscalaMapa[] CONTAMINANTES = {
            EscalaMapa.OZONO, EscalaMapa.NO2, EscalaMapa.SO2, EscalaMapa.CO, EscalaMapa.PM10, EscalaMapa.PM25 };

    private final LogicaFakeMapa logica = new LogicaFakeMapa();
    private final Handler temporizador = new Handler(Looper.getMainLooper());
    private final Runnable recargar = this::cargarMediciones;

    private ModoMapa modo = ModoMapa.CON_CUENTA;
    private PeriodoMapa periodo = PeriodoMapa.porDefecto();
    private EscalaMapa escala = EscalaMapa.OZONO;
    private EscalaMapa ultimoContaminante = EscalaMapa.OZONO;
    private List<MedicionMapa> mediciones = new ArrayList<>();
    private final List<Marker> puntos = new ArrayList<>();
    private boolean centradaEnElUsuario = false;
    private CapaInterpolada capa;
    private CapaManchas manchas;
    private boolean capaVisible = true;
    private int peticionCapa = 0;                       // solo vale la respuesta de la última petición

    private MapView mapa;
    private MyLocationNewOverlay miUbicacion;
    private View chipContaminante, fichaMapa, errorPanel;
    private TextView textoChipContaminante, chipTemperatura, chipPeriodo, avisoMapa, error;
    private TextView valorFicha, fechaFicha, origenFicha;
    private TextView tituloZona, valorZona, actualizadoZona;
    private ImageView flechaChip, botonCapa;
    private TextView notaCapa, chipCiudadanos, chipOficiales;
    private final CapasMapa capas = new CapasMapa();
    private AutoCompleteTextView campoBuscar;
    private TextView avisoBuscar;
    private ArrayAdapter<String> sugerencias;
    private MedicionMapa zonaBuscada;                   // municipio buscado: «Tu zona» (null: la ubicación)
    private ProgressBar progreso;

    // Pide la ubicación al abrir el mapa; sin ella el mapa se queda en Gandia
    private final ActivityResultLauncher<String[]> pedirUbicacion =
            registerForActivityResult(new ActivityResultContracts.RequestMultiplePermissions(), this::alResponderUbicacion);

    // -----------------------------------------------------------------------
    // contexto: Context --> intentSinCuenta() --x
    // Intent <--
    // What it does: the Intent that opens the map without an account (from
    //               the welcome screen).
    // -----------------------------------------------------------------------
    public static Intent intentSinCuenta(Context contexto) {
        return new Intent(contexto, MapaActivity.class).putExtra(ModoMapa.EXTRA_SIN_CUENTA, true);
    }

    // -----------------------------------------------------------------------
    // onCreate() -->       (lo llama Android al abrir la pantalla)
    // -----------------------------------------------------------------------
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // OpenStreetMap bloquea (403) las apps sin un User-Agent que las identifique
        Configuration.getInstance().setUserAgentValue(MapaAvisoActivity.userAgent(this));
        setContentView(R.layout.activity_mapa);
        modo = ModoMapa.elegir(getIntent().getBooleanExtra(ModoMapa.EXTRA_SIN_CUENTA, false), Sesion.haySesion(this));
        prepararModo();

        chipContaminante = findViewById(R.id.chipContaminante);
        textoChipContaminante = findViewById(R.id.textoChipContaminante);
        flechaChip = findViewById(R.id.flechaChipContaminante);
        chipTemperatura = findViewById(R.id.chipTemperatura);
        chipPeriodo = findViewById(R.id.chipPeriodo);
        avisoMapa = findViewById(R.id.avisoMapa);
        progreso = findViewById(R.id.progresoMapa);
        fichaMapa = findViewById(R.id.fichaMapa);
        valorFicha = findViewById(R.id.valorFichaMapa);
        fechaFicha = findViewById(R.id.fechaFichaMapa);
        origenFicha = findViewById(R.id.origenFichaMapa);
        errorPanel = findViewById(R.id.errorPanelMapa);
        error = findViewById(R.id.errorMapa);
        tituloZona = findViewById(R.id.tituloZonaMapa);
        valorZona = findViewById(R.id.valorZonaMapa);
        actualizadoZona = findViewById(R.id.actualizadoZonaMapa);
        botonCapa = findViewById(R.id.botonCapaInterpolada);
        notaCapa = findViewById(R.id.notaCapaMapa);
        chipCiudadanos = findViewById(R.id.chipCiudadanosMapa);
        chipOficiales = findViewById(R.id.chipOficialesMapa);

        chipContaminante.setOnClickListener(this::elegirContaminante);
        chipTemperatura.setOnClickListener(vista -> cambiarEscala(EscalaMapa.TEMPERATURA));
        chipPeriodo.setOnClickListener(this::elegirPeriodo);
        findViewById(R.id.botonReintentarMapa).setOnClickListener(vista -> cargarMediciones());
        findViewById(R.id.botonMiUbicacion).setOnClickListener(vista -> irAMiUbicacion());
        botonCapa.setOnClickListener(vista -> cambiarCapa());
        chipCiudadanos.setOnClickListener(vista -> {
            capas.cambiarCiudadanos();
            alCambiarCapasDePuntos();
        });
        chipOficiales.setOnClickListener(vista -> {
            capas.cambiarOficiales();
            alCambiarCapasDePuntos();
        });
        fichaMapa.setOnClickListener(vista -> fichaMapa.setVisibility(View.GONE));
        prepararBuscador();

        prepararMapa();
        pintarSelector();
        pintarLeyenda();
        pintarBotonCapa();
        pintarChipsCapas();
        if (tieneUbicacion()) {
            activarMiUbicacion();
        } else {
            pedirUbicacion.launch(new String[] {
                    PermisosMedicion.UBICACION_PRECISA, PermisosMedicion.UBICACION_APROXIMADA });
        }
    }

    // -----------------------------------------------------------------------
    // prepararModo() -->
    // What it does: with an account, the bottom bar with «Mapa» marked.
    //               Without one, no bar: «volver» to the welcome screen and
    //               the card to register or log in. The map is the same.
    // -----------------------------------------------------------------------
    private void prepararModo() {
        findViewById(R.id.barraNavegacion).setVisibility(modo.muestraBarra() ? View.VISIBLE : View.GONE);
        findViewById(R.id.botonVolverMapa).setVisibility(modo.muestraVolver() ? View.VISIBLE : View.GONE);
        findViewById(R.id.accesoCuentaMapa).setVisibility(modo.muestraAccesoCuenta() ? View.VISIBLE : View.GONE);
        if (modo.muestraBarra()) {
            BarraNavegacion.conectar(this, BarraNavegacion.Pestanya.MAPA);
        } else {
            findViewById(R.id.botonVolverMapa).setOnClickListener(vista -> finish());
            findViewById(R.id.botonRegistrarteMapa).setOnClickListener(vista ->
                    startActivity(new Intent(this, RegistroActivity.class)));
            findViewById(R.id.botonIniciarSesionMapa).setOnClickListener(vista ->
                    startActivity(new Intent(this, LoginActivity.class)));
        }
    }

    // -----------------------------------------------------------------------
    // prepararMapa() -->
    // What it does: OpenStreetMap tiles, zoom with two fingers, centred on
    //               Gandia until the user's location arrives. Touching the
    //               map does not scroll the page. A tap on the coloured zone
    //               shows its estimated value; on an empty spot it closes the
    //               card. The interpolated layer goes under the points and is
    //               asked again when the map stops moving.
    // -----------------------------------------------------------------------
    // -----------------------------------------------------------------------
    // atenuarMapaBase() -->
    // What it does: the same soft base map as the web (css/inicio.css:
    //               saturate(0.35) brightness(1.05)), so the colours of the
    //               points and the interpolated layer stand out. Only the
    //               map tiles change, not the points.
    // -----------------------------------------------------------------------
    private void atenuarMapaBase() {
        ColorMatrix color = new ColorMatrix();
        color.setSaturation(SATURACION_MAPA_BASE);
        ColorMatrix brillo = new ColorMatrix();
        brillo.setScale(BRILLO_MAPA_BASE, BRILLO_MAPA_BASE, BRILLO_MAPA_BASE, 1f);
        color.postConcat(brillo);
        mapa.getOverlayManager().getTilesOverlay().setColorFilter(new ColorMatrixColorFilter(color));
    }

    @SuppressLint("ClickableViewAccessibility")
    private void prepararMapa() {
        View marco = findViewById(R.id.marcoMapa);
        marco.setClipToOutline(true);                  // esquinas redondeadas también en el mapa
        mapa = findViewById(R.id.mapa);
        mapa.setTileSource(TileSourceFactory.MAPNIK);
        atenuarMapaBase();
        mapa.setMultiTouchControls(true);
        mapa.getController().setZoom(ZOOM_INICIAL);
        mapa.getController().setCenter(GANDIA);
        mapa.setOnTouchListener((vista, evento) -> {
            if (evento.getAction() == MotionEvent.ACTION_DOWN) {
                vista.getParent().requestDisallowInterceptTouchEvent(true);
            }
            return false;
        });
        mapa.getOverlays().add(new MapEventsOverlay(new MapEventsReceiver() {
            @Override
            public boolean singleTapConfirmedHelper(GeoPoint punto) {
                MapaInterpolado.Celda celda = capas.interpoladaSeVe(capaVisible)
                        ? capa.mapa().celdaEn(punto.getLatitude(), punto.getLongitude()) : null;
                if (celda != null) {
                    mostrarFichaEstimada(celda);
                } else {
                    fichaMapa.setVisibility(View.GONE);
                }
                return true;
            }

            @Override
            public boolean longPressHelper(GeoPoint punto) {
                return false;
            }
        }));
        manchas = new CapaManchas(getResources().getDisplayMetrics().density, this::hayCeldasVisibles);
        mapa.getOverlays().add(manchas);                // lo más abajo: las manchas difuminadas
        capa = new CapaInterpolada(valor -> colorNivel(escala.nivel(valor)));
        mapa.getOverlays().add(capa);                   // antes que los puntos: queda debajo
        mapa.addMapListener(new DelayedMapListener(new MapListener() {
            @Override
            public boolean onScroll(ScrollEvent evento) {
                cargarInterpolado();
                return false;
            }

            @Override
            public boolean onZoom(ZoomEvent evento) {
                cargarInterpolado();
                return false;
            }
        }, ESPERA_TRAS_MOVER_MS));
        mapa.addOnFirstLayoutListener((vista, izquierda, arriba, derecha, abajo) -> cargarInterpolado());
    }

    // -----------------------------------------------------------------------
    // onResume() / onPause() -->
    // What it does: loads the measurements when the screen is seen and then
    //               every 5 minutes; stops while it is not seen.
    // -----------------------------------------------------------------------
    @Override
    protected void onResume() {
        super.onResume();
        mapa.onResume();
        if (miUbicacion != null) {
            miUbicacion.enableMyLocation();
        }
        cargarMediciones();
        if (Sesion.haySesion(this)) {
            GuiaTutorial.mostrarSiToca(this, PasosTutorial.Pantalla.MAPA);   // pasos 4 y 5 (T001 · Sprint 4)
        }
    }

    @Override
    protected void onPause() {
        GuiaTutorial.quitar(this);
        temporizador.removeCallbacks(recargar);
        if (miUbicacion != null) {
            miUbicacion.disableMyLocation();
        }
        mapa.onPause();
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        temporizador.removeCallbacks(recargar);
        mapa.onDetach();
        super.onDestroy();
    }

    // -----------------------------------------------------------------------
    // cargarMediciones() -->
    // What it does: GET /mediciones of the chosen pollutant (or the
    //               temperature). Without connection it shows a message and
    //               keeps the points it had; it tries again in 5 minutes.
    // -----------------------------------------------------------------------
    private void cargarMediciones() {
        temporizador.removeCallbacks(recargar);
        progreso.setVisibility(View.VISIBLE);
        cargarInterpolado();
        final EscalaMapa pedida = escala;
        final PeriodoMapa periodoPedido = periodo;
        logica.obtenerMediciones(pedida, periodoPedido, new LogicaFakeMapa.Respuesta() {
            @Override
            public void medicionesObtenidas(EscalaMapa escalaRespuesta, List<MedicionMapa> lista) {
                if (isFinishing() || escalaRespuesta != escala || periodoPedido != periodo) {
                    return;                             // ya se ha elegido otra cosa
                }
                progreso.setVisibility(View.GONE);
                errorPanel.setVisibility(View.GONE);
                mediciones = new ArrayList<>(lista);
                pintarPuntos();
                actualizarZona();
                temporizador.postDelayed(recargar, CADA_5_MINUTOS_MS);
            }

            @Override
            public void error(String mensaje) {
                if (isFinishing() || pedida != escala || periodoPedido != periodo) {
                    return;
                }
                progreso.setVisibility(View.GONE);
                error.setText(mensaje);
                errorPanel.setVisibility(View.VISIBLE);
                temporizador.postDelayed(recargar, CADA_5_MINUTOS_MS);
            }
        });
    }

    // -----------------------------------------------------------------------
    // cargarInterpolado() -->
    // What it does: GET /mapa/interpolado of the visible zone. With the layer
    //               hidden it does nothing; with the map too far away (zoom
    //               under 13 or a side over 0,5°) it clears the layer. Without
    //               connection it keeps the cells it had (the points already
    //               show the message).
    // -----------------------------------------------------------------------
    private void cargarInterpolado() {
        if (capa == null || !capaVisible || isFinishing()) {
            return;
        }
        final int peticion = ++peticionCapa;
        BoundingBox caja = mapa.getBoundingBox();
        MapaInterpolado.Zona zona = mapa.getZoomLevelDouble() < ZOOM_MINIMO_CAPA ? null
                : MapaInterpolado.zonaParaPedir(caja.getLatSouth(), caja.getLatNorth(), caja.getLonWest(), caja.getLonEast());
        if (zona == null) {
            capa.cambiar(MapaInterpolado.vacio());
            mapa.invalidate();
            return;
        }
        final EscalaMapa pedida = escala;
        logica.obtenerInterpolado(pedida, zona, periodo, new LogicaFakeMapa.RespuestaInterpolado() {
            @Override
            public void interpoladoObtenido(EscalaMapa escalaRespuesta, MapaInterpolado nuevo) {
                if (isFinishing() || peticion != peticionCapa || escalaRespuesta != escala) {
                    return;                             // ya se ha pedido otra zona u otra escala
                }
                capa.cambiar(nuevo);
                mapa.invalidate();
            }

            @Override
            public void error(String mensaje) {
                // se queda con las celdas que tenía; el error ya lo enseñan los puntos
            }
        });
    }

    // -----------------------------------------------------------------------
    // cambiarCapa() -->
    // What it does: the button on the map shows or hides the interpolated
    //               layer. Hidden, the map only has the points.
    // -----------------------------------------------------------------------
    private void cambiarCapa() {
        capaVisible = !capaVisible;
        capa.setEnabled(capas.interpoladaSeVe(capaVisible));
        pintarBotonCapa();
        fichaMapa.setVisibility(View.GONE);
        if (capaVisible) {
            cargarInterpolado();
        } else {
            peticionCapa++;                             // descarta la respuesta que esté en camino
        }
        mapa.invalidate();
    }

    // -----------------------------------------------------------------------
    // pintarBotonCapa() -->
    // What it does: violet with a white icon when the layer is seen; white
    //               with a violet icon when it is hidden. The note under the
    //               legend only while it is seen.
    // -----------------------------------------------------------------------
    private void pintarBotonCapa() {
        int blanco = ContextCompat.getColor(this, R.color.blanco);
        int violeta = ContextCompat.getColor(this, R.color.violeta);
        botonCapa.setBackgroundResource(capaVisible ? R.drawable.fondo_boton_capa_activo : R.drawable.fondo_boton_mi_ubicacion);
        ImageViewCompat.setImageTintList(botonCapa, ColorStateList.valueOf(capaVisible ? blanco : violeta));
        botonCapa.setContentDescription(getString(capaVisible ? R.string.mapa_ocultar_capa : R.string.mapa_mostrar_capa));
        notaCapa.setVisibility(capas.interpoladaSeVe(capaVisible) ? View.VISIBLE : View.GONE);
    }

    // -----------------------------------------------------------------------
    // --> hayCeldasVisibles() --> B
    // What it does: whether the interpolated cells are on the map right now
    //               (then the citizen sensors do not get a blob).
    // -----------------------------------------------------------------------
    private boolean hayCeldasVisibles() {
        return capa != null && capas.interpoladaSeVe(capaVisible) && !capa.mapa().celdas.isEmpty();
    }

    // -----------------------------------------------------------------------
    // celda: MapaInterpolado.Celda --> mostrarFichaEstimada() -->
    // What it does: the card of the coloured zone: «≈ 95 µg/m³ · Bueno», that
    //               it is an estimate and from how far the measurements are.
    // -----------------------------------------------------------------------
    private void mostrarFichaEstimada(MapaInterpolado.Celda celda) {
        valorFicha.setText(getString(R.string.mapa_ficha_valor_estimado, escala.enTexto(celda.valor),
                getString(nombreNivel(escala.nivel(celda.valor)))));
        valorFicha.setTextColor(ContextCompat.getColor(this, R.color.texto_principal));
        fechaFicha.setText(R.string.mapa_ficha_estimado);
        origenFicha.setText(getString(R.string.mapa_ficha_estimado_origen, Math.round(capa.mapa().radioM)));
        fichaMapa.setVisibility(View.VISIBLE);
    }

    // -----------------------------------------------------------------------
    // pintarPuntos() -->
    // What it does: like the web, one small dark point per measurement of
    //               the layers that are shown (round for a citizen sensor, a
    //               square for an official station, T033) over a soft blob of
    //               the colour of its level (CapaManchas). Touching the point
    //               opens its card.
    //               Without measurements, or with both layers hidden, it says
    //               so on top of the map.
    // -----------------------------------------------------------------------
    private void pintarPuntos() {
        mapa.getOverlays().removeAll(puntos);
        puntos.clear();
        fichaMapa.setVisibility(View.GONE);
        float densidad = getResources().getDisplayMetrics().density;
        int tamano = Math.round(TAMANO_PUNTO_DP * densidad);
        int tamanoEstacion = Math.round(TAMANO_ESTACION_DP * densidad);
        List<MedicionMapa> visibles = capas.filtrar(mediciones);
        List<CapaManchas.Mancha> nuevasManchas = new ArrayList<>();
        for (MedicionMapa m : visibles) {
            Marker punto = new Marker(mapa);
            punto.setPosition(new GeoPoint(m.latitud, m.longitud));
            punto.setAnchor(Marker.ANCHOR_CENTER, Marker.ANCHOR_CENTER);
            nuevasManchas.add(new CapaManchas.Mancha(m.latitud, m.longitud, colorNivel(escala.nivel(m.valor)), m.esOficial()));
            punto.setIcon(m.esOficial() ? cuadrado(COLOR_PUNTO, Color.WHITE, tamanoEstacion) : circulo(COLOR_PUNTO, tamano));
            punto.setOnMarkerClickListener((marcador, vistaMapa) -> {
                mostrarFicha(m);                        // la ficha es nuestra, no la burbuja de osmdroid
                return true;
            });
            puntos.add(punto);
        }
        mapa.getOverlays().addAll(puntos);
        manchas.cambiar(nuevasManchas);
        mapa.invalidate();

        if (mediciones.isEmpty()) {
            avisoMapa.setText(escala.esContaminante()
                    ? getString(R.string.mapa_sin_datos, escala == EscalaMapa.OZONO ? "ozono" : escala.nombre, periodo.enFrase)
                    : getString(R.string.mapa_sin_temperatura));
            avisoMapa.setVisibility(View.VISIBLE);
        } else if (visibles.isEmpty()) {
            String que = escala.esContaminante()
                    ? (escala == EscalaMapa.OZONO ? "ozono" : escala.nombre) : "temperatura";
            switch (capas.hueco(mediciones)) {
                case SIN_OFICIALES:
                    avisoMapa.setText(getString(R.string.mapa_sin_oficiales, que, periodo.enFrase));
                    break;
                case SIN_CIUDADANOS:
                    avisoMapa.setText(getString(R.string.mapa_sin_ciudadanos, que, periodo.enFrase));
                    break;
                default:
                    avisoMapa.setText(R.string.mapa_capas_ocultas);
            }
            avisoMapa.setVisibility(View.VISIBLE);
        } else {
            avisoMapa.setVisibility(View.GONE);
        }
    }

    // -----------------------------------------------------------------------
    // alCambiarCapasDePuntos() / pintarChipsCapas() -->
    // What it does: the two rows at the top right of the map show or
    //               hide the citizen sensors and the official stations. A
    //               filled dot (or square) means shown; an empty one, hidden.
    // -----------------------------------------------------------------------
    private void alCambiarCapasDePuntos() {
        pintarChipsCapas();
        capa.setEnabled(capas.interpoladaSeVe(capaVisible));    // sin ciudadanos no hay capa interpolada
        pintarBotonCapa();
        pintarPuntos();
        actualizarZona();
    }

    private void pintarChipsCapas() {
        pintarChip(chipCiudadanos, capas.ciudadanos(),
                capas.ciudadanos() ? R.drawable.capa_punto_lleno : R.drawable.capa_punto_vacio);
        pintarChip(chipOficiales, capas.oficiales(),
                capas.oficiales() ? R.drawable.capa_cuadrado_lleno : R.drawable.capa_cuadrado_vacio);
    }

    private void pintarChip(TextView chip, boolean activo, int marca) {
        chip.setCompoundDrawablesRelativeWithIntrinsicBounds(marca, 0, 0, 0);
        chip.setSelected(activo);
    }

    // -----------------------------------------------------------------------
    // m: MedicionMapa --> mostrarFicha() -->
    // What it does: «122 µg/m³ · Moderado», the date and time, and whether it
    //               comes from a citizen sensor or an official station, with
    //               the town. Nothing about the person who carries it.
    // -----------------------------------------------------------------------
    private void mostrarFicha(MedicionMapa m) {
        int nivel = escala.nivel(m.valor);
        valorFicha.setText(getString(R.string.mapa_ficha_valor, escala.enTexto(m.valor), getString(nombreNivel(nivel))));
        valorFicha.setTextColor(ContextCompat.getColor(this, R.color.texto_principal));
        fechaFicha.setText(periodo.media && m.mediciones > 0
                ? getResources().getQuantityString(R.plurals.mapa_ficha_media, m.mediciones,
                        periodo.enFicha, m.mediciones, m.fechaEnTexto(ZoneId.systemDefault()))
                : m.fechaEnTexto(ZoneId.systemDefault()));
        String origen = getString(m.esOficial() ? R.string.mapa_ficha_oficial : R.string.mapa_ficha_ciudadano);
        origenFicha.setText(m.municipio.isEmpty() ? origen : getString(R.string.mapa_ficha_origen, origen, m.municipio));
        fichaMapa.setVisibility(View.VISIBLE);
    }

    // -----------------------------------------------------------------------
    // vista: View --> elegirContaminante() -->
    // What it does: the list of the six pollutants; choosing one shows only
    //               that one and changes the legend.
    // -----------------------------------------------------------------------
    private void elegirContaminante(View vista) {
        PopupMenu menu = new PopupMenu(this, vista);
        for (int i = 0; i < CONTAMINANTES.length; i++) {
            menu.getMenu().add(0, i, i, CONTAMINANTES[i].nombre);
        }
        menu.setOnMenuItemClickListener(opcion -> {
            cambiarEscala(CONTAMINANTES[opcion.getItemId()]);
            return true;
        });
        menu.show();
    }

    // -----------------------------------------------------------------------
    // vista: View --> elegirPeriodo() -->
    // What it does: Ahora, 24 h, 3 días, 7 días or 1 mes. The points and the
    //               coloured zone are asked again: the newest measurement
    //               (Ahora) or the mean of each sensor in the period.
    // -----------------------------------------------------------------------
    private void elegirPeriodo(View vista) {
        PopupMenu menu = new PopupMenu(this, vista);
        PeriodoMapa[] periodos = PeriodoMapa.values();
        for (int i = 0; i < periodos.length; i++) {
            menu.getMenu().add(0, i, i, periodos[i].nombre);
        }
        menu.setOnMenuItemClickListener(opcion -> {
            PeriodoMapa nuevo = periodos[opcion.getItemId()];
            if (nuevo != periodo) {
                periodo = nuevo;
                pintarSelector();
                capa.cambiar(MapaInterpolado.vacio());
                avisoMapa.setVisibility(View.GONE);
                actualizarZona();
                cargarMediciones();
            }
            return true;
        });
        menu.show();
    }

    // -----------------------------------------------------------------------
    // nueva: EscalaMapa --> cambiarEscala() -->
    // -----------------------------------------------------------------------
    private void cambiarEscala(EscalaMapa nueva) {
        if (nueva == escala) {
            return;
        }
        escala = nueva;
        if (nueva.esContaminante()) {
            ultimoContaminante = nueva;
        }
        mediciones = new ArrayList<>();
        capa.cambiar(MapaInterpolado.vacio());          // los colores de la otra escala no sirven
        pintarSelector();
        pintarLeyenda();
        pintarPuntos();
        avisoMapa.setVisibility(View.GONE);
        actualizarZona();
        cargarMediciones();
    }

    // -----------------------------------------------------------------------
    // pintarSelector() -->
    // What it does: the chosen chip in violet and the other one white with a
    //               violet border (Figma). The pollutant chip says which one.
    // -----------------------------------------------------------------------
    private void pintarSelector() {
        boolean contaminante = escala.esContaminante();
        int blanco = ContextCompat.getColor(this, R.color.blanco);
        int violeta = ContextCompat.getColor(this, R.color.violeta);
        textoChipContaminante.setText(ultimoContaminante.nombre);
        chipContaminante.setBackgroundResource(contaminante ? R.drawable.fondo_chip_mapa_activo : R.drawable.fondo_chip_mapa);
        textoChipContaminante.setTextColor(contaminante ? blanco : violeta);
        ImageViewCompat.setImageTintList(flechaChip, ColorStateList.valueOf(contaminante ? blanco : violeta));
        chipTemperatura.setBackgroundResource(contaminante ? R.drawable.fondo_chip_mapa : R.drawable.fondo_chip_mapa_activo);
        chipTemperatura.setTextColor(contaminante ? violeta : blanco);
        chipPeriodo.setText(getString(R.string.mapa_periodo_chip, periodo.nombre));
    }

    // -----------------------------------------------------------------------
    // pintarLeyenda() -->
    // What it does: the four levels of the chosen scale: Bueno … Muy malo, or
    //               Frío … Mucho calor for the temperature.
    // -----------------------------------------------------------------------
    private void pintarLeyenda() {
        int[] puntosLeyenda = { R.id.leyendaPunto0, R.id.leyendaPunto1, R.id.leyendaPunto2, R.id.leyendaPunto3 };
        int[] textosLeyenda = { R.id.leyendaTexto0, R.id.leyendaTexto1, R.id.leyendaTexto2, R.id.leyendaTexto3 };
        for (int nivel = 0; nivel < 4; nivel++) {
            findViewById(puntosLeyenda[nivel]).setBackgroundTintList(ColorStateList.valueOf(colorNivel(nivel)));
            ((TextView) findViewById(textosLeyenda[nivel])).setText(nombreNivel(nivel));
        }
    }

    // -----------------------------------------------------------------------
    // prepararBuscador() -->
    // What it does: the search field over the map. It suggests the towns
    //               that have measurements; choosing one (or pressing search
    //               on the keyboard) looks for it. Emptying it goes back to
    //               the user's location.
    // -----------------------------------------------------------------------
    private void prepararBuscador() {
        campoBuscar = findViewById(R.id.campoBuscarMapa);
        avisoBuscar = findViewById(R.id.avisoBuscarMapa);
        sugerencias = new ArrayAdapter<>(this, android.R.layout.simple_dropdown_item_1line, new ArrayList<>());
        campoBuscar.setAdapter(sugerencias);
        campoBuscar.setOnItemClickListener((lista, vista, posicion, id) -> buscar(campoBuscar.getText().toString()));
        campoBuscar.setOnEditorActionListener((vista, accion, tecla) -> {
            boolean enter = tecla != null && tecla.getKeyCode() == KeyEvent.KEYCODE_ENTER
                    && tecla.getAction() == KeyEvent.ACTION_DOWN;
            if (accion == EditorInfo.IME_ACTION_SEARCH || enter) {
                buscar(campoBuscar.getText().toString());
                return true;
            }
            return false;
        });
        campoBuscar.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) { }
            @Override public void afterTextChanged(Editable texto) {
                avisoBuscar.setVisibility(View.GONE);
                if (texto.toString().trim().isEmpty() && zonaBuscada != null) {
                    zonaBuscada = null;                 // vuelve a «Tu zona» de la ubicación
                    actualizarZona();
                }
            }
        });
    }

    // -----------------------------------------------------------------------
    // actualizarSugerencias() -->
    // What it does: the towns of the measurements of the shown layers.
    // -----------------------------------------------------------------------
    private void actualizarSugerencias() {
        if (sugerencias == null) return;
        sugerencias.clear();
        sugerencias.addAll(BuscadorMunicipio.municipios(capas.filtrar(mediciones)));
        sugerencias.notifyDataSetChanged();
    }

    // -----------------------------------------------------------------------
    // texto: Texto --> buscar() -->
    // What it does: like the web: if a measurement of that town is found,
    //               the map goes there and «Tu zona» shows it; if not, it
    //               says «No hay mediciones en …» under the field.
    // -----------------------------------------------------------------------
    private void buscar(String texto) {
        MedicionMapa encontrada = BuscadorMunicipio.buscar(texto, capas.filtrar(mediciones));
        if (encontrada == null) {
            if (!texto.trim().isEmpty()) {
                avisoBuscar.setText(getString(R.string.mapa_buscar_sin_resultado, texto.trim()));
                avisoBuscar.setVisibility(View.VISIBLE);
            }
            return;
        }
        avisoBuscar.setVisibility(View.GONE);
        campoBuscar.dismissDropDown();
        InputMethodManager teclado = (InputMethodManager) getSystemService(Context.INPUT_METHOD_SERVICE);
        if (teclado != null) teclado.hideSoftInputFromWindow(campoBuscar.getWindowToken(), 0);
        campoBuscar.clearFocus();
        zonaBuscada = encontrada;
        centradaEnElUsuario = true;                     // que la ubicación no vuelva a mover el mapa
        mapa.getController().animateTo(new GeoPoint(encontrada.latitud, encontrada.longitud), ZOOM_UBICACION, 600L);
        actualizarZona();
    }

    // -----------------------------------------------------------------------
    // actualizarZona() -->
    // What it does: «Tu zona ahora»: the measurement closest to the user (at
    //               most 2 km), its value and level and when it was taken.
    // -----------------------------------------------------------------------
    private void actualizarZona() {
        actualizarSugerencias();
        actualizadoZona.setVisibility(View.GONE);
        tituloZona.setText(periodo.media ? getString(R.string.mapa_zona_titulo_media, periodo.enFicha)
                : getString(R.string.mapa_zona_titulo_sin_nombre));
        if (zonaBuscada != null) {
            // El municipio buscado, con los datos de ahora (escala, periodo y capas actuales)
            MedicionMapa ahora = MedicionMapa.masCercana(capas.filtrar(mediciones),
                    zonaBuscada.latitud, zonaBuscada.longitud, RADIO_ZONA_M);
            if (ahora != null) {
                pintarZona(ahora);
                return;
            }
        }
        if (!tieneUbicacion()) {
            valorZona.setText(R.string.mapa_zona_sin_ubicacion);
            return;
        }
        GeoPoint yo = miUbicacion == null ? null : miUbicacion.getMyLocation();
        if (yo == null) {
            valorZona.setText(R.string.mapa_zona_cargando);
            return;
        }
        MedicionMapa cercana = MedicionMapa.masCercana(capas.filtrar(mediciones), yo.getLatitude(), yo.getLongitude(), RADIO_ZONA_M);
        if (cercana == null) {
            valorZona.setText(escala.esContaminante() || !mediciones.isEmpty()
                    ? getString(R.string.mapa_zona_lejos) : getString(R.string.mapa_sin_temperatura));
            return;
        }
        pintarZona(cercana);
    }

    // -----------------------------------------------------------------------
    // cercana: MedicionMapa --> pintarZona() -->
    // What it does: the title, value, level and time of «Tu zona».
    // -----------------------------------------------------------------------
    private void pintarZona(MedicionMapa cercana) {
        if (!cercana.municipio.isEmpty()) {
            tituloZona.setText(periodo.media
                    ? getString(R.string.mapa_zona_titulo_media_lugar, periodo.enFicha, cercana.municipio)
                    : getString(R.string.mapa_zona_titulo, cercana.municipio));
        }
        valorZona.setText(getString(R.string.mapa_zona_valor, escala.nombre, escala.enTexto(cercana.valor),
                getString(nombreNivel(escala.nivel(cercana.valor)))));
        actualizadoZona.setText(getString(R.string.mapa_zona_actualizado,
                cercana.actualizadaEnTexto(System.currentTimeMillis(), ZoneId.systemDefault())));
        actualizadoZona.setVisibility(View.VISIBLE);
    }

    // -----------------------------------------------------------------------
    // Ubicación del usuario
    // -----------------------------------------------------------------------
    private boolean tieneUbicacion() {
        return ContextCompat.checkSelfPermission(this, PermisosMedicion.UBICACION_PRECISA) == PackageManager.PERMISSION_GRANTED
                || ContextCompat.checkSelfPermission(this, PermisosMedicion.UBICACION_APROXIMADA) == PackageManager.PERMISSION_GRANTED;
    }

    private void alResponderUbicacion(Map<String, Boolean> respuesta) {
        if (tieneUbicacion()) {
            activarMiUbicacion();
        }
        actualizarZona();
    }

    // -----------------------------------------------------------------------
    // activarMiUbicacion() -->
    // What it does: the blue point of the user's position; the first time it
    //               is known, the map is centred there.
    // -----------------------------------------------------------------------
    private void activarMiUbicacion() {
        if (miUbicacion != null) {
            return;
        }
        miUbicacion = new MyLocationNewOverlay(new GpsMyLocationProvider(this), mapa);
        miUbicacion.enableMyLocation();
        miUbicacion.runOnFirstFix(() -> runOnUiThread(() -> {
            if (!centradaEnElUsuario && miUbicacion.getMyLocation() != null) {
                centradaEnElUsuario = true;
                mapa.getController().animateTo(miUbicacion.getMyLocation(), ZOOM_UBICACION, 800L);
            }
            actualizarZona();
        }));
        mapa.getOverlays().add(miUbicacion);
        actualizarZona();
    }

    // -----------------------------------------------------------------------
    // irAMiUbicacion() -->
    // What it does: «Mi ubicación» button: centres the map on the user, or
    //               asks for the permission if it was not given.
    // -----------------------------------------------------------------------
    private void irAMiUbicacion() {
        if (zonaBuscada != null) {
            zonaBuscada = null;                         // deja el municipio buscado
            campoBuscar.setText("");
            actualizarZona();
        }
        if (!tieneUbicacion()) {
            pedirUbicacion.launch(new String[] {
                    PermisosMedicion.UBICACION_PRECISA, PermisosMedicion.UBICACION_APROXIMADA });
            return;
        }
        activarMiUbicacion();
        GeoPoint yo = miUbicacion.getMyLocation();
        if (yo == null) {
            avisoMapa.setText(R.string.mapa_sin_ubicacion_mapa);
            avisoMapa.setVisibility(View.VISIBLE);
            return;
        }
        mapa.getController().animateTo(yo, ZOOM_UBICACION, 600L);
    }

    // -----------------------------------------------------------------------
    // Colores y nombres de los niveles de la escala elegida
    // -----------------------------------------------------------------------
    private int colorNivel(int nivel) {
        int[] contaminante = { R.color.nivel_bueno, R.color.nivel_moderado, R.color.nivel_malo, R.color.nivel_muy_malo };
        int[] temperatura = { R.color.temperatura_frio, R.color.temperatura_templada,
                R.color.temperatura_calor, R.color.temperatura_mucho_calor };
        int i = Math.max(0, Math.min(3, nivel));
        return ContextCompat.getColor(this, escala.esContaminante() ? contaminante[i] : temperatura[i]);
    }

    private int nombreNivel(int nivel) {
        int[] contaminante = { R.string.info_nivel_bueno, R.string.info_nivel_moderado,
                R.string.info_nivel_malo, R.string.info_nivel_muy_malo };
        int[] temperatura = { R.string.mapa_temperatura_fria, R.string.mapa_temperatura_templada,
                R.string.mapa_temperatura_calor, R.string.mapa_temperatura_mucho_calor };
        int i = Math.max(0, Math.min(3, nivel));
        return escala.esContaminante() ? contaminante[i] : temperatura[i];
    }

    // -----------------------------------------------------------------------
    // color: Z, tamano: Z --> circulo() --x
    // GradientDrawable <--
    // What it does: the round point of a measurement, with a white border.
    // -----------------------------------------------------------------------
    private static GradientDrawable circulo(int color, int tamano) {
        GradientDrawable punto = new GradientDrawable();
        punto.setShape(GradientDrawable.OVAL);
        punto.setColor(color);
        punto.setStroke(Math.max(2, tamano / 7), Color.WHITE);
        punto.setSize(tamano, tamano);
        punto.setBounds(0, 0, tamano, tamano);
        return punto;
    }

    // -----------------------------------------------------------------------
    // color: Z, borde: Z, tamano: Z --> cuadrado() --x
    // GradientDrawable <--
    // What it does: the point of an official station: a square with rounded
    //               corners and a white border, so it is not confused with a
    //               citizen sensor (T033).
    // -----------------------------------------------------------------------
    private static GradientDrawable cuadrado(int color, int borde, int tamano) {
        GradientDrawable punto = new GradientDrawable();
        punto.setShape(GradientDrawable.RECTANGLE);
        punto.setCornerRadius(tamano / 5f);
        punto.setColor(color);
        punto.setStroke(Math.max(2, tamano / 8), borde);
        punto.setSize(tamano, tamano);
        punto.setBounds(0, 0, tamano, tamano);
        return punto;
    }
}
