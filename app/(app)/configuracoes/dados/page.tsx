import type { Metadata } from "next";
import { Download } from "lucide-react";
import { AbasDeConfiguracoes } from "@/components/layout/AbasDoModulo";
import { Cabecalho } from "@/components/layout/Cabecalho";
import { Secao } from "@/components/configuracoes/Secao";
import { Button } from "@/components/ui/button";
import { exigirAdmin } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/supabase/server";
import { plural } from "@/lib/utils/formatos";

export const metadata: Metadata = { title: "Dados" };

// Configurações › Dados (admin): baixar os leads em CSV (abre no Excel e no Google Planilhas).
export default async function PaginaDados() {
  await exigirAdmin();
  const supabase = await criarClienteServidor();
  const [{ count: leads }, { count: notas }] = await Promise.all([
    supabase.from("lead").select("id", { count: "exact", head: true }),
    supabase.from("lead_nota").select("id", { count: "exact", head: true }),
  ]);
  return (
    <div className="space-y-6">
      <Cabecalho modulo="Configurações" abas={<AbasDeConfiguracoes />} titulo="Dados" subtitulo="Os dados são seus: ficam na sua Supabase e saem quando você quiser." />
      <Secao id="leads" titulo="Leads do CRM" texto={`${plural(leads ?? 0, "lead", "leads")} e ${plural(notas ?? 0, "nota", "notas")} neste sistema.`}>
        <Button className="h-11 px-4" render={<a href="/configuracoes/dados/leads.csv" download />}>
          <Download aria-hidden /> Baixar leads em CSV
        </Button>
        <p className="mt-2 text-xs text-muted-foreground">Separado por ponto e vírgula, com acentos (UTF-8). Inclui os arquivados.</p>
      </Secao>
      <Secao id="banco" titulo="Banco completo" texto="Para uma cópia de tudo (inclusive agenda, tarefas e assinaturas), use o painel da Supabase: Database › Backups, ou Table Editor › Export to CSV em cada tabela.">
        <p className="text-sm text-muted-foreground">Nada aqui apaga dados. Para apagar o sistema inteiro, apague o projeto na Supabase e na Vercel.</p>
      </Secao>
    </div>
  );
}
