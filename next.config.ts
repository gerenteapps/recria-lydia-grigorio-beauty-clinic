import type { NextConfig } from "next";

// Origem do Supabase para a CSP (connect-src). Sem a variável, libera o domínio padrão.
const origemSupabase = (() => {
  try {
    return new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").origin;
  } catch {
    return "https://*.supabase.co";
  }
})();

// O Studio Recr.ia mostra este sistema num iframe (prévia pós-publicação): frame-ancestors
// libera 'self' e a origem do Studio. Sem X-Frame-Options (ele venceria a CSP).
const origemStudio = (() => {
  try {
    return new URL(process.env.STUDIO_URL ?? "http://localhost:3400").origin;
  } catch {
    return "http://localhost:3400";
  }
})();

const producao = process.env.NODE_ENV === "production";

// 'unsafe-inline' em script-src é o que o Next precisa sem nonce.
const csp = [
  "default-src 'self'",
  "base-uri 'self'",
  `frame-ancestors 'self' ${origemStudio}`,
  "form-action 'self'",
  "object-src 'none'",
  `script-src 'self' 'unsafe-inline'${producao ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${origemSupabase} wss://*.supabase.co`,
  "frame-src 'none'",
  // o áudio e o vídeo da conversa do WhatsApp tocam por URL assinada do Storage (0010)
  `media-src 'self' blob: ${origemSupabase}`,
  ...(producao ? ["upgrade-insecure-requests"] : []),
].join("; ");

const cabecalhosDeSeguranca = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), geolocation=(), payment=()" },
  ...(producao ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

// SVGs da marca (logo de dia e de noite, símbolo e ícone da aba): vêm do envio de quem criou o
// sistema. Já chegam limpos (limparSvg do gerador, por lista de permissão) e ainda assim saem com uma
// CSP que não deixa nada rodar nem carregar: aberto direto no navegador, o SVG é um documento da
// MESMA origem do sistema (com a sessão de quem abriu ao alcance de um script).
const cspDosSvgs = "default-src 'none'; style-src 'unsafe-inline'; img-src data:";
const SVGS_DA_MARCA = ["/logo.svg", "/logo-escuro.svg", "/simbolo.svg", "/icon.svg"];

const nextConfig: NextConfig = {
  // Vercel: sem `output: standalone`. Sem transpilePackages: o template não importa os pacotes do monorepo.
  poweredByHeader: false,
  // App todo autenticado: renderização dinâmica clássica (sem Cache Components).
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/(.*)", headers: cabecalhosDeSeguranca },
      // depois da regra geral: no mesmo cabeçalho, a última regra que casa vence
      ...SVGS_DA_MARCA.map((source) => ({ source, headers: [{ key: "Content-Security-Policy", value: cspDosSvgs }] })),
    ];
  },
};

export default nextConfig;
