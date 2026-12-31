import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { AlertTriangle, ClipboardCheck, Trash2, Truck } from "lucide-react";
import { Field, FormDialog, SubmitRow } from "@/components/farm/FormDialog";
import { useSaveMill } from "@/components/farm/useMillSheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtNum } from "@/lib/farm";
import {
  cornCost,
  MAX_SILO_KG,
  millRecord,
  monthRange,
  SACA_KG,
  type MillDay,
  type MillEntry,
} from "@/lib/farm/feed-mill";
import {
  COVER_DAYS,
  isLow,
  purchases,
  sacasToBuy,
  siloStatus,
  type SiloMove,
} from "@/lib/farm/feed-mill-silo";
import { addDays } from "@/lib/farm/gestation";
import { brMoney, parseMoneyBR } from "@/lib/numbers";

const ddmm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const reais = (n: number) => `R$ ${brMoney(n)}`;
const sacas = (kg: number) => `${fmtNum(kg / SACA_KG, 1)} sacas`;
const moveLabel = (m: SiloMove) =>
  `${m.type === "chegada" ? "Chegou" : "Contagem"} ${fmtNum(m.kg)} kg em ${ddmm(m.date)}`;

/** Quanto milho tem no silo, para quantos dias dá e as chegadas e contagens. */
export function MillSilo({
  entries,
  days,
  today,
  price,
  loading,
}: {
  entries: MillEntry[];
  days: Map<string, MillDay>;
  today: string;
  /** Preço da saca usado nas contas (null: não carregou). */
  price: number | null;
  loading: boolean;
}) {
  const silo = siloStatus(entries, days, today);
  const buy = sacasToBuy(silo);
  const month = monthRange(today.slice(0, 7));
  const bought = purchases(silo.moves, month.from, month.to);
  const [all, setAll] = useState(false);
  const moves = all ? silo.moves : silo.moves.slice(0, 3);
  const low = isLow(silo);

  return (
    <section className="panel space-y-3 p-4" aria-label="Silo de milho">
      <div>
        <p className="eyebrow">Silo de milho</p>
        {loading ? (
          <p className="mt-1 text-3xl font-bold">…</p>
        ) : silo.balance === null ? (
          <p className="mt-1 text-sm">
            Conte o milho do silo uma vez. Depois o app desconta o que a fábrica usa e soma o que
            chegar, e avisa quando estiver acabando.
          </p>
        ) : (
          <>
            <p className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="text-3xl font-bold tabular-nums">
                ≈ {fmtNum(Math.max(0, silo.balance))} kg
              </span>
              <span className="text-sm text-muted-foreground tabular-nums">
                {sacas(Math.max(0, silo.balance))}
              </span>
            </p>
            {silo.daysLeft !== null && silo.balance > 0 && (
              <p className="mt-1 text-base font-semibold">
                Dá para uns {silo.daysLeft} {silo.daysLeft === 1 ? "dia" : "dias"} (até{" "}
                {ddmm(addDays(today, silo.daysLeft))})
              </p>
            )}
            {buy !== null && (
              <p className="mt-1 text-sm">
                {buy === 0 ? (
                  `O que tem no silo cobre os próximos ${COVER_DAYS} dias.`
                ) : (
                  <>
                    Para {COVER_DAYS} dias, faltam cerca de{" "}
                    <strong className="tabular-nums">
                      {fmtNum(buy)} {buy === 1 ? "saca" : "sacas"}
                    </strong>
                    {price ? (
                      <>
                        {" "}
                        <span className="whitespace-nowrap">
                          (≈ {reais(cornCost(buy * SACA_KG, price))})
                        </span>
                      </>
                    ) : null}
                    .
                  </>
                )}
              </p>
            )}
            <p className="mt-1 text-xs text-muted-foreground">
              Contagem de {ddmm(silo.count!.date)}: {fmtNum(silo.count!.kg)} kg · chegou{" "}
              {fmtNum(silo.arrivedSince)} kg · usado {fmtNum(silo.usedSince)} kg.
              {silo.avgPerDay
                ? ` Uso médio: ${fmtNum(silo.avgPerDay)} kg por dia.`
                : " Para saber quantos dias dá, anote o milho usado por pelo menos uma semana."}
            </p>
          </>
        )}
      </div>

      {low && (
        <p className="flex items-start gap-2 rounded-xl border border-amber-500/50 bg-amber-500/10 p-3 text-sm font-semibold">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          {silo.balance! <= 0
            ? "Pelas anotações o milho já acabou. Se ainda tem, conte o silo de novo."
            : "O milho está acabando: hora de pedir mais."}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        <FormDialog
          title="Chegou milho"
          trigger={
            <Button type="button" variant="outline" className="h-11" disabled={loading}>
              <Truck className="mr-1 h-4 w-4" />
              Chegou milho
            </Button>
          }
        >
          {(close) => <ArrivalForm today={today} moves={silo.moves} onDone={close} />}
        </FormDialog>
        <FormDialog
          title="Contar o silo"
          trigger={
            <Button type="button" variant="outline" className="h-11" disabled={loading}>
              <ClipboardCheck className="mr-1 h-4 w-4" />
              Contar o silo
            </Button>
          }
        >
          {(close) => <CountForm today={today} onDone={close} />}
        </FormDialog>
      </div>

      {bought.kg > 0 && (
        <p className="text-sm">
          Comprado neste mês: <strong>{fmtNum(bought.kg)} kg</strong> ({sacas(bought.kg)})
          {bought.value > 0 && (
            <>
              {" "}
              · {reais(bought.value)}, média {reais(bought.avgSaca!)} a saca
              {bought.unpricedKg > 0 ? ` (${fmtNum(bought.unpricedKg)} kg sem preço)` : ""}
            </>
          )}
          .
        </p>
      )}

      {moves.length > 0 && (
        <ul className="divide-y divide-border border-t border-border text-sm">
          {moves.map((m) => (
            <MoveRow key={m.id} move={m} today={today} />
          ))}
        </ul>
      )}
      {silo.moves.length > 3 && (
        <Button type="button" variant="ghost" className="h-11 w-full" onClick={() => setAll(!all)}>
          {all ? "Mostrar menos" : `Ver todos os ${silo.moves.length} lançamentos`}
        </Button>
      )}
    </section>
  );
}

function MoveRow({ move, today }: { move: SiloMove; today: string }) {
  const saveMill = useSaveMill();
  const [busy, setBusy] = useState(false);
  return (
    <li className="flex items-center justify-between gap-2 py-1">
      <span className="min-w-0 py-1">
        <span className="font-semibold">{ddmm(move.date)}</span>{" "}
        {move.type === "chegada" ? "Chegou" : "Contagem"}{" "}
        <span className="tabular-nums">{fmtNum(move.kg)} kg</span>
        {move.price ? (
          <span className="text-muted-foreground"> · {reais(move.price)} a saca</span>
        ) : null}
        {move.before ? <span className="text-muted-foreground"> · antes da ração</span> : null}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="h-11 w-11 shrink-0"
        aria-label={`Apagar: ${moveLabel(move)}`}
        disabled={busy}
        onClick={async () => {
          if (!window.confirm(`Apagar "${moveLabel(move)}"? Use só para corrigir um erro.`)) return;
          setBusy(true);
          await saveMill(
            millRecord({ date: today, at: new Date().toISOString(), cancels: move.id }),
            "Apagar lançamento do silo",
            "Lançamento apagado.",
          );
          setBusy(false);
        }}
      >
        <Trash2 className="h-4 w-4" />
      </Button>
    </li>
  );
}

type Unit = "kg" | "sacas";

/** Quantidade em quilos ou sacas, mostrando a conversão para conferir. */
function AmountField({
  label,
  value,
  unit,
  onValue,
  onUnit,
}: {
  label: string;
  value: string;
  unit: Unit;
  onValue: (v: string) => void;
  onUnit: (u: Unit) => void;
}) {
  const kg = toKg(value, unit);
  return (
    <div className="space-y-2">
      <Field label={label}>
        <Input
          inputMode="decimal"
          autoFocus
          autoComplete="off"
          value={value}
          onChange={(e) => onValue(e.target.value)}
          placeholder={unit === "kg" ? "ex.: 6000" : "ex.: 100"}
          className="h-12 text-lg tabular-nums"
        />
      </Field>
      <div className="flex gap-2" role="group" aria-label="Unidade">
        {(["kg", "sacas"] as const).map((u) => (
          <button
            key={u}
            type="button"
            aria-pressed={unit === u}
            onClick={() => onUnit(u)}
            className={`min-h-11 flex-1 rounded-full border px-4 text-sm font-semibold ${unit === u ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card"}`}
          >
            {u === "kg" ? "Quilos" : "Sacas de 60 kg"}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted-foreground tabular-nums" aria-live="polite">
        {kg === null || Number.isNaN(kg)
          ? " "
          : unit === "kg"
            ? `= ${sacas(kg)}`
            : `= ${fmtNum(kg)} kg`}
      </p>
    </div>
  );
}

function toKg(raw: string, unit: Unit) {
  const n = parseMoneyBR(raw);
  return n === null || Number.isNaN(n)
    ? n
    : Math.round((unit === "kg" ? n : n * SACA_KG) * 100) / 100;
}

function checkAmount(kg: number | null, allowZero: boolean) {
  if (kg !== null && kg <= MAX_SILO_KG && (allowZero ? kg >= 0 : kg > 0)) return true;
  toast.error(
    kg !== null && kg > MAX_SILO_KG
      ? "É milho demais para um lançamento. Confira se é quilo ou saca."
      : "Digite a quantidade, só números, ex.: 6000.",
  );
  return false;
}

function DateField({
  value,
  today,
  onChange,
}: {
  value: string;
  today: string;
  onChange: (v: string) => void;
}) {
  return (
    <Field label="Dia">
      <Input
        type="date"
        value={value}
        max={today}
        required
        className="h-12 text-lg"
        onChange={(e) => onChange(e.target.value)}
      />
    </Field>
  );
}

function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  children: string;
}) {
  return (
    <label className="flex min-h-11 items-center gap-3 text-sm">
      <input
        type="checkbox"
        className="h-5 w-5 shrink-0 accent-[var(--primary)]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{children}</span>
    </label>
  );
}

function ArrivalForm({
  today,
  moves,
  onDone,
}: {
  today: string;
  moves: SiloMove[];
  onDone: () => void;
}) {
  const saveMill = useSaveMill();
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<Unit>("kg");
  const [price, setPrice] = useState("");
  const [usePrice, setUsePrice] = useState(true);
  const [counted, setCounted] = useState(false);
  const [busy, setBusy] = useState(false);
  // Se o silo foi contado no mesmo dia, o milho pode já estar na contagem.
  const sameDayCount = moves.some((m) => m.type === "contagem" && m.date === date);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const kg = toKg(amount, unit);
    if (!checkAmount(Number.isNaN(kg) ? null : kg, false)) return;
    const paid = parseMoneyBR(price);
    if (paid !== null && !(paid > 0 && paid <= 1000)) {
      toast.error("Digite o preço de uma saca de 60 kg, ex.: 65,50.");
      return;
    }
    if (!date || date > today) {
      toast.error("Escolha um dia até hoje.");
      return;
    }
    setBusy(true);
    const ok = await saveMill(
      millRecord({
        date,
        at: new Date().toISOString(),
        arrival: {
          kg: kg!,
          ...(paid === null ? {} : { price: paid }),
          ...(sameDayCount && counted ? { counted: true } : {}),
        },
        ...(paid !== null && usePrice ? { price: paid } : {}),
      }),
      `Chegada de milho · ${ddmm(date)}`,
      `Chegada de ${fmtNum(kg!)} kg anotada.`,
    );
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <form className="space-y-4" onSubmit={(e) => void submit(e)}>
      <DateField value={date} today={today} onChange={setDate} />
      <AmountField
        label="Quanto chegou"
        value={amount}
        unit={unit}
        onValue={setAmount}
        onUnit={setUnit}
      />
      <Field label="Preço da saca de 60 kg (R$), se souber">
        <Input
          inputMode="decimal"
          autoComplete="off"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
          placeholder="ex.: 65,50"
          className="h-12 text-lg"
        />
      </Field>
      {price.trim() && (
        <Check checked={usePrice} onChange={setUsePrice}>
          Usar este preço para calcular os gastos
        </Check>
      )}
      {sameDayCount && (
        <Check checked={counted} onChange={setCounted}>
          Este milho já estava na contagem do silo deste dia
        </Check>
      )}
      <SubmitRow busy={busy} />
    </form>
  );
}

function CountForm({ today, onDone }: { today: string; onDone: () => void }) {
  const saveMill = useSaveMill();
  const [date, setDate] = useState(today);
  const [amount, setAmount] = useState("");
  const [unit, setUnit] = useState<Unit>("kg");
  const [before, setBefore] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const kg = toKg(amount, unit);
    if (!checkAmount(Number.isNaN(kg) ? null : kg, true)) return;
    if (!date || date > today) {
      toast.error("Escolha um dia até hoje.");
      return;
    }
    setBusy(true);
    const ok = await saveMill(
      millRecord({
        date,
        at: new Date().toISOString(),
        silo: { kg: kg!, ...(before ? { before: true } : {}) },
      }),
      `Contagem do silo · ${ddmm(date)}`,
      `Silo anotado com ${fmtNum(kg!)} kg.`,
    );
    setBusy(false);
    if (ok) onDone();
  }

  return (
    <form className="space-y-4" onSubmit={(e) => void submit(e)}>
      <DateField value={date} today={today} onChange={setDate} />
      <AmountField
        label="Quanto tem no silo"
        value={amount}
        unit={unit}
        onValue={setAmount}
        onUnit={setUnit}
      />
      <Check checked={before} onChange={setBefore}>
        Contei antes de fazer a ração deste dia
      </Check>
      <p className="text-xs text-muted-foreground">
        Pode ser um valor aproximado. Se contar de novo, vale a contagem mais recente.
      </p>
      <SubmitRow busy={busy} />
    </form>
  );
}
