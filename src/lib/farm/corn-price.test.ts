import { describe, expect, it } from "vitest";
import { parseCepeaWidget, parseNoticiasAgricolas } from "./corn-price";

const today = "2026-12-25";

describe("preço do milho", () => {
  it("lê o widget do CEPEA (HTML dentro de document.write)", () => {
    const js = `document.write('<table><thead><tr><th>Data</th><th>Produto</th><th>Valor R$</th></tr></thead>');
document.write('<tbody><tr><td>23/12/2026</td><td><span>MILHO<br/>Indicador ESALQ\\/BM&FBovespa</span></td><td>R$ <span class="maior">65,92</span></td></tr></tbody></table>');`;
    expect(parseCepeaWidget(js, today)).toMatchObject({ price: 65.92, date: "2026-12-23" });
  });

  it("lê a tabela do indicador em Notícias Agrícolas", () => {
    const html = `<h2>Indicador do Milho Esalq/BM&amp;F</h2><table><tr><th>Data</th><th>Valor R$/sc 60 kg</th><th>Var.</th></tr>
<tr><td>23/12/2026</td><td>65,92</td><td>+0,15</td></tr><tr><td>22/12/2026</td><td>65,82</td><td>-0,10</td></tr></table>`;
    expect(parseNoticiasAgricolas(html, today)).toMatchObject({ price: 65.92, date: "2026-12-23" });
  });

  it("não aceita preço fora do possível, data velha ou página de outra coisa", () => {
    const widget = (date: string, value: string) =>
      `document.write('<tr><td>${date}</td><td>Milho</td><td>R$ ${value}</td></tr>');`;
    expect(parseCepeaWidget(widget("23/12/2026", "6,59"), today)).toBeNull();
    expect(parseCepeaWidget(widget("23/12/2026", "1.234,00"), today)).toBeNull();
    expect(parseCepeaWidget(widget("10/10/2026", "65,92"), today)).toBeNull();
    expect(parseCepeaWidget("<html>Acesso negado</html>", today)).toBeNull();
    expect(parseNoticiasAgricolas("<p>Indicador Esalq da soja</p>", today)).toBeNull();
  });
});
