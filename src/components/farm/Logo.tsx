import { useId } from "react";

/**
 * Marca da Fazenda Santo Antônio: porco de granja geométrico em pé no horizonte,
 * na frente de um sol nascente dourado com raios. Duas cores (verde da granja e
 * dourado) e formas simples, para ficar nítida de 16 px (aba do navegador) até a
 * tela de entrada. O mesmo desenho está em public/icons (ícones do app) e no PDF.
 * `animated` faz o sol subir, o porco entrar e os raios pulsarem devagar
 * (desligado quando o aparelho pede menos movimento).
 */
export function LogoMark({
  className = "h-10 w-10",
  animated = false,
  title = "Fazenda Santo Antônio",
}: {
  className?: string;
  animated?: boolean;
  title?: string;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const id = (n: string) => `${n}-${uid}`;
  const url = (n: string) => `url(#${id(n)})`;
  const ray = { stroke: url("gold"), strokeWidth: 16, strokeLinecap: "round" as const };
  // Formas do porco (coordenadas de desenho; o grupo abaixo posiciona e reduz).
  const farLegs = (
    <>
      <rect x="150" y="290" width="25" height="80" rx="9" />
      <rect x="300" y="290" width="25" height="80" rx="9" />
    </>
  );
  const pigBody = (
    <>
      <rect x="106" y="198" width="256" height="118" rx="59" />
      <circle cx="352" cy="250" r="52" />
      <rect x="372" y="232" width="56" height="44" rx="14" />
      <path d="M320 214 L338 162 Q342 154 348 160 L374 204 Z" />
      <rect x="178" y="290" width="27" height="80" rx="9" />
      <rect x="328" y="290" width="27" height="80" rx="9" />
    </>
  );
  const tail = "M110 226 C 90 218 80 234 90 244 C 98 252 110 244 104 234";
  return (
    <svg
      viewBox="0 0 512 512"
      className={`${className} ${animated ? "logo-animated" : ""}`}
      role="img"
      aria-label={title}
    >
      <defs>
        <linearGradient id={id("bg")} x1="0" y1="0" x2="0" y2="512" gradientUnits="userSpaceOnUse">
          <stop stopColor="#1F5C40" />
          <stop offset="1" stopColor="#0F3524" />
        </linearGradient>
        {/* Mesmo degradê do fundo no espaço do porco: o contorno "vazado" some no fundo. */}
        <linearGradient
          id={id("bgl")}
          x1="0"
          y1="-102.97"
          x2="0"
          y2="588.92"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#1F5C40" />
          <stop offset="1" stopColor="#0F3524" />
        </linearGradient>
        <linearGradient
          id={id("gold")}
          x1="0"
          y1="90"
          x2="0"
          y2="420"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#F3D283" />
          <stop offset="1" stopColor="#D99F3D" />
        </linearGradient>
        <clipPath id={id("sky")}>
          <rect width="512" height="350" />
        </clipPath>
      </defs>
      <rect width="512" height="512" rx="112" fill={url("bg")} />
      <g clipPath={url("sky")}>
        <circle className="logo-sun" cx="256" cy="350" r="160" fill={url("gold")} />
      </g>
      <g className="logo-rays">
        <line x1="84.8" y1="294.4" x2="54.4" y2="284.5" {...ray} />
        <line x1="150.2" y1="204.4" x2="131.4" y2="178.5" {...ray} />
        <line x1="256" y1="170" x2="256" y2="138" {...ray} />
        <line x1="361.8" y1="204.4" x2="380.6" y2="178.5" {...ray} />
        <line x1="427.2" y1="294.4" x2="457.6" y2="284.5" {...ray} />
      </g>
      <rect x="70" y="350" width="372" height="16" rx="8" fill="#D99F3D" />
      <g className="logo-pig" transform="translate(65.82 76.2) scale(0.74)">
        <g fill="none" stroke={url("bgl")} strokeWidth="24" strokeLinejoin="round">
          {farLegs}
          {pigBody}
        </g>
        <path d={tail} fill="none" stroke={url("bgl")} strokeWidth="26" strokeLinecap="round" />
        <g fill="#CFE0D6">{farLegs}</g>
        <g fill="#FFFFFF">{pigBody}</g>
        <path d={tail} fill="none" stroke="#FFFFFF" strokeWidth="10" strokeLinecap="round" />
        <circle cx="364" cy="238" r="8.5" fill="#14432E" />
      </g>
    </svg>
  );
}

/** Logo + nome para a barra lateral (clara ou escura, conforme o tema). */
export function Wordmark({ animated = false }: { animated?: boolean }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <LogoMark className="h-10 w-10 shrink-0" animated={animated} />
      <div className="min-w-0 leading-tight">
        <div className="text-[0.84rem] font-extrabold tracking-tight text-sidebar-foreground">
          Fazenda Santo Antônio
        </div>
        <div className="mt-1 whitespace-nowrap text-[0.56rem] font-bold uppercase tracking-[.14em] text-[#8A6B22] dark:text-[#E3C77F]">
          Gestão de suinocultura
        </div>
      </div>
    </div>
  );
}

/** Assinatura grande para página inicial e login. `tone` ajusta o texto ao fundo. */
export function BrandLockup({
  tone = "light",
  animated = true,
  size = "md",
}: {
  tone?: "light" | "dark";
  animated?: boolean;
  size?: "md" | "lg";
}) {
  const big = size === "lg";
  return (
    <div className="flex items-center gap-3.5">
      <LogoMark
        className={`${big ? "h-16 w-16" : "h-12 w-12"} shrink-0 drop-shadow-[0_10px_24px_rgba(0,0,0,.3)]`}
        animated={animated}
      />
      <div className="leading-tight">
        <p
          className={`${big ? "text-2xl" : "text-base sm:text-lg"} font-extrabold tracking-tight ${tone === "light" ? "text-white" : "text-[#123B28]"}`}
        >
          Fazenda Santo Antônio
        </p>
        <p
          className={`mt-1 text-[.62rem] font-bold uppercase tracking-[.24em] ${tone === "light" ? "text-[#E3C77F]" : "text-[#9A7A2E]"}`}
        >
          Gestão de suinocultura
        </p>
      </div>
    </div>
  );
}
