import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  BrainCircuit,
  Building2,
  CalendarDays,
  CalendarPlus,
  CloudSun,
  Copy,
  MessageCircle,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { fmtDate } from "@/lib/farm";
import { friendlyError, isMissingSchema } from "@/lib/errors";
import {
  aiTestMessage,
  appOrigin,
  calendarFeedsQuery,
  calendarClient,
  feedUrl,
  googleCalendarAddUrl,
  integrationsStatusQuery,
  newFeedToken,
  sha256Hex,
  testAI,
  webcalUrl,
  type CalendarFeed,
} from "@/lib/farm/integrations";

/** Configurações › Integrações: o que está ligado e como ligar o que é grátis. */
export function IntegrationsSettings() {
  return (
    <div className="space-y-4">
      <AISection />
      <CalendarSection />
      <FreeSection />
    </div>
  );
}

function Status({ on, children }: { on: boolean | null; children: ReactNode }) {
  const tone =
    on === null
      ? "bg-muted text-muted-foreground"
      : on
        ? "bg-primary/15 text-primary"
        : "bg-amber-500/15 text-amber-800 dark:text-amber-300";
  const dot = on === null ? "bg-muted-foreground" : on ? "bg-primary" : "bg-amber-500";
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}
    >
      <span className={`h-2 w-2 rounded-full ${dot}`} />
      {children}
    </span>
  );
}

function AISection() {
  const qc = useQueryClient();
  const status = useQuery(integrationsStatusQuery);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const ai = status.data?.ai;
  const on = ai ? ai.gemini || ai.openai : null;
  const label = ai
    ? ai.gemini
      ? "Ligada · Google Gemini (grátis)"
      : ai.openai
        ? "Ligada · OpenAI (paga)"
        : "Desligada"
    : status.isError
      ? "Não conferido"
      : "Conferindo…";

  async function runTest() {
    setTesting(true);
    setResult(null);
    try {
      setResult(aiTestMessage(await testAI()));
    } catch (e) {
      setResult(e instanceof Error ? e.message : "Não deu para testar a IA agora.");
    } finally {
      setTesting(false);
      void qc.invalidateQueries({ queryKey: ["integrations-status"] });
    }
  }

  return (
    <section className="panel space-y-3 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-bold">
          <BrainCircuit className="h-5 w-5 text-primary" />
          Inteligência artificial
        </h2>
        <Status on={on}>{label}</Status>
      </div>
      <p className="text-sm text-muted-foreground">
        Usada em <b>Perguntas à IA</b>, na <b>análise sanitária</b> (também lê a foto) e no{" "}
        <b>bot do WhatsApp</b> (áudios e frases livres). As respostas calculadas do app funcionam
        sem ela. A IA não diagnostica nem prescreve.
      </p>
      {status.isError && (
        <p className="rounded-lg bg-amber-500/10 p-2 text-sm">{status.error.message}</p>
      )}
      <details open={on === false} className="rounded-lg bg-muted/60 p-3 text-sm">
        <summary className="cursor-pointer font-semibold">
          Como ligar de graça (uns 5 minutos)
        </summary>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground">
          <li>
            Abra{" "}
            <a
              href="https://aistudio.google.com/apikey"
              target="_blank"
              rel="noreferrer"
              className="font-semibold text-primary underline"
            >
              aistudio.google.com/apikey
            </a>{" "}
            e entre com uma conta Google.
          </li>
          <li>
            Toque em <b>Create API key</b> (Criar chave de API) e copie a chave.
          </li>
          <li>
            No Lovable, escreva no chat: <b>adicione o secret GEMINI_API_KEY</b>. Vai aparecer uma
            caixa segura: cole a chave nela. (Outro caminho: Cloud › Secrets › adicionar{" "}
            <code>GEMINI_API_KEY</code>.)
          </li>
          <li>
            Volte aqui e toque em <b>Testar a IA</b>.
          </li>
        </ol>
        <p className="mt-2 text-xs text-muted-foreground">
          Nunca cole a chave no chat, no WhatsApp ou em campos do app. No plano grátis, o Google
          pode usar o que é enviado para melhorar os serviços dele: o app manda só resumos da granja
          (números das porcas, contagens e datas).
        </p>
      </details>
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="outline" onClick={() => void runTest()} disabled={testing}>
          {testing ? "Testando…" : "Testar a IA"}
        </Button>
        {result && (
          <p role="status" className="min-w-0 flex-1 text-sm">
            {result}
          </p>
        )}
      </div>
    </section>
  );
}

/** O que pedir no Lovable quando o banco ainda não tem a tabela da agenda (migration 0035). */
export const CALENDAR_MIGRATION_PROMPT =
  "Aplique a migration drizzle/migrations/0035_agenda_no_celular.sql (ela só cria a tabela nova calendar_feeds; não altere nem apague nada que já existe) e publique a edge function calendar-feed com verify_jwt = false (já está no supabase/config.toml).";

function CalendarSection() {
  const qc = useQueryClient();
  const feeds = useQuery(calendarFeedsQuery);
  const [name, setName] = useState("Celular");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<string | null>(null);
  const base = String(import.meta.env["VITE_SUPABASE_URL"] ?? "");
  const active = (feeds.data ?? []).filter((f) => !f.revoked_at);
  const cancelled = (feeds.data ?? []).length - active.length;

  async function create() {
    setBusy(true);
    try {
      const token = newFeedToken();
      const { error } = await calendarClient.from("calendar_feeds").insert({
        token_hash: await sha256Hex(token),
        label: name.trim().slice(0, 60) || "Celular",
        app_url: appOrigin(typeof window === "undefined" ? undefined : window.location.origin),
      });
      if (error) throw error;
      setCreated(feedUrl(base, token));
      void qc.invalidateQueries({ queryKey: ["calendar_feeds"] });
    } catch (e) {
      toast.error(friendlyError(e, "Não foi possível criar o link da agenda."));
    } finally {
      setBusy(false);
    }
  }

  async function revoke(f: CalendarFeed) {
    if (
      !window.confirm(
        `Cancelar o link "${f.label}"? A agenda que usa esse link para de receber os manejos.`,
      )
    )
      return;
    const { error } = await calendarClient
      .from("calendar_feeds")
      .update({ revoked_at: new Date().toISOString() })
      .eq("id", f.id);
    if (error) toast.error(friendlyError(error));
    else {
      toast.success("Link cancelado.");
      void qc.invalidateQueries({ queryKey: ["calendar_feeds"] });
    }
  }

  function copy(url: string, done = "Link copiado.") {
    void navigator.clipboard.writeText(url).then(
      () => toast.success(done),
      () => toast.error("Não deu para copiar. Segure o dedo no link e copie."),
    );
  }

  return (
    <section className="panel space-y-3 p-4 sm:p-6">
      <h2 className="flex items-center gap-2 font-bold">
        <CalendarDays className="h-5 w-5 text-primary" />
        Agenda no celular
      </h2>
      <p className="text-sm text-muted-foreground">
        Os manejos previstos (partos, diagnósticos, desmame de quinta, vacinas e ferro dos leitões)
        aparecem na agenda do celular (Google Agenda ou iPhone) e se atualizam sozinhos, algumas
        vezes por dia. São lembretes: registrar continua sendo no app.
      </p>
      {feeds.isError && isMissingSchema(feeds.error as { code?: unknown; message?: unknown }) ? (
        <div className="space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          <p className="font-semibold">Falta ligar a agenda no banco de dados.</p>
          <p>
            Ela precisa de uma atualização do banco que ainda não foi aplicada. No Lovable, cole
            esta mensagem no chat:
          </p>
          <p className="whitespace-pre-wrap rounded bg-background p-2 text-xs">
            {CALENDAR_MIGRATION_PROMPT}
          </p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => copy(CALENDAR_MIGRATION_PROMPT, "Mensagem copiada.")}
          >
            <Copy className="mr-1 h-4 w-4" />
            Copiar mensagem
          </Button>
        </div>
      ) : feeds.isError ? (
        <p className="rounded-lg bg-amber-500/10 p-2 text-sm">
          {friendlyError(feeds.error, "Não deu para carregar os links da agenda.")}
        </p>
      ) : (
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm">
            <span className="mb-1 block font-medium">Nome do link</span>
            <Input
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex.: Meu celular"
            />
          </label>
          <Button onClick={() => void create()} disabled={busy}>
            <CalendarPlus className="mr-1 h-4 w-4" />
            {busy ? "Criando…" : "Criar link"}
          </Button>
        </div>
      )}

      {created && (
        <div className="space-y-2 rounded-xl border border-primary/40 bg-primary/5 p-3 text-sm">
          <p className="font-semibold">
            Link criado. Ele só aparece agora: adicione na agenda antes de sair desta tela.
          </p>
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-background px-2 py-1 text-xs">
              {created}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-label="Copiar link"
              onClick={() => copy(created)}
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild size="sm">
              <a href={googleCalendarAddUrl(created)} target="_blank" rel="noreferrer">
                Abrir no Google Agenda
              </a>
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={webcalUrl(created)}>Assinar no iPhone</a>
            </Button>
          </div>
          <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
            <li>
              <b>Google Agenda:</b> o botão abre o site com o link pronto; confirme em{" "}
              <b>Adicionar</b>. Se não abrir, entre em calendar.google.com no navegador, toque no{" "}
              <b>+</b> de "Outras agendas" › <b>Do URL</b> e cole o link.
            </li>
            <li>
              No app Google Agenda do celular a agenda nova aparece sozinha em alguns minutos (se
              não aparecer, ligue a sincronização dela nas configurações do app).
            </li>
            <li>
              <b>iPhone:</b> toque em "Assinar no iPhone" e confirme.
            </li>
            <li>
              Quem tiver o link vê os manejos da granja. Não mande em grupos; se vazar, cancele
              abaixo e crie outro.
            </li>
          </ol>
        </div>
      )}

      {active.length > 0 && (
        <ul className="divide-y rounded-xl border">
          {active.map((f) => (
            <li key={f.id} className="flex items-center gap-3 px-3 py-2 text-sm">
              <span className="min-w-0 flex-1">
                <b>{f.label}</b>
                <span className="block text-xs text-muted-foreground">
                  Criado em {fmtDate(f.created_at)} ·{" "}
                  {f.last_seen_at
                    ? `agenda leu em ${new Date(f.last_seen_at).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}`
                    : "a agenda ainda não leu"}
                </span>
              </span>
              <Button size="sm" variant="ghost" onClick={() => void revoke(f)}>
                Cancelar
              </Button>
            </li>
          ))}
        </ul>
      )}
      {cancelled > 0 && (
        <p className="text-xs text-muted-foreground">{cancelled} link(s) cancelado(s).</p>
      )}
    </section>
  );
}

function FreeSection() {
  const status = useQuery(integrationsStatusQuery);
  const zap = status.data?.whatsapp;
  const zapOn = zap ? zap.bridge || zap.cloud_api : null;
  return (
    <section className="panel space-y-3 p-4 sm:p-6">
      <h2 className="font-bold">Já funcionam sem chave</h2>
      <ul className="space-y-3 text-sm">
        <Item
          icon={<CloudSun className="h-5 w-5 text-primary" />}
          title="Previsão do tempo"
          text="Instituto de meteorologia da Noruega (MET Norway), grátis, para a região da granja."
          link={
            <Link to="/ambiencia" className="font-semibold text-primary underline">
              Abrir Ambiência
            </Link>
          }
        />
        <Item
          icon={<Building2 className="h-5 w-5 text-primary" />}
          title="Consulta de CNPJ"
          text="Ao cadastrar fornecedor, digite o CNPJ e toque em Buscar: nome, telefone e endereço vêm da Receita (BrasilAPI, grátis)."
          link={
            <Link to="/almoxarifado" className="font-semibold text-primary underline">
              Abrir Almoxarifado
            </Link>
          }
        />
        <Item
          icon={<CalendarDays className="h-5 w-5 text-primary" />}
          title="Feriados nacionais"
          text="Calculados no próprio app. Aparecem na Agenda e no desmame de quinta (Corpus Christi cai sempre numa quinta)."
          link={
            <Link to="/agenda" className="font-semibold text-primary underline">
              Abrir Agenda
            </Link>
          }
        />
        <Item
          icon={<MessageCircle className="h-5 w-5 text-primary" />}
          title="Bot do WhatsApp"
          text={
            zapOn === null
              ? "Configuração na aba WhatsApp."
              : zapOn
                ? `Ligado (${zap?.bridge ? "ponte do Termux" : "API oficial da Meta"}). Números autorizados na aba WhatsApp.`
                : "Desligado. O passo a passo está na aba WhatsApp."
          }
          link={
            <a href="/configuracoes?aba=whatsapp" className="font-semibold text-primary underline">
              Abrir aba WhatsApp
            </a>
          }
        />
      </ul>
    </section>
  );
}

function Item({
  icon,
  title,
  text,
  link,
}: {
  icon: ReactNode;
  title: string;
  text: string;
  link: ReactNode;
}) {
  return (
    <li className="flex items-start gap-3">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span className="min-w-0">
        <b>{title}</b>
        <span className="block text-muted-foreground">{text}</span>
        <span className="mt-0.5 block text-xs">{link}</span>
      </span>
    </li>
  );
}
