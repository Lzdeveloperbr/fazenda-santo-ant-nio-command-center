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
  LayoutGrid,
  HeartHandshake,
  Users,
  History,
  Eye,
  Skull,
  Package,
  CalendarDays,
  FileBarChart,
  Sparkles,
  Route as RouteIcon,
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
import { useTheme } from "@/hooks/use-theme";

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async () => {
    // Sem internet, usa a sessão guardada no aparelho para abrir o app; o servidor
    // continua validando cada leitura e gravação quando a conexão voltar.
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      const { data: s } = await supabase.auth.getSession();
      if (s.session?.user) return { user: s.session.user };
      throw redirect({ to: "/auth" });
    }
    const { data, error } = await supabase.auth.getUser();
    if (!data.user && error && /fetch|network/i.test(error.message)) {
      const { data: s } = await supabase.auth.getSession();
      if (s.session?.user) return { user: s.session.user };
    }
    if (!data.user) throw redirect({ to: "/auth" });
    return { user: data.user };
  },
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
  "/almoxarifado": "estoque fornecedor compra insumo",
  "/financeiro": "dinheiro conta pagar receber caixa custo despesa receita",
  "/tarefas": "tarefa manejo rotina",
  "/agenda": "calendario lembrete tarefa protocolo",
  "/relatorios": "relatorio indicadores exportar excel planilha",
  "/baias": "baia setor caderno racao",
  "/cartoes-matriz": "cartao ficha gaiola imprimir porca matriz",
  "/calculadoras": "calculo conta formula",
  "/manual":
    "manual cio semen cachaco coleta inseminacao parto leitoes doenca lucro rotina aprender",
  "/configuracoes": "backup copia seguranca parametros prazos",
  "/usuarios": "funcionario equipe acesso codigo permissao",
  "/etiquetas": "qr imprimir etiqueta",
  "/resumo-do-dia": "hoje imprimir resumo diario",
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
const NAV = [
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
    to: "/relatorios",
    label: "Central de relatórios",
    short: "Relatórios",
    icon: FileBarChart,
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
// Menu simples: o que a equipe usa todo dia. O resto fica em "Ferramentas avançadas"
// (nada foi removido; a busca do menu e o Ctrl+K continuam achando tudo).
const SIMPLE = [
  "/painel",
  "/reproducao",
  "/maternidade",
  "/parto",
  "/matrizes",
  "/vacinas",
  "/agenda",
  "/assistente",
  "/manual",
  "/configuracoes",
] as const;
const ADV_KEY = "fsa:menu-avancado";
const OFFLINE_PATHS = NAV.map((n) => n.to as string);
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
  const [advanced, setAdvanced] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem(ADV_KEY) === "1",
  );
  const toggleAdvanced = () => {
    const next = !advanced;
    setAdvanced(next);
    window.localStorage.setItem(ADV_KEY, next ? "1" : "0");
  };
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
  const online = useOnline();
  const profile = useQuery({
    queryKey: ["profile-name", user.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("display_name")
        .eq("id", user.id)
        .maybeSingle();
      return data?.display_name ?? user.email ?? "Usuário";
    },
  });
  const access = {
    isLoading: perms.isLoading,
    isError: perms.isError,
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
      readQueue(localStorage, user.id).length &&
      !window.confirm(
        "Há registros feitos sem internet que ainda não foram enviados. Se sair agora, eles continuam neste aparelho e serão enviados quando você entrar de novo. Sair mesmo assim?",
      )
    )
      return;
    await qc.cancelQueries();
    await clearCache(user.id);
    qc.clear();
    await supabase.auth.signOut();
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
      <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-sidebar-foreground/45" />
      <input
        value={menuQ}
        onChange={(e) => setMenuQ(e.target.value)}
        placeholder="Procurar no menu"
        aria-label="Procurar no menu"
        className="h-10 w-full rounded-lg border border-sidebar-border bg-sidebar-accent/40 pl-9 pr-3 text-sm text-sidebar-foreground placeholder:text-sidebar-foreground/45 focus:outline-none focus:ring-2 focus:ring-sidebar-primary/50"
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
        className={`group relative flex items-center gap-3 rounded-lg py-2.5 text-[.84rem] transition-colors ${mini ? "justify-center px-0" : "px-3"} ${on ? "nav-on font-semibold text-sidebar-foreground" : "text-sidebar-foreground/70 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground hover:translate-x-0.5"}`}
      >
        {on && (
          <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r bg-sidebar-primary" />
        )}
        <n.icon className={`h-[18px] w-[18px] shrink-0 ${on ? "text-sidebar-primary" : ""}`} />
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
  const showAdv = advanced;
  const simpleItems = SIMPLE.map((to) => nav.find((n) => n.to === to)).filter(
    (n): n is (typeof nav)[number] => !!n,
  );
  // Fora da busca: a lista avançada não repete o que já está no menu simples.
  const advFor = (group: string, mini: boolean) =>
    navFor(group, mini).filter((n) => searching || !SIMPLE.includes(n.to as never));
  const navList = (mini: boolean) => (
    <>
      {!mini && searching && !GROUPS.some((g) => navFor(g, false).length) && (
        <p className="px-3 text-sm text-sidebar-foreground/60">Nada encontrado.</p>
      )}
      {!searching && (
        <div className="mb-4">
          {!mini && (
            <p className="mb-1.5 px-3 text-[.62rem] font-bold uppercase tracking-[.16em] text-sidebar-foreground/45">
              Principal
            </p>
          )}
          <nav className="space-y-0.5">{simpleItems.map((n) => navLink(n, mini))}</nav>
          <button
            type="button"
            onClick={toggleAdvanced}
            aria-expanded={showAdv}
            className={`mt-3 flex w-full items-center gap-3 rounded-lg py-2.5 text-[.8rem] text-sidebar-foreground/60 hover:bg-sidebar-accent/60 hover:text-sidebar-foreground ${mini ? "justify-center px-0" : "px-3"}`}
          >
            <LayoutGrid className="h-[18px] w-[18px] shrink-0" />
            {!mini && (
              <span className="flex-1 text-left">
                {showAdv ? "Esconder ferramentas avançadas" : "Ferramentas avançadas"}
              </span>
            )}
          </button>
        </div>
      )}
      {(searching || advanced) &&
        GROUPS.filter((g) => advFor(g, mini).length).map((group) => (
          <div key={group} className="mb-5">
            {mini ? (
              <div className="mx-auto mb-2 h-px w-6 bg-sidebar-border" />
            ) : (
              <p className="mb-1.5 px-3 text-[.62rem] font-bold uppercase tracking-[.16em] text-sidebar-foreground/45">
                {group}
              </p>
            )}
            <nav className="space-y-0.5">{advFor(group, mini).map((n) => navLink(n, mini))}</nav>
          </div>
        ))}
    </>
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
        className={`mt-3 flex items-center gap-2 rounded-lg py-2 text-sm text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-foreground ${mini ? "justify-center px-2" : "w-full px-3"}`}
        aria-label="Sair da conta"
      >
        <LogOut className="h-4 w-4" />
        {!mini && "Sair da conta"}
      </button>
    </div>
  );

  const iconBtn =
    "items-center h-10 w-10 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground transition-colors hover:bg-muted hover:text-foreground";
  return (
    <TooltipProvider delayDuration={200}>
      <OfflineData userId={user.id} paths={OFFLINE_PATHS} />
      <div
        className={`min-h-screen bg-background transition-[padding] duration-300 ${collapsed ? "md:pl-[76px]" : "md:pl-[264px]"}`}
      >
        <aside
          className={`sidebar-surface fixed inset-y-0 left-0 z-30 hidden flex-col overflow-y-auto bg-sidebar py-5 transition-[width] duration-300 md:flex ${collapsed ? "w-[76px] px-3" : "w-[264px] px-3"}`}
        >
          <div
            className={`mb-7 flex items-center ${collapsed ? "justify-center" : "justify-between px-2"}`}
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
          className={`sidebar-surface fixed inset-y-0 left-0 z-50 flex w-[min(86vw,300px)] flex-col overflow-y-auto bg-sidebar px-3 py-5 shadow-2xl transition-transform duration-300 md:hidden ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
          aria-hidden={!mobileOpen}
        >
          <div className="mb-6 flex items-center justify-between px-2">
            <Wordmark />
            <button
              onClick={() => setMobileOpen(false)}
              className="rounded-lg p-2 text-sidebar-foreground/70 hover:bg-sidebar-accent"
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
                className="h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-sidebar-border text-sidebar-foreground/80 hover:bg-sidebar-accent"
              />
            )}
            <button
              onClick={toggle}
              className="flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-sidebar-border text-sm text-sidebar-foreground/80 hover:bg-sidebar-accent"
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

        <header className="sticky top-0 z-20 border-b border-border/70 bg-background/75 shadow-[0_8px_30px_-28px_rgba(0,0,0,.5)] backdrop-blur-xl backdrop-saturate-150">
          <div className="mx-auto flex h-16 max-w-[1600px] items-center gap-3 px-4 md:px-8">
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
            <div className="flex min-w-0 items-center gap-2 md:hidden">
              <LogoMark className="h-8 w-8 shrink-0" />
              <span className="truncate text-sm font-bold">{active?.short ?? "Santo Antônio"}</span>
            </div>
            <nav
              aria-label="Trilha"
              className="hidden min-w-0 items-center gap-1.5 text-sm md:flex"
            >
              <Link to="/painel" className="text-muted-foreground hover:text-foreground">
                Fazenda Santo Antônio
              </Link>
              {active && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="text-muted-foreground">{active.group}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  {isDetail ? (
                    <Link to={active.to} className="text-muted-foreground hover:text-foreground">
                      {active.label}
                    </Link>
                  ) : (
                    <span className="truncate font-semibold">{active.label}</span>
                  )}
                </>
              )}
              {isDetail && (
                <>
                  <ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
                  <span className="font-semibold">Ficha</span>
                </>
              )}
            </nav>
            <div className="ml-auto flex shrink-0 items-center gap-2">
              <button
                onClick={() => setSearchOpen(true)}
                className="hidden h-10 items-center gap-2 rounded-lg border border-border bg-card px-3 text-sm text-muted-foreground hover:bg-muted lg:flex lg:w-64"
              >
                <Search className="h-4 w-4" />
                <span className="flex-1 text-left">Buscar na granja…</span>
                <kbd className="rounded border border-border bg-muted px-1.5 font-mono text-[.65rem]">
                  Ctrl K
                </kbd>
              </button>
              <button
                onClick={() => setSearchOpen(true)}
                className={`${iconBtn} inline-flex lg:hidden`}
                aria-label="Buscar"
              >
                <Search className="h-[18px] w-[18px]" />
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
            </div>
          </div>
        </header>

        <main
          key={active?.to}
          className="animate-rise mx-auto min-h-[calc(100vh-64px)] max-w-[1600px] px-4 py-6 pb-28 md:px-8 md:py-8 md:pb-10"
        >
          <SchemaBanner />
          {access.isLoading ? (
            online ? (
              <div className="panel p-8 text-center text-sm text-muted-foreground">
                Preparando o ambiente da fazenda…
              </div>
            ) : (
              <div className="panel mx-auto mt-10 max-w-md p-6 text-center">
                <p className="label-tech">Sem conexão</p>
                <p className="mt-3 text-sm text-muted-foreground">
                  O aplicativo abriu, mas os dados da granja só são carregados com internet: este
                  aparelho não guarda uma cópia do banco. Assim que a conexão voltar, tudo aparece.
                  Registros feitos durante uma queda de conexão, com o app já aberto, ficam
                  guardados e são enviados depois.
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
          className={`fixed inset-x-0 bottom-0 z-30 grid ${BOTTOM.length > 4 ? "grid-cols-6" : "grid-cols-5"} border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl md:hidden`}
        >
          {BOTTOM.map((to) => {
            const n = NAV.find((x) => x.to === to)!;
            const on = path.startsWith(to);
            return (
              <Link
                key={to}
                to={to}
                className={`relative flex min-h-[60px] flex-col items-center justify-center gap-1 text-[.68rem] ${on ? "font-bold text-primary" : "text-muted-foreground"}`}
              >
                {on && <span className="absolute top-0 h-[3px] w-8 rounded-b bg-primary" />}
                <n.icon className="h-5 w-5" />
                {n.short}
              </Link>
            );
          })}
          <button
            onClick={() => setMobileOpen(true)}
            className={`flex min-h-[60px] flex-col items-center justify-center gap-1 text-[.68rem] ${active && !BOTTOM.includes(active.to as never) ? "font-bold text-primary" : "text-muted-foreground"}`}
            aria-label="Abrir todos os módulos"
          >
            <LayoutGrid className="h-5 w-5" />
            Mais
          </button>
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
