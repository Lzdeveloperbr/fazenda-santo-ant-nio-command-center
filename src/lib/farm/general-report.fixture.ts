/** Granja de exemplo para os testes do relatório geral (dados fictícios, só para teste). */
import { ALL_SECTIONS, type ReportInput, type ReportOptions } from "./general-report";

// Semana de segunda 07/12/2026 a domingo 13/12/2026; anterior: 30/11 a 06/12.
export const W = { from: "2026-12-07", to: "2026-12-13" };

const base = { responsible: null, created_by: null };
const litter = (o: Partial<ReportInput["litters"][number]> & { id: string; sow_id: string; farrowing_date: string }) => ({
  ...base,
  pen_id: null,
  status: "maternidade",
  born_total: 10,
  born_alive: 10,
  stillborn: 0,
  mummified: 0,
  deaths: 0,
  transfers_in: 0,
  transfers_out: 0,
  weaned: null,
  weaning_date: null,
  ...o,
});
const breeding = (o: Partial<ReportInput["breedings"][number]> & { id: string; sow_id: string; breeding_date: string }) => ({
  ...base,
  breeding_type: "inseminacao",
  boar: null,
  semen_code: null,
  services_count: 1,
  cycle_status: "ativo",
  pregnancy_check: "pendente",
  ...o,
});
const ev = (o: Partial<ReportInput["litterEvents"][number]> & { id: string; litter_id: string; event_type: string; event_date: string }) => ({
  ...base,
  quantity: 1,
  cause: null,
  weight_kg: null,
  note: null,
  ...o,
});

export const sampleInput: ReportInput = {
  sows: [
    { id: "s1", ear_tag: "101", status: "gestante", archived_at: null, entry_date: "2025-01-10" },
    { id: "s2", ear_tag: "102", status: "lactante", archived_at: null, entry_date: "2025-01-10" },
    { id: "s3", ear_tag: "103", status: "vazia", archived_at: null, entry_date: "2025-01-10" },
    { id: "s4", ear_tag: "104", status: "descartada", archived_at: null, entry_date: "2025-01-10" },
    { id: "s5", ear_tag: "105", status: "vazia", archived_at: "2026-01-01", entry_date: "2026-12-08" },
    { id: "s6", ear_tag: "106", status: "lactante", archived_at: null, entry_date: "2026-12-08", origin: "Granja Boa Vista" },
    { id: "s7", ear_tag: "107", status: "gestante", archived_at: null, entry_date: "2025-01-10" },
  ],
  pens: [{ id: "p1", code: "M-01" }],
  profiles: [{ id: "u1", display_name: "Ana" }],
  breedings: [
    breeding({ id: "b1", sow_id: "s1", breeding_date: "2026-12-08", semen_code: "SEM-1", services_count: 2, responsible: "Ana" }),
    breeding({ id: "b2", sow_id: "s3", breeding_date: "2026-12-09", breeding_type: "monta_natural", boar: "Cachaço 7" }),
    breeding({ id: "b3", sow_id: "s1", breeding_date: "2026-12-01", cycle_status: "negativo" }),
    // Passou do dia 114 sem parto lançado (115 dias hoje).
    breeding({ id: "b4", sow_id: "s2", breeding_date: "2026-08-20" }),
    // Parto previsto para 17/12 (dentro da programação).
    breeding({ id: "b5", sow_id: "s7", breeding_date: "2026-08-25", pregnancy_check: "positivo" }),
    breeding({ id: "b6", sow_id: "s7", breeding_date: "2026-11-12", cycle_status: "encerrado" }),
  ],
  diagnoses: [
    { ...base, id: "d1", breeding_id: "b6", sow_id: "s7", diagnosis_date: "2026-12-10", result: "positivo", method: "ultrassom" },
    { ...base, id: "d2", breeding_id: "b3", sow_id: "s1", diagnosis_date: "2026-12-11", result: "negativo", method: "veterinario" },
  ],
  gestationEvents: [
    { id: "g1", sow_id: "s7", event_date: "2026-12-12", event_type: "aborto", loss_count: null, possible_cause: null, notes: "Avisar veterinário" },
  ],
  litters: [
    litter({ id: "l0", sow_id: "s2", farrowing_date: "2026-06-01", status: "desmamada", weaned: 10, weaning_date: "2026-06-25" }),
    litter({ id: "l1", sow_id: "s2", farrowing_date: "2026-12-08", pen_id: "p1", born_total: 14, born_alive: 12, stillborn: 1, mummified: 1, deaths: 2 }),
    litter({ id: "l2", sow_id: "s6", farrowing_date: "2026-12-10", born_total: 12, born_alive: 11, stillborn: 1 }),
    litter({ id: "l3", sow_id: "s1", farrowing_date: "2026-12-09", status: "cancelada", deaths: 3 }),
    litter({ id: "l4", sow_id: "s1", farrowing_date: "2026-11-15", born_total: 13, born_alive: 13, transfers_in: 1, deaths: 2, weaned: 11, weaning_date: "2026-12-10", status: "desmamada" }),
    litter({ id: "l5", sow_id: "s3", farrowing_date: "2026-12-02", born_total: 9, born_alive: 9 }),
    // Na quinta 17/12 terá 27 dias: entra no desmame programado.
    litter({ id: "l6", sow_id: "s7", farrowing_date: "2026-11-20" }),
  ],
  litterEvents: [
    ev({ id: "e1", litter_id: "l1", event_type: "morte", event_date: "2026-12-09", cause: "Esmagamento", created_by: "u1" }),
    ev({ id: "e2", litter_id: "l1", event_type: "morte", event_date: "2026-12-11" }),
    // Diferença lançada pelo próprio desmame: não entra no total do período.
    ev({ id: "e3", litter_id: "l4", event_type: "morte", event_date: "2026-12-10", note: "Faltaram no desmame: a conta da porca tinha 12 e saíram 11." }),
    ev({ id: "e4", litter_id: "l4", event_type: "desmame", event_date: "2026-12-10", quantity: 11, weight_kg: 6.2 }),
    // Leitegada cancelada: ignorada.
    ev({ id: "e5", litter_id: "l3", event_type: "morte", event_date: "2026-12-09", quantity: 3 }),
    ev({ id: "e6", litter_id: "l5", event_type: "morte", event_date: "2026-12-03", cause: "Esmagamento" }),
  ],
  piglets: [],
  generalDeaths: [
    { id: "gd1", death_date: "2026-12-12", quantity: 2, cause: "Baixo peso / inanição", notes: null, created_by: "u1" },
    { id: "gd2", death_date: "2026-12-05", quantity: 1, cause: null, notes: null, created_by: null },
  ],
  monitoring: [
    { id: "m1", monitoring_date: "2026-12-11", monitoring_type: "clinico", indicator: "diarreia", production_phase: "Maternidade", animals_observed: 30, animals_affected: 4, deaths: 0 },
  ],
  sowEvents: [
    { id: "se1", sow_id: "s3", event_type: "retorno_cio", event_date: "2026-12-07", destination: null, notes: null },
    { id: "se2", sow_id: "s4", event_type: "descarte", event_date: "2026-12-09", destination: "Frigorífico", notes: "Baixa produção" },
    { id: "se3", sow_id: "s4", event_type: "morte", event_date: "2026-12-02", destination: null, notes: null },
  ],
  vaccinations: [
    { ...base, id: "v1", vaccination_date: "2026-12-08", vaccine_name: "Circovírus", animal_scope: "leitegada", target_group: "Leitegada", sow_id: "s2", litter_id: "l1", animals_vaccinated: 12, next_due_date: "2026-12-15", responsible: "João" },
    { ...base, id: "v2", vaccination_date: "2026-12-09", vaccine_name: "Parvovirose", animal_scope: "matriz", target_group: "Matriz", sow_id: "s1", litter_id: null, animals_vaccinated: 1, next_due_date: null },
  ],
  medications: [
    { ...base, id: "md1", administration_start: "2026-12-10", administration_end: "2026-12-12", product_name: "Amoxicilina", animal_scope: "leitegada", sow_id: "s2", litter_id: "l1", animals_treated: 1, route: "IM", withdrawal_days: 21, is_antimicrobial: true },
    // Carência já terminou: não aparece em "carência hoje".
    { ...base, id: "md2", administration_start: "2026-10-01", administration_end: "2026-10-03", product_name: "Ferro", animal_scope: "leitegada", sow_id: "s3", litter_id: "l5", animals_treated: 10, route: "IM", withdrawal_days: 0, is_antimicrobial: false },
  ],
  prescriptions: [
    { id: "p1", start_date: "2026-12-11", end_date: "2026-12-14", medication_id: "fm-1", animal_group: "Leitões baia MAT-003", animals_treated: 10, veterinarian_name: "Dra. Paula", status: "em_andamento", withdrawal_meat_until: "2026-12-20", responsible: null },
  ],
  medicines: [{ id: "fm-1", name: "Enrofloxacina" }],
  healthEvents: [
    { id: "h1", event_date: "2026-12-11", sector: "Maternidade", production_phase: "maternidade", clinical_signs: "Diarreia amarelada", affected_count: 4, death_count: 0, severity: "moderada", status: "aberto" },
  ],
  visits: [],
  feeds: [
    { id: "f1", name: "Lactação", phase: "lactação", stock_kg: 300, minimum_stock_kg: 500 },
    { id: "f2", name: "Gestação", phase: "gestação", stock_kg: 1200, minimum_stock_kg: 400 },
  ],
  feedMovements: [
    { id: "fm1", product_id: "f1", movement_type: "consumo", movement_date: "2026-12-08", quantity_kg: 200 },
    { id: "fm2", product_id: "f2", movement_type: "consumo", movement_date: "2026-12-09", quantity_kg: 340 },
    { id: "fm3", product_id: "f1", movement_type: "entrada", movement_date: "2026-12-10", quantity_kg: 1000 },
    { id: "fm4", product_id: "f2", movement_type: "consumo", movement_date: "2026-12-03", quantity_kg: 500 },
  ],
  stockItems: [
    { id: "i1", name: "Seringa", unit: "un", current_stock: 5, minimum_stock: 20, active: true },
    { id: "i2", name: "Desinfetante", unit: "L", current_stock: 10, minimum_stock: 2, active: true },
  ],
  stockMovements: [
    { id: "sm1", item_id: "i2", movement_type: "entrada", movement_date: "2026-12-08", quantity: 20 },
    { id: "sm2", item_id: "i2", movement_type: "saida", movement_date: "2026-12-11", quantity: 10 },
  ],
  finance: [
    { id: "fi1", entry_type: "receita", category: "Venda de leitões", amount: 10000, status: "pago", entry_date: "2026-12-09", due_date: null, paid_at: "2026-12-09", description: null, counterpart: null },
    { id: "fi2", entry_type: "despesa", category: "Ração", amount: 2500, status: "pago", entry_date: "2026-12-10", due_date: null, paid_at: "2026-12-10", description: null, counterpart: null },
    { id: "fi3", entry_type: "despesa", category: "Energia", amount: 800, status: "pendente", entry_date: "2026-12-01", due_date: "2026-12-12", paid_at: null, description: "Conta de luz", counterpart: "Companhia" },
    { id: "fi4", entry_type: "receita", category: "Venda de leitões", amount: 5000, status: "pago", entry_date: "2026-12-02", due_date: null, paid_at: "2026-12-02", description: null, counterpart: null },
  ],
  batches: [],
  batchEvents: [],
  batchFeed: [],
};

export const sampleOptions: ReportOptions = {
  ...W,
  today: "2026-12-13",
  farmName: "Granja Teste",
  author: "Ana",
  generatedAt: "13/12/2026 às 15:42",
  gestationDays: 114,
  weaningAgeDays: null,
  sections: ALL_SECTIONS,
};
