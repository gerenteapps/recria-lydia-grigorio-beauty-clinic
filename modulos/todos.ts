// Importa cada módulo uma vez para que `registrarModulo` rode antes do shell montar o menu e antes
// de qualquer `pode()`. Importado por modulos/registro.ts (e pelo layout da área logada).
// Integrador: descomente a linha de cada módulo quando a frente dele entregar `modulos/<id>/index.ts`.
import "./crm";
import "./agenda";
import "./atividades";
import "./automacoes";
import "./assinaturas";
