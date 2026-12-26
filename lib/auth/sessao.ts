import "server-only";
// Ponto único de import para as frentes 9–11: `import { exigirUsuario, exigirAdmin, usuarioAtual } from "@/lib/auth/sessao"`.
export { empresaAtual, equipe, exigirAdmin, exigirUsuario, idDoUsuario, sessaoAtual, usuarioAtual, usuarioOuNull, type Empresa, type Usuario } from "./dal";
