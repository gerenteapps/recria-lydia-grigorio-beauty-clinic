import type { Metadata } from "next";
import Link from "@/components/ui/link";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { EstadoVazio } from "@/components/layout/EstadoVazio";
import { exigirUsuario } from "@/lib/auth/sessao";
import { telefoneBonito } from "@/lib/utils";
import { pode } from "@/modulos/registro";
import { PERMISSOES_ASSINATURAS } from "@/modulos/assinaturas";
import { listarAssinaturas, listarClientes } from "@/modulos/assinaturas/dal";
import { CabecalhoDaPagina } from "@/components/assinaturas/CabecalhoDaPagina";
import { FormularioCliente } from "@/components/assinaturas/FormularioCliente";
import { PilulaDeStatus } from "@/components/assinaturas/PilulaDeStatus";

export const metadata: Metadata = { title: "Clientes" };

// /assinaturas/clientes?busca= · quem paga. "Cobrar" abre a Nova assinatura com o cliente escolhido.
export default async function PaginaDosClientes({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const usuario = await exigirUsuario();
  const params = await searchParams;
  const busca = (Array.isArray(params.busca) ? params.busca[0] : params.busca)?.slice(0, 80) ?? "";
  const [clientes, assinaturas] = await Promise.all([listarClientes(busca), listarAssinaturas()]);
  const podeCadastrar = pode(usuario, PERMISSOES_ASSINATURAS.cliente);
  const podeCobrar = pode(usuario, PERMISSOES_ASSINATURAS.assinatura);
  const ultima = new Map<string, (typeof assinaturas)[number]>();
  for (const a of assinaturas) if (!ultima.has(a.cliente_id)) ultima.set(a.cliente_id, a);

  return (
    <div className="flex flex-col gap-6">
      <CabecalhoDaPagina titulo="Clientes" texto="Quem paga as assinaturas. O e-mail é obrigatório: é por ele que a AbacatePay identifica o cliente." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_24rem] lg:items-start">
        <section aria-label="Lista de clientes" className="flex flex-col gap-3">
          <form role="search" className="flex gap-2">
            <label htmlFor="busca-cliente" className="sr-only">
              Buscar cliente
            </label>
            <Input id="busca-cliente" name="busca" defaultValue={busca} placeholder="Buscar por nome ou e-mail" />
            <Button type="submit" variant="outline" size="icon-lg" className="size-11" aria-label="Buscar">
              <Search aria-hidden />
            </Button>
          </form>
          {clientes.length === 0 ? (
            <EstadoVazio icone="users" titulo={busca ? "Ninguém encontrado" : "Nenhum cliente ainda"} texto={busca ? "Tente outro nome ou e-mail." : "Cadastre ao lado ou direto na Nova assinatura."} />
          ) : (
            <ul className="flex flex-col gap-2">
              {clientes.map((c) => {
                const a = ultima.get(c.id);
                return (
                  <li key={c.id} className="flex items-center justify-between gap-3 rounded-dentro border bg-card p-3" data-testid="cliente">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{c.nome}</p>
                      <p className="truncate text-sm text-muted-foreground">{[c.email, telefoneBonito(c.telefone)].filter(Boolean).join(" · ") || "sem contato"}</p>
                      {a && <PilulaDeStatus tipo="assinatura" status={a.status} className="mt-1" />}
                    </div>
                    {podeCobrar && (
                      <Button variant="outline" className="h-10 shrink-0" render={<Link href={`/assinaturas/nova?cliente=${c.id}`} />}>
                        Cobrar
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
        {podeCadastrar && (
          <Card>
            <CardHeader>
              <CardTitle>Novo cliente</CardTitle>
              <CardDescription>Se o e-mail já existir, os dados são atualizados.</CardDescription>
            </CardHeader>
            <CardContent>
              <FormularioCliente />
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
