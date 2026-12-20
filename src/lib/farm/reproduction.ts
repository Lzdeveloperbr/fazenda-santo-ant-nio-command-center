const ACTIVE_SOW_STATUSES = new Set(["vazia", "coberta", "gestante", "lactante"]);

/** Only animals still in the breeding herd can receive new reproductive records. */
export function isActiveSowStatus(status: string) {
  return ACTIVE_SOW_STATUSES.has(status);
}

/** Peso de um leitão (vivo ou morto, ou a média da leitegada): acima disso é erro de digitação. */
export const MAX_PIGLET_KG = 60;

export function litterEventError({
  eventType,
  quantity,
  live,
  value,
  weightKg = null,
}: {
  eventType: string;
  quantity: number;
  live: number;
  value?: number | null;
  /** Peso do leitão morto ou peso médio no desmame, quando informado. */
  weightKg?: number | null;
}) {
  if (["morte", "transferencia_entrada", "transferencia_saida", "desmame"].includes(eventType)) {
    if (!Number.isInteger(quantity) || quantity <= 0) return "Informe uma quantidade inteira maior que zero.";
  }
  if ((eventType === "morte" || eventType === "transferencia_saida") && quantity > live) {
    return `A leitegada tem ${live} leitões vivos registrados.`;
  }
  // Desmame: vale o número real que saiu (mortes lançadas no geral não saem da conta da porca),
  // até o que está registrado. A diferença fica como perda da leitegada.
  if (eventType === "desmame" && quantity > live) {
    return `A leitegada tem ${live} leitões na conta da porca. Se ela recebeu leitões de outra porca, lance a adoção antes.`;
  }
  if (eventType === "pesagem" && (!Number.isFinite(value) || Number(value) <= 0)) {
    return "Informe um peso médio maior que zero.";
  }
  if (eventType === "pesagem" && Number(value) >= MAX_PIGLET_KG) {
    return `Peso médio por leitão: menos de ${MAX_PIGLET_KG} kg (é o peso de um leitão, não da leitegada inteira).`;
  }
  if (weightKg !== null && !(weightKg > 0 && weightKg < MAX_PIGLET_KG)) {
    return eventType === "desmame"
      ? `Peso médio por leitão: maior que zero e menos de ${MAX_PIGLET_KG} kg (ex.: 6,5).`
      : `Peso do leitão: maior que zero e menos de ${MAX_PIGLET_KG} kg (ex.: 1,2).`;
  }
  return null;
}
