// Con `frameloop="demand"` cada animación pide un fotograma cuando se mueve, y en una pantalla
// de 120-165 Hz eso significa renderizar muchísimo más de lo necesario. Este limitador agrupa
// las peticiones y renderiza como mucho `fps` veces por segundo. Se apoya en
// requestAnimationFrame (no en setTimeout) para que el ritmo de fotogramas sea regular.
export function createFrameLimiter(invalidate, fps = 30) {
  // Margen de 2 ms: en una pantalla de 60 Hz los fotogramas llegan cada ~16,6 ms.
  const interval = 1000 / fps - 2;
  let last = 0;
  let frame = null;

  const tick = (now) => {
    if (now - last >= interval) {
      frame = null;
      last = now;
      invalidate();
    } else {
      frame = requestAnimationFrame(tick);
    }
  };

  const request = () => {
    if (frame === null) frame = requestAnimationFrame(tick);
  };
  request.cancel = () => {
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
  };
  return request;
}
