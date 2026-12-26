import type { Metadata } from "next";
import { CircleCheck, CircleDashed, ExternalLink } from "lucide-react";
import { AbasDeConfiguracoes } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { FormularioSimples } from "@/components/configuracoes/FormularioSimples";
import { Secao } from "@/components/configuracoes/Secao";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { empresaAtual, exigirUsuario } from "@/lib/auth/sessao";
import { lerConfig } from "@/lib/recria/config";
import { MODULOS, type ModuloId } from "@/lib/recria/tipos";
import { urlDoStudio } from "@/lib/seguranca/site";
import { salvarEmpresa } from "./acoes";

export const metadata: Metadata = { title: "Configurações" };

const SOBRE_OS_MODULOS: Record<ModuloId, { nome: string; frase: string }> = {
  crm: { nome: "CRM", frase: "Seus clientes e negociações num quadro, do primeiro contato ao fechamento." },
  agenda: { nome: "Agenda", frase: "Compromissos, lembretes e horários sem conflito." },
  atividades: { nome: "Atividades", frase: "Tarefas da equipe com prazo, dono e rotina." },
  automacoes: { nome: "Automações", frase: "Quando algo acontece, o sistema age: avisa, cria tarefa, move de etapa." },
  assinaturas: { nome: "Assinaturas", frase: "Planos, cobrança por PIX e cartão e acesso liberado sozinho, com AbacatePay." },
};

// Configurações › Geral: nome da empresa (admin) e os módulos do sistema. Ligar ou desligar
// módulo, cor, fonte e logo é pela Recr.ia (vira um commit e um deploy novo).
export default async function PaginaGeral() {
  const [usuario, empresa] = await Promise.all([exigirUsuario(), empresaAtual()]);
  const config = lerConfig();
  const admin = usuario.papel === "admin";
  return (
    <div className="space-y-6">
      <Cabecalho modulo="Configurações" abas={<AbasDeConfiguracoes />} titulo="Geral" subtitulo={`${config.nome} · versão ${config.versao_do_template}`} />

      <Secao id="empresa" titulo="Empresa" texto="O nome aparece para a sua equipe e nos convites.">
        {admin ? (
          <FormularioSimples acao={salvarEmpresa} className="max-w-md">
            <div className="space-y-1.5">
              <Label htmlFor="empresa-nome">Nome da empresa</Label>
              <Input id="empresa-nome" name="nome" defaultValue={empresa?.nome ?? ""} required maxLength={80} className="h-11" />
            </div>
          </FormularioSimples>
        ) : (
          <p className="text-sm">{empresa?.nome ?? "—"}</p>
        )}
      </Secao>

      <Secao id="modulos" titulo="Módulos" texto="Para ligar ou desligar um módulo, peça à Recr.ia: ela muda o sistema e publica de novo.">
        <ul className="divide-y">
          {MODULOS.map((id) => {
            const ligado = config.modulos.includes(id);
            const Icone = ligado ? CircleCheck : CircleDashed;
            return (
              <li key={id} className="flex items-start gap-3 py-3">
                <Icone className={ligado ? "mt-0.5 size-5 shrink-0 text-sucesso" : "mt-0.5 size-5 shrink-0 text-muted-foreground"} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium">{SOBRE_OS_MODULOS[id].nome}</span>
                  <span className="block text-xs text-muted-foreground">{SOBRE_OS_MODULOS[id].frase}</span>
                </span>
                <span className={ligado ? "text-xs font-medium text-sucesso" : "text-xs text-muted-foreground"}>{ligado ? "ligado" : "desligado"}</span>
              </li>
            );
          })}
        </ul>
        <a href={`${urlDoStudio()}/meu-sistema`} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-primary-texto underline-offset-4 hover:underline">
          Mudar pela Recr.ia <ExternalLink className="size-4" aria-hidden />
        </a>
      </Secao>
    </div>
  );
}
