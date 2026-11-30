/* eslint-disable @typescript-eslint/ban-ts-comment */
// @ts-nocheck -- desenhos SVG estáticos (só texto fixo), sem dados do usuário
// Ilustrações originais (SVG) do Manual da granja. Estilo plano; desenhadas para este app.
const C = {
  pig: "#f3c6c0",
  pig2: "#e9a9a1",
  line: "#6e4540",
  green: "#1f5c3d",
  blue: "#1f6fa8",
  red: "#b42318",
  amber: "#c98a12",
  bg: "#fbfaf6",
  gray: "#56616b",
};
const pigBody = (
  x = 0,
  y = 0,
  s = 1,
  extra = "",
): string => `<g transform="translate(${x} ${y}) scale(${s})">
 <ellipse cx="275" cy="160" rx="170" ry="88" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/>
 <ellipse cx="405" cy="170" rx="62" ry="72" fill="${C.pig2}" stroke="${C.line}" stroke-width="3"/>
 <path d="M120 118 Q70 120 48 160 Q40 182 62 192 L95 198 Q140 205 150 175 Z" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/>
 <ellipse cx="44" cy="176" rx="12" ry="16" fill="${C.pig2}" stroke="${C.line}" stroke-width="3"/>
 <circle cx="41" cy="171" r="2.5" fill="${C.line}"/><circle cx="41" cy="182" r="2.5" fill="${C.line}"/>
 <circle cx="92" cy="150" r="4.5" fill="#3b2a28"/>
 <path d="M118 112 L150 70 L160 122 Z" fill="${C.pig2}" stroke="${C.line}" stroke-width="3"/>
 <rect x="150" y="225" width="26" height="55" rx="8" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/>
 <rect x="205" y="232" width="26" height="50" rx="8" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/>
 <rect x="345" y="228" width="26" height="54" rx="8" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/>
 <rect x="400" y="225" width="26" height="57" rx="8" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/>
 <path d="M466 130 q22 -12 14 -28 q-8 -12 -18 2" fill="none" stroke="${C.line}" stroke-width="3"/>${extra}</g>`;
const svg = (vb: string, body: string, w = "100%"): string =>
  `<svg viewBox="${vb}" width="${w}" xmlns="http://www.w3.org/2000/svg" font-family="Arial" style="display:block;margin:0 auto;max-width:100%;height:auto">${body}</svg>`;
const label = (
  x: number,
  y: number,
  t: string,
  color: string = C.line,
  size = 15,
  anchor = "start",
  weight = 700,
): string =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="${anchor}">${t}</text>`;
const arrow = (x1: number, y1: number, x2: number, y2: number, color: string): string =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="2.5"/><circle cx="${x2}" cy="${y2}" r="4" fill="${color}"/>`;

export const FIGURES: Record<string, (k?: string) => string> = {
  cover: () =>
    svg(
      "0 0 600 360",
      `<rect width="600" height="360" fill="${C.bg}"/>
    <circle cx="470" cy="80" r="46" fill="#f2d27a" opacity=".8"/>
    <path d="M0 300 Q150 250 300 290 T600 280 V360 H0 Z" fill="#cfe3d3"/>
    <path d="M0 320 Q200 290 380 320 T600 310 V360 H0 Z" fill="#a8cdb1"/>
    ${pigBody(60, 70, 0.95)}
    <g transform="translate(380 230) scale(.32)">${pigBody(0, 0, 1).replace(/<g transform="translate\(0 0\) scale\(1\)">/, "<g>")}</g>`,
    ),

  injection: () =>
    svg(
      "0 0 520 300",
      `<rect width="520" height="300" fill="${C.bg}"/>${pigBody(
        0,
        0,
        1,
        `
    <circle cx="183" cy="128" r="22" fill="${C.blue}" fill-opacity=".25" stroke="${C.blue}" stroke-width="3"/>${label(183, 135, "1", C.blue, 20, "middle")}
    <circle cx="160" cy="96" r="14" fill="${C.green}" fill-opacity=".25" stroke="${C.green}" stroke-width="3"/>${label(160, 102, "2", C.green, 16, "middle")}
    <circle cx="200" cy="205" r="15" fill="${C.green}" fill-opacity=".25" stroke="${C.green}" stroke-width="3"/>${label(200, 211, "3", C.green, 16, "middle")}
    <g stroke="${C.red}" stroke-width="7" stroke-linecap="round"><line x1="380" y1="140" x2="430" y2="195"/><line x1="430" y1="140" x2="380" y2="195"/></g>
    ${label(405, 122, "NÃO no pernil", C.red, 15, "middle")}`,
      )}`,
    ),

  backTest: () =>
    svg(
      "0 0 520 330",
      `<rect width="520" height="330" fill="${C.bg}"/>${pigBody(
        0,
        10,
        1,
        `
    <path d="M250 40 q-10 30 0 45 q20 10 40 0 q8 -18 -4 -45 Z" fill="#d9a77c" stroke="${C.line}" stroke-width="3"/>
    <path d="M300 40 q-10 30 0 45 q20 10 40 0 q8 -18 -4 -45 Z" fill="#d9a77c" stroke="${C.line}" stroke-width="3"/>
    ${arrow(270, 95, 270, 72, C.blue)}${arrow(320, 95, 320, 72, C.blue)}
    <path d="M128 112 L152 62 L162 120 Z" fill="${C.pig2}" stroke="${C.line}" stroke-width="3"/>`,
      )}
    ${label(260, 25, "Pressão firme no lombo", C.blue, 15, "middle")}
    ${label(260, 318, "Em cio: fica parada, firme, orelhas em pé", C.green, 15, "middle")}`,
    ),

  heatSigns: () =>
    svg(
      "0 0 600 220",
      `<rect width="600" height="220" fill="${C.bg}"/>
    ${[
      ["Vulva inchada e avermelhada", "#e58a8a"],
      ["Muco claro", "#9ecbe0"],
      ["Orelhas em pé", C.pig2],
      ["Inquieta, monta em outras", C.pig],
      ["Para firme ao toque", "#cfe3d3"],
    ]
      .map(([t, c], i) => {
        const x = 60 + i * 120;
        return `<circle cx="${x}" cy="85" r="46" fill="${c}" stroke="${C.line}" stroke-width="2.5"/>
      ${i === 0 ? `<ellipse cx="${x}" cy="85" rx="14" ry="24" fill="#c9545a" stroke="${C.line}" stroke-width="2"/>` : ""}
      ${i === 1 ? `<path d="M${x} 58 q14 22 0 40 q-14 -18 0 -40" fill="#fff" stroke="#5b8fa8" stroke-width="2"/>` : ""}
      ${i === 2 ? `<path d="M${x - 20} 110 L${x - 10} 45 L${x + 2} 110 Z" fill="#fff" stroke="${C.line}" stroke-width="2"/><path d="M${x + 2} 110 L${x + 14} 45 L${x + 24} 110 Z" fill="#fff" stroke="${C.line}" stroke-width="2"/>` : ""}
      ${i === 3 ? `<path d="M${x - 26} 98 q26 -40 52 0" fill="none" stroke="${C.line}" stroke-width="3"/><path d="M${x - 8} 70 l8 -12 l8 12" fill="none" stroke="${C.line}" stroke-width="3"/>` : ""}
      ${i === 4 ? `<rect x="${x - 22}" y="70" width="44" height="30" rx="6" fill="#fff" stroke="${C.green}" stroke-width="2.5"/><path d="M${x - 10} 84 l7 7 l14 -14" fill="none" stroke="${C.green}" stroke-width="3"/>` : ""}
      <foreignObject x="${x - 58}" y="140" width="116" height="70"><div xmlns="http://www.w3.org/1999/xhtml" style="font:700 12px Arial;text-align:center;color:#10251a">${t}</div></foreignObject>`;
      })
      .join("")}`,
    ),

  cycle: () =>
    svg(
      "0 0 600 150",
      `<rect width="600" height="150" fill="${C.bg}"/>
    <line x1="40" y1="70" x2="560" y2="70" stroke="${C.gray}" stroke-width="3"/>
    ${[
      [40, "Dia 0", "Cio (2–3 dias)", C.red],
      [150, "Dia 3–7", "Ovulação / fim do cio", C.amber],
      [330, "Dia 18–24", "Novo cio se não emprenhou", C.red],
      [560, "≈21 dias", "um ciclo completo", C.green],
    ]
      .map(
        ([x, d, t, c]) =>
          `<circle cx="${x}" cy="70" r="10" fill="${c}"/>${label(x, 48, d, c, 13, "middle")}${label(x, 100, t, "#10251a", 12, "middle", 400)}`,
      )
      .join("")}
    <rect x="40" y="62" width="70" height="16" rx="4" fill="${C.red}" opacity=".25"/>
    ${label(300, 135, "Depois do desmame, o cio costuma voltar em 3 a 7 dias.", C.gray, 12, "middle", 400)}`,
    ),

  gestation: () =>
    svg(
      "0 0 620 200",
      `<rect width="620" height="190" fill="${C.bg}"/>
    <rect x="30" y="70" width="560" height="26" rx="13" fill="#e6efe8" stroke="${C.green}" stroke-width="2"/>
    <rect x="30" y="70" width="${(560 * 21) / 114}" height="26" rx="13" fill="#f2d27a"/>
    <rect x="${30 + (560 * 21) / 114}" y="70" width="${(560 * (35 - 21)) / 114}" height="26" fill="#cfe3d3"/>
    <rect x="${30 + (560 * 107) / 114}" y="70" width="${(560 * 7) / 114}" height="26" fill="#f0b9b3"/>
    ${[
      [0, "Cobertura", 0, "start"],
      [21, "Retorno ao cio?", 0, "middle"],
      [28, "Diagnóstico", 1, "middle"],
      [107, "Vai p/ maternidade", 0, "end"],
      [114, "Parto", 1, "end"],
    ]
      .map(([d, t, alt, anc]) => {
        const x = 30 + (560 * d) / 114;
        const ty = alt ? 38 : 54;
        const by = alt ? 142 : 124;
        return `<line x1="${x}" y1="${alt ? 44 : 60}" x2="${x}" y2="${alt ? 132 : 106}" stroke="${C.line}" stroke-width="2"/>${label(x, ty, `dia ${d}`, C.green, 12, anc)}${label(x, by, t, "#10251a", 12, anc, 400)}`;
      })
      .join("")}
    ${label(310, 186, "114 dias ≈ 3 meses, 3 semanas e 3 dias (varia de 110 a 118)", C.gray, 13, "middle", 400)}`,
    ),

  farrowSigns: () =>
    svg(
      "0 0 620 230",
      `<rect width="620" height="230" fill="${C.bg}"/>
    ${[
      ["3 a 1 dia antes", "Úbere cheio e vulva inchada", "#f3c6c0"],
      ["1 dia antes", 'Faz "ninho", inquieta, levanta e deita', "#f2d27a"],
      ["12 a 24 h antes", "Sai leite ao apertar as tetas", "#9ecbe0"],
      ["Horas antes", "Respira rápido, deita de lado, corrimento", "#f0b9b3"],
    ]
      .map(([w, t, c], i) => {
        const x = 80 + i * 150;
        return `
      <circle cx="${x}" cy="85" r="52" fill="${c}" stroke="${C.line}" stroke-width="2.5"/>
      ${i === 0 ? `<path d="M${x - 30} 95 q30 30 60 0" fill="#fff" stroke="${C.line}" stroke-width="2"/>${[...Array(5)].map((_, k) => `<circle cx="${x - 24 + k * 12}" cy="104" r="3.5" fill="${C.pig2}" stroke="${C.line}"/>`).join("")}` : ""}
      ${i === 1 ? `<path d="M${x - 34} 105 l12 -30 l8 22 l10 -28 l9 30 l11 -26 l12 32 Z" fill="#e8c46a" stroke="${C.line}" stroke-width="2"/>` : ""}
      ${i === 2 ? `<path d="M${x} 55 q18 28 0 48 q-18 -20 0 -48" fill="#fff" stroke="#5b8fa8" stroke-width="2.5"/><circle cx="${x}" cy="120" r="5" fill="#fff" stroke="#5b8fa8"/>` : ""}
      ${i === 3 ? `<path d="M${x - 30} 90 q10 -20 20 0 q10 20 20 0 q10 -20 20 0" fill="none" stroke="${C.line}" stroke-width="3"/>` : ""}
      ${label(x, 160, w, C.green, 13, "middle")}
      <foreignObject x="${x - 70}" y="168" width="140" height="56"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12px Arial;text-align:center;color:#10251a">${t}</div></foreignObject>`;
      })
      .join("")}`,
    ),

  piglet: () =>
    svg(
      "0 0 600 210",
      `<rect width="600" height="210" fill="${C.bg}"/>
    ${[
      ["Colostro nas primeiras horas", "#f2d27a"],
      ["Calor: escamoteador quente", "#f0b9b3"],
      ["Umbigo com iodo", "#c9a27a"],
      ["Ferro nos primeiros dias", "#9ecbe0"],
    ]
      .map(([t, c], i) => {
        const x = 80 + i * 147;
        return `
      <circle cx="${x}" cy="80" r="50" fill="${c}" stroke="${C.line}" stroke-width="2.5"/>
      <g transform="translate(${x - 34} ${50}) scale(.13)">${pigBody(0, 0, 1).replace(/<g transform="translate\(0 0\) scale\(1\)">/, "<g>")}</g>
      <foreignObject x="${x - 70}" y="140" width="140" height="60"><div xmlns="http://www.w3.org/1999/xhtml" style="font:700 12px Arial;text-align:center;color:#10251a">${t}</div></foreignObject>`;
      })
      .join("")}`,
    ),

  thermometer: () =>
    svg(
      "0 0 600 170",
      `<rect width="600" height="170" fill="${C.bg}"/>
    <rect x="40" y="70" width="520" height="22" rx="11" fill="#e6efe8" stroke="${C.gray}" stroke-width="2"/>
    ${[
      [37.5, "#9ecbe0"],
      [38.0, "#cfe3d3"],
      [38.5, "#a8cdb1"],
      [39.0, "#a8cdb1"],
      [39.5, "#f2d27a"],
      [40.0, "#f0b9b3"],
      [40.5, "#e07a73"],
      [41.0, "#c2453d"],
    ]
      .map(
        ([t, c], i) =>
          `<rect x="${40 + i * 65}" y="70" width="65" height="22" fill="${c}"/>${label(40 + i * 65, 62, String(t).replace(".", ",") + "°", C.gray, 12, "middle", 400)}`,
      )
      .join("")}
    ${label(180, 118, "Normal (porca ≈ 38,5 a 39,2 °C)", C.green, 13, "middle")}
    ${label(430, 118, "Febre (acima de ≈ 39,5 °C)", C.red, 13, "middle")}
    ${label(300, 150, "Temperatura retal, com o animal calmo. Logo após o parto pode subir um pouco.", C.gray, 12, "middle", 400)}`,
    ),

  semenFlow: () =>
    svg(
      "0 0 640 200",
      `<rect width="640" height="200" fill="${C.bg}"/>
    ${[
      ["Coleta", "copo aquecido com filtro", "#f0b9b3"],
      ["Avaliação", "volume, aspecto, motilidade", "#f2d27a"],
      ["Diluição", "diluente na mesma temperatura", "#9ecbe0"],
      ["Doses", "envase e identificação", "#cfe3d3"],
      ["Conservação", "15 a 18 °C, girar 1×/dia", "#a8cdb1"],
    ]
      .map(([t, d, c], i) => {
        const x = 64 + i * 128;
        return `
      <circle cx="${x}" cy="78" r="46" fill="${c}" stroke="${C.line}" stroke-width="2.5"/>
      ${label(x, 86, String(i + 1), C.line, 26, "middle")}
      ${i < 4 ? arrow(x + 48, 78, x + 78, 78, C.gray) : ""}
      ${label(x, 148, t, C.green, 14, "middle")}
      <foreignObject x="${x - 62}" y="154" width="124" height="44"><div xmlns="http://www.w3.org/1999/xhtml" style="font:11.5px Arial;text-align:center;color:#10251a">${d}</div></foreignObject>`;
      })
      .join("")}`,
    ),

  catheter: () =>
    svg(
      "0 0 600 230",
      `<rect width="600" height="230" fill="${C.bg}"/>
    <rect x="40" y="150" width="520" height="10" rx="5" fill="#e6efe8"/>
    ${label(300, 190, "Visão de lado (esquema)", C.gray, 12, "middle", 400)}
    <path d="M90 175 L200 95" stroke="${C.blue}" stroke-width="6" stroke-linecap="round"/>
    <path d="M200 95 L430 95" stroke="${C.blue}" stroke-width="6" stroke-linecap="round" stroke-dasharray="2 0"/>
    <path d="M430 85 q12 10 0 20 q-12 10 0 20" fill="none" stroke="${C.green}" stroke-width="4"/>
    ${label(120, 215, "① entra para cima (~45°)", C.blue, 13, "start")}
    ${label(240, 80, "② depois na horizontal", C.blue, 13, "start")}
    ${label(455, 100, "③ gire até travar", C.green, 13, "start")}
    ${label(455, 118, "no colo do útero", C.green, 12, "start", 400)}
    <circle cx="90" cy="175" r="9" fill="#f0b9b3" stroke="${C.line}" stroke-width="2"/>
    ${label(60, 150, "vulva limpa", C.line, 12, "middle", 400)}`,
    ),

  dailyRoutine: () =>
    svg(
      "0 0 640 170",
      `<rect width="640" height="170" fill="${C.bg}"/>
    ${[
      ["Manhã", "cio com cachaço, partos, comida e água", "#f2d27a"],
      ["Meio do dia", "leitões: calor, mamada, doentes", "#9ecbe0"],
      ["Tarde", "cio de novo, limpeza, registros", "#f0b9b3"],
      ["Semana", "estoque, vacinas, pesagem, conferência", "#cfe3d3"],
    ]
      .map(([t, d, c], i) => {
        const x = 80 + i * 160;
        return `
      <rect x="${x - 68}" y="20" width="136" height="80" rx="14" fill="${c}" stroke="${C.line}" stroke-width="2"/>
      ${label(x, 66, t, C.line, 17, "middle")}
      <foreignObject x="${x - 70}" y="106" width="140" height="60"><div xmlns="http://www.w3.org/1999/xhtml" style="font:12px Arial;text-align:center;color:#10251a">${d}</div></foreignObject>`;
      })
      .join("")}`,
    ),

  profit: () =>
    svg(
      "0 0 640 190",
      `<rect width="640" height="190" fill="${C.bg}"/>
    ${[
      ["Mais leitões nascidos vivos", "cio bem detectado, IA na hora certa", 40],
      ["Menos mortes até o desmame", "calor, colostro, menos esmagamento", 70],
      ["Porcas produzindo o ano todo", "retorno ao cio rápido, descarte de improdutivas", 100],
      ["Menos desperdício", "ração, remédio e estoque controlados", 130],
    ]
      .map(([t, d, h], i) => {
        const x = 90 + i * 150;
        return `
      <rect x="${x - 30}" y="${140 - h}" width="60" height="${h}" rx="6" fill="${C.green}" opacity="${0.45 + i * 0.17}"/>
      <foreignObject x="${x - 72}" y="146" width="144" height="44"><div xmlns="http://www.w3.org/1999/xhtml" style="font:700 11.5px Arial;text-align:center;color:#10251a">${t}<br/><span style="font-weight:400">${d}</span></div></foreignObject>`;
      })
      .join("")}
    ${arrow(40, 150, 600, 20, C.amber)}`,
    ),

  diseaseIcons: (k = "alerta") => {
    const icons: Record<string, string> = {
      tosse: `<path d="M40 70 q-20 -40 10 -50 q30 -5 30 30 q0 30 -40 20 Z M80 70 q20 -40 -10 -50" fill="#f0b9b3" stroke="${C.line}" stroke-width="3"/><path d="M90 30 l20 -8 M92 42 l22 0 M90 54 l20 8" stroke="${C.blue}" stroke-width="3"/>`,
      diarreia: `<path d="M60 15 q25 30 0 55 q-25 -25 0 -55" fill="#e8c46a" stroke="${C.line}" stroke-width="3"/><circle cx="40" cy="80" r="6" fill="#e8c46a"/><circle cx="80" cy="84" r="5" fill="#e8c46a"/>`,
      pele: `<rect x="15" y="15" width="90" height="70" rx="10" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/><path d="M45 30 l12 12 l-12 12 l-12 -12 Z M80 50 l10 10 l-10 10 l-10 -10 Z" fill="#c2453d"/>`,
      febre: `<rect x="52" y="10" width="16" height="60" rx="8" fill="#fff" stroke="${C.line}" stroke-width="3"/><rect x="56" y="30" width="8" height="40" fill="${C.red}"/><circle cx="60" cy="80" r="14" fill="${C.red}" stroke="${C.line}" stroke-width="3"/>`,
      magro: `<ellipse cx="60" cy="50" rx="45" ry="22" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/><path d="M35 40 v20 M50 38 v24 M65 38 v24 M80 40 v20" stroke="${C.line}" stroke-width="2"/>`,
      manca: `<rect x="25" y="20" width="20" height="65" rx="8" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/><rect x="70" y="20" width="20" height="65" rx="8" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/><circle cx="80" cy="50" r="15" fill="#f0b9b3" stroke="${C.red}" stroke-width="3"/>`,
      aborto: `<circle cx="60" cy="50" r="38" fill="#f3e3d8" stroke="${C.line}" stroke-width="3"/><ellipse cx="50" cy="52" rx="12" ry="8" fill="#a58a76"/><ellipse cx="72" cy="45" rx="10" ry="7" fill="#a58a76"/>`,
      leite: `<path d="M20 60 q40 40 80 0" fill="${C.pig}" stroke="${C.line}" stroke-width="3"/><circle cx="40" cy="75" r="5" fill="#fff" stroke="${C.line}"/><circle cx="60" cy="80" r="5" fill="#fff" stroke="${C.line}"/><circle cx="80" cy="75" r="5" fill="#fff" stroke="${C.line}"/><g stroke="${C.red}" stroke-width="5"><line x1="30" y1="20" x2="90" y2="55"/><line x1="90" y1="20" x2="30" y2="55"/></g>`,
      alerta: `<path d="M60 10 L110 90 H10 Z" fill="#f2d27a" stroke="${C.line}" stroke-width="3"/><rect x="56" y="38" width="8" height="28" fill="${C.line}"/><circle cx="60" cy="76" r="5" fill="${C.line}"/>`,
    };
    return svg(
      "0 0 120 100",
      `<rect width="120" height="100" rx="12" fill="${C.bg}"/>${icons[k] || icons.alerta}`,
      "62px",
    );
  },
};
