import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

// Duas consultas com a mesma chave (queryKey) e formatos diferentes se sobrescrevem no cache:
// uma tela passa a mostrar os dados da outra. Já aconteceu: abrir Lotes e depois Mortalidade
// contava só os 50 últimos eventos dos lotes, e o caminho inverso mostrava o lote "Encerrado"
// com data inválida. A mesma chave só pode aparecer em arquivos diferentes quando a consulta é
// a mesma (mesmas colunas, sem limite diferente), e só nos arquivos listados abaixo. Fora
// disso, compartilhe a consulta de src/lib/farm.ts ou use uma chave própria, como
// ["production_batches", "nomes"].
const SAME_QUERY: Record<string, string[]> = {
  '["farm-users"]': [
    "components/farm/WhatsAppSettings.tsx",
    "routes/_authenticated/historico.tsx",
    "routes/_authenticated/usuarios.tsx",
  ],
  '["farm_medications"]': ["lib/farm.ts", "routes/_authenticated/farmacia-ai.tsx"],
  '["farm_medication_lots"]': ["lib/farm.ts", "routes/_authenticated/farmacia-ai.tsx"],
  '["farm_pens"]': ["lib/farm.ts", "routes/_authenticated/baias.tsx"],
  '["feed_products"]': [
    "lib/farm.ts",
    "routes/_authenticated/baias.tsx",
    "routes/_authenticated/estoque.tsx",
  ],
  '["production_batches"]': [
    "routes/_authenticated/desempenho.tsx",
    "routes/_authenticated/lotes.tsx",
  ],
  '["vaccination_records","sow",sow.id]': [
    "components/farm/SowRecordExtras.tsx",
    "routes/_authenticated/matrizes.$sowId.tsx",
  ],
  '["medication_records","sow",sow.id]': [
    "components/farm/SowRecordExtras.tsx",
    "routes/_authenticated/matrizes.$sowId.tsx",
  ],
};

const ROOT = join(__dirname, "..");
const NOT_A_DEFINITION =
  /(invalidateQueries|refetchQueries|removeQueries|cancelQueries|resetQueries|getQueryData|setQueryData|isFetching)\(\s*\{?\s*$/;

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(name) && !/\.test\./.test(name) && !name.endsWith(".gen.ts")
      ? [path]
      : [];
  });
}

function keyDefinitions() {
  const byKey = new Map<string, Set<string>>();
  for (const file of sourceFiles(ROOT)) {
    const text = readFileSync(file, "utf8");
    for (const m of text.matchAll(/queryKey\s*:\s*(\[[^\]]*\])/g)) {
      if (NOT_A_DEFINITION.test(text.slice(Math.max(0, m.index - 40), m.index))) continue;
      const key = m[1]!.replace(/\s+/g, "");
      if (!byKey.has(key)) byKey.set(key, new Set());
      byKey.get(key)!.add(relative(ROOT, file));
    }
  }
  return byKey;
}

describe("chaves das consultas (cache)", () => {
  it("acha as definições de consulta do app", () => {
    const keys = keyDefinitions();
    expect(keys.get('["batch_events"]')).toEqual(new Set(["lib/farm.ts"]));
    expect(keys.size).toBeGreaterThan(50);
  });

  it("a mesma chave não guarda consultas diferentes em telas diferentes", () => {
    const shared = [...keyDefinitions()]
      .map(([key, files]) => [key, [...files].sort()] as const)
      .filter(([key, files]) => files.length > 1 && files.join() !== SAME_QUERY[key]?.join())
      .map(([key, files]) => `${key} em ${files.join(", ")}`);
    expect(shared).toEqual([]);
  });
});
