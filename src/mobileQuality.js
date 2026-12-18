export const mobileQuality = [
  { dpr: 0.8, reflection: 256 },
  { dpr: 1.05, reflection: 384 },
  { dpr: 1.5, reflection: 512 },
];

export function initialMobileQuality({ hardwareConcurrency, deviceMemory }) {
  if (hardwareConcurrency <= 2 || deviceMemory <= 2) return 0;
  if (hardwareConcurrency <= 4 || deviceMemory <= 4) return 1;
  return 2;
}

// Las ventanas comparan la cadencia del renderizador, no la frecuencia de la pantalla.
// El recorrido está limitado a 30 fps y tiene por tanto umbrales propios.
export function createMobileQualityMonitor(initialTier) {
  let tier = initialTier;
  let phase;
  let last = null;
  let samples = [];
  let duration = 0;
  let slow = 0;
  let fast = 0;
  let cooldownUntil = 0;

  function reset() {
    last = null;
    samples = [];
    duration = slow = fast = 0;
  }

  return {
    reset,
    sample(now, nextPhase) {
      if (nextPhase !== phase) {
        reset();
        phase = nextPhase;
      }
      const interval = last === null ? 0 : now - last;
      last = now;
      if (!interval) return;
      if (interval < 0 || (phase !== "playing" && interval > 220)) {
        // En render bajo demanda, un hueco sin actividad no mide carga de GPU.
        reset();
        last = now;
        return;
      }
      samples.push(interval);
      duration += interval;
      if (duration < 950 || samples.length < 5) return;
      samples.sort((a, b) => a - b);
      const p75 = samples[Math.ceil(samples.length * 0.75) - 1];
      samples = [];
      duration = 0;
      if (now < cooldownUntil) return;

      const intro = phase === "playing";
      slow = p75 > (intro ? 42 : 57) ? slow + 1 : 0;
      fast = p75 < (intro ? 24 : 40) ? fast + 1 : 0;
      const next = slow >= 2 && tier > 0 ? tier - 1
        : fast >= 5 && tier < mobileQuality.length - 1 ? tier + 1 : tier;
      if (next === tier) return;
      cooldownUntil = now + (next < tier ? 1100 : 2400);
      slow = fast = 0;
      tier = next;
      return tier;
    },
  };
}
