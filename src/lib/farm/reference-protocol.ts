/**
 * Modelo de calendário sanitário de referência (prática comum nas granjas do Brasil).
 * Só traz O QUE e QUANDO. Não traz produto nem dose: entra "aguardando validação" e o
 * veterinário confirma, ajusta os dias e escolhe a vacina da granja (bula).
 */
export type ReferenceProtocol = {
  name: string;
  kind: "vacina" | "vermifugacao" | "ferro" | "medicacao" | "manejo";
  target: "matriz" | "leitegada";
  anchor: "parto" | "nascimento" | "cobertura" | "desmame";
  offset_days: number;
  repeat_every_days: null;
  notes: string;
};

const REF = "Modelo de referência (prática comum). Produto, dose e dia final: veterinário e bula.";

export const REFERENCE_PROTOCOL: ReferenceProtocol[] = [
  {
    name: "Vacina reprodutiva (parvovirose, leptospirose e erisipela)",
    kind: "vacina",
    target: "matriz",
    anchor: "parto",
    offset_days: 14,
    repeat_every_days: null,
    notes: `Porcas: a cada ciclo, na lactação (antes da próxima cobertura). Leitoas: 2 doses antes da 1ª cobertura, no intervalo da bula. ${REF}`,
  },
  {
    name: "Leitoas: 1ª dose da vacina pré-parto",
    kind: "vacina",
    target: "matriz",
    anchor: "parto",
    offset_days: -42,
    repeat_every_days: null,
    notes: `Só na primeira gestação (leitoas). A 2ª dose é a vacina pré-parto. ${REF}`,
  },
  {
    name: "Vacina pré-parto (colibacilose e clostridiose; rinite se a vacina incluir)",
    kind: "vacina",
    target: "matriz",
    anchor: "parto",
    offset_days: -21,
    repeat_every_days: null,
    notes: `Protege os leitões pelo colostro (diarreia dos primeiros dias). Toda gestação. ${REF}`,
  },
  {
    name: "Vermifugação antes da maternidade",
    kind: "vermifugacao",
    target: "matriz",
    anchor: "parto",
    offset_days: -10,
    repeat_every_days: null,
    notes: `Antes de a porca ir para a maternidade limpa. ${REF}`,
  },
  {
    name: "Ferro injetável nos leitões",
    kind: "ferro",
    target: "leitegada",
    anchor: "nascimento",
    offset_days: 3,
    repeat_every_days: null,
    notes: `Entre o 1º e o 3º dia de vida, para evitar anemia. ${REF}`,
  },
  {
    name: "Anticoccidiano oral (se o veterinário indicar)",
    kind: "medicacao",
    target: "leitegada",
    anchor: "nascimento",
    offset_days: 3,
    repeat_every_days: null,
    notes: `Usado em granjas com coccidiose (diarreia por volta da 1ª e 2ª semana). Só com receita. ${REF}`,
  },
  {
    name: "Vacina circovírus (PCV2) nos leitões",
    kind: "vacina",
    target: "leitegada",
    anchor: "nascimento",
    offset_days: 21,
    repeat_every_days: null,
    notes: `Em geral por volta de 3 semanas de vida (muitas vacinas são combinadas com Mycoplasma). ${REF}`,
  },
  {
    name: "Vacina Mycoplasma (pneumonia enzoótica) nos leitões",
    kind: "vacina",
    target: "leitegada",
    anchor: "nascimento",
    offset_days: 21,
    repeat_every_days: null,
    notes: `Dose única por volta de 3 semanas ou duas doses (ex.: 1ª e 3ª semana), conforme a vacina. ${REF}`,
  },
];

const norm = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").trim().toLowerCase();

/** Itens do modelo que a granja ainda não tem (pelo nome). */
export function missingReference(existing: { name: string }[]): ReferenceProtocol[] {
  const have = new Set(existing.map((p) => norm(p.name)));
  return REFERENCE_PROTOCOL.filter((r) => !have.has(norm(r.name)));
}
