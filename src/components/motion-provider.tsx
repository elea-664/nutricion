"use client";

import { MotionConfig } from "framer-motion";
import type { ReactNode } from "react";

// Respeta "reducir movimiento" del sistema en todas las animaciones de
// framer-motion: con la preferencia activa se quitan los desplazamientos
// (transform) y solo quedan los fundidos de opacidad. Las animaciones
// atadas al scroll (useScroll/useTransform) no pasan por aquí; esas
// revisan useReducedMotion() en su propio componente.
export function MotionProvider({ children }: { children: ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
