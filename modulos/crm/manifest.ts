import type { ModuloDoTemplate } from "@/modulos/tipos";
import { atencaoDoCrm, kpisDoCrm, painelDoCrm } from "./dal";

export const manifestoCrm: ModuloDoTemplate = {
  id: "crm",
  nome: "CRM",
  descricao: "Seus clientes e negociações num quadro, do primeiro contato ao fechamento.",
  icone: "kanban",
  rota_base: "/crm",
  ordem: 10,
  itens_de_menu: [
    { rotulo: "Funil", href: "/crm", icone: "kanban" },
    { rotulo: "Leads", href: "/crm/leads", icone: "users" },
    { rotulo: "Conversas", href: "/crm/conversas", icone: "message-circle" },
    { rotulo: "Funis e etapas", href: "/crm/funis", icone: "settings-2", papeis: ["admin"] },
  ],
  permissoes: {
    "crm.lead.ler": ["admin", "membro"],
    "crm.lead.escrever": ["admin", "membro"],
    "crm.lead.apagar": ["admin"],
    "crm.funil.gerenciar": ["admin"],
    /** Conectar o número, os lembretes e a IA do WhatsApp (0010; o banco confere com fn_pode). */
    "crm.whatsapp.configurar": ["admin"],
  },
  depende_de: [],
  migrations: ["0002_crm.sql", "0010_whatsapp.sql"],
  kpis: kpisDoCrm,
  painel: painelDoCrm,
  atencao: atencaoDoCrm,
};
