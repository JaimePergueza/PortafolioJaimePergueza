import { useEffect, useRef } from "react";

// Lluvia de código sobre el espejo (estilo "hacker"). Ocupa el rectángulo proyectado del espejo.
const GLYPHS = "01010110ABCDEFXYZ0123456789{}[]<>/\=+*;:#$%&|!?_~^";
const COLOR_HEAD = "#d8fffb";
const COLOR_BODY = "#58e6e3";

export default function MatrixRain() {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const size = 16;
    let cols = 0;
    let drops = [];
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      w = Math.max(1, Math.round(rect.width));
      h = Math.max(1, Math.round(rect.height));
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cols = Math.max(1, Math.floor(w / size));
      drops = Array.from({ length: cols }, () => ({ y: Math.random() * (h / size), speed: 0.5 + Math.random() * 0.9 }));
      ctx.clearRect(0, 0, w, h);
    };

    const step = (now) => {
      raf = requestAnimationFrame(step);
      if (document.hidden || now - last < 45) return;
      last = now;
      if (canvas.clientWidth !== w || canvas.clientHeight !== h) resize();
      // desvanece lo dibujado antes para dejar la estela, sin tapar el espejo
      ctx.globalCompositeOperation = "destination-out";
      ctx.fillStyle = "rgba(0,0,0,0.07)";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
      ctx.font = `${size}px ui-monospace, "Cascadia Mono", Consolas, monospace`;
      ctx.textAlign = "center";
      for (let i = 0; i < cols; i += 1) {
        const d = drops[i];
        const x = i * size + size / 2;
        const y = d.y * size;
        const glyph = GLYPHS[(Math.random() * GLYPHS.length) | 0];
        ctx.fillStyle = COLOR_BODY;
        ctx.globalAlpha = 0.85;
        ctx.fillText(glyph, x, y - size);
        ctx.fillStyle = COLOR_HEAD;
        ctx.globalAlpha = 1;
        ctx.fillText(GLYPHS[(Math.random() * GLYPHS.length) | 0], x, y);
        ctx.globalAlpha = 1;
        d.y += d.speed;
        if (y > h + size && Math.random() > 0.9) d.y = -Math.random() * 6;
      }
    };

    resize();
    if (reduce) {
      for (let n = 0; n < 40; n += 1) step(n * 100);
      cancelAnimationFrame(raf);
    } else {
      raf = requestAnimationFrame(step);
    }
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="matrix-rain" aria-hidden="true" />;
}
