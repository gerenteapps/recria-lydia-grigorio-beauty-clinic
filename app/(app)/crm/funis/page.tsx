import type { Metadata } from "next";
import { AbasDoModulo } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { GerenciarFunis } from "@/components/crm/GerenciarFunis";
import { exigirUsuario } from "@/lib/auth/sessao";
import { contagemPorEtapa, funis, todasAsEtapas } from "@/modulos/crm/dal";
import { pode } from "@/modulos/registro";

export const metadata: Metadata = { title: "Funis e etapas" };

// /crm/funis · admin: criar e renomear funis, escolher o padrão, criar, renomear, reordenar e
// apagar etapas. O banco confere de novo (policies *_admin da 0002).
export default async function PaginaDosFunis() {
  const usuario = await exigirUsuario();
  if (!pode(usuario, "crm.funil.gerenciar")) {
    return (
      <>
        <Cabecalho modulo="CRM" titulo="Funis e etapas" abas={<AbasDoModulo modulo="crm" />} />
        <EstadoVazio icone="lock" titulo="Só para quem administra" texto="Funis e etapas mudam o quadro de toda a equipe. Peça a um admin." />
      </>
    );
  }
  const [lista, etapas, contagem] = await Promise.all([funis(), todasAsEtapas(), contagemPorEtapa()]);
  const comEtapas = lista.map((f) => ({
    ...f,
    etapas: etapas.filter((e) => e.funil_id === f.id).map((e) => ({ ...e, leads: contagem[e.id] ?? 0 })),
  }));
  return (
    <>
      <Cabecalho modulo="CRM" titulo="Funis e etapas" subtitulo="O funil padrão é o que abre no CRM. Etapas do tipo Ganho e Perdido fecham o lead." abas={<AbasDoModulo modulo="crm" />} />
      <GerenciarFunis funis={comEtapas} />
    </>
  );
}
