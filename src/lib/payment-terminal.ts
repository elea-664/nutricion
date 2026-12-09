// Capa de cobro del kiosco de autocobro.
//
// El diseño del kiosco solo habla con esta interfaz; quien integre el
// procesador real (Stripe Terminal, Square Terminal, Clover, etc.) debe
// escribir otra implementación de `PaymentTerminal` y cambiar la que se
// exporta al final. La pantalla no necesita saber qué procesador es.
//
// Flujo esperado de un procesador con lector físico:
//   1. startPayment(amount)  → el lector se activa y espera la tarjeta
//   2. onStatus("waiting")   → "Tap, insert or swipe"
//   3. onStatus("processing")→ tarjeta leída, autorizando
//   4. resolve(result)       → approved / declined / canceled / error
//   cancel()                 → la persona tocó "Cancel" antes de pagar

export type PaymentStatus = "waiting" | "processing";

export type PaymentResult =
  | { outcome: "approved"; transactionId: string; cardBrand: string; last4: string }
  | { outcome: "declined"; message: string }
  | { outcome: "canceled" }
  | { outcome: "error"; message: string };

export interface PaymentRequest {
  /** Monto en dólares, ya con impuestos. */
  amount: number;
  /** Folio interno de la venta, para conciliar con el procesador. */
  reference: string;
  onStatus?: (status: PaymentStatus) => void;
}

export interface PaymentTerminal {
  startPayment(request: PaymentRequest): Promise<PaymentResult>;
  cancel(): void;
}

// ── Simulador (solo para el demo) ────────────────────────────────────
// No hay lector conectado: el kiosco muestra botones "Simulate" que
// llaman a simulateCardPresented() para imitar la tarjeta en el lector.

type Pending = {
  resolve: (r: PaymentResult) => void;
  onStatus?: (s: PaymentStatus) => void;
};

class SimulatedTerminal implements PaymentTerminal {
  private pending: Pending | null = null;

  startPayment({ onStatus }: PaymentRequest): Promise<PaymentResult> {
    this.cancel();
    onStatus?.("waiting");
    return new Promise((resolve) => {
      this.pending = { resolve, onStatus };
    });
  }

  cancel() {
    this.pending?.resolve({ outcome: "canceled" });
    this.pending = null;
  }

  /** Solo demo: imita acercar una tarjeta que se aprueba o se rechaza. */
  simulateCardPresented(approve: boolean) {
    const pending = this.pending;
    if (!pending) return;
    pending.onStatus?.("processing");
    setTimeout(() => {
      if (this.pending !== pending) return; // se canceló mientras tanto
      this.pending = null;
      pending.resolve(
        approve
          ? {
              outcome: "approved",
              transactionId: `TX${Date.now().toString(36).toUpperCase()}`,
              cardBrand: "Visa",
              last4: "4242",
            }
          : { outcome: "declined", message: "Your card was declined." }
      );
    }, 1800);
  }
}

export const simulatedTerminal = new SimulatedTerminal();

/** Terminal que usa el kiosco. Cambiar aquí al integrar el procesador real. */
export const paymentTerminal: PaymentTerminal = simulatedTerminal;
