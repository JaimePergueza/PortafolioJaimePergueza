// Estado "mutable" de la iluminación y el posproceso. La intro lo anima con GSAP y los
// componentes de la escena lo leen en cada fotograma, sin pasar por React.

export const finalLook = {
  ambient: 1, // luz hemisférica y luz de la ventana
  key: 1, // foco principal cálido con sombras
  cyan: 1, // LEDs y luces cian
  warm: 1, // LEDs y luces cálidas
  screens: 1, // pantallas de los monitores
  exposure: 1,
  bloom: 0.3,
  vignette: 0.5,
  chroma: 0, // aberración cromática de la lente (solo durante el golpe de la intro)
};

export const darkLook = {
  ambient: 2.4,
  key: 0,
  cyan: 0,
  warm: 0,
  screens: 0,
  exposure: 0.9,
  bloom: 0.3,
  vignette: 0.95,
  chroma: 0.0012,
};

export function createLook() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  return { ...(reduced ? finalLook : darkLook) };
}
