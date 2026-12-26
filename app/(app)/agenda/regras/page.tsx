import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { exigirUsuario } from "@/lib/auth/sessao";
import { PERMISSOES_AGENDA } from "@/modulos/agenda/manifest";
import { pode } from "@/modulos/registro";
import { listarPessoas, listarRegras } from "@/modulos/agenda/dal";
import { FormularioRegra, RegrasPorResponsavel } from "@/components/agenda/FormularioRegra";

export const metadata: Metadata = { title: "Regras da agenda" };

// /agenda/regras (admin, ou membro com a permissão agenda.regra.escrever): a regra da empresa e as
// regras próprias por responsável.
export default async function PaginaDasRegras() {
  const usuario = await exigirUsuario();
  if (!pode(usuario, PERMISSOES_AGENDA.regras)) redirect("/agenda");
  const [regras, pessoas] = await Promise.all([listarRegras(), listarPessoas()]);
  const daEmpresa = regras.find((r) => r.responsavel_id === null) ?? null;
  const porResponsavel = regras.filter((r) => r.responsavel_id !== null);

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-1">
        <p className="text-rotulo">Agenda</p>
        <h1 className="text-h2 font-titulos">Regras de horário</h1>
        <p className="max-w-prose text-sm text-muted-foreground">
          Dias e horários em que a empresa atende, duração padrão, intervalo entre compromissos e antecedência mínima. A agenda avisa quando um horário foge da regra; só um administrador pode forçar.
        </p>
      </header>
      <FormularioRegra regra={daEmpresa} responsavelId={null} titulo="Empresa inteira" />
      <RegrasPorResponsavel regras={porResponsavel} pessoas={pessoas} />
    </div>
  );
}
