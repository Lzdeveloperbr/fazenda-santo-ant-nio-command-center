/**
 * Relatório do milho da fábrica de ração (texto, gráfico e tabelas), no mesmo formato do
 * relatório geral, para a mesma tela e o mesmo PDF. Só entra o que foi lançado; o gasto é uma
 * estimativa (quilos ÷ 60 × preço da saca).
 */
import { addDays, daysBetween } from "./gestation";
import {
  cornCost,
  FEEDS,
  millTotals,
  monthRange,
  SACA_KG,
  shiftMonth,
  weeksBetween,
  type MillDay,
} from "./feed-mill";
import { COVER_DAYS, purchases, sacasToBuy, type Silo } from "./feed-mill-silo";
import {
  brDate,
  fmtMoney,
  joinPt,
  type GeneralReport,
  type Highlight,
  type ReportBlock,
  type ReportSection,
  type ReportTable,
} from "./general-report";
import { generatedLine } from "./general-report-export";

/** Preço usado nas contas: o que a granja informou ou o indicador do dia. */
export type MillPrice = { value: number; date: string; source: "granja" | "cepea" };

export type MillReportInput = {
  days: Map<string, MillDay>;
  from: string;
  to: string;
  today: string;
  price: MillPrice | null;
  farmName: string;
  author: string;
  generatedAt: string;
  /** Lançamentos que ainda estão só neste aparelho (entram na conta). */
  waiting: number;
  /** Chegadas e contagem do silo, quando houver. */
  silo?: Silo;
};

const NUMBER = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const num = (n: number) => NUMBER.format(n);
const sacas = (kg: number) => num(kg / SACA_KG);
const sacasText = (kg: number) => `${sacas(kg)} ${sacas(kg) === "1" ? "saca" : "sacas"}`;
const plural = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
const brShort = (iso: string) => brDate(iso).slice(0, 5);
const weekday = (iso: string) =>
  new Date(`${iso}T12:00:00Z`)
    .toLocaleDateString("pt-BR", { weekday: "short", timeZone: "UTC" })
    .replace(".", "");
const right = (n: number) => Array<"right">(n).fill("right");
/** "dez/2026" */
const monthShort = (month: string) =>
  `${new Date(`${month}-15T12:00:00Z`)
    .toLocaleDateString("pt-BR", { month: "short", timeZone: "UTC" })
    .replace(".", "")}/${month.slice(0, 4)}`;

export const millReportFileName = (from: string, to: string) =>
  `milho-fabrica-de-racao-${from}-a-${to}.pdf`;

export function buildMillReport(r: MillReportInput): GeneralReport {
  const { days, from, to, price } = r;
  const length = daysBetween(from, to) + 1;
  const previous = { from: addDays(from, -length), to: addDays(from, -1) };

  const inRange = [...days.values()]
    .filter((d) => d.date >= from && d.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date));
  const withCorn = inRange.filter((d) => d.total > 0);
  const observed = inRange.filter((d) => d.obs);
  const totals = millTotals(days, from, to);
  const total = totals.total;
  const cost = (kg: number) => (price ? fmtMoney(cornCost(kg, price.value)) : "—");
  const share = (kg: number) => (total ? (kg / total) * 100 : 0);
  const bought = r.silo ? purchases(r.silo.moves, from, to) : null;
  // O saldo é o de hoje: só aparece se o período vai até hoje.
  const balance = to >= r.today ? (r.silo?.balance ?? null) : null;
  // Colunas de gasto só quando há preço.
  const costColumn = <T>(v: T): T[] => (price ? [v] : []);
  const byFeed = FEEDS.map((f) => ({ ...f, kg: totals.kg[f.key] ?? 0 }))
    .filter((f) => f.kg > 0)
    .sort((a, b) => b.kg - a.kg);

  const highlights: Highlight[] = total
    ? [
        { label: "Milho usado", value: `${num(total)} kg`, detail: `${sacasText(total)} de 60 kg` },
        {
          label: "Gasto estimado",
          value: cost(total),
          detail: price ? `saca a ${fmtMoney(price.value)}` : "preço não carregou",
        },
        {
          label: "Dias anotados",
          value: num(withCorn.length),
          detail: `de ${plural(length, "dia", "dias")} do período`,
        },
        {
          label: "Média por dia",
          value: `${num(total / withCorn.length)} kg`,
          detail: "nos dias anotados",
        },
      ]
    : [];

  const summary: ReportBlock[] = [];
  const when = from === to ? `Em ${brDate(from)}` : `De ${brDate(from)} a ${brDate(to)}`;
  if (!total) {
    summary.push({ kind: "p", text: `${when}, nenhum milho foi anotado na fábrica de ração.` });
  } else {
    const gasto = price
      ? ` O gasto estimado é de ${fmtMoney(cornCost(total, price.value))}, com a saca a ${fmtMoney(price.value)} (${
          price.source === "granja"
            ? `preço que a granja informou em ${brDate(price.date)}`
            : `indicador CEPEA/ESALQ de ${brDate(price.date)}`
        }).`
      : " O gasto não foi calculado porque o preço do milho não carregou.";
    summary.push({
      kind: "p",
      text: `${when}, a fábrica de ração usou ${num(total)} kg de milho (${sacasText(total)} de 60 kg), anotados em ${plural(withCorn.length, "dia", "dias")}.${gasto}`,
    });
    const top = byFeed[0]!;
    const peak = withCorn.reduce((a, b) => (b.total > a.total ? b : a));
    summary.push({
      kind: "p",
      text:
        `Onde foi mais milho: ${top.label}, com ${num(top.kg)} kg (${Math.round(share(top.kg))}% do total).` +
        (withCorn.length > 1
          ? ` O dia de maior uso foi ${brDate(peak.date)}, com ${num(peak.total)} kg.`
          : ""),
    });
    // Comparação só quando há anotação no período anterior de mesmo tamanho.
    const before = [...days.values()].filter(
      (d) => d.total > 0 && d.date >= previous.from && d.date <= previous.to,
    );
    if (before.length) {
      const kg = millTotals(days, previous.from, previous.to).total;
      const label = length === 1 ? "No dia anterior" : `Nos ${length} dias anteriores`;
      const range =
        length === 1 ? brDate(previous.from) : `${brDate(previous.from)} a ${brDate(previous.to)}`;
      summary.push({
        kind: "p",
        text: `${label} (${range}) foram anotados ${num(kg)} kg em ${plural(before.length, "dia", "dias")}.`,
      });
    }
  }
  if (bought?.kg) {
    const spent = bought.value
      ? ` As chegadas com preço somam ${fmtMoney(bought.value)}, média de ${fmtMoney(bought.avgSaca!)} a saca.`
      : "";
    summary.push({
      kind: "p",
      text: `No período chegaram ${num(bought.kg)} kg de milho (${sacasText(bought.kg)}).${spent}`,
    });
  }
  if (balance !== null) {
    const days = r.silo!.daysLeft;
    const lasts =
      balance > 0 && days !== null
        ? ` Com o uso médio, dá para uns ${plural(days, "dia", "dias")}.`
        : "";
    const buy = sacasToBuy(r.silo!);
    const missing = buy
      ? ` Para ${COVER_DAYS} dias, faltam cerca de ${plural(buy, "saca", "sacas")}${price ? ` (estimativa: ${fmtMoney(cornCost(buy * SACA_KG, price.value))})` : ""}.`
      : "";
    summary.push({
      kind: "p",
      text: `Silo: pelo que foi anotado, deve ter cerca de ${num(Math.max(0, balance))} kg hoje (contagem de ${brDate(r.silo!.count!.date)}).${lasts}${missing}`,
    });
  }
  if (r.waiting)
    summary.push({
      kind: "p",
      text: `Atenção: a conta inclui ${plural(r.waiting, "lançamento feito", "lançamentos feitos")} sem internet, que ainda ${r.waiting === 1 ? "não foi enviado" : "não foram enviados"}.`,
    });

  const sections: ReportSection[] = [{ id: "resumo", title: "Resumo", blocks: summary }];

  if (total) {
    const unused = FEEDS.filter((f) => !totals.kg[f.key]).map((f) => f.label);
    const feedTable: ReportTable = {
      title: "Quanto cada ração levou",
      header: ["Ração", "Quilos", "Sacas", "Do total", ...costColumn("Gasto estimado")],
      format: ["text", "text", "text", "pct", ...costColumn("text" as const)],
      align: ["left", ...right(price ? 4 : 3)],
      rows: byFeed.map((f) => [
        f.label,
        num(f.kg),
        sacas(f.kg),
        share(f.kg),
        ...costColumn(cost(f.kg)),
      ]),
      foot: [["Total", num(total), sacas(total), 100, ...costColumn(cost(total))]],
      note: unused.length ? `Sem milho anotado no período: ${joinPt(unused)}.` : undefined,
      empty: "Nenhum milho anotado no período.",
    };
    sections.push({
      id: "racao",
      title: "Milho por ração",
      blocks: [
        {
          kind: "bars",
          title: "Quilos por ração",
          items: byFeed.map((f) => ({
            label: f.label,
            value: f.kg,
            text: `${num(f.kg)} kg · ${Math.round(share(f.kg))}%`,
          })),
        },
        { kind: "table", table: feedTable },
      ],
    });

    // Período de mais de um mês (como "Este ano"): mês a mês, do primeiro ao último anotado.
    const months: { month: string; kg: number; n: number }[] = [];
    if (length > 31) {
      const last = withCorn.at(-1)!.date.slice(0, 7);
      for (let m = withCorn[0]!.date.slice(0, 7); m <= last; m = shiftMonth(m, 1)) {
        const range = monthRange(m);
        const kg = millTotals(
          days,
          range.from > from ? range.from : from,
          range.to < to ? range.to : to,
        ).total;
        months.push({ month: m, kg, n: withCorn.filter((d) => d.date.startsWith(m)).length });
      }
    }
    if (months.length > 1)
      sections.push({
        id: "meses",
        title: "Mês a mês",
        blocks: [
          {
            kind: "bars",
            title: "Quilos por mês",
            items: months.map((m) => ({
              label: monthShort(m.month),
              value: m.kg,
              text: m.n ? `${num(m.kg)} kg` : "sem anotação",
            })),
          },
          {
            kind: "table",
            table: {
              title: "Milho em cada mês",
              header: ["Mês", "Dias anotados", "Quilos", "Sacas", ...costColumn("Gasto estimado")],
              format: ["text", "int", "text", "text", ...costColumn("text" as const)],
              align: ["left", ...right(price ? 4 : 3)],
              rows: months.map((m) => [
                monthShort(m.month),
                m.n,
                m.n ? num(m.kg) : null,
                m.n ? sacas(m.kg) : null,
                ...costColumn(m.n ? cost(m.kg) : null),
              ]),
              foot: [
                ["Total", withCorn.length, num(total), sacas(total), ...costColumn(cost(total))],
              ],
              empty: "Nenhum milho anotado no período.",
            },
          },
        ],
      });

    const allWeeks = weeksBetween(from, to).map((w) => {
      const kg = millTotals(days, w.from, w.to).total;
      const n = withCorn.filter((d) => d.date >= w.from && d.date <= w.to).length;
      const label = w.from === w.to ? brShort(w.from) : `${brShort(w.from)} a ${brShort(w.to)}`;
      return { kg, n, label };
    });
    // Em vários meses, só do primeiro ao último lançamento (senão o ano vira uma lista de zeros).
    const first = allWeeks.findIndex((w) => w.n);
    const after = allWeeks.length - [...allWeeks].reverse().findIndex((w) => w.n);
    const weeks = length > 62 ? allWeeks.slice(first, after) : allWeeks;
    // Com uma semana só, a tabela repetiria o total.
    if (weeks.length > 1) {
      const blocks: ReportBlock[] = [];
      if (weeks.filter((w) => w.n).length > 1 && weeks.length <= 14)
        blocks.push({
          kind: "bars",
          title: "Quilos por semana",
          items: weeks.map((w) => ({
            label: w.label,
            value: w.kg,
            text: w.n ? `${num(w.kg)} kg` : "sem anotação",
          })),
        });
      blocks.push({
        kind: "table",
        table: {
          title: "Semana a semana (segunda a domingo)",
          header: ["Semana", "Dias anotados", "Quilos", "Sacas", ...costColumn("Gasto estimado")],
          format: ["text", "int", "text", "text", ...costColumn("text" as const)],
          align: ["left", ...right(price ? 4 : 3)],
          rows: weeks.map((w) => [
            w.label,
            w.n,
            w.n ? num(w.kg) : null,
            w.n ? sacas(w.kg) : null,
            ...costColumn(w.n ? cost(w.kg) : null),
          ]),
          foot: [["Total", withCorn.length, num(total), sacas(total), ...costColumn(cost(total))]],
          note:
            weeks.length < allWeeks.length
              ? "Semanas antes do primeiro e depois do último lançamento não aparecem."
              : undefined,
          empty: "Nenhum milho anotado no período.",
        },
      });
      sections.push({ id: "semanas", title: "Semana a semana", blocks });
    }

    // Folha como a do papel, só com as rações que foram usadas.
    const columns = FEEDS.filter((f) => totals.kg[f.key]);
    sections.push({
      id: "dias",
      title: "Folha dia a dia",
      blocks: [
        {
          kind: "table",
          table: {
            title: "Quilos de milho por dia",
            header: ["Dia", ...columns.map((f) => f.short), "Total"],
            format: Array<"text">(columns.length + 2).fill("text"),
            align: ["left", ...right(columns.length + 1)],
            rows: withCorn.map((d) => [
              `${brShort(d.date)} ${weekday(d.date)}`,
              ...columns.map((f) => (d.kg[f.key] ? num(d.kg[f.key]!) : null)),
              num(d.total),
            ]),
            foot: [["Total", ...columns.map((f) => num(totals.kg[f.key]!)), num(total)]],
            note: "Dias sem anotação não aparecem.",
            empty: "Nenhum milho anotado no período.",
          },
        },
      ],
    });
  }

  if (bought?.kg) {
    const rows = [...bought.list].reverse();
    sections.push({
      id: "compras",
      title: "Milho que chegou",
      blocks: [
        {
          kind: "table",
          table: {
            title: "Chegadas do período",
            header: ["Dia", "Quilos", "Sacas", "Preço da saca", "Valor"],
            format: ["text", "text", "text", "text", "text"],
            align: ["left", ...right(4)],
            rows: rows.map((m) => [
              brDate(m.date),
              num(m.kg),
              sacas(m.kg),
              m.price ? fmtMoney(m.price) : null,
              m.price ? fmtMoney(cornCost(m.kg, m.price)) : null,
            ]),
            foot: [
              [
                "Total",
                num(bought.kg),
                sacas(bought.kg),
                bought.avgSaca ? fmtMoney(bought.avgSaca) : "—",
                bought.value ? fmtMoney(bought.value) : "—",
              ],
            ],
            note: bought.unpricedKg
              ? `${num(bought.unpricedKg)} kg chegaram sem preço informado e ficam fora do valor.`
              : undefined,
            empty: "Nenhuma chegada anotada no período.",
          },
        },
      ],
    });
  }

  if (observed.length)
    sections.push({
      id: "observacoes",
      title: "Observações",
      blocks: [{ kind: "list", items: observed.map((d) => `${brDate(d.date)}: ${d.obs}`) }],
    });

  if (total && price)
    sections.push({
      id: "preco",
      title: "Sobre o preço e o cálculo",
      blocks: [
        {
          kind: "p",
          text: "Gasto estimado = quilos ÷ 60 × preço da saca de 60 kg. O mesmo preço vale para o período todo, até nos dias mais antigos, por isso não é o valor das notas de compra.",
        },
        {
          kind: "p",
          text:
            price.source === "granja"
              ? `Preço usado: ${fmtMoney(price.value)} a saca, informado pela granja em ${brDate(price.date)}.`
              : `Preço usado: ${fmtMoney(price.value)} a saca, indicador do milho CEPEA/ESALQ (Campinas) de ${brDate(price.date)}. Fonte: CEPEA/ESALQ-USP, cepea.org.br (licença CC BY-NC 4.0).`,
        },
      ],
    });

  return {
    title: "Milho da fábrica de ração",
    farmName: r.farmName,
    from,
    to,
    days: length,
    previous,
    today: r.today,
    generatedAt: r.generatedAt,
    author: r.author,
    highlights,
    sections,
    hasData: total > 0 || observed.length > 0 || !!bought?.kg,
    headerLines: [
      `Período: ${brDate(from)} a ${brDate(to)} (${plural(length, "dia", "dias")})`,
      generatedLine({ generatedAt: r.generatedAt, author: r.author }),
    ],
    headerLabel: "Milho da fábrica de ração",
    signatures: ["Responsável pela fábrica de ração", "Responsável pela granja"],
    footerNote: "Quilos lançados no sistema; gasto estimado",
  };
}
