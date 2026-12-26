import { usuarioOuNull } from "@/lib/auth/sessao";
import { leadsParaCsv, listarLeads, todasAsEtapas } from "@/modulos/crm/dal";

// GET /configuracoes/dados/leads.csv · só admin. A leitura passa pela RLS (só a própria empresa).
export const dynamic = "force-dynamic";

export async function GET() {
  const admin = await usuarioOuNull({ admin: true });
  if (!admin) return Response.json({ ok: false, erro: "só admin" }, { status: 403 });
  const [leads, etapas] = await Promise.all([listarLeads({ status: "todos", limite: 20000 }), todasAsEtapas()]);
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  return new Response(leadsParaCsv(leads, etapas), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="leads-${hoje}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
