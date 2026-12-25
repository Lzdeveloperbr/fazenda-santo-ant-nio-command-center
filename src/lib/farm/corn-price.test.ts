import { describe, expect, it } from "vitest";
import { parseCepeaWidget } from "./corn-price";

const today = "2026-12-25";

// Mesmo formato do widget do CEPEA (conferido em 25/12/2026), com o estilo abreviado.
const widget = (date: string, value: string, product = "Milho") =>
  `document.write(\`<style type="text/css">.imagenet-widget-tabela td {font-size:1em;}</style>
<table class="imagenet-widget-tabela">
  <thead><tr><td colspan="3"><img src="titulo.png" alt="Cepea" /></td></tr></thead>
  <thead><tr><th>Data</th><th>Produto</th><th>Valor</th></tr></thead>
  <tfoot><tr><td colspan="2">Fonte: Cepea</td><td></td></tr></tfoot>
  <tbody>
    <tr>
      <td>${date}</td>
      <td><span class="maior">${product}</span><br /> <span class="unidade">sc de 60kg</span></td>
      <td>R$ <span class="maior">${value}</span></td>
    </tr>
  </tbody>
</table>\`)`;

describe("preço do milho", () => {
  it("lê data e valor da linha do milho no widget do CEPEA", () => {
    expect(parseCepeaWidget(widget("23/12/2026", "65,92"), today)).toEqual({
      price: 65.92,
      date: "2026-12-23",
      source: "CEPEA/ESALQ (Campinas)",
      url: "https://cepea.org.br/br/indicador/milho.aspx",
    });
  });

  it("não aceita preço fora do possível, data velha, outro produto ou outra página", () => {
    expect(parseCepeaWidget(widget("23/12/2026", "6,59"), today)).toBeNull();
    expect(parseCepeaWidget(widget("23/12/2026", "1.234,00"), today)).toBeNull();
    expect(parseCepeaWidget(widget("10/10/2026", "65,92"), today)).toBeNull();
    expect(parseCepeaWidget(widget("23/12/2026", "149,10", "Soja"), today)).toBeNull();
    expect(parseCepeaWidget("<html><title>Just a moment...</title></html>", today)).toBeNull();
  });
});
