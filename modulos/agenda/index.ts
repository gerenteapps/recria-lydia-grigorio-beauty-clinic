// Módulo Agenda: registra o manifesto no shell (modulos/todos.ts importa este arquivo)
// com os ganchos do Início (kpis, hoje) e expõe o que as outras frentes consomem.
import { registrarModulo } from "@/modulos/registro";
import { atencao, hoje, kpis } from "./dal";
import { manifestoAgenda } from "./manifest";

export { manifestoAgenda, PERMISSOES_AGENDA } from "./manifest";
export { kpis, hoje, atencao, listarFaltas, listarCompromissos, compromissoPorId, regraEfetiva, listarRegras, STATUS_COMPROMISSO, ROTULO_DO_STATUS } from "./dal";
export type { Compromisso, StatusCompromisso, RegraAgendaLinha } from "./dal";

registrarModulo({ ...manifestoAgenda, kpis, hoje, atencao });
