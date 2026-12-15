import { cn } from "@/lib/utils";

export function Logo({ className, chiaro = false }: { className?: string; chiaro?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2 leading-none", className)}>
      <span
        className={cn(
          "flex h-[1.6em] items-center justify-center rounded-[0.45em] bg-primary px-[0.5em] text-[0.68em] font-extrabold tracking-tight text-white",
        )}
      >
        UNO
      </span>
      <span className={cn("font-semibold tracking-tight", chiaro ? "text-white" : "text-foreground")}>
        Real Estate
      </span>
    </span>
  );
}
