// Date e saluti sempre nel fuso orario italiano, qualunque sia il server (Vercel gira in UTC).
const FUSO = "Europe/Rome";

export function saluto(ora: Date = new Date()): string {
  const h = Number(new Intl.DateTimeFormat("it-IT", { hour: "numeric", hourCycle: "h23", timeZone: FUSO }).format(ora));
  if (h < 13) return "Buongiorno";
  if (h < 18) return "Buon pomeriggio";
  return "Buonasera";
}

export function dataLunga(data: Date = new Date()): string {
  const s = new Intl.DateTimeFormat("it-IT", { weekday: "long", day: "numeric", month: "long", timeZone: FUSO }).format(data);
  return s.charAt(0).toUpperCase() + s.slice(1);
}
