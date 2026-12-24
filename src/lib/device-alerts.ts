/** Aviso do aparelho: no máximo um por dia, só quando há pendências e o usuário autorizou. */
export function shouldNotify(o: {
  permission: string;
  enabled: boolean;
  lastDay: string | null;
  today: string;
  late: number;
  dueToday: number;
}) {
  return (
    o.permission === "granted" && o.enabled && o.lastDay !== o.today && o.late + o.dueToday > 0
  );
}

export function notificationText(late: number, dueToday: number) {
  // O que ficou sem fazer passa para hoje: conta junto, com quantos são de antes.
  const before = late ? ` (${late} de antes)` : "";
  return `Manejos: ${late + dueToday} para hoje${before}. Toque para abrir a agenda.`;
}
