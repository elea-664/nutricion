"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowRight,
  HandHelping,
  Minus,
  Plus,
  RotateCcw,
  ScanBarcode,
  ShoppingBag,
  Trash2,
} from "lucide-react";

import { useStore } from "@/lib/store-context";
import { formatMoney, roundCents } from "@/lib/format";
import type { Product } from "@/lib/types";
import {
  IDLE_COUNTDOWN_S,
  IDLE_EMPTY_CART_MS,
  IDLE_WARNING_MS,
  KIOSK_CATEGORIES,
  TAX_RATE,
} from "@/lib/kiosk-config";
import { BrandMark } from "@/components/brand-mark";
import { ProductPhoto } from "@/components/product-photo";
import { KioskCheckout } from "@/components/kiosk/kiosk-checkout";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Kiosco de AUTOCOBRO para la tablet de 10.9" (1180×820 en horizontal) que
// va en la tienda junto al lector de tarjetas. Lo usa el propio cliente, así
// que: pantallas grandes, una sola acción principal por pantalla, nada de
// datos internos (stock, SKUs) y siempre una salida ("Start over", "Help").
//
// Flujo: Bienvenida → Carrito (tocar productos o escanear) → Cobro con
// tarjeta → Recibo → Gracias → Bienvenida. El cobro vive en
// lib/payment-terminal.ts para que se conecte el procesador real ahí.

type Screen = "welcome" | "shopping" | "checkout";
type CategoryFilter = (typeof KIOSK_CATEGORIES)[number] | "All";

interface CartLine {
  productId: string;
  qty: number;
}

// useSearchParams necesita un <Suspense> para que la ruta se pueda prerenderizar.
export default function KioskPageRoute() {
  return (
    <Suspense>
      <KioskPage />
    </Suspense>
  );
}

function KioskPage() {
  const { state, sellPos } = useStore();
  const { products } = state;

  // La línea "Meals" es exclusiva de la tienda en línea.
  const kioskProducts = useMemo(
    () => products.filter((p) => p.channels.includes("fisica")),
    [products]
  );

  // Desde "Shop by your goal" de la home se llega con ?category=Energy:
  // el kiosco abre directo en el catálogo con esa categoría elegida.
  const searchParams = useSearchParams();
  const initialCategory = KIOSK_CATEGORIES.find((c) => c === searchParams.get("category"));
  const [screen, setScreen] = useState<Screen>(initialCategory ? "shopping" : "welcome");
  const [category, setCategory] = useState<CategoryFilter>(initialCategory ?? "All");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);
  const [lastAddedId, setLastAddedId] = useState<string | null>(null);
  // Folio con el que se manda el cobro al procesador.
  const [reference, setReference] = useState("");

  const cartDetailed = useMemo(
    () =>
      cart
        .map((line) => ({ line, product: products.find((p) => p.id === line.productId) }))
        .filter((x): x is { line: CartLine; product: Product } => !!x.product),
    [cart, products]
  );
  const itemCount = cartDetailed.reduce((s, { line }) => s + line.qty, 0);
  const subtotal = roundCents(
    cartDetailed.reduce((s, { line, product }) => s + product.price * line.qty, 0)
  );
  const tax = roundCents(subtotal * TAX_RATE);
  const total = roundCents(subtotal + tax);

  const qtyInCart = useCallback(
    (id: string) => cart.find((l) => l.productId === id)?.qty ?? 0,
    [cart]
  );

  const resetKiosk = useCallback(() => {
    setCart([]);
    setCategory("All");
    setHelpOpen(false);
    setScreen("welcome");
  }, []);

  const addToCart = useCallback(
    (product: Product) => {
      if (product.stock === 0) {
        toast.error(`${product.name} is sold out`);
        return;
      }
      if (qtyInCart(product.id) >= product.stock) {
        toast.error(`No more ${product.name} available`);
        return;
      }
      setCart((prev) =>
        prev.some((l) => l.productId === product.id)
          ? prev.map((l) => (l.productId === product.id ? { ...l, qty: l.qty + 1 } : l))
          : [...prev, { productId: product.id, qty: 1 }]
      );
      setLastAddedId(product.id);
      setScreen("shopping");
    },
    [qtyInCart]
  );

  function changeQty(productId: string, delta: number) {
    setCart((prev) =>
      prev.flatMap((l) => {
        if (l.productId !== productId) return [l];
        const product = products.find((p) => p.id === productId);
        const next = Math.min(l.qty + delta, product?.stock ?? l.qty);
        return next <= 0 ? [] : [{ ...l, qty: next }];
      })
    );
  }

  // Lleva a la vista la línea recién agregada (con muchos productos el
  // carrito hace scroll y quedaría oculta).
  useEffect(() => {
    if (!lastAddedId) return;
    document
      .querySelector(`[data-cart-id="${lastAddedId}"]`)
      ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, [lastAddedId]);

  // ── Lector de código de barras ───────────────────────────────────────
  // Los lectores USB/Bluetooth "teclean" el código muy rápido y mandan
  // Enter. Escuchamos el teclado global en vez de un <input> enfocado para
  // que en la tablet no se abra el teclado en pantalla.
  const scanBuffer = useRef({ chars: "", lastKey: 0 });
  useEffect(() => {
    if (screen === "checkout") return;
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea")) return;
      // Hora en que llegó la tecla (no cuando se procesa): si la tablet está
      // ocupada, los dígitos del lector no se pierden.
      const now = e.timeStamp;
      const buf = scanBuffer.current;
      if (now - buf.lastKey > 80) buf.chars = "";
      buf.lastKey = now;
      if (e.key === "Enter") {
        const code = buf.chars.trim();
        buf.chars = "";
        if (code.length < 4) return;
        // El Enter del lector no debe "presionar" el último botón tocado
        // (agregaría ese producto otra vez).
        e.preventDefault();
        const product = products.find(
          (p) => p.barcode === code || p.sku.toLowerCase() === code.toLowerCase()
        );
        if (!product || !product.channels.includes("fisica")) {
          toast.error("We couldn't find that item", {
            description: "Try again or tap the product on screen.",
          });
          return;
        }
        addToCart(product);
      } else if (e.key.length === 1) {
        buf.chars += e.key;
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [screen, products, addToCart]);

  // ── Inactividad ─────────────────────────────────────────────────────
  // Si alguien se va sin pagar, el kiosco no debe quedarse con su carrito.
  const [idleWarning, setIdleWarning] = useState(false);
  const lastActivity = useRef(0);

  useEffect(() => {
    lastActivity.current = Date.now();
    const bump = () => {
      lastActivity.current = Date.now();
    };
    window.addEventListener("pointerdown", bump);
    window.addEventListener("keydown", bump);
    return () => {
      window.removeEventListener("pointerdown", bump);
      window.removeEventListener("keydown", bump);
    };
  }, []);

  useEffect(() => {
    if (screen !== "shopping") return;
    const id = setInterval(() => {
      const idleFor = Date.now() - lastActivity.current;
      if (cart.length === 0 && idleFor > IDLE_EMPTY_CART_MS) resetKiosk();
      else if (cart.length > 0 && idleFor > IDLE_WARNING_MS) setIdleWarning(true);
    }, 1000);
    return () => clearInterval(id);
  }, [screen, cart.length, resetKiosk]);

  // ── Cobro ───────────────────────────────────────────────────────────
  function goToCheckout() {
    if (itemCount === 0) return;
    setReference(`K${Date.now().toString(36).toUpperCase()}`);
    setScreen("checkout");
  }

  const registerSale = useCallback(() => {
    const items = cartDetailed.map(({ line, product }) => ({
      productId: product.id,
      name: product.name,
      price: product.price,
      qty: line.qty,
    }));
    return sellPos("Card", items)?.id ?? null;
  }, [cartDetailed, sellPos]);

  const visibleProducts =
    category === "All" ? kioskProducts : kioskProducts.filter((p) => p.category === category);

  if (screen === "welcome") {
    return <WelcomeScreen onStart={() => setScreen("shopping")} />;
  }

  return (
    <div className="dark fixed inset-0 flex flex-col bg-background text-foreground select-none">
      {/* Barra superior */}
      <header className="flex h-18 shrink-0 items-center justify-between gap-4 border-b border-border px-6">
        <BrandMark compact />
        <p className="flex items-center gap-2 text-base text-muted-foreground">
          <ScanBarcode className="size-5 text-primary" aria-hidden />
          Scan a barcode or tap a product
        </p>
        <div className="flex items-center gap-2">
          <Button variant="outline" className="h-12 gap-2 px-4 text-base" onClick={() => setHelpOpen(true)}>
            <HandHelping className="size-5" aria-hidden />
            Help
          </Button>
          <Button variant="ghost" className="h-12 gap-2 px-4 text-base" onClick={resetKiosk}>
            <RotateCcw className="size-5" aria-hidden />
            Start over
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Catálogo */}
        <main className="flex min-w-0 flex-1 flex-col">
          <nav aria-label="Categories" className="flex shrink-0 gap-2 overflow-x-auto px-6 pt-5 pb-4">
            {(["All", ...KIOSK_CATEGORIES] as CategoryFilter[]).map((c) => (
              <button
                key={c}
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={cn(
                  "h-12 shrink-0 rounded-full border px-6 text-base font-semibold transition-colors focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                  category === c
                    ? "border-primary-strong bg-primary-strong text-primary-foreground"
                    : "border-border bg-card text-foreground hover:border-primary"
                )}
              >
                {c}
              </button>
            ))}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-6">
            <ul className="grid grid-cols-3 gap-4">
              {visibleProducts.map((product) => {
                const inCart = qtyInCart(product.id);
                const soldOut = product.stock === 0;
                return (
                  <li key={product.id}>
                    <button
                      type="button"
                      disabled={soldOut}
                      onClick={() => addToCart(product)}
                      aria-label={`Add ${product.name}, ${formatMoney(product.price)}${inCart ? `, ${inCart} in cart` : ""}`}
                      className={cn(
                        "relative flex w-full flex-col overflow-hidden rounded-2xl border bg-card text-left transition-[transform,border-color] active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:active:scale-100",
                        inCart ? "border-primary" : "border-border"
                      )}
                    >
                      <ProductPhoto
                        query={product.photoQuery}
                        category={product.category}
                        emoji={product.emoji}
                        emojiClassName="text-5xl"
                        className={cn("aspect-4/3 w-full", soldOut && "opacity-40 grayscale")}
                      />
                      <div className="flex flex-1 flex-col gap-1 p-4">
                        <span className="text-xs font-bold tracking-[0.2em] text-muted-foreground uppercase">
                          {product.category}
                        </span>
                        <span className="text-lg leading-tight font-semibold">{product.name}</span>
                        <span className="mt-auto flex items-center justify-between pt-2">
                          <span className="text-xl font-bold tabular-nums">
                            {formatMoney(product.price)}
                          </span>
                          {soldOut ? (
                            <span className="rounded-full bg-muted px-3 py-1 text-sm font-semibold text-muted-foreground">
                              Sold out
                            </span>
                          ) : (
                            <span className="flex size-11 items-center justify-center rounded-full bg-primary-strong text-primary-foreground" aria-hidden>
                              <Plus className="size-6" />
                            </span>
                          )}
                        </span>
                      </div>
                      {inCart > 0 && (
                        <span className="absolute top-3 right-3 flex h-9 min-w-9 items-center justify-center rounded-full bg-primary-strong px-2 text-base font-bold text-primary-foreground shadow-lg tabular-nums" aria-hidden>
                          {inCart}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </main>

        {/* Carrito: tarjeta flotante con esquinas redondeadas, separada del catálogo. */}
        <aside aria-label="Your cart" className="flex w-100 shrink-0 flex-col py-5 pr-5">
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-border bg-card shadow-2xl shadow-black/40">
            <div className="flex items-center justify-between px-6 pt-6 pb-4">
              <h2 className="text-2xl font-bold">Your cart</h2>
              <span
                className="rounded-full bg-muted px-3 py-1 text-sm font-semibold text-muted-foreground tabular-nums"
                aria-live="polite"
              >
                {itemCount} {itemCount === 1 ? "item" : "items"}
              </span>
            </div>

            {cartDetailed.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center text-muted-foreground">
                <span className="flex size-24 items-center justify-center rounded-full bg-muted">
                  <ShoppingBag className="size-12" aria-hidden />
                </span>
                <p className="text-lg font-semibold text-foreground">Your cart is empty</p>
                <p className="text-base">Scan a barcode or tap a product to add it.</p>
              </div>
            ) : (
              <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto px-4">
                {cartDetailed.map(({ line, product }) => (
                  <li
                    key={product.id}
                    data-cart-id={product.id}
                    className={cn(
                      "flex items-center gap-3 rounded-2xl p-2",
                      lastAddedId === product.id && "motion-safe:animate-[flash_0.8s_ease-out]"
                    )}
                    onAnimationEnd={() => setLastAddedId(null)}
                  >
                    <ProductPhoto
                      query={product.photoQuery}
                      category={product.category}
                      emoji={product.emoji}
                      emojiClassName="text-3xl"
                      className="size-20 shrink-0 overflow-hidden rounded-2xl bg-muted"
                    />
                    <div className="flex min-w-0 flex-1 flex-col gap-2">
                      <div>
                        <p className="truncate text-base font-semibold">{product.name}</p>
                        <p className="text-sm text-muted-foreground tabular-nums">
                          {formatMoney(product.price * line.qty)}
                        </p>
                      </div>
                      <div className="flex items-center justify-between">
                        {/* Control de cantidad tipo píldora; botones de 44px para el dedo. */}
                        <div className="flex items-center rounded-full bg-muted">
                          <button
                            type="button"
                            className="flex size-11 items-center justify-center rounded-full transition-colors hover:bg-accent active:scale-95 disabled:opacity-40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                            aria-label={`One less ${product.name}`}
                            disabled={line.qty <= 1}
                            onClick={() => changeQty(product.id, -1)}
                          >
                            <Minus className="size-5" aria-hidden />
                          </button>
                          <span className="w-7 text-center text-lg font-bold tabular-nums">{line.qty}</span>
                          <button
                            type="button"
                            className="flex size-11 items-center justify-center rounded-full transition-colors hover:bg-accent active:scale-95 disabled:opacity-40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                            aria-label={`One more ${product.name}`}
                            disabled={line.qty >= product.stock}
                            onClick={() => changeQty(product.id, 1)}
                          >
                            <Plus className="size-5" aria-hidden />
                          </button>
                        </div>
                        <button
                          type="button"
                          className="flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive active:scale-95 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                          aria-label={`Remove ${product.name}`}
                          onClick={() => changeQty(product.id, -line.qty)}
                        >
                          <Trash2 className="size-5" aria-hidden />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            <div className="flex flex-col gap-2 px-6 pt-4 pb-6">
              <div className="flex justify-between text-base text-muted-foreground tabular-nums">
                <span>Subtotal</span>
                <span>{formatMoney(subtotal)}</span>
              </div>
              {TAX_RATE > 0 && (
                <div className="flex justify-between text-base text-muted-foreground tabular-nums">
                  <span>Tax</span>
                  <span>{formatMoney(tax)}</span>
                </div>
              )}
              <div className="mt-2 flex items-baseline justify-between border-t-2 border-dashed border-border pt-4">
                <span className="text-xl font-semibold">Total</span>
                <span className="text-4xl font-black tabular-nums">{formatMoney(total)}</span>
              </div>
              <Button
                className="mt-3 h-16 gap-3 rounded-2xl text-xl font-bold"
                disabled={itemCount === 0}
                onClick={goToCheckout}
              >
                Pay {itemCount > 0 && formatMoney(total)}
                <ArrowRight className="size-6" aria-hidden />
              </Button>
            </div>
          </div>
        </aside>
      </div>

      {screen === "checkout" && (
        <div className="dark">
          <KioskCheckout
            lines={cartDetailed.map(({ line, product }) => ({
              id: product.id,
              name: product.name,
              category: product.category,
              photoQuery: product.photoQuery,
              emoji: product.emoji,
              qty: line.qty,
              price: product.price,
            }))}
            subtotal={subtotal}
            tax={tax}
            total={total}
            itemCount={itemCount}
            reference={reference}
            onApproved={registerSale}
            onBack={() => setScreen("shopping")}
            onFinish={resetKiosk}
          />
        </div>
      )}

      {helpOpen && (
        <KioskDialog title="A team member is on the way" onClose={() => setHelpOpen(false)}>
          <p className="text-xl text-muted-foreground">
            Stay here — someone from ATHL8 will help you in a moment.
          </p>
          <Button className="h-14 px-8 text-base" onClick={() => setHelpOpen(false)}>
            OK
          </Button>
        </KioskDialog>
      )}

      {idleWarning && (
        <IdleWarning
          onStay={() => setIdleWarning(false)}
          onReset={() => {
            setIdleWarning(false);
            resetKiosk();
          }}
        />
      )}
    </div>
  );
}

function WelcomeScreen({ onStart }: { onStart: () => void }) {
  return (
    <button
      type="button"
      onClick={onStart}
      className="dark fixed inset-0 flex flex-col items-center justify-center gap-10 bg-background text-center text-foreground focus-visible:outline-none"
    >
      <div className="chevron-texture pointer-events-none absolute inset-0" aria-hidden />
      <div className="relative flex flex-col items-center gap-8">
        <BrandMark />
        <h1 className="font-display text-7xl leading-[0.95] font-black tracking-tight uppercase">
          Self <span className="text-primary">checkout</span>
        </h1>
        <p className="max-w-xl text-2xl text-muted-foreground">
          Scan your items or pick them on screen, then pay with card or phone.
        </p>
        <span className="flex h-18 items-center gap-3 rounded-2xl bg-primary-strong px-12 text-2xl font-bold text-primary-foreground motion-safe:animate-pulse">
          Tap to start
          <ArrowRight className="size-7" aria-hidden />
        </span>
        <p className="flex items-center gap-2 text-base text-muted-foreground">
          <ScanBarcode className="size-5" aria-hidden />
          Or just scan your first item
        </p>
      </div>
    </button>
  );
}

// "Still there?": cuenta regresiva propia; al llegar a 0 vacía el carrito.
function IdleWarning({ onStay, onReset }: { onStay: () => void; onReset: () => void }) {
  const [secondsLeft, setSecondsLeft] = useState(IDLE_COUNTDOWN_S);
  // Ref al callback más reciente: así el conteo no se reinicia si el
  // padre vuelve a renderizar con otra función.
  const onResetRef = useRef(onReset);
  useEffect(() => {
    onResetRef.current = onReset;
  });
  useEffect(() => {
    const deadline = Date.now() + IDLE_COUNTDOWN_S * 1000;
    const id = setInterval(() => {
      const left = Math.ceil((deadline - Date.now()) / 1000);
      setSecondsLeft(left);
      if (left <= 0) {
        clearInterval(id);
        onResetRef.current();
      }
    }, 250);
    return () => clearInterval(id);
  }, []);

  return (
    <KioskDialog title="Still there?" onClose={onStay}>
      <p className="text-xl text-muted-foreground" aria-live="polite">
        Your cart will be cleared in {Math.max(secondsLeft, 0)} seconds.
      </p>
      <div className="flex gap-3">
        <Button variant="outline" className="h-14 px-6 text-base" onClick={onReset}>
          Start over
        </Button>
        <Button className="h-14 px-8 text-base" onClick={onStay}>
          I&apos;m still here
        </Button>
      </div>
    </KioskDialog>
  );
}

function KioskDialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-8">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="kiosk-dialog-title"
        className="flex w-full max-w-lg flex-col items-center gap-6 rounded-3xl border border-border bg-card p-10 text-center"
      >
        <h2 id="kiosk-dialog-title" className="font-display text-4xl font-black tracking-tight">
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}
