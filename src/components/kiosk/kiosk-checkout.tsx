"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  CreditCard,
  Loader2,
  Mail,
  MessageSquare,
  Nfc,
  XCircle,
} from "lucide-react";

import { formatMoney } from "@/lib/format";
import { THANK_YOU_S } from "@/lib/kiosk-config";
import {
  paymentTerminal,
  simulatedTerminal,
  type PaymentResult,
  type PaymentStatus,
} from "@/lib/payment-terminal";
import { ProductPhoto } from "@/components/product-photo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Step =
  | { kind: "paying"; status: PaymentStatus }
  | { kind: "declined"; message: string }
  | { kind: "error"; message: string }
  | { kind: "receipt"; saleId: string; card: string }
  | { kind: "receipt-form"; saleId: string; card: string; channel: "email" | "sms" }
  | { kind: "thanks"; receiptSentTo?: string };

/** Una línea del ticket (solo lectura: durante el cobro el pedido no cambia). */
export interface TicketLine {
  id: string;
  name: string;
  category: string;
  photoQuery: string;
  emoji: string;
  qty: number;
  price: number;
}

interface KioskCheckoutProps {
  lines: TicketLine[];
  subtotal: number;
  tax: number;
  total: number;
  itemCount: number;
  reference: string;
  /** Registra la venta tras el pago aprobado. Devuelve el folio o null si falló. */
  onApproved: (result: Extract<PaymentResult, { outcome: "approved" }>) => string | null;
  /** La persona canceló antes de pagar: regresa al carrito. */
  onBack: () => void;
  /** Venta terminada: reinicia el kiosco. */
  onFinish: () => void;
}

// Pantalla completa de cobro. El kiosco queda bloqueado en este flujo
// hasta que la persona paga o cancela; nada de lo de atrás es tocable.
export function KioskCheckout({
  lines,
  subtotal,
  tax,
  total,
  itemCount,
  reference,
  onApproved,
  onBack,
  onFinish,
}: KioskCheckoutProps) {
  const [step, setStep] = useState<Step>({ kind: "paying", status: "waiting" });

  const startPayment = useCallback(async () => {
    setStep({ kind: "paying", status: "waiting" });
    const result = await paymentTerminal.startPayment({
      amount: total,
      reference,
      onStatus: (status) => setStep({ kind: "paying", status }),
    });
    switch (result.outcome) {
      case "approved": {
        const saleId = onApproved(result);
        if (saleId) {
          setStep({ kind: "receipt", saleId, card: `${result.cardBrand} •••• ${result.last4}` });
        } else {
          // Cobro aprobado pero el inventario ya no alcanzó: requiere al
          // personal (y, con un procesador real, un reembolso).
          setStep({
            kind: "error",
            message: "Your payment went through, but an item is no longer available. A team member will help you.",
          });
        }
        break;
      }
      case "declined":
        setStep({ kind: "declined", message: result.message });
        break;
      case "error":
        setStep({ kind: "error", message: result.message });
        break;
      case "canceled":
        break;
    }
  }, [total, reference, onApproved]);

  // Arranca el cobro al abrir la pantalla y lo cancela al cerrarla. Se usa
  // un ref para que el cobro NO se reinicie cuando cambian las props (p. ej.
  // el inventario se actualiza justo después de registrar la venta).
  const startPaymentRef = useRef(startPayment);
  useEffect(() => {
    startPaymentRef.current = startPayment;
  });
  useEffect(() => {
    void startPaymentRef.current();
    return () => paymentTerminal.cancel();
  }, []);

  function cancelPayment() {
    paymentTerminal.cancel();
    onBack();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="checkout-title"
      className="fixed inset-0 z-50 flex flex-col bg-background"
    >
      <div className="flex flex-1 items-center justify-center p-8">
        {step.kind === "paying" && (
          <PayingView
            lines={lines}
            subtotal={subtotal}
            tax={tax}
            total={total}
            itemCount={itemCount}
            status={step.status}
            onCancel={cancelPayment}
          />
        )}

        {(step.kind === "declined" || step.kind === "error") && (
          <ProblemView
            title={step.kind === "declined" ? "Payment declined" : "Something went wrong"}
            message={step.message}
            canRetry={step.kind === "declined"}
            onRetry={() => void startPayment()}
            onBack={onBack}
          />
        )}

        {step.kind === "receipt" && (
          <ReceiptChoiceView
            total={total}
            card={step.card}
            saleId={step.saleId}
            onChoose={(channel) =>
              channel === "none"
                ? setStep({ kind: "thanks" })
                : setStep({ kind: "receipt-form", saleId: step.saleId, card: step.card, channel })
            }
          />
        )}

        {step.kind === "receipt-form" && (
          <ReceiptFormView
            channel={step.channel}
            onBack={() => setStep({ kind: "receipt", saleId: step.saleId, card: step.card })}
            onSend={(to) => setStep({ kind: "thanks", receiptSentTo: to })}
          />
        )}

        {step.kind === "thanks" && (
          <ThanksView sentTo={step.receiptSentTo} onDone={onFinish} />
        )}
      </div>

      {/* Solo demo: no hay lector físico conectado todavía. */}
      {step.kind === "paying" && step.status === "waiting" && (
        <div className="flex items-center justify-center gap-3 border-t border-dashed border-border bg-muted/40 px-6 py-3 text-sm text-muted-foreground">
          <span className="font-semibold tracking-wide uppercase">Demo reader</span>
          <Button variant="outline" size="sm" onClick={() => simulatedTerminal.simulateCardPresented(true)}>
            Simulate approved card
          </Button>
          <Button variant="outline" size="sm" onClick={() => simulatedTerminal.simulateCardPresented(false)}>
            Simulate declined card
          </Button>
        </div>
      )}
    </div>
  );
}

function PayingView({
  lines,
  subtotal,
  tax,
  total,
  itemCount,
  status,
  onCancel,
}: {
  lines: TicketLine[];
  subtotal: number;
  tax: number;
  total: number;
  itemCount: number;
  status: PaymentStatus;
  onCancel: () => void;
}) {
  const processing = status === "processing";
  return (
    <div className="grid h-full max-h-170 w-full max-w-6xl grid-cols-[400px_1fr] items-center gap-12">
      <OrderTicket
        lines={lines}
        subtotal={subtotal}
        tax={tax}
        total={total}
        itemCount={itemCount}
        canEdit={!processing}
        onEdit={onCancel}
      />

      <div className="flex flex-col gap-10">
        <div className="flex flex-col gap-5">
          <h1 id="checkout-title" className="font-display text-7xl font-black tracking-tight tabular-nums">
            Pay {formatMoney(total)}
          </h1>
          <p aria-live="polite" className="text-2xl text-muted-foreground">
            {processing ? (
              <span className="inline-flex items-center gap-3 text-foreground">
                <Loader2 className="size-7 animate-spin text-primary" aria-hidden />
                Processing — don&apos;t remove your card
              </span>
            ) : (
              "Tap, insert, or swipe your card on the reader."
            )}
          </p>
          <ul className="flex flex-wrap gap-2" aria-label="Accepted payment methods">
            {["Visa", "Mastercard", "Amex", "Discover", "Apple Pay", "Google Pay"].map((m) => (
              <li key={m} className="rounded-md border border-border px-3 py-1.5 text-sm font-semibold text-muted-foreground">
                {m}
              </li>
            ))}
          </ul>
        </div>
        <ReaderPointer processing={processing} />
      </div>
    </div>
  );
}

// Ticket de compra: papel claro con borde dentado abajo, como un recibo
// impreso. Solo lectura; para cambiar algo se regresa al carrito.
function OrderTicket({
  lines,
  subtotal,
  tax,
  total,
  itemCount,
  canEdit,
  onEdit,
}: {
  lines: TicketLine[];
  subtotal: number;
  tax: number;
  total: number;
  itemCount: number;
  canEdit: boolean;
  onEdit: () => void;
}) {
  return (
    <section
      aria-label="Order details"
      className="ticket-edge flex max-h-full min-h-0 flex-col bg-zinc-50 pb-8 text-zinc-900 shadow-2xl"
    >
      <header className="flex items-center justify-between gap-3 px-6 pt-6 pb-4">
        <div>
          <h2 className="text-2xl font-bold">Order details</h2>
          <p className="text-sm text-zinc-500">
            {itemCount} {itemCount === 1 ? "item" : "items"}
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={onEdit}
            className="inline-flex h-11 items-center gap-2 rounded-full border border-zinc-300 px-4 text-sm font-semibold transition-colors hover:bg-zinc-200 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <ArrowLeft className="size-4" aria-hidden />
            Edit order
          </button>
        )}
      </header>

      <ul className="min-h-0 flex-1 overflow-y-auto px-6">
        {lines.map((line) => (
          <li key={line.id} className="flex items-center gap-4 py-3">
            <ProductPhoto
              query={line.photoQuery}
              category={line.category}
              emoji={line.emoji}
              emojiClassName="text-2xl"
              className="size-16 shrink-0 overflow-hidden rounded-xl bg-zinc-200"
            />
            <div className="min-w-0 flex-1">
              <p className="truncate text-base font-semibold">{line.name}</p>
              <p className="text-sm text-zinc-500 tabular-nums">
                {line.qty} × {formatMoney(line.price)}
              </p>
            </div>
            <span className="text-base font-semibold tabular-nums">
              {formatMoney(line.price * line.qty)}
            </span>
          </li>
        ))}
      </ul>

      <dl className="mx-6 mt-2 flex flex-col gap-2 border-t border-zinc-200 pt-4 text-base tabular-nums">
        <div className="flex justify-between text-zinc-600">
          <dt>Subtotal</dt>
          <dd>{formatMoney(subtotal)}</dd>
        </div>
        <div className="flex justify-between text-zinc-600">
          <dt>Tax</dt>
          <dd>{formatMoney(tax)}</dd>
        </div>
        <div className="mt-2 flex items-baseline justify-between border-t-2 border-dashed border-zinc-300 pt-4">
          <dt className="text-xl font-bold">Total</dt>
          <dd className="text-3xl font-black">{formatMoney(total)}</dd>
        </div>
      </dl>
    </section>
  );
}

// El lector va a la derecha de la tablet: todo apunta hacia allá.
function ReaderPointer({ processing }: { processing: boolean }) {
  return (
      <div className="flex items-center justify-end gap-6" aria-hidden>
        <div
          className={cn(
            "flex size-56 items-center justify-center rounded-full bg-primary/10 ring-1 ring-primary/30",
            !processing && "motion-safe:animate-pulse"
          )}
        >
          {processing ? (
            <Loader2 className="size-24 animate-spin text-primary" />
          ) : (
            <div className="flex flex-col items-center gap-3 text-primary">
              <Nfc className="size-20" />
              <CreditCard className="size-14" />
            </div>
          )}
        </div>
        {!processing && (
          <ArrowRight className="size-16 text-primary motion-safe:animate-[nudge_1.2s_ease-in-out_infinite]" />
        )}
      </div>
  );
}

function ProblemView({
  title,
  message,
  canRetry,
  onRetry,
  onBack,
}: {
  title: string;
  message: string;
  canRetry: boolean;
  onRetry: () => void;
  onBack: () => void;
}) {
  return (
    <div className="flex max-w-xl flex-col items-center gap-6 text-center">
      <XCircle className="size-24 text-destructive" aria-hidden />
      <h1 id="checkout-title" className="font-display text-5xl font-black tracking-tight">
        {title}
      </h1>
      <p role="alert" className="text-xl text-muted-foreground">
        {message}
      </p>
      <div className="flex gap-3">
        <Button variant="outline" className="h-14 px-6 text-base" onClick={onBack}>
          Back to cart
        </Button>
        {canRetry && (
          <Button className="h-14 px-8 text-base" onClick={onRetry}>
            Try another card
          </Button>
        )}
      </div>
    </div>
  );
}

function ReceiptChoiceView({
  total,
  card,
  saleId,
  onChoose,
}: {
  total: number;
  card: string;
  saleId: string;
  onChoose: (channel: "email" | "sms" | "none") => void;
}) {
  return (
    <div className="flex w-full max-w-3xl flex-col items-center gap-8 text-center">
      <CheckCircle2 className="size-24 text-emerald-500" aria-hidden />
      <div className="flex flex-col gap-2">
        <h1 id="checkout-title" className="font-display text-6xl font-black tracking-tight">
          Payment approved
        </h1>
        <p className="text-xl text-muted-foreground">
          {formatMoney(total)}
          {card && ` · ${card}`} · Order {saleId}
        </p>
      </div>
      <p className="text-2xl font-semibold">How would you like your receipt?</p>
      <div className="grid w-full grid-cols-3 gap-4">
        <ReceiptOption icon={Mail} label="Email" onClick={() => onChoose("email")} />
        <ReceiptOption icon={MessageSquare} label="Text message" onClick={() => onChoose("sms")} />
        <ReceiptOption icon={XCircle} label="No receipt" onClick={() => onChoose("none")} />
      </div>
    </div>
  );
}

function ReceiptOption({
  icon: Icon,
  label,
  onClick,
}: {
  icon: typeof Mail;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-36 flex-col items-center justify-center gap-3 rounded-2xl border border-border bg-card text-lg font-semibold transition-colors hover:border-primary active:scale-[0.98] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      <Icon className="size-10 text-primary" aria-hidden />
      {label}
    </button>
  );
}

function ReceiptFormView({
  channel,
  onBack,
  onSend,
}: {
  channel: "email" | "sms";
  onBack: () => void;
  onSend: (to: string) => void;
}) {
  const [value, setValue] = useState("");
  const isEmail = channel === "email";
  const valid = isEmail
    ? /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())
    : value.replace(/\D/g, "").length === 10;

  function submit(e: FormEvent) {
    e.preventDefault();
    if (valid) onSend(value.trim());
  }

  return (
    <form onSubmit={submit} className="flex w-full max-w-xl flex-col gap-6">
      <h1 id="checkout-title" className="font-display text-5xl font-black tracking-tight">
        {isEmail ? "Email receipt" : "Text receipt"}
      </h1>
      <label htmlFor="receipt-to" className="text-xl text-muted-foreground">
        {isEmail ? "Enter your email address" : "Enter your 10-digit mobile number"}
      </label>
      <Input
        id="receipt-to"
        autoFocus
        type={isEmail ? "email" : "tel"}
        inputMode={isEmail ? "email" : "tel"}
        autoComplete={isEmail ? "email" : "tel"}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={isEmail ? "you@example.com" : "(480) 555-0123"}
        className="h-16 text-2xl md:text-2xl"
      />
      <p className="text-sm text-muted-foreground">
        We only use this to send your receipt.
      </p>
      <div className="flex gap-3">
        <Button type="button" variant="outline" className="h-14 px-6 text-base" onClick={onBack}>
          Back
        </Button>
        <Button type="submit" className="h-14 flex-1 text-base" disabled={!valid}>
          Send receipt
        </Button>
      </div>
    </form>
  );
}

// Se cierra sola después de THANK_YOU_S segundos.
function ThanksView({ sentTo, onDone }: { sentTo?: string; onDone: () => void }) {
  const [countdown, setCountdown] = useState(THANK_YOU_S);
  const onDoneRef = useRef(onDone);
  useEffect(() => {
    onDoneRef.current = onDone;
  });
  useEffect(() => {
    const deadline = Date.now() + THANK_YOU_S * 1000;
    const id = setInterval(() => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      setCountdown(left);
      if (left <= 0) {
        clearInterval(id);
        onDoneRef.current();
      }
    }, 250);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex max-w-2xl flex-col items-center gap-6 text-center">
      <h1 id="checkout-title" className="font-display text-7xl font-black tracking-tight uppercase">
        Thank <span className="text-primary">you</span>
      </h1>
      <p className="text-2xl text-muted-foreground">
        {sentTo ? `Your receipt is on its way to ${sentTo}.` : "Enjoy your products."}
        <br />
        Train hard. Fuel smart.
      </p>
      <Button variant="outline" className="h-14 px-8 text-base" onClick={onDone}>
        Done ({Math.max(countdown, 0)})
      </Button>
    </div>
  );
}
