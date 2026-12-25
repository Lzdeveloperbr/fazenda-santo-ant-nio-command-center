import type { Cell } from "@/lib/export";
import {
  fmtCell,
  type ColFormat,
  type GeneralReport,
  type ReportBlock,
  type ReportTable,
} from "@/lib/farm/general-report";
import { generatedLine, reportHeaderLines } from "@/lib/farm/general-report-export";
import { LogoMark } from "@/components/farm/Logo";

/**
 * Relatório geral como folha de papel (mesmo conteúdo do PDF). Cores fixas de documento,
 * para ficar igual no tema claro e no escuro e na impressão.
 */
export function GeneralReportView({ report: r }: { report: GeneralReport }) {
  const [period, ...more] = reportHeaderLines(r);
  const signatures = r.signatures ?? ["Responsável pela granja", "Médico-veterinário responsável"];
  return (
    <article className="greport-paper mx-auto w-full max-w-[210mm] rounded-2xl border border-neutral-200 bg-white px-4 py-5 text-[15px] leading-relaxed text-neutral-900 shadow-sm sm:px-9 sm:py-9">
      <div className="greport-band -mx-4 -mt-5 mb-5 h-2 rounded-t-2xl bg-[#1b4d34] sm:-mx-9 sm:-mt-9" />
      <header className="flex items-start gap-3 border-b-2 border-[#1b4d34] pb-4">
        <LogoMark className="h-12 w-12 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-bold uppercase tracking-wider text-[#1b4d34]">{r.farmName}</p>
          <h1 className="text-2xl font-bold leading-tight sm:text-3xl">{r.title}</h1>
          <p className="mt-1 font-semibold text-neutral-800">{period}</p>
          {more.map((line) => (
            <p key={line} className="text-sm text-neutral-600">
              {line}
            </p>
          ))}
        </div>
      </header>

      {r.highlights.length > 0 && (
        <section aria-label="Destaques" className="mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          {r.highlights.map((h) => (
            <div key={h.label} className="greport-box rounded-xl bg-[#dff5e7] px-3 py-2.5">
              <p className="text-[13px] leading-tight text-neutral-600">{h.label}</p>
              <p
                className={`mt-1 whitespace-nowrap font-bold leading-tight text-[#1b4d34] tabular-nums ${h.value.length > 12 ? "text-lg" : h.value.length > 8 ? "text-xl" : "text-2xl"}`}
              >
                {h.value}
              </p>
              <p className="text-xs text-neutral-600">{h.detail}</p>
            </div>
          ))}
        </section>
      )}

      {r.sections.map((s) => (
        <section key={s.id} className="greport-section mt-8">
          <h2 className="border-b border-neutral-300 pb-1.5 text-xl font-bold text-[#1b4d34]">
            {s.title}
          </h2>
          <div className="mt-3 space-y-3">
            {s.blocks.map((b, i) => (
              <Block key={i} block={b} />
            ))}
          </div>
        </section>
      ))}

      <section aria-label="Assinaturas" className="greport-sign mt-14 grid grid-cols-2 gap-8 text-center text-sm text-neutral-600">
        {signatures.map((name) => (
          <div key={name} className="border-t border-neutral-500 pt-1.5">
            {name}
          </div>
        ))}
      </section>
      <p className="mt-8 border-t border-neutral-200 pt-2 text-xs text-neutral-500">
        {r.farmName} · {r.footerNote ?? "Somente dados lançados no sistema"} · {generatedLine(r)}
      </p>
    </article>
  );
}

function Block({ block: b }: { block: ReportBlock }) {
  if (b.kind === "p") return <p className="text-neutral-800">{b.text}</p>;
  if (b.kind === "list")
    return (
      <ul className="list-disc space-y-1 pl-5 text-neutral-800">
        {b.items.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ul>
    );
  if (b.kind === "bars") return <Bars title={b.title} items={b.items} />;
  return <Table t={b.table} />;
}

function Bars({ title, items }: Omit<Extract<ReportBlock, { kind: "bars" }>, "kind">) {
  const max = Math.max(0, ...items.map((i) => i.value)) || 1;
  return (
    <figure className="greport-table pt-1">
      <figcaption className="mb-2 text-base font-bold text-neutral-900">{title}</figcaption>
      {/* Uma grade só (subgrid): as barras começam e terminam alinhadas, sem sair da folha. */}
      <ul className="grid grid-cols-[auto_1fr_auto] gap-x-2 gap-y-2">
        {items.map((i) => (
          <li key={i.label} className="col-span-3 grid grid-cols-subgrid items-center text-sm">
            <span>{i.label}</span>
            <span className="min-w-0">
              {i.value > 0 && (
                <span
                  aria-hidden="true"
                  className="block h-4 rounded bg-[#1b4d34]"
                  style={{ width: `${Math.max(2, (i.value / max) * 100)}%` }}
                />
              )}
            </span>
            <span
              className={`whitespace-nowrap text-right tabular-nums ${i.value > 0 ? "font-semibold" : "italic text-neutral-500"}`}
            >
              {i.text}
            </span>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** Total: vazio fica em branco; nas linhas comuns, vazio é "—" (sem registro). */
const footCell = (v: Cell, f: ColFormat) =>
  v === null || v === undefined || v === "" ? "" : fmtCell(v, f);

function Table({ t }: { t: ReportTable }) {
  const right = t.header.map(
    (_, i) => (t.align?.[i] ?? (t.format[i] === "text" ? "left" : "right")) === "right",
  );
  // Números e valores em R$ não quebram no meio ("R$" de um lado e o valor do outro).
  const cls = (i: number) =>
    `px-2.5 py-2 ${right[i] ? "whitespace-nowrap text-right tabular-nums" : "text-left"}`;
  return (
    <figure className="greport-table pt-1">
      <figcaption className="mb-1.5 text-base font-bold text-neutral-900">{t.title}</figcaption>
      {t.rows.length === 0 ? (
        <p className="rounded-lg border border-dashed border-neutral-300 px-3 py-2.5 text-sm italic text-neutral-600">
          {t.empty}
        </p>
      ) : (
        <div
          className="greport-scroll overflow-x-auto rounded-lg border border-neutral-300"
          role="region"
          aria-label={t.title}
          tabIndex={0}
        >
          <table
            className="w-full border-collapse text-sm"
            // No celular, tabela larga rola para o lado em vez de espremer as colunas.
            style={t.header.length > 4 ? { minWidth: `${t.header.length * 88}px` } : undefined}
          >
            <thead>
              <tr className="bg-[#1b4d34] text-white">
                {t.header.map((h, i) => (
                  <th key={i} scope="col" className={`${cls(i)} whitespace-nowrap font-semibold`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {t.rows.map((row, i) =>
                Array.isArray(row) ? (
                  <tr key={i} className="border-t border-neutral-200 even:bg-neutral-50">
                    {t.header.map((_, j) => (
                      <td key={j} className={cls(j)}>
                        {fmtCell(row[j], t.format[j] ?? "text")}
                      </td>
                    ))}
                  </tr>
                ) : (
                  <tr key={i} className="border-t border-neutral-200 bg-[#e8f1eb]">
                    <th
                      scope="rowgroup"
                      colSpan={t.header.length}
                      className="px-2.5 py-1.5 text-left font-bold text-[#1b4d34]"
                    >
                      {row.group}
                    </th>
                  </tr>
                ),
              )}
            </tbody>
            {t.foot?.length ? (
              <tfoot>
                {t.foot.map((row, i) => (
                  <tr key={i} className="border-t-2 border-neutral-300 bg-[#dff5e7] font-bold">
                    {t.header.map((_, j) => (
                      <td key={j} className={cls(j)}>
                        {footCell(row[j], t.format[j] ?? "text")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tfoot>
            ) : null}
          </table>
        </div>
      )}
      {t.note && <p className="mt-1.5 text-[13px] italic text-neutral-600">{t.note}</p>}
    </figure>
  );
}

/** CSS de impressão: só a folha do relatório, A4 em pé, sem cortar linhas de tabela. */
export const GENERAL_REPORT_PRINT_CSS = `@media print {
  @page { size: A4 portrait; margin: 12mm; }
  body * { visibility: hidden !important; }
  .greport-paper, .greport-paper * { visibility: visible !important; }
  .greport-paper { position: absolute !important; left: 0 !important; top: 0 !important; width: 100% !important; max-width: none !important; border: 0 !important; border-radius: 0 !important; box-shadow: none !important; padding: 0 !important; font-size: 12.5px !important; }
  .greport-band { display: none !important; }
  .greport-paper, .greport-paper * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  .greport-scroll { overflow: visible !important; }
  .greport-paper table { font-size: 11.5px !important; min-width: 0 !important; }
  .greport-paper tr, .greport-box, .greport-sign { break-inside: avoid; }
  .greport-paper h2, .greport-paper figcaption { break-after: avoid; }
  .no-print { display: none !important; }
}`;
