import "server-only";
import { cache } from "react";
import { criarClienteServidor } from "@/lib/supabase/server";
import { FUSO_PADRAO, fusoValido } from "./fuso";

// Fuso horário da empresa logada: o da regra de agenda geral (regra_agenda com
// responsavel_id nulo), que a 0001 semeia junto com a empresa. Sem regra ou com um nome
// inválido, America/Sao_Paulo. Memorizado por requisição (React cache): Agenda,
// Atividades e Início chamam na mesma renderização.

export const fusoDaEmpresa = cache(async (): Promise<string> => {
  try {
    const supabase = await criarClienteServidor();
    const { data } = await supabase.from("regra_agenda").select("fuso").is("responsavel_id", null).maybeSingle();
    const fuso = (data as { fuso?: string } | null)?.fuso;
    return fusoValido(fuso) ? fuso : FUSO_PADRAO;
  } catch {
    return FUSO_PADRAO;
  }
});
