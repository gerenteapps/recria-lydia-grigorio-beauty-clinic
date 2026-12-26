// Módulo Atividades: registra o manifesto no shell (modulos/todos.ts importa este
// arquivo) com os ganchos do Início (kpis, hoje) e expõe o que a frente 10 usa
// (criarAtividadeDaAutomacao).
import { registrarModulo } from "@/modulos/registro";
import { atencao, hoje, kpis, painel } from "./dal";
import { manifestoAtividades } from "./manifest";

export { manifestoAtividades, PERMISSOES_ATIVIDADES } from "./manifest";
export { kpis, hoje, listarAtividades, atividadePorId, criarAtividadeDaAutomacao } from "./dal";
export type { Atividade, EntradaDaAutomacao, ResultadoDaAutomacao, StatusAtividade } from "./dal";

registrarModulo({ ...manifestoAtividades, kpis, hoje, painel, atencao });
