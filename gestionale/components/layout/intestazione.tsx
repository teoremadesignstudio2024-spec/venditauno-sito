/** Titolo delle pagine interne: sobrio. L'intestazione blu notte è riservata alla Home. */
export function Intestazione({ titolo, sottotitolo, azioni }: { titolo: string; sottotitolo?: string; azioni?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3 px-4 pt-6 md:px-0 md:pt-0">
      <div>
        <h1 className="text-[28px] font-extrabold leading-tight md:text-[34px]">{titolo}</h1>
        {sottotitolo && <p className="mt-1 text-sm text-muted-foreground">{sottotitolo}</p>}
      </div>
      {azioni}
    </div>
  );
}
