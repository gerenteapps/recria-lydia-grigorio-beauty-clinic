import { permanentRedirect } from "next/navigation";

// Configurações › Equipe virou Administração › Usuários (0009). O endereço antigo segue valendo.
export default function PaginaEquipe() {
  permanentRedirect("/admin/usuarios");
}
