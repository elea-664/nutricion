"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type MouseEvent } from "react";
import {
  ArrowRight,
  GraduationCap,
  Home,
  LayoutGrid,
  Mail,
  Menu,
  ShieldCheck,
  X,
} from "lucide-react";

import { BrandMark } from "@/components/brand-mark";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Nav del sitio de la empresa (marketing). Products / Schools & Teams /
// Contact son anclas dentro de la home ("/#..."), así que funcionan igual
// desde la home que desde otras páginas del sitio como /why-athl8.
// Shop/Meal plans/POS/Admin (el demo funcional) no viven aquí; siguen
// accesibles desde el footer.
const NAV = [
  { href: "/", label: "Home", icon: Home },
  { href: "/#products", label: "Products", icon: LayoutGrid },
  { href: "/#schools-teams", label: "Schools & Teams", icon: GraduationCap },
  { href: "/why-athl8", label: "Why ATHL8", icon: ShieldCheck },
  { href: "/#contact", label: "Contact", icon: Mail },
];

export function SiteHeader() {
  const pathname = usePathname();
  // Menú desplegable para celular y tablet (debajo de lg la barra de
  // links no cabe y antes simplemente se ocultaba).
  const [menuOpen, setMenuOpen] = useState(false);

  // Cerrar el menú con Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  function onNavClick(href: string, e: MouseEvent) {
    setMenuOpen(false);
    // "Home" estando ya en la home: subir suave en vez de recargar.
    if (href === "/" && pathname === "/") {
      e.preventDefault();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  const isCurrent = (href: string) => pathname === href && href !== "/";

  return (
    <header
      id="top"
      className="sticky top-0 z-40 border-b border-border bg-background/80 backdrop-blur-sm"
    >
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
        <BrandMark compact />

        <nav aria-label="Main" className="hidden items-center gap-1 rounded-lg bg-muted p-1 lg:flex">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Button
              key={href}
              variant="ghost"
              size="sm"
              className={cn("gap-2", isCurrent(href) && "bg-background")}
              nativeButton={false}
              render={
                <Link
                  href={href}
                  aria-current={isCurrent(href) ? "page" : undefined}
                  onClick={(e) => onNavClick(href, e)}
                />
              }
            >
              <Icon className="size-4" aria-hidden />
              {label}
            </Button>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            className="gap-2"
            nativeButton={false}
            render={<Link href="/#contact" />}
          >
            Get in touch
            <ArrowRight className="size-4" aria-hidden />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="size-11 lg:hidden"
            aria-label={menuOpen ? "Close menu" : "Open menu"}
            aria-expanded={menuOpen}
            aria-controls="site-mobile-menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <X className="size-5" aria-hidden /> : <Menu className="size-5" aria-hidden />}
          </Button>
        </div>
      </div>

      {menuOpen && (
        <nav
          id="site-mobile-menu"
          aria-label="Main"
          className="border-t border-border bg-background px-4 pb-4 lg:hidden"
        >
          <ul className="mx-auto flex max-w-6xl flex-col gap-1 pt-2">
            {NAV.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={isCurrent(href) ? "page" : undefined}
                  onClick={(e) => onNavClick(href, e)}
                  className={cn(
                    "flex min-h-11 items-center gap-3 rounded-lg px-3 text-base font-medium transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                    isCurrent(href) && "bg-muted"
                  )}
                >
                  <Icon className="size-5 text-muted-foreground" aria-hidden />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
