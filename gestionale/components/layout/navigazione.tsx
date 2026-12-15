"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ICONE } from "./icone";
import { cn } from "@/lib/utils";
import type { VoceMenu } from "@/lib/permessi";

function attiva(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(href + "/");
}

/** Barra laterale per schermi grandi. */
export function MenuLaterale({ voci }: { voci: VoceMenu[] }) {
  const pathname = usePathname();
  return (
    <nav className="flex flex-col gap-0.5">
      {voci.map((v) => {
        const Icona = ICONE[v.icona];
        const on = attiva(pathname, v.href);
        return (
          <Link
            key={v.href}
            href={v.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[14px] font-semibold transition-colors",
              on ? "bg-white/[0.07] text-white" : "text-notte-foreground hover:text-white",
            )}
          >
            <span
              className={cn(
                "absolute -left-4 top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-primary transition-opacity",
                on ? "opacity-100" : "opacity-0",
              )}
            />
            <Icona className={cn("size-[19px]", on && "text-primary")} strokeWidth={on ? 2.25 : 1.75} />
            {v.etichetta}
          </Link>
        );
      })}
    </nav>
  );
}

/** Barra fluttuante in basso per il telefono: massimo 5 voci, a portata di pollice. */
export function MenuInBasso({ voci }: { voci: VoceMenu[] }) {
  const pathname = usePathname();
  return (
    <nav className="fixed inset-x-3 bottom-[max(12px,env(safe-area-inset-bottom))] z-40 rounded-[22px] bg-notte/95 p-1.5 shadow-[0_12px_32px_-8px_rgb(10_22_56/0.55)] backdrop-blur-md md:hidden">
      <ul className="grid" style={{ gridTemplateColumns: `repeat(${voci.length}, minmax(0, 1fr))` }}>
        {voci.map((v) => {
          const Icona = ICONE[v.icona];
          const on = attiva(pathname, v.href);
          return (
            <li key={v.href}>
              <Link
                href={v.href}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "flex h-14 flex-col items-center justify-center gap-1 rounded-2xl text-[10.5px] font-semibold transition-colors",
                  on ? "bg-primary text-white" : "text-notte-foreground",
                )}
              >
                <Icona className="size-[21px]" strokeWidth={on ? 2.25 : 1.75} />
                {v.etichetta}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
