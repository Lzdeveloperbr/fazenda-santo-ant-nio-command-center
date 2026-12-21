import { LogoMark } from "@/components/farm/Logo";

/** Tela de abertura enquanto o app confere a conta (com sinal fraco leva alguns segundos). */
export function OpeningScreen() {
  return (
    <main className="grid min-h-screen place-items-center bg-background p-6">
      <div role="status" className="flex flex-col items-center gap-4 text-center">
        <LogoMark className="h-20 w-20" />
        <h1 className="text-2xl font-bold text-foreground">Fazenda Santo Antônio</h1>
        <p className="text-sm text-muted-foreground">Abrindo a granja…</p>
      </div>
    </main>
  );
}
