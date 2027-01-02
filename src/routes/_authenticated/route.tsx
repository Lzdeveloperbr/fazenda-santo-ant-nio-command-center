import {
  createFileRoute,
  redirect,
  Outlet,
  Link,
  useNavigate,
  useRouterState,
} from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { getArea, type Area } from "@/lib/area";
import { guardSignedRequests } from "@/lib/signed-requests";
import {
  IdCard,
  Pill,
  Syringe,
  FileText,
  ClipboardList,
  Settings,
  LifeBuoy,
  QrCode,
  LayoutDashboard,
  PiggyBank,
  Baby,
  ListChecks,
  LogOut,
  Menu,
  X,
  Layers3,
  HeartPulse,
  Wheat,
  Factory,
  TrendingUp,
  Fence,
  Ear,
  BrainCircuit,
  BookOpen,
  GraduationCap,
  ClipboardCheck,
  Radar,
  Wallet,
  Calculator,
  Search,
  Moon,
  Sun,
  PanelLeftClose,
  PanelLeftOpen,
  ChevronRight,
  ChevronDown,
  LayoutGrid,
  HeartHandshake,
  Users,
  History,
  Eye,
  Skull,
  Package,
  CalendarDays,
  CalendarRange,
  FileBarChart,
  Sparkles,
  Route as RouteIcon,
  Wind,
  Network,
} from "lucide-react";
import { accessQuery, ROLE_INFO } from "@/lib/access";
import { InstallAppButton } from "@/components/farm/InstallAppButton";
import { GlobalSearchResults } from "@/components/farm/GlobalSearchResults";
import { RemindersBell } from "@/components/farm/RemindersBell";
import { FavoriteButton } from "@/components/farm/Favorites";
import { SchemaBanner } from "@/components/farm/SystemStatus";
import { OfflineData } from "@/components/farm/OfflineData";
import { clearCache } from "@/lib/offline/persist";
import { readQueue } from "@/lib/offline/queue";
import { SyncStatus, useOnline } from "@/components/farm/OfflineSync";
import { supabase } from "@/integrations/supabase/client";
import { isAuthRetryableFetchError, type User } from "@supabase/supabase-js";
import { forgetStoredSession, storedUser } from "@/lib/stored-session";
import { isNetworkError } from "@/lib/errors";
import { OpeningScreen } from "@/components/farm/OpeningScreen";
import { Wordmark, LogoMark } from "@/components/farm/Logo";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { useTheme } from "@/hooks/use-theme";

/** Tempo máximo esperando o servidor conferir a conta antes de abrir com a sessão guardada. */
const SERVER_WAIT_MS = 5000;

/**
 * Usuário para abrir o app. Com internet, o servidor confere a conta e, se recusar, volta ao
 * login. Sem internet, ou se o servidor não responder em poucos segundos (sinal sem dados),
 * abre com a sessão guardada no aparelho, mesmo com a chave de acesso vencida: antes a tela
 * ficava em branco ou mandava para o login, que não funciona sem internet. O servidor continua
 * conferindo cada leitura e gravação quando a conexão voltar.
 */
async function signedInUser(): Promise<User | null> {
  if (typeof navigator !== "undefined" && !navigator.onLine) return storedUser(supabase.auth);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const answer = await Promise.race([
    supabase.auth.getUser().catch(() => null),
    new Promise<null>((resolve) => {
      timer = setTimeout(() => resolve(null), SERVER_WAIT_MS);
    }),
  ]);
  clearTimeout(timer);
  if (answer?.data.user) return answer.data.user;
  if (answer && !isAuthRetryableFetchError(answer.error) && !isNetworkError(answer.error))
    return null;
  return storedUser(supabase.auth);
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ preload }) => {
    // Depois de muito tempo sem internet, nenhum pedido ao banco sai sem a conta.
    guardSignedRequests(supabase);
    // Preparar as telas com antecedência (cópia para usar sem internet) não pergunta ao
    // servidor de novo: eram ~40 conferências da conta a cada preparação. Cada leitura
    // continua conferida pelo servidor.
    const user = preload ? await storedUser(supabase.auth) : await signedInUser();
    if (!user) throw redirect({ to: "/auth" });
    return { user };
  },
  pendingComponent: OpeningScreen,
  component: Shell,
});
const MENU_KEYWORDS: Record<string, string> = {
  "/gestacao": "cobertura inseminacao cio diagnostico prenhez parto previsto semen",
  "/reproducao": "reproducao cobrir cobertura inseminar cio diagnostico vazia gestante irmao",
  "/manejo-guiado": "cobertura inseminacao parto desmame passo a passo",
  "/parto": "parto nascidos vivos natimortos mumificados morte leitoes registrar",
  "/maternidade": "parto leitegada leitoes morte pesagem adocao transferencia",
  "/desmame": "desmame leitoes creche",
  "/leitoes": "leitoes brinco australiano identificacao",
  "/mortalidade": "morte obito perdas",
  "/matrizes": "porca matriz brinco cadastro ficha descarte",
  "/vacinas": "vacina vacinacao vacinar peso pesar idade mapa porcas matrizes",
  "/sanidade": "vacina medicamento doenca tratamento veterinario",
  "/farmacia-ai": "remedio medicamento lote carencia",
  "/farmacia-tabela":
    "remedio remedios medicamento dose ml bula carencia antibiotico tabela farmacia",
  "/estoque": "racao trato alimentacao",
  "/fabrica-racao": "fabrica de racao milho preco saca folha gasto fabricacao relatorio pdf",
  "/almoxarifado": "estoque fornecedor compra insumo",
  "/financeiro": "dinheiro conta pagar receber caixa custo despesa receita",
  "/tarefas": "tarefa manejo rotina",
  "/agenda": "calendario lembrete tarefa protocolo",
  "/programacao": "programacao semana imprimir pdf whatsapp fazer hoje amanha galpao lista",
  "/ambiencia": "clima temperatura cortina maternidade ventilacao chuva poloni",
  "/relatorios": "relatorio indicadores exportar excel planilha",
  "/relatorio-geral":
    "relatorio geral semana semanal mensal periodo pdf whatsapp enviar imprimir resumo completo",
  "/produtividade":
    "produtividade dfa desmamados femea ano partos arvore indicadores metas meta ordem de parto plantel mapa semana lpv idc retorno taxa de parto",
  "/baias": "baia setor caderno racao",
  "/cartoes-matriz": "cartao ficha gaiola imprimir porca matriz",
  "/calculadoras": "calculo conta formula",
  "/manual":
    "manual cio semen cachaco coleta inseminacao parto leitoes doenca lucro rotina aprender",
  "/configuracoes": "backup copia seguranca parametros prazos",
  "/usuarios": "funcionario equipe acesso codigo permissao",
  "/etiquetas": "qr imprimir etiqueta",
  "/resumo-do-dia": "hoje semana imprimir resumo diario semanal whatsapp",
  "/rotina": "turno problema relato",
};
const GROUPS = [
  "Dia a dia",
  "Rebanho",
  "Saúde",
  "Estoque e finanças",
  "Relatórios e análises",
  "Configurações",
] as const;
// Ícone de cada grupo do menu (como no menu lateral: "OPERAÇÃO", "SAÚDE"...).
const GROUP_ICON: Record<(typeof GROUPS)[number], typeof Wind> = {
  "Dia a dia": LayoutDashboard,
  Rebanho: PiggyBank,
  Saúde: HeartPulse,
  "Estoque e finanças": Package,
  "Relatórios e análises": TrendingUp,
  Configurações: Settings,
};
const NAV = [
  { to: "/ambiencia", label: "Clima e ambiência", short: "Clima", icon: Wind, group: "Dia a dia" },
  {
    to: "/painel",
    label: "Visão geral",
    short: "Início",
    icon: LayoutDashboard,
    group: "Dia a dia",
  },
  {
    to: "/manual",
    label: "Manual da granja",
    short: "Manual",
    icon: GraduationCap,
    group: "Dia a dia",
  },
  {
    to: "/resumo-do-dia",
    label: "Resumo do dia",
    short: "Resumo",
    icon: FileText,
    group: "Dia a dia",
  },
  {
    to: "/agenda",
    label: "Agenda da granja",
    short: "Agenda",
    icon: CalendarDays,
    group: "Dia a dia",
  },
  {
    to: "/programacao",
    label: "Programação da semana",
    short: "Semana",
    icon: CalendarRange,
    group: "Dia a dia",
  },
  {
    to: "/tarefas",
    label: "Tarefas e manejo",
    short: "Manejo",
    icon: ListChecks,
    group: "Dia a dia",
  },
  {
    to: "/rotina",
    label: "Rotina da equipe",
    short: "Rotina",
    icon: ClipboardList,
    group: "Dia a dia",
  },
  {
    to: "/mutirao",
    label: "Mutirão de Organização",
    short: "Mutirão",
    icon: ClipboardCheck,
    group: "Dia a dia",
  },
  {
    to: "/reproducao",
    label: "Reprodução",
    short: "Reprodução",
    icon: HeartHandshake,
    group: "Dia a dia",
  },
  { to: "/matrizes", label: "Matrizes", short: "Matrizes", icon: PiggyBank, group: "Rebanho" },
  { to: "/parto", label: "Registrar parto", short: "Parto", icon: Baby, group: "Rebanho" },
  {
    to: "/manejo-guiado",
    label: "Manejo guiado",
    short: "Guiado",
    icon: RouteIcon,
    group: "Rebanho",
  },
  {
    to: "/gestacao",
    label: "Gestação e reprodução",
    short: "Gestação",
    icon: HeartHandshake,
    group: "Rebanho",
  },
  { to: "/maternidade", label: "Maternidade", short: "Maternidade", icon: Baby, group: "Rebanho" },
  { to: "/leitoes", label: "Leitões", short: "Leitões", icon: PiggyBank, group: "Rebanho" },
  { to: "/desmame", label: "Marcação e desmame", short: "Desmame", icon: Ear, group: "Rebanho" },
  {
    to: "/mortalidade",
    label: "Mortalidade e descarte",
    short: "Mortalidade",
    icon: Skull,
    group: "Rebanho",
  },
  { to: "/lotes", label: "Lotes por fase", short: "Lotes", icon: Layers3, group: "Rebanho" },
  {
    to: "/cartoes-matriz",
    label: "Cartão da porca (gaiola)",
    short: "Cartões",
    icon: IdCard,
    group: "Rebanho",
  },
  { to: "/baias", label: "Baias e caderno", short: "Baias", icon: Fence, group: "Rebanho" },
  { to: "/vacinas", label: "Mapa de vacinação", short: "Vacinas", icon: Syringe, group: "Saúde" },
  { to: "/sanidade", label: "Saúde e prevenção", short: "Saúde", icon: HeartPulse, group: "Saúde" },
  {
    to: "/farmacia-tabela",
    label: "Tabela da farmácia",
    short: "Remédios",
    icon: Pill,
    group: "Saúde",
  },
  {
    to: "/farmacia-ai",
    label: "IA sanitária e farmácia",
    short: "IA",
    icon: BrainCircuit,
    group: "Saúde",
  },
  {
    to: "/biblioteca-suinos",
    label: "Biblioteca técnica",
    short: "Biblioteca",
    icon: BookOpen,
    group: "Saúde",
  },
  {
    to: "/estoque",
    label: "Estoque de ração",
    short: "Estoque",
    icon: Wheat,
    group: "Estoque e finanças",
  },
  {
    to: "/fabrica-racao",
    label: "Fábrica de ração",
    short: "Fábrica",
    icon: Factory,
    group: "Estoque e finanças",
  },
  {
    to: "/almoxarifado",
    label: "Almoxarifado e fornecedores",
    short: "Almoxarifado",
    icon: Package,
    group: "Estoque e finanças",
  },
  {
    to: "/financeiro",
    label: "Financeiro",
    short: "Financeiro",
    icon: Wallet,
    group: "Estoque e finanças",
  },
  {
    to: "/relatorio-geral",
    label: "Relatório geral (PDF)",
    short: "Rel. geral",
    icon: FileText,
    group: "Relatórios e análises",
  },
  {
    to: "/relatorios",
    label: "Central de relatórios",
    short: "Relatórios",
    icon: FileBarChart,
    group: "Relatórios e análises",
  },
  {
    to: "/produtividade",
    label: "Produtividade (DFA)",
    short: "Produtividade",
    icon: Network,
    group: "Relatórios e análises",
  },
  {
    to: "/desempenho",
    label: "Desempenho",
    short: "Desempenho",
    icon: TrendingUp,
    group: "Relatórios e análises",
  },
  {
    to: "/inteligencia",
    label: "Pendências e previsões",
    short: "Pendências",
    icon: Radar,
    group: "Relatórios e análises",
  },
  {
    to: "/assistente",
    label: "Perguntas à IA",
    short: "Perguntas",
    icon: Sparkles,
    group: "Relatórios e análises",
  },
  {
    to: "/calculadoras",
    label: "Calculadoras e ferramentas",
    short: "Calculadoras",
    icon: Calculator,
    group: "Relatórios e análises",
  },
  {
    to: "/configuracoes",
    label: "Ajustes da granja",
    short: "Ajustes",
    icon: Settings,
    group: "Configurações",
  },
  {
    to: "/usuarios",
    label: "Equipe e permissões",
    short: "Equipe",
    icon: Users,
    group: "Configurações",
    restricted: true,
  },
  {
    to: "/historico",
    label: "Histórico de alterações",
    short: "Histórico",
    icon: History,
    group: "Configurações",
    restricted: true,
  },
  {
    to: "/auditoria",
    label: "Auditoria e qualidade",
    short: "Auditoria",
    icon: ClipboardCheck,
    group: "Configurações",
  },
  {
    to: "/etiquetas",
    label: "Etiquetas QR Code",
    short: "Etiquetas",
    icon: QrCode,
    group: "Configurações",
  },
  {
    to: "/ajuda",
    label: "Central de ajuda",
    short: "Ajuda",
    icon: LifeBuoy,
    group: "Configurações",
  },
] as const;
const OFFLINE_PATHS = NAV.map((n) => n.to as string);
/** Telas que já mostram o próprio título principal (h1); nas outras a casca põe um para leitor de tela. */
const OWN_TITLE = [
  "/painel",
  "/ambiencia",
  "/biblioteca-suinos",
  "/calculadoras",
  "/farmacia-tabela",
  "/gestacao",
  "/matrizes/",
  "/relatorio-geral",
  "/fabrica-racao/relatorio",
  "/resumo-do-dia",
];
const BOTTOM_GERAL = ["/painel", "/matrizes", "/parto", "/gestacao", "/maternidade"] as const;
// Quem cuida da reprodução: quadro, cobertura guiada, gestação e matrizes.
const BOTTOM_REPRO = ["/reproducao", "/manejo-guiado", "/gestacao", "/matrizes"] as const;
function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  return now;
}

function Shell() {
  const { user } = Route.useRouteContext();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const now = useClock();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const [area, setAreaState] = useState<Area>(getArea);
  useEffect(() => {
    const on = () => setAreaState(getArea());
    window.addEventListener("fsa:area", on);
    return () => window.removeEventListener("fsa:area", on);
  }, []);
  const BOTTOM: readonly string[] = area === "reproducao" ? BOTTOM_REPRO : BOTTOM_GERAL;
  const [mobileOpen, setMobileOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [menuQ, setMenuQ] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    "Dia a dia": true,
    Rebanho: true,
  });
  useEffect(() => {
    const group = NAV.find((item) => path.startsWith(item.to))?.group;
    if (group) setOpenGroups((current) => ({ ...current, [group]: true }));
  }, [path]);
  const { theme, toggle } = useTheme(user.id);
  useEffect(() => {
    setCollapsed(localStorage.getItem("fsa-sidebar") === "1");
  }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    setMobileOpen(false);
    setMenuQ("");
  }, [path]);
  function toggleCollapse() {
    setCollapsed((c) => {
      localStorage.setItem("fsa-sidebar", c ? "0" : "1");
      return !c;
    });
  }
  const perms = useQuery(accessQuery(user.id));
  const [copyChecked, setCopyChecked] = useState(false);
  const online = useOnline();
  const profile = useQuery({
    queryKey: ["profile-name", user.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", user.id)
        .maybeSingle();
      // Sem internet, fica o nome guardado (e não o e-mail no lugar dele).
      if (error) throw error;
      return data?.display_name ?? user.email ?? "Usuário";
    },
  });
  // Com a permissão guardada no aparelho, uma atualização que falha (sem sinal) não esconde
  // a tela: o banco confere a permissão de novo em cada leitura e gravação.
  const access = {
    isLoading: perms.isLoading,
    isError: perms.isError && !perms.data,
    refetch: perms.refetch,
    data: perms.data
      ? { member: perms.data.role !== null, name: profile.data ?? user.email ?? "Usuário" }
      : undefined,
  };
  const role = perms.data?.role ?? null;
  const nav = NAV.filter((n) => !("restricted" in n) || perms.data?.canViewAudit);
  // Último acesso: uma vez por sessão do aplicativo; falha aqui não bloqueia o uso.
  useEffect(() => {
    if (role)
      void supabase.rpc("touch_last_seen").then(
        () => undefined,
        () => undefined,
      );
  }, [role]);
  async function signOut() {
    if (
      readQueue(localStorage, user.id).some((o) => o.status !== "enviado") &&
      !window.confirm(
        "Há registros feitos sem internet que ainda não foram enviados. Se sair agora, eles continuam neste aparelho e serão enviados quando você entrar de novo. Sair mesmo assim?",
      )
    )
      return;
    await qc.cancelQueries();
    await clearCache(user.id);
    qc.clear();
    // Com internet, avisa o servidor (sem esperar mais que alguns segundos). A sessão guardada
    // no aparelho é apagada de qualquer jeito: sem internet a saída falhava e o próximo a abrir
    // o app neste celular entrava com a conta de quem saiu.
    if (navigator.onLine)
      await Promise.race([
        supabase.auth.signOut().catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, SERVER_WAIT_MS)),
      ]);
    await forgetStoredSession(supabase.auth);
    navigate({ to: "/auth", replace: true });
  }
  const active = NAV.find((n) => path.startsWith(n.to));
  const name = access.data?.name ?? user.email ?? "";
  const initials = name
    .split(/[\s@.]/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const isDetail = active && path !== active.to;
  const onHome = path === "/painel" || path === "/";
  const firstName = name.includes("@") ? "" : (name.split(" ")[0] ?? "");

  const fold = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const navFor = (group: string, mini: boolean) =>
    nav.filter(
      (n) =>
        n.group === group &&
        (mini ||
          !menuQ.trim() ||
          fold(`${n.label} ${n.short} ${n.group} ${MENU_KEYWORDS[n.to] ?? ""}`).includes(
            fold(menuQ.trim()),
          )),
    );
  const menuSearch = (
    <div className="relative mb-4 px-1">
      <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-muted-foreground" />
      <input
        value={menuQ}
        onChange={(e) => setMenuQ(e.target.value)}
        placeholder="Buscar módulo…"
        aria-label="Buscar módulo no menu"
        className="h-11 w-full rounded-xl border border-border bg-card pl-10 pr-3 text-[.95rem] text-sidebar-foreground shadow-[0_1px_2px_oklch(0.2_0.02_150/5%)] placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
      />
    </div>
  );
  const navLink = (n: (typeof nav)[number], mini: boolean) => {
    const on = path.startsWith(n.to);
    const link = (
      <Link
        key={n.to}
        to={n.to}
        aria-current={on ? "page" : undefined}
        className={`group relative flex min-h-11 items-center gap-3 rounded-lg py-2 text-[.92rem] transition-colors ${mini ? "justify-center px-0" : "px-3"} ${on ? "bg-sidebar-accent font-semibold text-sidebar-accent-foreground" : "text-sidebar-foreground/85 hover:bg-muted hover:text-sidebar-foreground"}`}
      >
        {on && (
          <span className="absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-primary" />
        )}
        <n.icon
          className={`h-[18px] w-[18px] shrink-0 ${on ? "text-primary" : "text-muted-foreground group-hover:text-foreground"}`}
        />
        {!mini && <span className="min-w-0 flex-1 truncate">{n.label}</span>}
      </Link>
    );
    return mini ? (
      <Tooltip key={n.to}>
        <TooltipTrigger asChild>{link}</TooltipTrigger>
        <TooltipContent side="right">{n.label}</TooltipContent>
      </Tooltip>
    ) : (
      link
    );
  };
  const searching = menuQ.trim() !== "";
  const navList = (mini: boolean) => (
    <nav aria-label="Módulos da granja" className="flex-1">
      {!mini && searching && !GROUPS.some((g) => navFor(g, false).length) && (
        <p className="px-3 text-sm text-sidebar-foreground/60">Nada encontrado.</p>
      )}
      {GROUPS.filter((g) => navFor(g, mini).length).map((group) => {
        const expanded = mini || searching || openGroups[group];
        const GroupIcon = GROUP_ICON[group];
        return (
          <div key={group} className="mb-3">
            {mini ? (
              <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" />
            ) : (
              <Button
                variant="ghost"
                aria-expanded={Boolean(expanded)}
                onClick={() =>
                  setOpenGroups((current) => ({ ...current, [group]: !current[group] }))
                }
                className="mb-1 h-9 w-full justify-between rounded-lg px-3 text-[11px] font-semibold uppercase tracking-[.09em] text-muted-foreground shadow-none hover:bg-muted hover:text-foreground"
              >
                <span className="flex items-center gap-2">
                  <GroupIcon className="h-3.5 w-3.5" />
                  {group}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 opacity-70 transition-transform ${expanded ? "" : "-rotate-90"}`}
                />
              </Button>
            )}
            {expanded && (
              <div className="space-y-0.5">{navFor(group, mini).map((n) => navLink(n, mini))}</div>
            )}
          </div>
        );
      })}
    </nav>
  );

  const userBox = (mini: boolean) => (
    <div
      className={`mt-auto border-t border-sidebar-border pt-4 ${mini ? "flex flex-col items-center gap-2" : ""}`}
    >
      <div className={`flex items-center gap-3 ${mini ? "" : "px-2"}`}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-sidebar-primary text-xs font-bold text-sidebar-primary-foreground">
          {initials || "FS"}
        </span>
        {!mini && (
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-sidebar-foreground">{name}</p>
            <p className="text-[.68rem] text-sidebar-foreground/55">
              {role ? ROLE_INFO[role].label : "Acesso pendente"}
            </p>
          </div>
        )}
      </div>
      <button
        onClick={signOut}
        className={`mt-3 flex min-h-11 items-center gap-2 rounded-xl border border-border bg-card py-2 text-sm font-semibold text-sidebar-foreground/85 shadow-[0_1px_2px_oklch(0.2_0.02_150/5%)] hover:bg-muted ${mini ? "justify-center px-2" : "w-full justify-center px-3"}`}
        aria-label="Sair da conta"
      >
        <LogOut className="h-4 w-4" />
        {!mini && "Sair da conta"}
      </button>
    </div>
  );

  const iconBtn =
    "h-10 w-10 items-center justify-center rounded-full text-foreground/80 transition-colors hover:bg-foreground/5 hover:text-foreground";
  return (
    <TooltipProvider delayDuration={200}>
      <OfflineData userId={user.id} paths={OFFLINE_PATHS} onRestored={setCopyChecked} />
      <div
        className={`min-h-screen bg-background transition-[padding] duration-300 ${collapsed ? "md:pl-[76px]" : "md:pl-[256px]"}`}
      >
        <aside
          className={`sidebar-surface fixed inset-y-0 left-0 z-30 hidden flex-col overflow-y-auto border-r border-sidebar-border bg-sidebar py-4 transition-[width] duration-300 md:flex ${collapsed ? "w-[76px] px-3" : "w-[256px] px-3"}`}
        >
          <div
            className={`mb-5 flex items-center ${collapsed ? "justify-center" : "justify-between px-2"}`}
          >
            {collapsed ? <LogoMark className="h-10 w-10" /> : <Wordmark />}
          </div>
          {!collapsed && menuSearch}
          {navList(collapsed)}
          {userBox(collapsed)}
        </aside>
        {mobileOpen && (
          <button
            aria-label="Fechar menu"
            className="fixed inset-0 z-40 cursor-default bg-foreground/40 backdrop-blur-[2px] md:hidden"
            onClick={() => setMobileOpen(false)}
          />
        )}
        <aside
          className={`sidebar-surface fixed inset-y-0 right-0 z-50 flex w-[min(86vw,320px)] flex-col overflow-y-auto border-l border-sidebar-border bg-sidebar px-3 pb-5 pt-[max(1.25rem,env(safe-area-inset-top))] shadow-2xl transition-transform duration-300 md:hidden ${mobileOpen ? "translate-x-0" : "translate-x-full"}`}
          aria-hidden={!mobileOpen}
          inert={!mobileOpen}
        >
          <div className="mb-5 flex items-start justify-between gap-2 px-2">
            <div className="min-w-0">
              <p className="truncate text-xl font-semibold tracking-tight">Fazenda Santo Antônio</p>
              <p className="mt-0.5 truncate text-sm text-muted-foreground">
                {name || "Usuário"} · {role ? ROLE_INFO[role].label : "Acesso pendente"}
              </p>
            </div>
            <button
              onClick={() => setMobileOpen(false)}
              className="-mr-1 rounded-full p-2 text-sidebar-foreground/70 hover:bg-muted"
              aria-label="Fechar menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {menuSearch}
          <div className="mb-4 flex gap-2 px-1">
            {role && active && active.to !== "/painel" && (
              <FavoriteButton
                path={active.to}
                label={active.label}
                className="h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-card text-sidebar-foreground/80 hover:bg-muted"
              />
            )}
            <button
              onClick={toggle}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-border bg-card text-sm font-medium text-sidebar-foreground/80 hover:bg-muted"
              aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {theme === "dark" ? "Claro" : "Escuro"}
            </button>
            <InstallAppButton wide />
          </div>
          {navList(false)}
          {userBox(false)}
        </aside>

        <header className="sticky top-0 z-20 border-b border-border bg-header/95 pt-[env(safe-area-inset-top)] backdrop-blur-xl backdrop-saturate-150">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 md:px-8">
            <button
              onClick={toggleCollapse}
              className={`${iconBtn} hidden md:inline-flex`}
              aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-[18px] w-[18px]" />
              ) : (
                <PanelLeftClose className="h-[18px] w-[18px]" />
              )}
            </button>
            <Link to="/painel" className="flex min-w-0 items-center gap-3 md:hidden">
              <LogoMark className="h-10 w-10 shrink-0" />
              <span className="min-w-0 leading-tight">
                <span className="block truncate text-[1.02rem] font-semibold tracking-tight">
                  {onHome ? "Santo Antônio" : (active?.label ?? "Santo Antônio")}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {onHome ? firstName || "Gestão de suinocultura" : "Fazenda Santo Antônio"}
                </span>
                <span className="sr-only"> (ir para o início)</span>
              </span>
            </Link>
            <nav
              aria-label="Trilha"
              className="hidden min-w-0 items-center gap-1.5 whitespace-nowrap text-sm md:flex"
            >
              <Link
                to="/painel"
                className={`shrink-0 text-muted-foreground hover:text-foreground ${active ? "hidden xl:inline" : ""}`}
              >
                Fazenda Santo Antônio
              </Link>
              {active && (
                <>
                  <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-muted-foreground xl:block" />
                  <span className="shrink-0 text-muted-foreground">{active.group}</span>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  {isDetail ? (
                    <Link
                      to={active.to}
                      className="truncate text-muted-foreground hover:text-foreground"
                    >
                      {active.label}
                    </Link>
                  ) : (
                    <span className="truncate font-semibold">{active.label}</span>
                  )}
                </>
              )}
              {isDetail && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  <span className="shrink-0 font-semibold">
                    {path.startsWith("/fabrica-racao/") ? "Relatório" : "Ficha"}
                  </span>
                </>
              )}
            </nav>
            <div className="ml-auto flex shrink-0 items-center gap-0.5 sm:gap-1.5">
              <button
                onClick={() => setSearchOpen(true)}
                className="hidden h-10 items-center gap-2 rounded-xl border border-border bg-card px-3 text-sm text-muted-foreground hover:bg-muted lg:flex lg:w-52 xl:w-64"
              >
                <Search className="h-4 w-4 shrink-0" />
                <span className="flex-1 truncate text-left">Buscar na granja…</span>
                <kbd className="hidden shrink-0 rounded border border-border bg-muted px-1.5 font-mono text-[.65rem] xl:inline">
                  Ctrl K
                </kbd>
              </button>
              <button
                onClick={() => setSearchOpen(true)}
                className={`${iconBtn} inline-flex lg:hidden`}
                aria-label="Buscar"
              >
                <Search className="h-[21px] w-[21px]" />
              </button>
              <SyncStatus />
              {role && active && active.to !== "/painel" && (
                <span className="hidden sm:inline-flex">
                  <FavoriteButton path={active.to} label={active.label} className={iconBtn} />
                </span>
              )}
              {role && <RemindersBell className={iconBtn} />}
              <span className="hidden sm:inline-flex">
                <InstallAppButton />
              </span>
              <button
                onClick={toggle}
                className={`${iconBtn} hidden sm:inline-flex`}
                aria-label={theme === "dark" ? "Usar tema claro" : "Usar tema escuro"}
              >
                {theme === "dark" ? (
                  <Sun className="h-[18px] w-[18px]" />
                ) : (
                  <Moon className="h-[18px] w-[18px]" />
                )}
              </button>
              <div className="hidden pl-2 text-right sm:block">
                <p className="font-mono text-sm font-semibold tabular-nums">
                  {now.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                </p>
                <p className="text-[.65rem] capitalize text-muted-foreground">
                  {now.toLocaleDateString("pt-BR", {
                    weekday: "short",
                    day: "2-digit",
                    month: "short",
                  })}
                </p>
              </div>
              <button
                onClick={() => setMobileOpen(true)}
                className={`${iconBtn} inline-flex md:hidden`}
                aria-label="Abrir o menu"
              >
                <Menu className="h-[22px] w-[22px]" />
              </button>
            </div>
          </div>
        </header>

        <main
          key={active?.to}
          className="animate-rise mx-auto min-h-[calc(100vh-64px)] max-w-7xl px-3 py-4 pb-28 sm:px-6 md:px-8 md:py-8 md:pb-10"
        >
          {/* Título da tela para leitor de tela (as telas com título grande próprio já têm o seu). */}
          {!OWN_TITLE.some((p) => (p.endsWith("/") ? path.startsWith(p) : path === p)) && (
            <h1 className="sr-only">{active?.label ?? "Fazenda Santo Antônio"}</h1>
          )}
          <SchemaBanner />
          {access.isLoading ? (
            online || !copyChecked ? (
              <div className="panel p-8 text-center text-sm text-muted-foreground">
                Preparando o ambiente da fazenda…
              </div>
            ) : (
              <div className="panel mx-auto mt-10 max-w-md p-6 text-center">
                <p className="label-tech">Sem conexão</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  Este aparelho ainda não tem uma cópia dos dados da granja. Abra o app uma vez com
                  internet: depois as telas principais abrem mesmo sem sinal. Registros feitos sem
                  sinal ficam guardados e são enviados depois.
                </p>
              </div>
            )
          ) : access.isError ? (
            <div className="panel mx-auto mt-10 max-w-md p-6 text-center">
              <p className="label-tech">Sem conexão com os dados</p>
              <p className="mt-3 text-sm text-muted-foreground">
                Não foi possível verificar seu acesso. Confira a internet e tente de novo.
              </p>
              <button
                onClick={() => access.refetch()}
                className="mt-4 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
              >
                Tentar de novo
              </button>
            </div>
          ) : access.data && !access.data.member ? (
            <div className="panel mx-auto mt-10 max-w-md p-6 text-center">
              <p className="label-tech">Acesso restrito</p>
              <p className="mt-3 text-sm text-muted-foreground">
                Sua conta existe, mas está sem acesso aos dados da fazenda: ainda não foi autorizada
                ou foi desativada. Fale com o administrador da granja.
              </p>
            </div>
          ) : (
            <>
              {role === "consulta" && (
                <div
                  role="status"
                  className="mb-5 flex items-center gap-2 rounded-xl border border-border bg-muted/60 px-4 py-3 text-sm text-muted-foreground"
                >
                  <Eye className="h-4 w-4 shrink-0" />
                  Perfil Consulta: você pode ver tudo, mas o banco recusa inclusões, alterações e
                  exclusões.
                </div>
              )}
              <Outlet />
            </>
          )}
        </main>

        <nav
          aria-label="Navegação principal"
          className={`fixed bottom-2 left-2 right-2 z-30 flex overflow-hidden rounded-2xl border border-border bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_10px_30px_-12px_oklch(0.2_0.02_150/28%)] backdrop-blur-xl md:hidden`}
        >
          {BOTTOM.map((to) => {
            const n = NAV.find((x) => x.to === to);
            if (!n) return null;
            const on = path.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                aria-current={on ? "page" : undefined}
                className={`relative flex min-h-[62px] min-w-0 flex-auto flex-col items-center justify-center gap-1 px-1 text-[.68rem] leading-none tracking-tight ${on ? "font-semibold text-primary" : "font-medium text-muted-foreground"}`}
              >
                {on && <span className="absolute top-0 h-[3px] w-9 rounded-b-full bg-primary" />}
                <n.icon className="h-[22px] w-[22px]" strokeWidth={on ? 2.2 : 1.8} />
                <span className="max-w-full truncate">{n.short}</span>
              </Link>
            );
          })}
          <Button
            variant="ghost"
            onClick={() => setMobileOpen(true)}
            className={`relative h-auto min-h-[62px] flex-auto rounded-none flex-col items-center justify-center gap-1 px-1 text-[.68rem] leading-none tracking-tight shadow-none ${active && !BOTTOM.includes(active.to as never) ? "font-semibold text-primary" : "font-medium text-muted-foreground"}`}
            aria-label="Mais: abrir todos os módulos"
          >
            {active && !BOTTOM.includes(active.to as never) && (
              <span className="absolute top-0 h-[3px] w-9 rounded-b-full bg-primary" />
            )}
            <LayoutGrid className="h-[22px] w-[22px]" strokeWidth={1.8} />
            Mais
          </Button>
        </nav>

        <CommandDialog
          open={searchOpen}
          onOpenChange={(o) => {
            setSearchOpen(o);
            if (!o) setSearchQ("");
          }}
        >
          <CommandInput
            value={searchQ}
            onValueChange={setSearchQ}
            placeholder="Buscar matriz, reprodutor, baia, lote, medicamento, tarefa ou módulo…"
          />
          <CommandList>
            <CommandEmpty>Nada encontrado nos registros nem nos módulos.</CommandEmpty>
            <GlobalSearchResults
              query={searchQ}
              enabled={searchOpen}
              onPick={() => {
                setSearchOpen(false);
                setSearchQ("");
              }}
            />
            {GROUPS.map((g) => (
              <CommandGroup key={g} heading={g}>
                {nav
                  .filter((n) => n.group === g)
                  .map((n) => (
                    <CommandItem
                      key={n.to}
                      value={`${n.label} ${n.short}`}
                      onSelect={() => {
                        setSearchOpen(false);
                        navigate({ to: n.to });
                      }}
                    >
                      <n.icon className="mr-2 h-4 w-4" />
                      {n.label}
                    </CommandItem>
                  ))}
              </CommandGroup>
            ))}
            <CommandGroup heading="Preferências">
              <CommandItem
                onSelect={() => {
                  toggle();
                  setSearchOpen(false);
                }}
              >
                {theme === "dark" ? (
                  <Sun className="mr-2 h-4 w-4" />
                ) : (
                  <Moon className="mr-2 h-4 w-4" />
                )}
                Alternar tema claro/escuro
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </CommandDialog>
      </div>
    </TooltipProvider>
  );
}
