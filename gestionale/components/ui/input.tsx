import * as React from "react";
import { cn } from "@/lib/utils";

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        // campo pieno senza bordo; text-base sul telefono evita lo zoom automatico di iOS
        "flex h-12 w-full rounded-xl border border-transparent bg-input px-4 text-base font-medium transition-colors md:text-sm placeholder:font-normal placeholder:text-muted-foreground/80 focus-visible:border-primary focus-visible:bg-card focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15 disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

export { Input };
