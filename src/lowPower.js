// Teléfonos y tabletas: se dibuja con menos detalle para que la intro no se trabe.
export const lowPower = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
