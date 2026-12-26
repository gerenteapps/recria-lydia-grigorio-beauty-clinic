import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { CardDoLead } from "@/components/crm/card/CardDoLead";
import { voltaDoCard } from "@/lib/crm/card";
import { equipe, exigirUsuario } from "@/lib/auth/sessao";
import { fichaDoLead, leadPorId } from "@/modulos/crm/dal";
import { pode } from "@/modulos/registro";

type Props = { params: Promise<{ leadId: string }>; searchParams: Promise<{ aba?: string; volta?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { leadId } = await params;
  const lead = await leadPorId(leadId);
  return { title: lead?.nome ?? "Lead" };
}

// /crm/leads/[leadId] · o card do lead em página inteira, no padrão do Venttur: clicar num lead no
// quadro, na lista ou em CRM › Conversas abre aqui (o ?lead= antigo redireciona). ?aba= abre o painel
// numa aba (o sino manda ?aba=conversa: a conversa já está à vista); ?volta= é para onde o voltar leva.
export default async function PaginaDoLead({ params, searchParams }: Props) {
  const [{ leadId }, { aba, volta }] = await Promise.all([params, searchParams]);
  // o usuário, a ficha e a equipe juntos (a RLS já limita à empresa)
  const [usuario, ficha, pessoas] = await Promise.all([exigirUsuario(), fichaDoLead(leadId), equipe()]);
  if (!ficha) notFound();
  return (
    <CardDoLead
      key={ficha.lead.id}
      ficha={ficha}
      equipe={pessoas.map((p) => ({ id: p.id, nome: p.nome, ativo: p.ativo }))}
      usuario={{ id: usuario.id, papel: usuario.papel }}
      podeEscrever={pode(usuario, "crm.lead.escrever")}
      podeApagar={pode(usuario, "crm.lead.apagar")}
      podeConfigurarWhatsapp={pode(usuario, "crm.whatsapp.configurar")}
      agoraIso={new Date().toISOString()}
      voltarPara={voltaDoCard(volta)}
      abaInicial={aba ?? null}
    />
  );
}
