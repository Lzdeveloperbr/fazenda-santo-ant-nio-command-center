import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Copy, MessageCircle, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Empty } from "@/components/farm/Kpi";
import { Field, selectCls } from "@/components/farm/FormDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { friendlyError } from "@/lib/errors";
import { usePermissions } from "@/lib/access";

const STATUS: Record<string, string> = {
  recebida: "Recebida",
  aguardando: "Esperando SIM",
  gravada: "Gravada",
  cancelada: "Cancelada",
  erro: "Não gravada",
  ignorada: "Ignorada",
  resposta: "Resposta",
};
const when = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
export const onlyDigits = (s: string) => s.replace(/\D/g, "");

/** Configurações › WhatsApp: números autorizados e registro das mensagens do bot. */
export function WhatsAppSettings() {
  const qc = useQueryClient();
  const perms = usePermissions();
  const isAdmin = !!perms?.canManageUsers;
  const contacts = useQuery({
    queryKey: ["whatsapp_contacts"],
    queryFn: async () => {
      const r = await supabase.from("whatsapp_contacts").select("*").order("created_at");
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const messages = useQuery({
    queryKey: ["whatsapp_messages"],
    refetchInterval: 15_000,
    queryFn: async () => {
      const r = await supabase
        .from("whatsapp_messages")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(60);
      if (r.error) throw r.error;
      return r.data;
    },
  });
  const team = useQuery({
    queryKey: ["farm-users"],
    enabled: isAdmin,
    queryFn: async () => {
      const r = await supabase.rpc("farm_users");
      if (r.error) throw r.error;
      return r.data ?? [];
    },
  });
  const [busy, setBusy] = useState(false);
  const webhook = `${import.meta.env["VITE_SUPABASE_URL"] ?? ""}/functions/v1/whatsapp-bot`;
  const label = new Map((contacts.data ?? []).map((c) => [c.id, c.label || c.phone]));

  async function add(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const phone = onlyDigits(String(fd.get("phone") ?? ""));
    const user_id = String(fd.get("user") ?? "");
    if (phone.length < 12 || phone.length > 13) {
      toast.error("Use o número com DDI e DDD, ex.: 55 44 99999-0000.");
      return;
    }
    if (!user_id) {
      toast.error("Escolha de quem é o número.");
      return;
    }
    setBusy(true);
    const { error } = await supabase
      .from("whatsapp_contacts")
      .insert({ phone, user_id, label: String(fd.get("label") ?? "").trim() || null });
    setBusy(false);
    if (error) {
      toast.error(
        error.code === "23505" ? "Este número já está cadastrado." : friendlyError(error),
      );
      return;
    }
    toast.success("Número autorizado.");
    (e.target as HTMLFormElement).reset();
    void qc.invalidateQueries({ queryKey: ["whatsapp_contacts"] });
  }
  async function toggle(id: string, active: boolean) {
    const { error } = await supabase.from("whatsapp_contacts").update({ active }).eq("id", id);
    if (error) toast.error(friendlyError(error));
    else void qc.invalidateQueries({ queryKey: ["whatsapp_contacts"] });
  }
  async function remove(id: string) {
    if (
      !window.confirm(
        "Tirar a autorização deste número? As mensagens antigas continuam no registro.",
      )
    )
      return;
    const { error } = await supabase.from("whatsapp_contacts").delete().eq("id", id);
    if (error) toast.error(friendlyError(error));
    else void qc.invalidateQueries({ queryKey: ["whatsapp_contacts"] });
  }

  return (
    <div className="space-y-4">
      <div className="panel space-y-3 p-4 sm:p-6">
        <h2 className="flex items-center gap-2 font-bold">
          <MessageCircle className="h-5 w-5 text-primary" />
          Bot do WhatsApp
        </h2>
        <p className="text-sm text-muted-foreground">
          Quem tem o número autorizado manda pelo WhatsApp, por texto ou áudio, do jeito que fala
          (ex.: "porca 131 pariu hoje, 12 vivos, 1 natimorto"). O bot responde o que entendeu e só
          grava no site depois do <b>SIM</b>, com o perfil e as permissões da pessoa.
        </p>
        <details className="rounded-lg bg-muted/60 p-3 text-sm">
          <summary className="cursor-pointer font-semibold">Como ligar o bot (uma vez só)</summary>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-muted-foreground">
            <li>
              Use um <b>chip só para o bot</b>. O número que entra na API oficial deixa de funcionar
              no WhatsApp normal do celular. Os celulares da equipe (o seu, o do seu irmão) ficam
              cadastrados abaixo e só mandam mensagem para o número do bot. Quer usar o seu próprio
              número? Há uma ponte para Termux (Baileys, não oficial) em{" "}
              <code>tools/whatsapp-termux</code>, com o segredo <code>WHATSAPP_BRIDGE_SECRET</code>.
            </li>
            <li>
              No painel da Meta para desenvolvedores, crie um app do tipo Empresa e adicione o
              produto <b>WhatsApp</b>. Ligue o número do bot.
            </li>
            <li>
              No Supabase, em Edge Functions › Secrets, cadastre: <code>WHATSAPP_TOKEN</code> (token
              permanente), <code>WHATSAPP_APP_SECRET</code> (chave secreta do app),{" "}
              <code>WHATSAPP_VERIFY_TOKEN</code> (uma senha que você inventa) e, para ouvir áudios e
              entender frases livres, <code>GEMINI_API_KEY</code> (Google Gemini, chave do Google AI
              Studio) ou <code>OPENAI_API_KEY</code>.
            </li>
            <li>
              Publique a função <code>whatsapp-bot</code> (Lovable ou{" "}
              <code>supabase functions deploy whatsapp-bot</code>).
            </li>
            <li>
              Na Meta › WhatsApp › Configuração, em Webhook, use a URL abaixo e a mesma senha do{" "}
              <code>WHATSAPP_VERIFY_TOKEN</code>. Assine o campo <b>messages</b>.
            </li>
            <li>Cadastre aqui embaixo os números que podem usar o bot.</li>
          </ol>
          <div className="mt-2 flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded bg-background px-2 py-1 text-xs">
              {webhook}
            </code>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() =>
                void navigator.clipboard
                  .writeText(webhook)
                  .then(() => toast.success("URL copiada."))
              }
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </details>
      </div>

      <div className="panel space-y-3 p-4 sm:p-6">
        <h3 className="font-bold">Números autorizados</h3>
        {contacts.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : contacts.isError ? (
          <Empty>{friendlyError(contacts.error)}</Empty>
        ) : !contacts.data?.length ? (
          <p className="text-sm text-muted-foreground">Nenhum número autorizado ainda.</p>
        ) : (
          <ul className="divide-y text-sm">
            {contacts.data.map((c) => {
              const who = (team.data ?? []).find((u) => u.user_id === c.user_id);
              return (
                <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="min-w-0 flex-1">
                    <b className="font-mono">+{c.phone}</b>
                    {c.label ? ` · ${c.label}` : ""}
                    <span className="block text-xs text-muted-foreground">
                      {who ? `${who.display_name || who.email} (${who.role})` : "Usuário da granja"}
                      {c.active ? "" : " · desativado"}
                    </span>
                  </span>
                  {isAdmin && (
                    <>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => void toggle(c.id, !c.active)}
                      >
                        {c.active ? "Desativar" : "Ativar"}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        aria-label="Remover número"
                        onClick={() => void remove(c.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {isAdmin ? (
          <form onSubmit={(e) => void add(e)} className="grid gap-3 border-t pt-3 sm:grid-cols-4">
            <Field label="WhatsApp (com DDI e DDD)">
              <Input name="phone" inputMode="tel" placeholder="55 44 99999-0000" required />
            </Field>
            <Field label="De quem é">
              <select name="user" className={selectCls} required defaultValue="">
                <option value="" disabled>
                  Escolha…
                </option>
                {(team.data ?? [])
                  .filter((u) => u.active)
                  .map((u) => (
                    <option key={u.user_id} value={u.user_id}>
                      {u.display_name || u.email} ({u.role})
                    </option>
                  ))}
              </select>
            </Field>
            <Field label="Apelido (opcional)">
              <Input name="label" placeholder="Celular do João" />
            </Field>
            <div className="flex items-end">
              <Button type="submit" disabled={busy} className="h-10 w-full">
                Autorizar número
              </Button>
            </div>
          </form>
        ) : (
          <p className="text-xs text-muted-foreground">Só o administrador autoriza números.</p>
        )}
      </div>

      <div className="panel space-y-3 p-4 sm:p-6">
        <h3 className="font-bold">Últimas mensagens</h3>
        {messages.isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : messages.isError ? (
          <Empty>{friendlyError(messages.error)}</Empty>
        ) : !messages.data?.length ? (
          <p className="text-sm text-muted-foreground">Nenhuma mensagem ainda.</p>
        ) : (
          <ul className="space-y-2 text-sm">
            {messages.data.map((m) => (
              <li
                key={m.id}
                className={`rounded-lg border p-2 ${m.direction === "saida" ? "ml-6 bg-primary/5" : "mr-6"}`}
              >
                <p className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                  <span>
                    {m.direction === "entrada"
                      ? `${(m.contact_id && label.get(m.contact_id)) || `+${m.phone}`}${m.kind === "audio" ? " · áudio" : ""}`
                      : "Bot"}
                  </span>
                  <span>
                    {when(m.created_at)} · {STATUS[m.status] ?? m.status}
                  </span>
                </p>
                <p className="whitespace-pre-line">{m.body ?? "—"}</p>
                {m.result && m.direction === "entrada" && (
                  <p className="mt-1 text-xs text-muted-foreground">{m.result}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
