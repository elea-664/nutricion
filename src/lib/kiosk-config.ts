// Ajustes del kiosco de autocobro (tablet de 10.9" en la tienda).

/**
 * Tasa de impuesto sobre la venta. 0 = no se muestra la línea "Tax".
 * PENDIENTE: confirmar con ATHL8 la tasa que aplica en Mesa, AZ (o si el
 * procesador de pagos la calcula) antes de usar el kiosco en la tienda.
 */
export const TAX_RATE = 0;

/** Sin tocar la pantalla con productos en el carrito → "Still there?". */
export const IDLE_WARNING_MS = 90_000;
/** Segundos que dura el aviso "Still there?" antes de vaciar el carrito. */
export const IDLE_COUNTDOWN_S = 20;
/** Carrito vacío sin actividad → vuelve a la pantalla de bienvenida. */
export const IDLE_EMPTY_CART_MS = 30_000;
/** Segundos en la pantalla de "Thank you" antes de reiniciar. */
export const THANK_YOU_S = 8;

/** Categorías del kiosco, en el orden del estante físico. */
export const KIOSK_CATEGORIES = ["Energy", "Hydrate", "Protein", "Performance"] as const;
