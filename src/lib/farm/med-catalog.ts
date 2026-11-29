/**
 * Produtos identificados nas fotos da farmácia da granja (29/11/2026).
 * Informação geral de uso, NÃO é prescrição: dose e carência vêm da bula e do médico-veterinário.
 * "conferir" = nome ou composição não legível com certeza na foto.
 */
export const MED_GROUPS = [
  "Parto e reprodução",
  "Dor, febre e inflamação",
  "Antibiótico",
  "Vitaminas, ferro e fígado",
  "Feridas, umbigo e castração",
  "Desinfetante de instalações",
  "Outros",
] as const;
export type MedGroup = (typeof MED_GROUPS)[number];

export type CatalogMed = {
  name: string;
  manufacturer: string | null;
  active_ingredient: string | null;
  therapeutic_class: MedGroup;
  indications: string;
  administration_routes: string[];
  package_volume: string | null;
  requires_veterinary_prescription: boolean;
  warnings: string | null;
  notes: string | null;
};

const FOTO = "Identificado pela foto da farmácia; confira o rótulo e a bula.";

export const PHOTO_CATALOG: CatalogMed[] = [
  {
    name: "Placencal",
    manufacturer: "Calbos",
    active_ingredient: "Ocitocina sintética",
    therapeutic_class: "Parto e reprodução",
    indications:
      "Contração do útero no parto lento, expulsão da placenta e de restos, descida do leite.",
    administration_routes: ["injetavel"],
    package_volume: "200 mL",
    requires_veterinary_prescription: true,
    warnings:
      "Só com o colo do útero dilatado e sem leitão travado. Usada cedo demais pode romper o útero e matar leitões.",
    notes: FOTO,
  },
  {
    name: "D-500",
    manufacturer: "Zoetis",
    active_ingredient: "Dipirona sódica 500 mg/mL",
    therapeutic_class: "Dor, febre e inflamação",
    indications: "Dor e febre.",
    administration_routes: ["injetavel"],
    package_volume: "50 mL",
    requires_veterinary_prescription: true,
    warnings: "Respeitar a carência para abate da bula.",
    notes: FOTO,
  },
  {
    name: "Diclofenaco",
    manufacturer: "JA Saúde Animal",
    active_ingredient: "Diclofenaco sódico",
    therapeutic_class: "Dor, febre e inflamação",
    indications: "Inflamação, dor e febre (casco, articulação, pós-parto).",
    administration_routes: ["injetavel"],
    package_volume: null,
    requires_veterinary_prescription: true,
    warnings: "Não misturar com outro anti-inflamatório. Cuidado em animal desidratado.",
    notes: FOTO,
  },
  {
    name: "Ganavet Plus",
    manufacturer: "JA Saúde Animal",
    active_ingredient: "Antiespasmódico + dipirona (conferir rótulo)",
    therapeutic_class: "Dor, febre e inflamação",
    indications: "Cólica, espasmo e dor.",
    administration_routes: ["injetavel"],
    package_volume: null,
    requires_veterinary_prescription: true,
    warnings: "Conferir a composição no rótulo.",
    notes: FOTO,
  },
  {
    name: "Biodex",
    manufacturer: null,
    active_ingredient: "Provável dexametasona (corticoide) — conferir",
    therapeutic_class: "Dor, febre e inflamação",
    indications: "Inflamação forte, alergia, choque.",
    administration_routes: ["injetavel"],
    package_volume: null,
    requires_veterinary_prescription: true,
    warnings: "Corticoide em porca prenhe pode causar aborto.",
    notes: FOTO,
  },
  {
    name: 'Pomada analgésica "Alum…"',
    manufacturer: null,
    active_ingredient: "Analgésica, anti-inflamatória e descongestionante (conferir)",
    therapeutic_class: "Dor, febre e inflamação",
    indications: "Inchaço e dor local.",
    administration_routes: ["topica"],
    package_volume: null,
    requires_veterinary_prescription: false,
    warnings: "Nome não legível na foto.",
    notes: FOTO,
  },
  {
    name: "Borgal",
    manufacturer: "MSD Saúde Animal",
    active_ingredient: "Sulfadoxina + trimetoprima",
    therapeutic_class: "Antibiótico",
    indications:
      "Infecções bacterianas (respiratória, intestinal, urinária, pós-parto), conforme diagnóstico do veterinário.",
    administration_routes: ["injetavel"],
    package_volume: "50 mL",
    requires_veterinary_prescription: true,
    warnings: "Carência longa para abate: anotar sempre a aplicação.",
    notes: FOTO,
  },
  {
    name: "Gentasil",
    manufacturer: "Vansil",
    active_ingredient: "Gentamicina",
    therapeutic_class: "Antibiótico",
    indications:
      "Infecções bacterianas, como diarreia bacteriana, conforme diagnóstico do veterinário.",
    administration_routes: ["injetavel"],
    package_volume: null,
    requires_veterinary_prescription: true,
    warnings: "Pode afetar o rim. Não repetir sem orientação.",
    notes: FOTO,
  },
  {
    name: "Tulaject",
    manufacturer: null,
    active_ingredient: "Tulatromicina 100 mg/mL",
    therapeutic_class: "Antibiótico",
    indications: "Doença respiratória dos suínos, conforme diagnóstico do veterinário.",
    administration_routes: ["injetavel"],
    package_volume: null,
    requires_veterinary_prescription: true,
    warnings: "Em geral dose única. Carência longa.",
    notes: FOTO,
  },
  {
    name: "Farmaflor",
    manufacturer: null,
    active_ingredient: "Florfenicol",
    therapeutic_class: "Antibiótico",
    indications: "Doença respiratória, conforme diagnóstico do veterinário.",
    administration_routes: ["injetavel"],
    package_volume: null,
    requires_veterinary_prescription: true,
    warnings: "Carência longa.",
    notes: FOTO,
  },
  {
    name: "Penfort",
    manufacturer: "Ourofino",
    active_ingredient: "Penicilina (com ou sem estreptomicina — conferir)",
    therapeutic_class: "Antibiótico",
    indications:
      "Infecções por bactérias sensíveis à penicilina (ex.: erisipela, infecções de pele), conforme o veterinário.",
    administration_routes: ["injetavel"],
    package_volume: null,
    requires_veterinary_prescription: true,
    warnings: "Agitar bem antes de usar.",
    notes: FOTO,
  },
  {
    name: "Diclopen",
    manufacturer: null,
    active_ingredient: "Antibiótico + anti-inflamatório (conferir rótulo)",
    therapeutic_class: "Antibiótico",
    indications: "Infecção com inflamação, conforme o veterinário.",
    administration_routes: ["injetavel"],
    package_volume: "30 mL",
    requires_veterinary_prescription: true,
    warnings: "Conferir a composição na caixa.",
    notes: FOTO,
  },
  {
    name: "Ferron B-12",
    manufacturer: "Calbos",
    active_ingredient: "Ferro + vitamina B12",
    therapeutic_class: "Vitaminas, ferro e fígado",
    indications: "Prevenção da anemia dos leitões nos primeiros dias de vida.",
    administration_routes: ["injetavel"],
    package_volume: "100 mL",
    requires_veterinary_prescription: false,
    warnings: "Aplicar no músculo, com agulha limpa. Registrar no mapa das leitegadas.",
    notes: FOTO,
  },
  {
    name: "A-D-E",
    manufacturer: null,
    active_ingredient: "Vitaminas A, D e E",
    therapeutic_class: "Vitaminas, ferro e fígado",
    indications: "Reposição de vitaminas, apoio na reprodução e no crescimento.",
    administration_routes: ["injetavel"],
    package_volume: null,
    requires_veterinary_prescription: false,
    warnings: "Excesso de vitamina faz mal: seguir a bula.",
    notes: FOTO,
  },
  {
    name: "Hepatoxan",
    manufacturer: "Vallée",
    active_ingredient: "Protetor hepático / desintoxicante (conferir)",
    therapeutic_class: "Vitaminas, ferro e fígado",
    indications: "Apoio em intoxicação e problema no fígado.",
    administration_routes: ["injetavel"],
    package_volume: "100 mL",
    requires_veterinary_prescription: false,
    warnings: null,
    notes: FOTO,
  },
  {
    name: "Tintura de Iodo 10%",
    manufacturer: "Vansil",
    active_ingredient: "Iodo 10%",
    therapeutic_class: "Feridas, umbigo e castração",
    indications: "Desinfetar o umbigo do leitão ao nascer, feridas e cortes.",
    administration_routes: ["topica"],
    package_volume: "1 L",
    requires_veterinary_prescription: false,
    warnings: "Não usar em mucosa nem dentro de ferida funda.",
    notes: FOTO,
  },
  {
    name: "Citrax",
    manufacturer: "Vansil",
    active_ingredient: "Cicatrizante e repelente (conferir)",
    therapeutic_class: "Feridas, umbigo e castração",
    indications: "Castração e cortes: ajuda a cicatrizar e protege contra mosca.",
    administration_routes: ["topica"],
    package_volume: "200 g",
    requires_veterinary_prescription: false,
    warnings: "Aplicar na ferida limpa.",
    notes: FOTO,
  },
  {
    name: "Unguento Vansil",
    manufacturer: "Vansil",
    active_ingredient: "Pomada cicatrizante e repelente (conferir)",
    therapeutic_class: "Feridas, umbigo e castração",
    indications: "Feridas: cicatrizar e repelir mosca.",
    administration_routes: ["topica"],
    package_volume: "250 g",
    requires_veterinary_prescription: false,
    warnings: null,
    notes: FOTO,
  },
  {
    name: "Biofor",
    manufacturer: "Chemitec",
    active_ingredient: "Desinfetante bactericida, fungicida e virucida",
    therapeutic_class: "Desinfetante de instalações",
    indications: "Limpeza de baias, pisos e equipamentos. Não é para o animal.",
    administration_routes: ["ambiente"],
    package_volume: "1 L",
    requires_veterinary_prescription: false,
    warnings: "Diluir conforme o rótulo. Usar luva. Nunca aplicar no animal nem perto da ração.",
    notes: FOTO,
  },
];

export const ROUTE_LABEL: Record<string, string> = {
  injetavel: "Injetável",
  topica: "Tópica (na pele)",
  oral: "Oral",
  ambiente: "Ambiente",
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");

/** Produtos do catálogo que ainda não estão cadastrados (pelo nome). */
export function missingFromCatalog(existingNames: string[], catalog = PHOTO_CATALOG): CatalogMed[] {
  const have = new Set(existingNames.map(norm));
  return catalog.filter((m) => !have.has(norm(m.name)));
}

export function groupOf(cls: string | null): MedGroup {
  return (MED_GROUPS as readonly string[]).includes(cls ?? "") ? (cls as MedGroup) : "Outros";
}
