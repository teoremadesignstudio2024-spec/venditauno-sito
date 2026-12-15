import { Hammer } from "lucide-react";
import { Intestazione } from "@/components/layout/intestazione";

export function ModuloInArrivo({ titolo }: { titolo: string }) {
  return (
    <>
      <Intestazione titolo={titolo} />
      <div className="mx-4 flex flex-col items-center rounded-2xl border-2 border-dashed border-border px-6 py-14 text-center md:mx-0">
        <span className="flex size-12 items-center justify-center rounded-xl bg-secondary text-primary">
          <Hammer className="size-5" />
        </span>
        <p className="mt-4 font-bold">Sezione in costruzione</p>
        <p className="mt-1 max-w-xs text-sm text-muted-foreground">Arriva in uno dei prossimi passi della bozza.</p>
      </div>
    </>
  );
}
