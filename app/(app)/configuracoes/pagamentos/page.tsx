import type { Metadata } from "next";
import { headers } from "next/headers";
import { AbasDeConfiguracoes } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { CopiarTexto } from "@/components/configuracoes/CopiarTexto";
import { EstadoDaVariavel, type Situacao } from "@/components/configuracoes/EstadoDaVariavel";
import { Secao } from "@/components/configuracoes/Secao";
import { descreverEstado, estadoDaIntegracao } from "@/lib/abacatepay/estado";
import { exigirAdmin } from "@/lib/auth/sessao";
import { moduloLigado } from "@/lib/recria/config";
import { variavel } from "@/lib/seguranca/comum";
import { seloLigado, urlDoSite, urlDoStudio } from "@/lib/seguranca/site";
import { temChaveSecreta } from "@/lib/supabase/env";

export const metadata: Metadata = { title: "Pagamentos e conexões" };

function situacao(nome: string, obrigatoria = true): Situacao {
  return variavel(nome) ? "ok" : obrigatoria ? "falta" : "opcional";
}

// Configurações › Pagamentos e conexões (admin): o estado de cada variável de ambiente, nunca o
// valor. Quem preenche é a publicação da Recr.ia (Vercel › Settings › Environment Variables).
export default async function PaginaPagamentos() {
  await exigirAdmin();
  const site = urlDoSite(await headers());
  const assinaturas = moduloLigado("assinaturas");
  const tarefas = variavel("TAREFAS_SEGREDO");
  const resend = Boolean(variavel("RESEND_API_KEY") && variavel("EMAIL_DE"));
  const abacatepay = estadoDaIntegracao();
  const tipoDaChave = abacatepay.chave === "teste" ? "chave de teste (abc_dev_)" : abacatepay.chave === "producao" ? "chave de produção" : null;
  return (
    <div className="space-y-6">
      <Cabecalho modulo="Configurações" abas={<AbasDeConfiguracoes />} titulo="Pagamentos e conexões" subtitulo="O que está ligado neste sistema. Os valores ficam só no servidor." />

      <Secao
        id="abacatepay"
        titulo="AbacatePay (PIX e cartão)"
        texto={assinaturas ? `${descreverEstado(abacatepay)} A publicação da Recr.ia cria o produto e o webhook.` : "O módulo Assinaturas está desligado. Ligue pela Recr.ia para cobrar pela AbacatePay."}
      >
        <ul className="divide-y">
          <EstadoDaVariavel
            nome="Chave da API (v2)"
            variavel="ABACATEPAY_API_KEY"
            situacao={abacatepay.chave !== "ausente" ? "ok" : assinaturas ? "falta" : "opcional"}
            detalhe={tipoDaChave ? `Ligada: ${tipoDaChave}.` : "Integração › API › chave da versão v2, com Checkout, Produto, Cliente, Webhook e Assinatura."}
          />
          <EstadoDaVariavel
            nome="Segredo do webhook"
            variavel="ABACATEPAY_WEBHOOK_SEGREDO"
            situacao={abacatepay.webhook ? "ok" : assinaturas ? "falta" : "opcional"}
            detalhe="Pelo menos 16 caracteres. Sem ele o webhook responde 503 e nenhum pagamento é registrado."
          />
          <EstadoDaVariavel nome="Chave pública (assinatura do webhook)" variavel="ABACATEPAY_CHAVE_PUBLICA" situacao={abacatepay.assinaturaHmac ? "ok" : "opcional"} detalhe="Opcional: confere a assinatura HMAC de cada evento." />
        </ul>
        {assinaturas && (
          <div className="mt-4 space-y-1.5">
            <p className="text-sm font-medium">Endereço do webhook na AbacatePay</p>
            <CopiarTexto texto={`${site}/api/webhooks/abacatepay?webhookSecret=SEU_SEGREDO`} rotulo="Endereço do webhook" />
            <p className="text-xs text-muted-foreground">Troque SEU_SEGREDO pelo valor de ABACATEPAY_WEBHOOK_SEGREDO. Eventos: checkout.completed e subscription.*.</p>
          </div>
        )}
      </Secao>

      <Secao
        id="email"
        titulo="E-mails"
        texto={
          <>
            O e-mail de acesso (link mágico) sai pela Supabase. Na conta grátis ele vem em inglês, só com o link e sem código, e não dá para mudar o texto:{" "}
            <strong className="font-medium text-foreground">remetente e código no e-mail exigem SMTP próprio ou plano Pro.</strong> O login funciona igual só com o link.
          </>
        }
      >
        <ul className="divide-y">
          <EstadoDaVariavel nome="Resend (convites e lembretes por e-mail)" variavel="RESEND_API_KEY" situacao={situacao("RESEND_API_KEY", false)} detalhe={resend ? "Convites e lembretes também vão por e-mail." : "Sem ela, o convite vira um link para copiar e os lembretes ficam no sino."} />
          <EstadoDaVariavel nome="Remetente" variavel="EMAIL_DE" situacao={situacao("EMAIL_DE", false)} detalhe="Ex.: Bem Viver <contato@seudominio.com.br>, com o domínio verificado na Resend." />
        </ul>
        <p className="mt-3 text-xs text-muted-foreground">
          Para o e-mail de acesso sair em português, com código de 6 dígitos e o seu remetente: na Supabase, Authentication › Emails › SMTP Settings, use o SMTP da Resend (smtp.resend.com, porta 465, usuário resend, senha = a chave) e depois edite os modelos.
        </p>
      </Secao>

      <Secao id="servidor" titulo="Servidor e banco">
        <ul className="divide-y">
          <EstadoDaVariavel nome="Supabase (endereço e chave pública)" variavel="NEXT_PUBLIC_SUPABASE_URL · NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY" situacao={variavel("NEXT_PUBLIC_SUPABASE_URL") && (variavel("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY") || variavel("NEXT_PUBLIC_SUPABASE_ANON_KEY")) ? "ok" : "falta"} />
          <EstadoDaVariavel nome="Supabase (chave secreta)" variavel="SUPABASE_SECRET_KEY" situacao={temChaveSecreta() ? "ok" : "falta"} detalhe="Usada só no servidor: convites, webhooks e automações." />
          <EstadoDaVariavel
            nome="Segredo das tarefas agendadas"
            variavel="TAREFAS_SEGREDO"
            situacao={tarefas && tarefas.length >= 16 ? "ok" : "falta"}
            detalhe="O pg_cron chama /api/tarefas/* com ele (lembretes, automações, cobranças). Mínimo 16 caracteres."
          />
          <EstadoDaVariavel nome="Endereço público" variavel="NEXT_PUBLIC_SITE_URL" situacao={situacao("NEXT_PUBLIC_SITE_URL")} detalhe={site} />
          <EstadoDaVariavel nome="WhatsApp (servidor da UAZAPI)" variavel="UAZAPI_URL" situacao={situacao("UAZAPI_URL")} detalhe="O servidor da UAZAPI de quem publicou. Veja o número em Configurações › WhatsApp." />
          <EstadoDaVariavel nome="WhatsApp (token do número)" variavel="UAZAPI_INSTANCIA_TOKEN" situacao={situacao("UAZAPI_INSTANCIA_TOKEN")} detalhe="Criado pela publicação da Recr.ia; fica só no servidor." />
          <EstadoDaVariavel nome="IA que responde no WhatsApp" variavel="ANTHROPIC_API_KEY" situacao={situacao("ANTHROPIC_API_KEY", false)} detalhe="Opcional. Sem ela, a conversa e os lembretes funcionam e a IA fica desligada." />
          <EstadoDaVariavel nome="Recr.ia (prévia no Studio)" variavel="STUDIO_URL" situacao={situacao("STUDIO_URL", false)} detalhe={urlDoStudio()} />
          <EstadoDaVariavel nome="Selo feito com Recr.ia" variavel="RECRIA_SELO" situacao={seloLigado() ? "ok" : "opcional"} detalhe={seloLigado() ? "Aparece no rodapé." : "Escondido."} />
        </ul>
      </Secao>
    </div>
  );
}
