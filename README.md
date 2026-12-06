# Proyecto web 3D

Base limpia para desarrollar una experiencia con recorrido y animaciones.

## Stack

- React 19 y Vite 6, con JavaScript y CSS.
- Three.js, React Three Fiber y Drei para las escenas 3D.
- React Three Postprocessing para efectos visuales.
- GSAP para animaciones y transiciones.

Se conservan las dependencias y el archivo de bloqueo originales.

## Desarrollo

```sh
npm install
npm run dev
```

`npm run build` genera la versión de producción en `dist/`.
`npm run preview` permite revisar esa compilación.

## Estructura

- `src/main.jsx`: entrada de React.
- `src/App.jsx`: entrada animada y vista final del interior con luz cálida, acentos LED cian, sombras y resplandor. La cámara se ajusta al formato de pantalla.
- `src/assembly.js`: intro estilo blockbuster de ~13 s (~16 s con la cámara lenta). Acto I: las piezas vuelan desde todas direcciones, giran y encajan con golpes de cámara mientras la cámara orbita desde las alturas. Acto II: el neón parpadea, el foco principal se enciende de golpe en cámara lenta (temblor, destello, aberración cromática) y la cámara rasa el gimnasio. Acto III: travelling junto al personaje y retirada al plano final. Los planos de cámara están en `shots` (posición, objetivo, lente y alabeo), los tiempos en `introTiming` y la cámara lenta en `SLOW_MOTION`. Respeta la preferencia de reducir movimiento (salta al plano final) y se puede saltar con «Saltar intro».
- `src/sound.js`: banda sonora sintetizada con Web Audio (sin archivos de audio): drone grave, golpes metálicos y chasquidos al encajar las piezas, pasadas de cámara, subida de tensión, neón, arranque de monitores, el golpe grave del encendido principal y tecleo del personaje. La pantalla de entrada («Entrar con sonido» / «Entrar sin sonido») da el gesto de usuario que exigen los navegadores. El botón «Sonido» silencia o reactiva. Cada sonido se dispara desde `playIntro` con `cue(tiempo, nombre)`.
- `src/look.js`: estado de luces y posproceso (`darkLook` → `finalLook`) que anima la intro y leen las luces, los LEDs, las pantallas, el bloom y la viñeta en cada fotograma.
- `src/optimize.js`: al terminar la intro fusiona las ~800 mallas estáticas por material (de ~710 a ~130 llamadas de dibujo por fotograma) y limita las sombras a los objetos de tamaño apreciable. `src/frameLimiter.js` limita los fotogramas (60 fps en la intro, 30 fps en las animaciones continuas) con requestAnimationFrame, útil en pantallas de 120-165 Hz. La resolución de render llega hasta ~4 megapíxeles (nunca por debajo de la nativa) con SMAA y filtrado anisótropo en las texturas; si el equipo no sostiene ~22 fps baja hacia la nativa. El contexto WebGL pide la GPU dedicada (`powerPreference`).
- `src/grounding.js`: apoya sobre la alfombra y la goma los objetos que el modelo dejó hundidos.
- `src/animatedScreens.js`: editor de código animado en las pantallas.
- `src/plantMotion.js`: brisa suave en el follaje después del ensamblaje. `plantMotionSettings` permite ajustar amplitud, velocidad y frecuencia; respeta la preferencia de reducir movimiento.
- El personaje anterior está desactivado: las raíces `Personaje_Rig` del escenario se ocultan y `Personaje_Typing.glb` no se carga. Los modelos originales se conservan para poder sustituirlos sin reexportar el laboratorio.
- `src/TypingCharacter.jsx`: personaje de Agor_2012 con animación de nueve segundos. `characterSettings` permite ajustar posición, orientación y escala; los muebles del modelo se ocultan.
- `src/handIK.js`: IK de dos huesos que apoya las muñecas en el borde del teclado del escritorio (codos doblados hacia abajo) y conserva el tecleo de la animación, que se hizo para un portátil.
- `src/chairMotion.js`: sincroniza la silla del laboratorio con el desplazamiento de la silla original de la animación, conservando las ruedas en el suelo.

## Créditos

Personaje: [Low poly man working at a table with a laptop](https://sketchfab.com/3d-models/low-poly-man-working-at-a-table-with-a-laptop-be6b2404359c474fb0ed148e1882516e), de **Agor_2012 (@Agor_)**, bajo licencia **Creative Commons Attribution (CC BY)**, según la página original. Adaptaciones: muebles y accesorios ocultos, ajustes de escala y colocación, y reproducción de la animación en bucle con la silla del laboratorio sincronizada. Detalles adicionales en `public/ATTRIBUTION.md`.
- `public/models/MiZona_estudio.glb`: escenario de Blender con texturas integradas.
- `src/styles.css`: estilos básicos.
- `vite.config.js`: configuración de Vite y ruta de GitHub Pages existente.

El contenido anterior se respalda en `D:\Experimento-respaldo-20261018-192940`.
El historial Git y la configuración de despliegue se conservan.

Al cargar se reproduce la intro cinematográfica. Al terminar aparece el botón «Repetir intro». La configuración de la cámara final está en `cameraSettings`, en `src/App.jsx`.
