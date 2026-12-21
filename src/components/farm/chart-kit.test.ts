import { describe, expect, it } from "vitest";
import { loadChartKit, loadedChartKit } from "./chart-kit";

describe("biblioteca de gráficos sob demanda", () => {
  it("só existe depois de baixada e é baixada uma vez só", async () => {
    expect(loadedChartKit()).toBeNull();
    const [a, b] = await Promise.all([loadChartKit(), loadChartKit()]);
    expect(a).toBe(b);
    expect(loadedChartKit()).toBe(a);
    expect(await loadChartKit()).toBe(a);
    for (const part of [
      "Bar",
      "BarChart",
      "CartesianGrid",
      "Legend",
      "Line",
      "LineChart",
      "ResponsiveContainer",
      "Tooltip",
      "XAxis",
      "YAxis",
    ] as const) {
      expect(a[part]).toBeTruthy();
    }
  });
});
