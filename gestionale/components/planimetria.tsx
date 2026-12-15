import { cn } from "@/lib/utils";

/**
 * Pianta di un appartamento disegnata a linee: il segno grafico del gestionale.
 * Usarla in un solo punto per schermata (login, intestazione della Home).
 */
const MURI = [
  // perimetro, con l'ingresso in alto a destra
  "M300 20 H20 V280 H380 V20 H340",
  // parete tra soggiorno e cucina, con porta
  "M230 20 V95 M230 135 V160",
  // parete orizzontale con tre porte
  "M20 160 H95 M135 160 H200 M240 160 H300 M340 160 H380",
  // pareti tra le stanze in basso
  "M175 160 V280 M300 160 V280",
];

const PORTE = [
  // ante delle porte (quarti di cerchio)
  "M230 95 A40 40 0 0 1 270 135",
  "M95 160 A40 40 0 0 0 135 200",
  "M200 160 A40 40 0 0 1 240 200",
  "M300 160 A40 40 0 0 0 340 200",
  "M340 20 A40 40 0 0 1 300 60",
];

const FINESTRE = ["M60 14 H150 M60 26 H150", "M14 195 V250 M26 195 V250", "M250 274 H285 M250 286 H285", "M374 60 V120 M386 60 V120"];

const STANZE = [
  { x: 125, y: 92, nome: "Soggiorno", mq: "32 m²" },
  { x: 305, y: 92, nome: "Cucina", mq: "14 m²" },
  { x: 97, y: 232, nome: "Camera", mq: "16 m²" },
  { x: 237, y: 232, nome: "Bagno", mq: "7 m²" },
  { x: 340, y: 232, nome: "Studio", mq: "9 m²" },
];

export function Planimetria({
  className,
  animata = false,
  etichette = true,
}: {
  className?: string;
  animata?: boolean;
  etichette?: boolean;
}) {
  let i = 0;
  const tratto = (d: string, w: number) => (
    <path
      key={d}
      d={d}
      pathLength={1}
      className="tratto"
      strokeWidth={w}
      style={{ ["--i" as string]: i++ }}
    />
  );

  return (
    <svg
      viewBox="0 0 400 300"
      fill="none"
      stroke="currentColor"
      strokeLinecap="square"
      aria-hidden="true"
      className={cn(animata && "planimetria-animata", className)}
    >
      <g>{MURI.map((d) => tratto(d, 4))}</g>
      <g opacity={0.55}>{PORTE.map((d) => tratto(d, 1.25))}</g>
      <g opacity={0.8}>{FINESTRE.map((d) => tratto(d, 1.25))}</g>
      {etichette && (
        <g fill="currentColor" stroke="none" fontFamily="var(--font-montserrat)" textAnchor="middle">
          {STANZE.map((s) => (
            <g key={s.nome} className="etichetta">
              <text x={s.x} y={s.y} fontSize="11" fontWeight="600">
                {s.nome}
              </text>
              <text x={s.x} y={s.y + 15} fontSize="10" opacity={0.6}>
                {s.mq}
              </text>
            </g>
          ))}
        </g>
      )}
    </svg>
  );
}
