// Módulo Assinaturas: registra o manifesto no shell (modulos/todos.ts importa este arquivo)
// com os ganchos do Início (kpis, ultimosPagamentos) e expõe o que as outras frentes consomem:
// estadoDaIntegracao() para Configurações › Pagamentos (frente 8) e ultimasCobrancas(5).
import { registrarModulo } from "@/modulos/registro";
import { manifestoAssinaturas } from "./manifest";
import { atencaoDeAssinaturas, kpisDeAssinaturas, painelDeAssinaturas, ultimosPagamentosDeAssinaturas } from "./kpis";

export { manifestoAssinaturas, PERMISSOES_ASSINATURAS } from "./manifest";
export { kpisDeAssinaturas, ultimosPagamentosDeAssinaturas } from "./kpis";
export { estadoDaIntegracao, descreverEstado, type EstadoDaIntegracao } from "@/lib/abacatepay/estado";
export * from "./status";

registrarModulo({ ...manifestoAssinaturas, kpis: kpisDeAssinaturas, ultimosPagamentos: ultimosPagamentosDeAssinaturas, painel: painelDeAssinaturas, atencao: atencaoDeAssinaturas });
