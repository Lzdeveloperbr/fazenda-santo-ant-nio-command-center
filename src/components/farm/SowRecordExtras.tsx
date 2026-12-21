import { useQuery, useQueryClient } from "@tanstack/react-query";
import { blockedLoad } from "@/lib/load-state";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Archive, ArchiveRestore, Camera, History, QrCode, Trash2, UserRound } from "lucide-react";
import QRCode from "qrcode";
import { supabase } from "@/integrations/supabase/client";
import { Empty, SectionTitle } from "@/components/farm/Kpi";
import { FormDialog, Field } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  heatDetectionsQuery,
  sowConditionQuery,
  diagnosesQuery,
  fmtDate,
  gestationEventsQuery,
  LITTER_EVENT_LABEL,
  profilesQuery,
  SOW_EVENT_LABEL,
  type Litter,
  type LitterEvent,
  type Sow,
  type SowEvent,
  type Breeding,
} from "@/lib/farm";
import {
  buildSowTimeline,
  TIMELINE_KIND_LABEL,
  timelineAuthor,
  type TimelineKind,
} from "@/lib/farm/sow-profile";
import { usePermissions } from "@/lib/access";
import { friendlyError } from "@/lib/errors";

const MAX_PHOTO = 5 * 1024 * 1024;

/** QR Code com o endereço da ficha: ao ler no celular, abre esta matriz. */
export function SowQrCode({ sow }: { sow: Sow }) {
  const [svg, setSvg] = useState<string | null>(null);
  useEffect(() => {
    const url = `${window.location.origin}/matrizes/${sow.id}`;
    QRCode.toString(url, { type: "svg", margin: 1, errorCorrectionLevel: "M" }).then(setSvg, () =>
      setSvg(null),
    );
  }, [sow.id]);
  if (!svg) return null;
  return (
    <figure className="w-28 shrink-0 text-center">
      {/* SVG gerado localmente pela biblioteca a partir do endereço da ficha. */}
      <div
        className="rounded-lg bg-white p-1.5"
        aria-label={`QR Code da matriz ${sow.ear_tag}`}
        role="img"
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <figcaption className="mt-1 flex items-center justify-center gap-1 text-[.65rem] text-muted-foreground">
        <QrCode className="h-3 w-3" />
        Abre esta ficha
      </figcaption>
    </figure>
  );
}

export function SowPhoto({ sow }: { sow: Sow }) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const input = useRef<HTMLInputElement>(null);
  const camera = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => { setImageError(false); }, [sow.photo_path]);
  const photo = useQuery({
    queryKey: ["sow-photo", sow.photo_path],
    enabled: !!sow.photo_path,
    staleTime: 50 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from("sow-photos")
        .createSignedUrl(sow.photo_path!, 3600);
      if (error) throw error;
      return data.signedUrl;
    },
  });

  async function upload(file: File) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Use foto JPG, PNG ou WebP.");
      return;
    }
    if (file.size > MAX_PHOTO) {
      toast.error("A foto deve ter no máximo 5 MB.");
      return;
    }
    setBusy(true);
    const ext = file.type === "image/png" ? "png" : file.type === "image/webp" ? "webp" : "jpg";
    const path = `${sow.id}/${crypto.randomUUID()}.${ext}`;
    const up = await supabase.storage
      .from("sow-photos")
      .upload(path, file, { contentType: file.type, upsert: false });
    if (up.error) {
      setBusy(false);
      {
        toast.error(`Foto não enviada: ${friendlyError(up.error)}`);
        return;
      }
    }
    const { error } = await supabase.from("sows").update({ photo_path: path }).eq("id", sow.id);
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success("Foto salva no servidor.");
    await qc.invalidateQueries({ queryKey: ["sows"] });
  }

  async function removeLink() {
    setBusy(true);
    const { error } = await supabase.from("sows").update({ photo_path: null }).eq("id", sow.id);
    setBusy(false);
    if (error) {
      toast.error(friendlyError(error));
      return;
    }
    toast.success("Foto desvinculada da ficha (o arquivo anterior fica guardado).");
    await qc.invalidateQueries({ queryKey: ["sows"] });
  }

  return (
    <div className="w-28 shrink-0">
      <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/50">
        {photo.data && !imageError ? (
          <button type="button" className="h-full w-full" onClick={() => setExpanded(true)} aria-label={`Ampliar foto da matriz ${sow.ear_tag}`}>
            <img src={photo.data} alt={`Foto da matriz ${sow.ear_tag}`} width={112} height={112} onError={() => setImageError(true)} className="h-full w-full object-cover" />
          </button>
        ) : photo.isFetching && sow.photo_path ? (
          <p className="text-xs text-muted-foreground" role="status">Carregando foto…</p>
        ) : photo.isError || imageError ? (
          <button type="button" className="min-h-11 p-2 text-xs text-destructive" onClick={() => { setImageError(false); void photo.refetch(); }}>Tentar carregar foto</button>
        ) : (
          <Camera className="h-8 w-8 text-muted-foreground" aria-hidden />
        )}
      </div>
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
          <DialogTitle>Foto da matriz {sow.ear_tag}</DialogTitle>
          <DialogDescription>Foto cadastrada na ficha. O acesso é privado.</DialogDescription>
          {photo.data && <img src={photo.data} alt={`Foto ampliada da matriz ${sow.ear_tag}`} width={640} height={640} className="max-h-[65dvh] w-full rounded-lg object-contain" />}
        </DialogContent>
      </Dialog>
      {perms?.canWrite && (
        <div className="no-print mt-1 space-y-1">
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            aria-label="Selecionar foto da galeria"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) void upload(f);
            }}
          />
          <input ref={camera} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" aria-label="Capturar foto da matriz" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void upload(f); }} />
          <Button
            size="sm"
            variant="outline"
            className="min-h-11 w-full px-2 text-xs"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            {busy ? "Enviando…" : "Escolher foto"}
          </Button>
          <Button size="sm" variant="outline" className="min-h-11 w-full px-2 text-xs" disabled={busy} onClick={() => camera.current?.click()}><Camera className="mr-1 h-3.5 w-3.5" /> Tirar foto</Button>
          <p className="text-[10px] text-muted-foreground">JPG, PNG ou WebP · até 5 MB</p>
          {sow.photo_path && (
            <Button
              size="sm"
              variant="ghost"
              className="min-h-11 w-full px-2 text-xs"
              disabled={busy}
              onClick={removeLink}
              aria-label="Desvincular foto"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Desvincular
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

/** Exclusão lógica: some de listas e indicadores, mas a ficha e o histórico continuam. */
export function ArchiveSowButton({ sow }: { sow: Sow }) {
  const qc = useQueryClient();
  const perms = usePermissions();
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  if (!perms?.canDelete) return null;

  if (sow.archived_at)
    return (
      <Button
        variant="outline"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          const { error } = await supabase
            .from("sows")
            .update({ archived_at: null })
            .eq("id", sow.id);
          setBusy(false);
          if (error) {
            toast.error(friendlyError(error));
            return;
          }
          toast.success("Cadastro reativado.");
          await qc.invalidateQueries({ queryKey: ["sows"] });
        }}
      >
        <ArchiveRestore className="mr-2 h-4 w-4" />
        Reativar cadastro
      </Button>
    );

  return (
    <FormDialog
      title={`Arquivar cadastro · ${sow.ear_tag}`}
      trigger={
        <Button variant="outline">
          <Archive className="mr-2 h-4 w-4" />
          Arquivar
        </Button>
      }
    >
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (reason.trim().length < 3) {
              toast.error("Informe o motivo.");
              return;
            }
            setBusy(true);
            const { error } = await supabase
              .from("sows")
              .update({ archived_at: new Date().toISOString(), archived_reason: reason.trim() })
              .eq("id", sow.id);
            setBusy(false);
            if (error) {
              toast.error(friendlyError(error));
              return;
            }
            toast.success(
              "Cadastro arquivado. A ficha continua acessível em Matrizes › Cadastros arquivados.",
            );
            await qc.invalidateQueries({ queryKey: ["sows"] });
            close();
          }}
        >
          <p className="text-sm text-muted-foreground">
            Use para cadastro duplicado ou feito por engano. A matriz sai das listas e dos
            indicadores do plantel, mas nada é apagado. Se ela saiu do plantel de verdade, registre
            descarte, morte ou transferência.
          </p>
          <Field label="Motivo *">
            <Textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              required
            />
          </Field>
          <Button type="submit" className="h-11 w-full" disabled={busy}>
            {busy ? "Arquivando…" : "Arquivar cadastro"}
          </Button>
        </form>
      )}
    </FormDialog>
  );
}

const KIND_TONE: Record<TimelineKind, string> = {
  cio: "bg-info/15 text-info",
  condicao: "bg-muted text-muted-foreground",
  cobertura: "bg-info/15 text-info",
  diagnostico: "bg-info/15 text-info",
  gestacao: "bg-warn/15 text-warn",
  parto: "bg-primary/15 text-primary",
  leitegada: "bg-muted text-muted-foreground",
  desmame: "bg-primary/15 text-primary",
  evento: "bg-muted text-muted-foreground",
  vacina: "bg-accent text-accent-foreground",
  medicamento: "bg-accent text-accent-foreground",
  sanidade: "bg-accent text-accent-foreground",
};

export function SowTimeline({
  sow,
  breedings,
  litters,
  litterEvents,
  sowEvents,
}: {
  sow: Sow;
  breedings: Breeding[];
  litters: Litter[];
  litterEvents: LitterEvent[];
  sowEvents: SowEvent[];
}) {
  const diagnoses = useQuery(diagnosesQuery);
  const gestation = useQuery(gestationEventsQuery);
  // Mesmas chaves da seção sanitária da ficha: reaproveita o cache.
  const vaccines = useQuery({
    queryKey: ["vaccination_records", "sow", sow.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("vaccination_records")
        .select("*")
        .eq("sow_id", sow.id)
        .order("vaccination_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const meds = useQuery({
    queryKey: ["medication_records", "sow", sow.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("medication_records")
        .select("*")
        .eq("sow_id", sow.id)
        .order("administration_start", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const heats = useQuery({ ...heatDetectionsQuery, retry: false });
  const conditions = useQuery({ ...sowConditionQuery, retry: false });
  const profiles = useQuery(profilesQuery);
  const names = new Map((profiles.data ?? []).map((p) => [p.id, p.display_name]));
  const nameOf = (id: string) => names.get(id) ?? null;
  const [filter, setFilter] = useState<TimelineKind | "">("");
  const litterIds = new Set(litters.map((l) => l.id));
  const items = buildSowTimeline({
    breedings,
    diagnoses: (diagnoses.data ?? []).filter((d) => d.sow_id === sow.id),
    gestationEvents: (gestation.data ?? []).filter((g) => g.sow_id === sow.id),
    litters,
    litterEvents: litterEvents.filter((e) => litterIds.has(e.litter_id)),
    sowEvents,
    vaccines: vaccines.data ?? [],
    medications: meds.data ?? [],
    labels: { sowEvent: SOW_EVENT_LABEL, litterEvent: LITTER_EVENT_LABEL },
    heats: (heats.data ?? []).filter((h) => h.sow_id === sow.id),
    conditions: (conditions.data ?? []).filter((c) => c.sow_id === sow.id),
  });
  const kinds = Array.from(new Set(items.map((i) => i.kind)));
  const shown = filter ? items.filter((i) => i.kind === filter) : items;
  const loading =
    diagnoses.isLoading || gestation.isLoading || vaccines.isLoading || meds.isLoading;
  // Alguma parte sem cópia no aparelho: não dizer "nenhum registro" e avisar que falta.
  const incomplete = [diagnoses, gestation, vaccines, meds, heats, conditions].some(blockedLoad);

  return (
    <section className="panel p-4 sm:p-5">
      <SectionTitle kicker="Prontuário" title="Linha do tempo completa" />
      {kinds.length > 1 && (
        <div className="no-print mb-3 flex flex-wrap gap-1.5">
          <Button
            size="sm"
            variant={filter === "" ? "default" : "outline"}
            onClick={() => setFilter("")}
          >
            Tudo ({items.length})
          </Button>
          {kinds.map((k) => (
            <Button
              key={k}
              size="sm"
              variant={filter === k ? "default" : "outline"}
              onClick={() => setFilter(k)}
            >
              {TIMELINE_KIND_LABEL[k]} ({items.filter((i) => i.kind === k).length})
            </Button>
          ))}
        </div>
      )}
      {loading && <p className="mb-2 text-xs text-muted-foreground">Carregando registros…</p>}
      {incomplete && (
        <p role="status" className="mb-3 rounded-lg bg-warn/10 p-3 text-xs leading-5">
          Parte do histórico ainda não carregou neste aparelho (sem internet ou sinal fraco): a
          linha do tempo está incompleta.
        </p>
      )}
      {shown.length === 0 ? (
        !loading && !incomplete && <Empty>Nenhum registro na linha do tempo.</Empty>
      ) : (
        <ol className="relative space-y-3 border-l border-border pl-5">
          {shown.map((i, n) => {
            const author = timelineAuthor(i, nameOf);
            return (
              <li key={`${i.kind}-${i.date}-${n}`} className="relative">
                <span
                  className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-primary"
                  aria-hidden
                />
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="font-mono text-xs text-muted-foreground">{fmtDate(i.date)}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[.68rem] font-semibold ${KIND_TONE[i.kind]}`}
                  >
                    {TIMELINE_KIND_LABEL[i.kind]}
                  </span>
                  <strong>{i.title}</strong>
                </div>
                {i.detail && <p className="mt-0.5 text-xs text-muted-foreground">{i.detail}</p>}
                {author && (
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted-foreground">
                    <UserRound className="h-3 w-3" aria-hidden />
                    {author}
                  </p>
                )}
              </li>
            );
          })}
        </ol>
      )}
      <p className="mt-3 flex items-center gap-1.5 text-xs text-muted-foreground">
        <History className="h-3.5 w-3.5" />
        Mostra só o que foi registrado e quem anotou. As alterações feitas depois aparecem em Gestão
        › Histórico de alterações.
      </p>
    </section>
  );
}
