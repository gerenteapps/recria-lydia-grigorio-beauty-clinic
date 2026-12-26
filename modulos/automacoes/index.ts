// Módulo Automações: registra o manifesto no shell (modulos/todos.ts importa este arquivo)
// com os KPIs do Início e expõe o gancho que o CRM e a Agenda chamam em after().
import { registrarModulo } from "@/modulos/registro";
import { kpisDasAutomacoes } from "./dal";
import { manifestoAutomacoes } from "./manifest";

export { manifestoAutomacoes, PERMISSOES_AUTOMACOES } from "./manifest";
export { MODELOS, modeloPorId } from "./modelos";
export { rodarSePossivel } from "@/lib/automacoes/motor";

registrarModulo({ ...manifestoAutomacoes, kpis: kpisDasAutomacoes });
