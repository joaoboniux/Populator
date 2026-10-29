// UI do plugin: faz fetch do CSV, valida e envia produtos ao sandbox.

interface Produto {
  titulo: string;
  desconto: string;
  preco_pix: string;
  centavos: string;
  preco_parcelado: string;
  imagem: string;
  descricao: string;
  categoria: string;
  tag_promocional: boolean;
  cupom: boolean;
  internacional: boolean;
  cliente_ouro: boolean;
  tags_logistica: boolean;
  entregue_pelo_full: boolean;
  frete_gratis: boolean;
  receba_amanha: boolean;
  lmpm: boolean;
  cashback: boolean;
  frete_gratis_full: boolean;
  mercado_full: boolean;
  receba_amanha_gratis: boolean;
  receba_em_ate_2_dias_uteis: boolean;
}

const REQUIRED_HEADERS = [
  "titulo",
  "desconto",
  "preco-pix",
  "centavos",
  "preco-parcelado",
  "imagem",
  "descricao",
  "tags",
  "categoria",
] as const;

const REQUIRED_TEXT_FIELDS = [
  "titulo",
  "desconto",
  "preco_pix",
  "centavos",
  "preco_parcelado",
  "imagem",
  "descricao",
  "categoria",
] as const;


type TagToggleKey =
  | "tag_promocional"
  | "cupom"
  | "internacional"
  | "cliente_ouro"
  | "tags_logistica"
  | "entregue_pelo_full"
  | "frete_gratis"
  | "receba_amanha"
  | "lmpm"
  | "cashback"
  | "frete_gratis_full"
  | "mercado_full"
  | "receba_amanha_gratis"
  | "receba_em_ate_2_dias_uteis";

const TAG_ALIAS_TO_KEY: Record<string, TagToggleKey> = {
  "tags promocional": "tag_promocional",
  "tag promocional": "tag_promocional",
  "tags promocionais": "tag_promocional",
  "tag promocionais": "tag_promocional",
  cupom: "cupom",
  "cupons": "cupom",
  internacional: "internacional",
  "cliente ouro": "cliente_ouro",
  "tags logistica": "tags_logistica",
  "tag logistica": "tags_logistica",
  "entregue pelo full": "entregue_pelo_full",
  "frete gratis": "frete_gratis",
  "receba amanha": "receba_amanha",
  "lmpm": "lmpm",
  "cashback": "cashback",
  "frete gratis full": "frete_gratis_full",
  "mercado full": "mercado_full",
  "receba amanha gratis": "receba_amanha_gratis",
  "receba em ate 2 dias uteis": "receba_em_ate_2_dias_uteis",
};

const $url = document.getElementById("csv-url") as HTMLInputElement;
const $categoriaSelect = document.getElementById("categoria-select") as HTMLSelectElement;
const $produtoSelect = document.getElementById("produto-select") as HTMLSelectElement;
const $btn = document.getElementById("btn-populate") as HTMLButtonElement;
const $status = document.getElementById("status") as HTMLDivElement;

type CategoriaOption = { key: string; label: string; count: number };

let cachedUrl = "";
let cachedProdutos: Produto[] = [];


// ---------- Status helpers ----------
function setStatus(
  message: string,
  variant: "info" | "success" | "error" = "info",
  details?: string[]
): void {
  $status.className = `status${variant === "info" ? "" : " " + variant}`;
  const detailsHtml =
    details && details.length
      ? `<ul>${details.map((d) => `<li>${escapeHtml(d)}</li>`).join("")}</ul>`
      : "";
  $status.innerHTML = `${escapeHtml(message)}${detailsHtml}`;
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

// ---------- CSV parser robusto (linha a linha) ----------
// Abordagem linha-por-linha garante que o estado inQuotes nunca vaze
// entre linhas. Também normaliza BOM e aspas curvas (" ") para retas (").

function parseCsvLine(line: string, delimiter = ","): string[] {
  const fields: string[] = [];
  let i = 0;
  const len = line.length;

  while (i < len) {
    if (line[i] === '"') {
      // Campo entre aspas
      i++; // pula aspas de abertura
      let field = "";
      while (i < len) {
        if (line[i] === '"') {
          if (i + 1 < len && line[i + 1] === '"') {
            // Escape "" → "
            field += '"';
            i += 2;
          } else {
            i++; // pula aspas de fechamento
            break;
          }
        } else {
          field += line[i++];
        }
      }
      fields.push(field);
      if (i < len && line[i] === delimiter) i++; // pula separador
    } else {
      // Campo sem aspas
      const start = i;
      while (i < len && line[i] !== delimiter) i++;
      fields.push(line.substring(start, i));
      if (i < len) i++; // pula separador
    }
  }

  return fields;
}

function parseCSV(text: string): string[][] {
  const normalized = text
    .replace(/^\uFEFF/, "")          // Remove BOM
    .replace(/[\u201C\u201D]/g, '"') // Aspas curvas → retas
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  const lines = normalized
    .split("\n")
    .filter((line) => line.trim() !== "");

  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const commaCount = (firstLine.match(/,/g) || []).length;
  const semicolonCount = (firstLine.match(/;/g) || []).length;
  const delimiter = semicolonCount > commaCount ? ";" : ",";

  return lines.map((line) => parseCsvLine(line, delimiter));
}

function decodeDataUrlIfNeeded(rawText: string): string {
  let text = rawText.trim();

  // Alguns proxies retornam a data URL entre aspas.
  if (text.startsWith('"') && text.endsWith('"') && text.length > 1) {
    text = text.slice(1, -1).trim();
  }

  const match = text.match(/^data:([^,]*),([\s\S]*)$/i);
  if (!match) return rawText;

  const meta = match[1].toLowerCase();
  const payload = match[2].trim();

  if (meta.includes(";base64")) {
    try {
      // Remove quebras/espacos inseridos por proxies no payload base64.
      return atob(payload.replace(/\s+/g, ""));
    } catch {
      return rawText;
    }
  }

  try {
    return decodeURIComponent(payload);
  } catch {
    return rawText;
  }
}

function normalizeHeader(h: string): string {
  return h
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/_/g, "-")
    .replace(/\s+/g, "");
}

function canonicalHeader(h: string): string {
  const normalized = normalizeHeader(h);
  if (normalized === "tags-bottom-cards" || normalized === "tagsbottomcards") {
    return "tags";
  }
  return normalized;
}

function normalizeTagToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ");
}

function normalizeCategoryToken(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ");
}

function extractUniqueCategories(produtos: Produto[]): CategoriaOption[] {
  const map = new Map<string, { label: string; count: number }>();
  for (const p of produtos) {
    const label = p.categoria.trim();
    if (!label) continue;
    const key = normalizeCategoryToken(label);
    const prev = map.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      map.set(key, { label, count: 1 });
    }
  }

  return Array.from(map.entries())
    .map(([key, data]) => ({ key, label: data.label, count: data.count }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }));
}

function renderCategorySelect(produtos: Produto[]): void {
  const current = $categoriaSelect.value;
  const options = extractUniqueCategories(produtos);
  const hasCurrent = options.some((o) => o.key === current);
  const total = produtos.length;

  $categoriaSelect.innerHTML = "";

  const allOpt = document.createElement("option");
  allOpt.value = "";
  allOpt.textContent = `Todas (${total})`;
  $categoriaSelect.appendChild(allOpt);

  for (const opt of options) {
    const el = document.createElement("option");
    el.value = opt.key;
    el.textContent = `${opt.label} (${opt.count})`;
    $categoriaSelect.appendChild(el);
  }

  $categoriaSelect.value = hasCurrent ? current : "";
}

const PRODUTO_TITLE_MAX = 32;
const PRODUTO_DEFAULT_OPTION = '<option value="">Todos (aleatório)</option>';

function truncateTitle(title: string): string {
  const chars = Array.from(title);
  if (chars.length <= PRODUTO_TITLE_MAX) return title;
  return chars.slice(0, PRODUTO_TITLE_MAX).join("").replace(/\s+$/, "") + "…";
}

function getProdutosDaCategoria(produtos: Produto[]): Produto[] {
  const categoria = $categoriaSelect.value;
  if (!categoria) return produtos;
  return produtos.filter((p) => normalizeCategoryToken(p.categoria) === categoria);
}

function renderProdutoSelect(produtos: Produto[]): void {
  const current = $produtoSelect.value;
  const visiveis = new Set(getProdutosDaCategoria(produtos));

  $produtoSelect.innerHTML = PRODUTO_DEFAULT_OPTION;

  // value = índice em `produtos`, pois títulos podem se repetir.
  produtos.forEach((p, i) => {
    if (!visiveis.has(p)) return;
    const el = document.createElement("option");
    el.value = String(i);
    el.textContent = truncateTitle(p.titulo);
    el.title = p.titulo;
    $produtoSelect.appendChild(el);
  });

  const hasCurrent = Array.from($produtoSelect.options).some((o) => o.value === current);
  $produtoSelect.value = hasCurrent ? current : "";
}

function emptyTagState(): Record<TagToggleKey, boolean> {
  return {
    tag_promocional: false,
    cupom: false,
    internacional: false,
    cliente_ouro: false,
    tags_logistica: false,
    entregue_pelo_full: false,
    frete_gratis: false,
    receba_amanha: false,
    lmpm: false,
    cashback: false,
    frete_gratis_full: false,
    mercado_full: false,
    receba_amanha_gratis: false,
    receba_em_ate_2_dias_uteis: false,
  };
}

function parseTagsList(
  raw: string,
  lineNumber: number,
  warnings: string[]
): Record<TagToggleKey, boolean> {
  const state = emptyTagState();
  if (!raw.trim()) return state;

  const parts = raw.split(/[|;,]/).map((p) => normalizeTagToken(p)).filter(Boolean);
  for (const token of parts) {
    const key = TAG_ALIAS_TO_KEY[token];
    if (key) {
      state[key] = true;
    } else {
      warnings.push(
        `Linha ${lineNumber}: tag desconhecida "${token}" ignorada na coluna tags.`
      );
    }
  }

  return state;
}

// ---------- Validação e construção do array de produtos ----------
function buildProdutos(rows: string[][]): {
  produtos: Produto[];
  skipped: number;
  warnings: string[];
} {
  if (rows.length === 0) {
    throw new Error("CSV vazio.");
  }

  const headers = rows[0].map((h) => canonicalHeader(h));
  const expected = REQUIRED_HEADERS.map((h) => canonicalHeader(h));
  const hasExactOrder =
    headers.length >= expected.length &&
    expected.every((h, i) => headers[i] === h);

  if (!hasExactOrder) {
    const receivedPreview = rows[0].join(", ");
    const receivedCompact =
      receivedPreview.length > 200
        ? `${receivedPreview.slice(0, 200)}...`
        : receivedPreview;
    throw new Error(
      `Ordem/cabeçalhos inválidos. ` +
        `Esperado: ${REQUIRED_HEADERS.join(", ")}. ` +
        `Recebido: ${receivedCompact}.`
    );
  }

  const idx: Record<keyof Produto, number> = {
    titulo: headers.indexOf("titulo"),
    desconto: headers.indexOf("desconto"),
    preco_pix: headers.indexOf("preco-pix"),
    centavos: headers.indexOf("centavos"),
    preco_parcelado: headers.indexOf("preco-parcelado"),
    imagem: headers.indexOf("imagem"),
    descricao: headers.indexOf("descricao"),
    categoria: headers.indexOf("categoria"),
    tag_promocional: -1,
    cupom: -1,
    internacional: -1,
    cliente_ouro: -1,
    tags_logistica: -1,
    entregue_pelo_full: -1,
    frete_gratis: -1,
    receba_amanha: -1,
    lmpm: -1,
    cashback: -1,
    frete_gratis_full: -1,
    mercado_full: -1,
    receba_amanha_gratis: -1,
    receba_em_ate_2_dias_uteis: -1,
  };

  const idxTags = headers.indexOf("tags");

  const produtos: Produto[] = [];
  const warnings: string[] = [];
  let skipped = 0;

  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    const get = (k: keyof Produto): string => (row[idx[k]] ?? "").trim();
    const tags = parseTagsList((row[idxTags] ?? "").trim(), r + 1, warnings);
    const produto: Produto = {
      titulo: get("titulo"),
      desconto: get("desconto"),
      preco_pix: get("preco_pix"),
      centavos: get("centavos"),
      preco_parcelado: get("preco_parcelado"),
      imagem: get("imagem"),
      descricao: get("descricao"),
      categoria: get("categoria"),
      ...tags,
    };

    const emptyRequired = REQUIRED_TEXT_FIELDS.filter((h) => produto[h] === "");
    if (emptyRequired.length > 0) {
      skipped++;
      warnings.push(
        `Linha ${r + 1} ignorada (campos vazios: ${emptyRequired.join(", ")}).`
      );
      continue;
    }

    produtos.push(produto);
  }

  return { produtos, skipped, warnings };
}

function shuffleProdutos(items: Produto[]): Produto[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// ---------- Estratégia de fetch em camadas ----------
//
// Nota: JSONP via <script> NÃO funciona no contexto de plugin Figma porque
// a CSP da iframe restringe script-src (connect-src é liberado por
// networkAccess, mas não script-src). Por isso, usamos apenas fetch/XHR.
//
// Para Google Sheets, tentamos em paralelo:
//   1. opensheet.elk.sh — API dedicada ao GSheets com CORS (*).
//   2. sandbox          — main thread do plugin (pode variar por versão).
// Se ambos falharem, usa proxies CORS como último recurso.
// Para URLs não-Google: sandbox → proxies.

// ---- Helpers de conversão JSON Array → CSV text ---------------------------

function jsonArrayToCsv(rows: Record<string, unknown>[]): string {
  if (!Array.isArray(rows) || !rows.length) throw new Error("Planilha vazia ou sem dados");
  const first = rows[0];
  if (typeof first !== "object" || first === null || "error" in first) {
    throw new Error(String((first as Record<string, unknown>).error ?? "Erro retornado pela API"));
  }
  const headers = Object.keys(first);
  return [headers, ...rows.map(r => headers.map(h => String(r[h] ?? "")))]
    .map(row =>
      row.map(v => (/[,"\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)).join(",")
    ).join("\n");
}

function extractSheetInfo(url: string): { sheetId: string; gidParam: string } | null {
  const m = url.match(/docs\.google\.com\/spreadsheets\/d\/([^/?#]+)/);
  if (!m) return null;
  const gidM = url.match(/[?&]gid=(\d+)/);
  return { sheetId: m[1], gidParam: gidM ? `&gid=${gidM[1]}` : "" };
}

// -- 1. opensheet.elk.sh (API dedicada ao Google Sheets, CORS habilitado) ---
// Aceita índice numérico (1-based) ou nome da aba. Tenta vários em paralelo.

function fetchCsvViaOpensheet(url: string): Promise<string> | null {
  const info = extractSheetInfo(url);
  if (!info) return null;
  const { sheetId } = info;

  // Nomes/índices mais comuns de primeira aba no Google Sheets
  const tabs = ["1", "Sheet1", "Planilha1", "Plan1", "Página1", "0"];

  const tryTab = (tab: string) =>
    fetch(`https://opensheet.elk.sh/${sheetId}/${encodeURIComponent(tab)}`, { cache: "no-store" })
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status} (aba "${tab}")`); return r.json(); })
      .then((data: Record<string, unknown>[]) => jsonArrayToCsv(data));

  // Todas as tentativas em paralelo — a primeira a funcionar vence
  return Promise.any(tabs.map(t => tryTab(t))).catch((agg: unknown) => {
    const msgs = agg instanceof AggregateError
      ? agg.errors.map((e: unknown) => e instanceof Error ? e.message : String(e)).join(", ")
      : String(agg);
    throw new Error(`opensheet: ${msgs}`);
  });
}

// -- 2. Fetch via sandbox ---------------------------------------------------

function fetchCsvViaSandbox(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const requestId = Date.now();

    const timer = setTimeout(() => {
      window.removeEventListener("message", onMessage);
      reject(new Error("sandbox: timeout 20s"));
    }, 20_000);

    function onMessage(event: MessageEvent) {
      const msg = event.data?.pluginMessage;
      if (!msg || msg.type !== "csv-result" || msg.requestId !== requestId) return;
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      if (msg.error !== undefined && msg.error !== null) {
        const errMsg = typeof msg.error === "string"
          ? msg.error
          : (typeof msg.error === "object"
              ? (JSON.stringify(msg.error) ?? "Erro sandbox")
              : String(msg.error));
        reject(new Error(`sandbox: ${errMsg}`));
      } else if (typeof msg.text === "string") {
        resolve(msg.text);
      } else {
        reject(new Error("sandbox: resposta inválida"));
      }
    }

    window.addEventListener("message", onMessage);
    parent.postMessage({ pluginMessage: { type: "fetch-csv", url, requestId } }, "*");
  });
}

// -- 3. Proxies CORS (fallback genérico) ------------------------------------

function xhrGet(url: string, timeoutMs = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", url, true);
    xhr.timeout = timeoutMs;
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve(xhr.responseText);
      else reject(new Error(`HTTP ${xhr.status}`));
    };
    xhr.onerror = () => reject(new TypeError("XHR network error"));
    xhr.ontimeout = () => reject(new TypeError("XHR timeout"));
    xhr.send();
  });
}

function makeFetchAttempt(u: string): Promise<string> {
  return fetch(u, { cache: "no-store" }).then(r => {
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.text();
  });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((res, rej) => {
    const t = setTimeout(() => rej(new Error(`timeout ${ms}ms`)), ms);
    p.then(v => { clearTimeout(t); res(v); }).catch(e => { clearTimeout(t); rej(e); });
  });
}

function fetchCsvViaProxies(url: string): Promise<string> {
  const enc = encodeURIComponent(url);
  const t = 20_000;

  const attempts: Array<{ label: string; p: Promise<string> }> = [
    { label: "fetch direto",         p: withTimeout(makeFetchAttempt(url), t) },
    { label: "XHR direto",           p: xhrGet(url) },
    { label: "fetch corsproxy.io",   p: withTimeout(makeFetchAttempt(`https://corsproxy.io/?url=${enc}`), t) },
    { label: "XHR corsproxy.io",     p: xhrGet(`https://corsproxy.io/?url=${enc}`) },
    { label: "fetch corsproxy.org",  p: withTimeout(makeFetchAttempt(`https://corsproxy.org/?${enc}`), t) },
    { label: "XHR corsproxy.org",    p: xhrGet(`https://corsproxy.org/?${enc}`) },
    { label: "fetch allorigins/raw", p: withTimeout(makeFetchAttempt(`https://api.allorigins.win/raw?url=${enc}`), t) },
    { label: "XHR allorigins/raw",   p: xhrGet(`https://api.allorigins.win/raw?url=${enc}`) },
    {
      label: "fetch allorigins/json",
      p: withTimeout(
        fetch(`https://api.allorigins.win/get?url=${enc}`, { cache: "no-store" })
          .then(r => r.json())
          .then((d: { contents: string }) => d.contents),
        t
      ),
    },
    { label: "fetch codetabs",   p: withTimeout(makeFetchAttempt(`https://api.codetabs.com/v1/proxy?quest=${enc}`), t) },
    { label: "XHR codetabs",     p: xhrGet(`https://api.codetabs.com/v1/proxy?quest=${enc}`) },
    { label: "fetch htmldriven", p: withTimeout(makeFetchAttempt(`https://cors-proxy.htmldriven.com/?url=${enc}`), t) },
    { label: "fetch thingproxy", p: withTimeout(makeFetchAttempt(`https://thingproxy.freeboard.io/fetch/${url}`), t) },
  ];

  return new Promise<string>((resolve, reject) => {
    let settled = false;
    let pending = attempts.length;
    const errors: string[] = [];

    for (const { label, p } of attempts) {
      p.then(text => {
        if (!settled) { settled = true; resolve(text); }
      }).catch(err => {
        errors.push(`${label}: ${err instanceof Error ? err.message : String(err)}`);
        pending--;
        if (pending === 0 && !settled) {
          reject(new Error(errors.join("; ")));
        }
      });
    }
  });
}

// -- Orquestrador com coleta completa de erros ------------------------------

async function fetchCsv(url: string): Promise<string> {
  const isGoogleSheets = /docs\.google\.com\/spreadsheets/.test(url);
  const layerErrors: string[] = [];

  if (isGoogleSheets) {
    // Camada 1: opensheet.elk.sh + sandbox em paralelo
    try {
      const candidates: Promise<string>[] = [
        withTimeout(fetchCsvViaSandbox(url), 20_000),
      ];
      const opensheetP = fetchCsvViaOpensheet(url);
      if (opensheetP) candidates.unshift(withTimeout(opensheetP, 20_000));

      return await Promise.any(candidates);
    } catch (agg) {
      const msgs = agg instanceof AggregateError
        ? agg.errors.map((e: unknown) => e instanceof Error ? e.message : String(e)).join("; ")
        : agg instanceof Error ? agg.message : String(agg);
      layerErrors.push(msgs);
    }
  } else {
    try {
      return await withTimeout(fetchCsvViaSandbox(url), 20_000);
    } catch (e) {
      layerErrors.push(e instanceof Error ? e.message : String(e));
    }
  }

  // Camada final: proxies
  try {
    return await fetchCsvViaProxies(url);
  } catch (e) {
    const proxyMsg = e instanceof Error ? e.message : String(e);
    const allErrors = [...layerErrors, proxyMsg].join("; ");

    // Detecta se o opensheet retornou 400 em todas as abas →
    // a planilha não tem "Qualquer pessoa com o link" ativo.
    const opensheetGot400 = layerErrors.some(
      msg => msg.includes("opensheet") && msg.includes("HTTP 400")
    );

    const guidance = opensheetGot400
      ? `A planilha precisa ter o compartilhamento ativo:\n` +
        `No Google Sheets → Arquivo › Compartilhar › Compartilhar com outras pessoas › ` +
        `clique no ícone de link › selecione "Qualquer pessoa com o link" › Visualizador › Concluído.\n` +
        `Após isso, tente popular novamente.`
      : `Verifique se a planilha está compartilhada como "Qualquer pessoa com o link pode visualizar" ` +
        `ou publicada na web (Arquivo › Compartilhar › Publicar na web).`;

    throw new Error(`Não foi possível baixar o CSV. ${allErrors}\n\n${guidance}`);
  }
}

async function loadProdutosFromUrl(url: string): Promise<{
  produtos: Produto[];
  warnings: string[];
}> {
  const csvText = decodeDataUrlIfNeeded(await fetchCsv(url));
  const rows = parseCSV(csvText);
  const built = buildProdutos(rows);

  cachedUrl = url;
  cachedProdutos = built.produtos;
  renderCategorySelect(built.produtos);
  renderProdutoSelect(built.produtos);

  return built;
}

async function preloadCategoriasFromUrl(): Promise<void> {
  const url = $url.value.trim();
  if (!url) return;

  try {
    setStatus("Carregando categorias do CSV...");
    const { produtos } = await loadProdutosFromUrl(url);
    const categorias = extractUniqueCategories(produtos);
    setStatus(
      `Categorias carregadas: ${categorias.length}. Selecione uma categoria e clique em Popular Componentes.`
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    setStatus(`Erro ao carregar categorias: ${msg}`, "error");
  }
}

// ---------- Fluxo principal ----------
async function handlePopulate(): Promise<void> {
  $btn.disabled = true;

  const url = $url.value.trim();
  if (!url) {
    setStatus("Informe a URL do CSV.", "error");
    $btn.disabled = false;
    return;
  }
  let produtos: Produto[] = [];
  let warnings: string[] = [];

  if (cachedUrl === url && cachedProdutos.length > 0) {
    produtos = cachedProdutos;
    renderCategorySelect(produtos);
    renderProdutoSelect(produtos);
  } else {
    setStatus("Baixando CSV...");
    try {
      const built = await loadProdutosFromUrl(url);
      produtos = built.produtos;
      warnings = built.warnings;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatus(`Erro: ${msg}`, "error");
      $btn.disabled = false;
      return;
    }
  }

  if (produtos.length === 0) {
    setStatus("Nenhum produto válido encontrado no CSV.", "error", warnings);
    $btn.disabled = false;
    return;
  }

  let produtosFiltrados = getProdutosDaCategoria(produtos);

  if (produtosFiltrados.length === 0) {
    const categoriaNome =
      $categoriaSelect.selectedOptions[0]?.textContent ?? "categoria selecionada";
    setStatus(`Nenhum produto encontrado para a categoria "${categoriaNome}".`, "error");
    $btn.disabled = false;
    return;
  }

  const escolhido = $produtoSelect.value ? produtos[Number($produtoSelect.value)] : undefined;
  if (escolhido && produtosFiltrados.includes(escolhido)) {
    produtosFiltrados = [
      escolhido,
      ...shuffleProdutos(produtosFiltrados.filter((p) => p !== escolhido)),
    ];
  } else {
    produtosFiltrados = shuffleProdutos(produtosFiltrados);
  }

  setStatus(`Enviando ${produtosFiltrados.length} produto(s) ao Figma...`);
  // Prévia: mostra as variantes de imagem que serão aplicadas
  const previa = produtosFiltrados.map((p, i) => `${i + 1}: ${p.imagem}`).join(" · ");
  setStatus(`Enviando ${produtosFiltrados.length} produto(s)… Variantes: ${previa}`);
  parent.postMessage(
    {
      pluginMessage: {
        type: "populate",
        produtos: produtosFiltrados,
        url: $url.value.trim(),
      },
    },
    "*"
  );
  // O sandbox responde com 'done' ou 'error'.
}

async function handleUrlChanged(): Promise<void> {
  const url = $url.value.trim();
  if (!url) {
    cachedUrl = "";
    cachedProdutos = [];
    $categoriaSelect.innerHTML = '<option value="">Todas</option>';
    $produtoSelect.innerHTML = PRODUTO_DEFAULT_OPTION;
    return;
  }

  await preloadCategoriasFromUrl();
}

// ---------- Mensagens vindas do sandbox ----------
window.addEventListener("message", (event) => {
  const msg = event.data?.pluginMessage;
  if (!msg) return;

  switch (msg.type) {
    case "saved-url":
      if (typeof msg.url === "string" && !$url.value) {
        $url.value = msg.url;
        void handleUrlChanged();
      }
      break;

    case "done": {
      const { total, errors } = msg as {
        total: number;
        errors: string[];
      };
      const variant = errors.length === 0 ? "success" : "info";
      setStatus(
        `${total} card(s) populado(s).` +
          (errors.length ? ` ${errors.length} aviso(s):` : ""),
        variant,
        errors
      );
      $btn.disabled = false;
      break;
    }

    case "error":
      setStatus(`Erro: ${msg.message}`, "error");
      $btn.disabled = false;
      break;
  }
});

// ---------- Bootstrap ----------
$btn.addEventListener("click", handlePopulate);
$url.addEventListener("change", () => {
  void handleUrlChanged();
});
$categoriaSelect.addEventListener("change", () => {
  renderProdutoSelect(cachedProdutos);
});

// Pede ao sandbox a URL salva
parent.postMessage({ pluginMessage: { type: "request-saved-url" } }, "*");
