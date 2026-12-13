import type { Role } from "@/lib/access";

export type QuickAction = { to: string; label: string; detail: string };

/** Ações rápidas por perfil: só aparece o que o perfil consegue concluir. */
export function quickActionsFor(role: Role | null): QuickAction[] {
  if (!role) return [];
  const report: QuickAction = {
    to: "/relatorio-geral",
    label: "Relatório da semana",
    detail: "PDF completo para enviar",
  };
  const read: QuickAction[] = [
    { to: "/relatorios", label: "Relatórios", detail: "Indicadores do período" },
    { to: "/resumo-do-dia", label: "Resumo do dia", detail: "Para imprimir ou conferir" },
    { to: "/manual", label: "Manual da granja", detail: "Cio, sêmen, parto, doenças, lucro" },
    { to: "/ajuda", label: "Ajuda", detail: "Como usar o sistema" },
  ];
  if (role === "consulta") return [report, ...read];
  const field: QuickAction[] = [
    { to: "/parto", label: "Registrar parto", detail: "Nascidos, natimortos e mortes" },
    { to: "/manejo-guiado", label: "Cobertura, parto ou desmame", detail: "Passo a passo" },
    {
      to: "/maternidade",
      label: "Morte ou pesagem de leitão",
      detail: "Morte no geral, sem escolher porca",
    },
    { to: "/vacinas", label: "Mapa de vacinação", detail: "Vacinas, peso e idade das porcas" },
    { to: "/rotina", label: "Passar o turno", detail: "Resumo e pendências" },
    { to: "/agenda", label: "Tarefas de hoje", detail: "Agenda da granja" },
  ];
  if (role === "funcionario") return [...field, read[1]!];
  if (role === "veterinario")
    return [
      { to: "/sanidade", label: "Registrar tratamento", detail: "Saúde e prevenção" },
      { to: "/agenda", label: "Protocolos e agenda", detail: "Calendário sanitário" },
      ...field.slice(0, 2),
      report,
      ...read,
    ];
  return [
    ...field,
    { to: "/financeiro", label: "Lançar no financeiro", detail: "Contas e caixa" },
    report,
    ...read,
  ];
}
