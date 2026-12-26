"use client";

import { LIMITES, novoId } from "@/lib/automacoes/definicao";
import { VARIAVEIS_DA_AUTOMACAO } from "@/lib/automacoes/renderizar";
import type { Destinatario, Passo, PassoDoTipo, Problema, TipoDeGatilho, TipoDePasso } from "@/lib/automacoes/tipos";
import type { OpcoesDoEditor } from "@/modulos/automacoes/tipos";
import { AJUDA, CAIXA, CAMPO, ROTULO } from "./campos";
import { CampoComVariaveis } from "./CampoComVariaveis";
import { Campo, funilDaEtapa, SeletorDeColuna, SeletorDeDestinatario, SeletorDeTempo, SeletorSeFalhar } from "./Seletores";

// Um editor por tipo de passo (esperar, criar tarefa, avisar no sino, mover o lead, trocar
// o responsável, mandar para outro sistema). Cada um recebe o passo e devolve o passo novo.

/** Os dados que podem ir no webhook (mesma lista de lib/automacoes/acoes/webhook.ts, que é só do servidor). */
const CAMPOS_DO_WEBHOOK = ["lead.nome", "lead.telefone", "lead.email", "lead.origem", "lead.valor_estimado", "lead.link", "etapa.nome", "funil.nome", "responsavel.nome", "responsavel.email"];

export function novoPasso(tipo: TipoDePasso): Passo {
  const id = novoId();
  switch (tipo) {
    case "esperar":
      return { id, tipo, quantidade: 1, unidade: "dias", guarda: "nenhuma" };
    case "criar_tarefa":
      return { id, tipo, titulo: "", descricao: "", para: { tipo: "responsavel_do_lead" }, prazo: { quantidade: 1, unidade: "dias" }, se_falhar: "parar" };
    case "avisar_no_sino":
      return { id, tipo, para: [{ tipo: "responsavel_do_lead" }], titulo: "", texto: "", se_falhar: "continuar" };
    case "enviar_whatsapp":
      return { id, tipo, texto: "", se_falhar: "continuar" };
    case "mover_lead":
      return { id, tipo, funil_id: null, etapa_id: "", se_falhar: "parar" };
    case "trocar_responsavel":
      return { id, tipo, para: { tipo: "dono" }, se_falhar: "parar" };
    case "webhook":
      return { id, tipo, url: "", campos: ["lead.nome", "lead.telefone"], tentar_de_novo: false, se_falhar: "continuar" };
  }
}

interface Props<T extends TipoDePasso> {
  passo: PassoDoTipo<T>;
  indice: number;
  aoMudar: (p: Passo) => void;
  opcoes: OpcoesDoEditor;
  tipoDoGatilho: TipoDeGatilho | null;
  problemas: Problema[];
}

function erro(problemas: Problema[], indice: number, campo: string): string | null {
  return problemas.find((p) => p.nivel === "erro" && p.caminho === `passos.${indice}.${campo}`)?.mensagem ?? null;
}

export function EditorDoPasso(props: Omit<Props<TipoDePasso>, "passo"> & { passo: Passo }) {
  const { passo } = props;
  switch (passo.tipo) {
    case "esperar":
      return <PassoEsperar {...props} passo={passo} />;
    case "criar_tarefa":
      return <PassoCriarTarefa {...props} passo={passo} />;
    case "avisar_no_sino":
      return <PassoAvisar {...props} passo={passo} />;
    case "enviar_whatsapp":
      return <PassoWhatsapp {...props} passo={passo} />;
    case "mover_lead":
      return <PassoMoverLead {...props} passo={passo} />;
    case "trocar_responsavel":
      return <PassoTrocarResponsavel {...props} passo={passo} />;
    case "webhook":
      return <PassoWebhook {...props} passo={passo} />;
  }
}

export function PassoEsperar({ passo, indice, aoMudar, problemas, tipoDoGatilho }: Props<"esperar">) {
  const id = `p${indice}-espera`;
  const comColuna = tipoDoGatilho === "lead_mudou_coluna" || tipoDoGatilho === "parado_na_coluna";
  return (
    <div className="flex flex-col gap-3">
      <Campo id={id} rotulo="Esperar" erro={erro(problemas, indice, "quantidade")}>
        <SeletorDeTempo id={id} quantidade={passo.quantidade} unidade={passo.unidade} aoMudar={(quantidade, unidade) => aoMudar({ ...passo, quantidade, unidade })} />
      </Campo>
      {comColuna && (
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input type="checkbox" className={CAIXA} checked={passo.guarda === "ainda_na_coluna"} onChange={(e) => aoMudar({ ...passo, guarda: e.target.checked ? "ainda_na_coluna" : "nenhuma" })} />
          Só seguir se o lead ainda estiver na mesma coluna
        </label>
      )}
    </div>
  );
}

export function PassoCriarTarefa({ passo, indice, aoMudar, opcoes, tipoDoGatilho, problemas }: Props<"criar_tarefa">) {
  return (
    <div className="flex flex-col gap-3">
      <CampoComVariaveis id={`p${indice}-titulo`} rotulo="Título da tarefa" valor={passo.titulo} aoMudar={(titulo) => aoMudar({ ...passo, titulo })} tipoDoGatilho={tipoDoGatilho} maxLength={LIMITES.titulo} placeholder="Ligar para {{lead.nome}}" erro={erro(problemas, indice, "titulo")} />
      <CampoComVariaveis id={`p${indice}-descricao`} rotulo="Descrição (opcional)" valor={passo.descricao} aoMudar={(descricao) => aoMudar({ ...passo, descricao })} tipoDoGatilho={tipoDoGatilho} maxLength={LIMITES.texto} multilinha />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Campo id={`p${indice}-para`} rotulo="Para quem">
          <SeletorDeDestinatario<Destinatario> id={`p${indice}-para`} valor={passo.para} aoMudar={(para) => aoMudar({ ...passo, para })} opcoes={opcoes} />
        </Campo>
        <Campo id={`p${indice}-prazo`} rotulo="Prazo" ajuda="Contado a partir de quando a tarefa é criada.">
          <SeletorDeTempo id={`p${indice}-prazo`} quantidade={passo.prazo.quantidade} unidade={passo.prazo.unidade} min={0} aoMudar={(quantidade, unidade) => aoMudar({ ...passo, prazo: { quantidade, unidade } })} />
        </Campo>
      </div>
      <SeletorSeFalhar id={`p${indice}-falhar`} valor={passo.se_falhar} aoMudar={(se_falhar) => aoMudar({ ...passo, se_falhar })} />
    </div>
  );
}

const chaveDoDestinatario = (d: Destinatario) => (d.tipo === "usuario" ? `usuario:${d.id}` : d.tipo);

export function PassoAvisar({ passo, indice, aoMudar, opcoes, tipoDoGatilho, problemas }: Props<"avisar_no_sino">) {
  const marcados = new Set(passo.para.map(chaveDoDestinatario));
  const alternar = (d: Destinatario, ligado: boolean) => {
    const k = chaveDoDestinatario(d);
    const para = ligado ? [...passo.para.filter((x) => chaveDoDestinatario(x) !== k), d] : passo.para.filter((x) => chaveDoDestinatario(x) !== k);
    aoMudar({ ...passo, para: para.slice(0, LIMITES.destinatarios) });
  };
  const opcoesDePessoa: { d: Destinatario; rotulo: string }[] = [
    { d: { tipo: "responsavel_do_lead" }, rotulo: "O responsável do lead" },
    { d: { tipo: "dono" }, rotulo: "Quem criou a automação" },
    ...opcoes.usuarios.filter((u) => u.ativo).map((u) => ({ d: { tipo: "usuario" as const, id: u.id }, rotulo: u.nome })),
  ];
  return (
    <div className="flex flex-col gap-3">
      <fieldset className="flex flex-col gap-2">
        <legend className={`${ROTULO} mb-2`}>Quem recebe</legend>
        <div className="flex flex-wrap gap-2">
          {opcoesDePessoa.map(({ d, rotulo }) => (
            <label key={chaveDoDestinatario(d)} className="flex min-h-11 items-center gap-2 rounded-chip border px-3 text-sm has-[:checked]:border-primario has-[:checked]:bg-primario/10">
              <input type="checkbox" className={CAIXA} checked={marcados.has(chaveDoDestinatario(d))} onChange={(e) => alternar(d, e.target.checked)} />
              {rotulo}
            </label>
          ))}
        </div>
        {erro(problemas, indice, "para") && (
          <p role="alert" className="text-pequeno text-erro">
            {erro(problemas, indice, "para")}
          </p>
        )}
      </fieldset>
      <CampoComVariaveis id={`p${indice}-aviso-titulo`} rotulo="Título do aviso" valor={passo.titulo} aoMudar={(titulo) => aoMudar({ ...passo, titulo })} tipoDoGatilho={tipoDoGatilho} maxLength={LIMITES.titulo} placeholder="Lead novo: {{lead.nome}}" erro={erro(problemas, indice, "titulo")} />
      <CampoComVariaveis id={`p${indice}-aviso-texto`} rotulo="Texto (opcional)" valor={passo.texto} aoMudar={(texto) => aoMudar({ ...passo, texto })} tipoDoGatilho={tipoDoGatilho} maxLength={LIMITES.textoDoSino} multilinha />
      <SeletorSeFalhar id={`p${indice}-falhar`} valor={passo.se_falhar} aoMudar={(se_falhar) => aoMudar({ ...passo, se_falhar })} />
    </div>
  );
}

export function PassoMoverLead({ passo, indice, aoMudar, opcoes, problemas }: Props<"mover_lead">) {
  const id = `p${indice}-coluna`;
  return (
    <div className="flex flex-col gap-3">
      <Campo id={id} rotulo="Mover para a coluna" erro={erro(problemas, indice, "etapa_id")}>
        <SeletorDeColuna
          id={id}
          valor={passo.etapa_id ? `id:${passo.etapa_id}` : ""}
          aoMudar={(v) => {
            const etapa = v.startsWith("id:") ? v.slice(3) : "";
            aoMudar({ ...passo, etapa_id: etapa, funil_id: etapa ? funilDaEtapa(opcoes, etapa) : null });
          }}
          opcoes={opcoes}
          vazio="Escolha a coluna"
          invalido={!!erro(problemas, indice, "etapa_id")}
        />
      </Campo>
      <SeletorSeFalhar id={`p${indice}-falhar`} valor={passo.se_falhar} aoMudar={(se_falhar) => aoMudar({ ...passo, se_falhar })} />
    </div>
  );
}

export function PassoTrocarResponsavel({ passo, indice, aoMudar, opcoes }: Props<"trocar_responsavel">) {
  const id = `p${indice}-novo-resp`;
  return (
    <div className="flex flex-col gap-3">
      <Campo id={id} rotulo="Passar o lead para">
        <SeletorDeDestinatario id={id} valor={passo.para} aoMudar={(para) => aoMudar({ ...passo, para })} opcoes={opcoes} semResponsavel comNinguem />
      </Campo>
      <SeletorSeFalhar id={`p${indice}-falhar`} valor={passo.se_falhar} aoMudar={(se_falhar) => aoMudar({ ...passo, se_falhar })} />
    </div>
  );
}

export function PassoWhatsapp({ passo, indice, aoMudar, tipoDoGatilho, problemas }: Props<"enviar_whatsapp">) {
  return (
    <div className="flex flex-col gap-3">
      <CampoComVariaveis
        id={`p${indice}-whatsapp-texto`}
        rotulo="Mensagem"
        valor={passo.texto}
        aoMudar={(texto) => aoMudar({ ...passo, texto })}
        tipoDoGatilho={tipoDoGatilho}
        maxLength={4000}
        multilinha
        erro={erro(problemas, indice, "texto")}
      />
      <p className={AJUDA}>Sai pelo número da empresa e aparece na conversa do lead. Não sai para quem não tem telefone ou pediu para parar; o número manda até 30 automáticas por hora.</p>
      <SeletorSeFalhar id={`p${indice}-falhar`} valor={passo.se_falhar} aoMudar={(se_falhar) => aoMudar({ ...passo, se_falhar })} />
    </div>
  );
}

export function PassoWebhook({ passo, indice, aoMudar, problemas }: Props<"webhook">) {
  const id = `p${indice}-url`;
  const rotulos = new Map(VARIAVEIS_DA_AUTOMACAO.map((v) => [v.chave, v.rotulo]));
  return (
    <div className="flex flex-col gap-3">
      <Campo id={id} rotulo="Endereço do outro sistema" ajuda="Só https e domínio público. O envio é assinado (X-Recria-Assinatura: t=…,v1=…)." erro={erro(problemas, indice, "url")}>
        <input id={id} type="url" inputMode="url" value={passo.url} onChange={(e) => aoMudar({ ...passo, url: e.target.value })} placeholder="https://hooks.exemplo.com/recria" maxLength={LIMITES.url} className={CAMPO} aria-invalid={erro(problemas, indice, "url") ? true : undefined} />
      </Campo>
      <fieldset className="flex flex-col gap-2">
        <legend className={`${ROTULO} mb-2`}>O que vai junto (além do id do lead)</legend>
        <div className="flex flex-wrap gap-2">
          {CAMPOS_DO_WEBHOOK.map((chave) => (
            <label key={chave} className="flex min-h-11 items-center gap-2 rounded-chip border px-3 text-sm has-[:checked]:border-primario has-[:checked]:bg-primario/10">
              <input
                type="checkbox"
                className={CAIXA}
                checked={passo.campos.includes(chave)}
                onChange={(e) => aoMudar({ ...passo, campos: e.target.checked ? [...new Set([...passo.campos, chave])] : passo.campos.filter((c) => c !== chave) })}
              />
              {rotulos.get(chave) ?? chave}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" className={CAIXA} checked={passo.tentar_de_novo} onChange={(e) => aoMudar({ ...passo, tentar_de_novo: e.target.checked })} />
        Tentar de novo se o outro sistema estiver fora do ar
      </label>
      <p className={AJUDA}>Se o servidor cair no meio do envio, o passo fica como “incerto” e não é reenviado, para não duplicar.</p>
      <SeletorSeFalhar id={`p${indice}-falhar`} valor={passo.se_falhar} aoMudar={(se_falhar) => aoMudar({ ...passo, se_falhar })} />
    </div>
  );
}
