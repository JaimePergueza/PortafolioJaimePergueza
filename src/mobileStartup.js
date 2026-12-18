// Carga cada tarea no crítica en un turno distinto. Los hitos visibles pueden
// consumirla antes si la intro se salta o el navegador no concede tiempo libre.
export function createStartupQueue(jobs) {
  let pending = null;
  const queue = [...jobs];
  const hasIdle = typeof window.requestIdleCallback === "function";

  function schedule() {
    if (pending !== null || !queue.length) return;
    pending = hasIdle
      ? window.requestIdleCallback(run)
      : window.requestAnimationFrame(() => run());
  }

  function run(deadline) {
    pending = null;
    if (!deadline || deadline.timeRemaining() >= 4) queue.shift()?.();
    schedule();
  }

  return {
    schedule,
    dispose() {
      if (pending !== null) {
        if (hasIdle) window.cancelIdleCallback(pending);
        else window.cancelAnimationFrame(pending);
        pending = null;
      }
      queue.length = 0;
    },
  };
}
