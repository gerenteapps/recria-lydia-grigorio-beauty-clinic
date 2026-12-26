import type { Metadata } from "next";
import { AbasDeConfiguracoes } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { EstadoDaVariavel } from "@/components/configuracoes/EstadoDaVariavel";
import { Secao } from "@/components/configuracoes/Secao";
import { FormularioDaIa } from "@/components/configuracoes/whatsapp/FormularioDaIa";
import { FormularioDosLembretes } from "@/components/configuracoes/whatsapp/FormularioDosLembretes";
import { NumeroDoWhatsapp } from "@/components/configuracoes/whatsapp/NumeroDoWhatsapp";
import { exigirUsuario } from "@/lib/auth/sessao";
import { estadoDoWhatsappNaTela } from "@/modulos/crm/conversa-dal";
import { pode } from "@/modulos/registro";

export const metadata: Metadata = { title: "WhatsApp" };

// Configurações › WhatsApp (0010): o número da empresa (conectar pelo QR code), os lembretes ao
// paciente e a IA que responde. Quem tem crm.whatsapp.configurar (o admin, ou por concessão) muda;
// os outros só veem. As variáveis (UAZAPI_*, ANTHROPIC_API_KEY) vêm da publicação da Recr.ia.
export default async function PaginaDoWhatsapp() {
  const usuario = await exigirUsuario();
  const podeConfigurar = pode(usuario, "crm.whatsapp.configurar");
  const e = await estadoDoWhatsappNaTela();
  return (
    <div className="space-y-6">
      <Cabecalho modulo="Configurações" abas={<AbasDeConfiguracoes />} titulo="WhatsApp" subtitulo="O número da empresa, os lembretes ao paciente e a IA que responde no CRM." />

      <Secao id="numero" titulo="O número" texto="As conversas aparecem em CRM › Conversas e na ficha de cada lead. Quem manda mensagem pela 1ª vez vira lead no funil.">
        {e.falta.length ? (
          // sem o número (a UAZAPI é opcional na publicação desde 16/12/2026): a frase diz o que fazer; os nomes das
          // variáveis ficam só nos detalhes técnicos
          <div className="space-y-3" data-testid="whatsapp-nao-ligado">
            <p className="text-sm text-texto">
              O WhatsApp ainda não foi ligado. Quem publicou conecta a UAZAPI na Recr.ia e toca em Atualizar o sistema; depois, você lê o QR code aqui.
            </p>
            <details className="respiro-cartao rounded-cartao border">
              <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">Detalhes técnicos</summary>
              <ul className="mt-2 divide-y">
                {e.falta.map((f) => (
                  <EstadoDaVariavel key={f} nome="Falta para o WhatsApp funcionar" variavel={f} situacao="falta" detalhe="A publicação da Recr.ia grava sozinha, com a UAZAPI conectada." />
                ))}
              </ul>
            </details>
          </div>
        ) : (
          <NumeroDoWhatsapp estado={e.canal?.estado ?? "desconectado"} numero={e.canal?.numero ?? null} podeConfigurar={podeConfigurar} />
        )}
      </Secao>

      <Secao id="lembretes" titulo="Lembretes ao paciente" texto="Para cada horário marcado na Agenda com um lead que tem telefone.">
        {e.lembretes ? <FormularioDosLembretes inicial={e.lembretes} podeConfigurar={podeConfigurar} /> : <p className="text-sm text-texto-secundario">Os lembretes ainda não foram criados neste banco.</p>}
      </Secao>

      <Secao id="ia" titulo="IA que responde" texto="Tira dúvidas com o que você escrever abaixo, marca horário pela Agenda e passa para a equipe o que não souber.">
        {e.ia ? (
          <FormularioDaIa
            inicial={{ ativa: e.ia.ativa, nome: e.ia.nome, modelo: e.ia.modelo === "claude-haiku-5-5" ? "claude-haiku-5-5" : "claude-sonnet-5-5", dados_da_empresa: e.ia.dados_da_empresa ?? "", horario: e.ia.horario ?? "", teto_dia_usd: e.ia.teto_dia_usd }}
            temChave={e.temChaveDaAnthropic}
            podeConfigurar={podeConfigurar}
            gastoDeHoje={e.gastoDeHojeUsd}
          />
        ) : (
          <p className="text-sm text-texto-secundario">A IA ainda não foi criada neste banco.</p>
        )}
      </Secao>
    </div>
  );
}
