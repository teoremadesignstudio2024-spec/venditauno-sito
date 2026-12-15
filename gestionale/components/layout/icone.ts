import { Building2, FolderCheck, House, type LucideIcon, Settings, UserRound, Users, Wallet } from "lucide-react";
import type { VoceMenu } from "@/lib/permessi";

export const ICONE: Record<VoceMenu["icona"], LucideIcon> = {
  home: House,
  immobili: Building2,
  pratiche: FolderCheck,
  clienti: UserRound,
  provvigioni: Wallet,
  agenti: Users,
  impostazioni: Settings,
};
