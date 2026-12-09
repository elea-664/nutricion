import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, UtensilsCrossed } from "lucide-react";

import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Meal plans — Coming soon | ATHL8",
  description: "Personalized meal plans for athletes are coming soon.",
};

// Destino del botón "Get a meal plan" del hero. Por ahora es un aviso de
// "Coming soon": más adelante este botón llevará al sitio de Healthylicious.
// (La demo funcional de planes sigue en /plans, accesible desde el footer.)
export default function MealPlansComingSoonPage() {
  return (
    <div className="dark relative flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <section className="flex flex-1 items-center px-4 py-24">
        <div className="mx-auto flex max-w-2xl flex-col items-center gap-6 text-center">
          <UtensilsCrossed className="size-10 text-primary" />
          <span className="text-xs font-bold tracking-[0.3em] text-primary uppercase">
            Meal plans
          </span>
          <h1 className="font-display text-5xl leading-[0.95] font-black tracking-tight uppercase sm:text-6xl">
            Coming <span className="text-primary">soon</span>
          </h1>
          <p className="max-w-lg text-lg text-muted-foreground">
            We&apos;re preparing personalized meal plans to fuel your training, competition,
            and recovery. Check back soon.
          </p>
          <Button
            size="lg"
            variant="outline"
            className="gap-2"
            nativeButton={false}
            render={<Link href="/" />}
          >
            <ArrowLeft className="size-4" />
            Back to home
          </Button>
        </div>
      </section>

      <SiteFooter />
    </div>
  );
}
