/** Agrupa a lista "Para fazer hoje" por manejo, para a tela mostrar um bloco por tarefa. */
type Groupable = { title: string; status: string; detail: string };

/** Junta os itens do mesmo manejo, na ordem em que aparecem (o mais atrasado primeiro). */
export function groupByTitle<T extends Groupable>(list: T[]) {
  const map = new Map<string, T[]>();
  for (const i of list) map.set(i.title, [...(map.get(i.title) ?? []), i]);
  return [...map.entries()].map(([title, items]) => ({
    title,
    items,
    late: items.filter((i) => i.status === "atrasado").length,
    // Texto igual em todas: mostra uma vez só no topo do bloco.
    detail: new Set(items.map((i) => i.detail)).size === 1 ? items[0]!.detail : null,
  }));
}
