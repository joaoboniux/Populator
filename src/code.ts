// Sandbox do plugin: recebe produtos da UI e injeta dados nos cards selecionados.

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

const STORAGE_KEY = "csv-url";

type TextFieldKey =
  | "titulo"
  | "desconto"
  | "preco_pix"
  | "centavos"
  | "preco_parcelado"
  | "descricao";

const FIELD_MAP: Record<string, TextFieldKey> = {
  "#titulo": "titulo",
  "#desconto": "desconto",
  "#preco-pix": "preco_pix",
  "#centavos": "centavos",
  "#preco-parcelado": "preco_parcelado",
  "#descricao": "descricao",
};

const IMAGE_NODE_NAME = "#imagem";
const IMAGE_VARIANT_PROP = "Produto";
const TAGS_BOTTOM_NODE_NAME = "#tags-bottom-cards";

const TAGS_TOGGLE_PROP_MAP = {
  tag_promocional: "Tags Promocional",
  cupom: "Cupom",
  internacional: "Internacional",
  cliente_ouro: "Cliente Ouro",
  tags_logistica: "Tags Logística",
  entregue_pelo_full: "Entregue pelo Full",
  frete_gratis: "Frete grátis",
  receba_amanha: "Receba amanhã",
  lmpm: "LMPM",
  cashback: "Cashback",
  frete_gratis_full: "Frete grátis Full",
  mercado_full: "Mercado Full",
  receba_amanha_gratis: "Receba amanhã grátis",
  receba_em_ate_2_dias_uteis: "Receba em até 2 dias úteis",
} as const;

type TagToggleProdutoKey = keyof typeof TAGS_TOGGLE_PROP_MAP;

figma.showUI(__html__, { width: 320, height: 500, themeColors: true });

// ---------- Helpers ----------

function sendError(message: string): void {
  figma.ui.postMessage({ type: "error", message });
}

function sendDone(total: number, errors: string[]): void {
  figma.ui.postMessage({ type: "done", total, errors });
}

function sendDiagnosticResult(
  title: string,
  details: string[],
  level: "info" | "success" | "error" = "info"
): void {
  figma.ui.postMessage({ type: "diagnostic-result", title, details, level });
}

// Walk recursivo coletando todos os descendentes (inclui o root).
// NÃO desce dentro do nó "#imagem": após setProperties() o Figma
// destrói os sublayers antigos, tornando referências coletadas inválidas.
// Outros InstanceNodes (sub-componentes com texto) são percorridos normalmente.
function collectDescendants(root: SceneNode, isRoot = true): SceneNode[] {
  const out: SceneNode[] = [root];
  if ("children" in root) {
    const skipChildren = !isRoot && root.name === IMAGE_NODE_NAME;
    if (!skipChildren) {
      for (const child of root.children) {
        out.push(...collectDescendants(child, false));
      }
    }
  }
  return out;
}

function subtreeHasNamedNode(root: SceneNode, name: string): boolean {
  const nodes = collectDescendants(root);
  return nodes.some((n) => n.name === name);
}

function isCardCandidate(node: SceneNode): boolean {
  return (
    subtreeHasNamedNode(node, "#titulo") &&
    subtreeHasNamedNode(node, IMAGE_NODE_NAME)
  );
}

function isAncestorOf(ancestor: SceneNode, node: SceneNode): boolean {
  let current: BaseNode | null = node.parent;
  while (current) {
    if (current.id === ancestor.id) return true;
    current = current.parent;
  }
  return false;
}

function findCardCandidatesInSubtree(root: SceneNode): SceneNode[] {
  const all = collectDescendants(root).filter(isCardCandidate);
  if (all.length <= 1) return all;

  // Mantém apenas candidatos mais específicos, removendo ancestrais que contêm outro candidato.
  return all.filter((candidate) => {
    return !all.some(
      (other) => other.id !== candidate.id && isAncestorOf(candidate, other)
    );
  });
}

function resolveSelectionToCards(selection: readonly SceneNode[]): SceneNode[] {
  const out: SceneNode[] = [];
  const seen = new Set<string>();

  for (const selected of selection) {
    const candidates = findCardCandidatesInSubtree(selected);
    const targets = candidates.length > 0 ? candidates : [selected];

    for (const node of targets) {
      if (!seen.has(node.id)) {
        seen.add(node.id);
        out.push(node);
      }
    }
  }

  return out;
}

async function loadFontsFor(textNode: TextNode): Promise<void> {
  const fontName = textNode.fontName;
  if (fontName === figma.mixed) {
    // getStyledTextSegments é mais compatível que getRangeAllFontNames
    const segments = textNode.getStyledTextSegments(["fontName"]);
    const seen = new Set<string>();
    const uniqueFonts = segments
      .map((s) => s.fontName as FontName)
      .filter((f) => {
        const key = `${f.family}::${f.style}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    await Promise.all(uniqueFonts.map((f) => figma.loadFontAsync(f)));
  } else {
    await figma.loadFontAsync(fontName);
  }
}

async function setTextSafely(
  node: TextNode,
  value: string,
  cardLabel: string,
  errors: string[]
): Promise<void> {
  try {
    await loadFontsFor(node);
    node.characters = value;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push(`${cardLabel} · ${node.name}: falha ao escrever texto (${msg}).`);
  }
}

function setImageVariant(
  node: InstanceNode,
  variantName: string,
  cardLabel: string,
  errors: string[]
): void {
  try {
    node.setProperties({ [IMAGE_VARIANT_PROP]: variantName });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push(
      `${cardLabel} · ${IMAGE_NODE_NAME}: não foi possível aplicar variante ` +
        `"${variantName}" na propriedade "${IMAGE_VARIANT_PROP}" (${msg}).`
    );
  }
}

function setBottomTagsToggles(
  node: InstanceNode,
  produto: Produto,
  cardLabel: string,
  errors: string[]
): void {
  function normalizePropName(name: string): string {
    return name
      .split("#")[0]
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[._-]+/g, " ")
      .replace(/\s+/g, " ");
  }

  function collectInstanceNodes(root: SceneNode): InstanceNode[] {
    const out: InstanceNode[] = [];
    const stack: SceneNode[] = [root];
    while (stack.length > 0) {
      const current = stack.pop() as SceneNode;
      if (current.type === "INSTANCE") {
        out.push(current);
      }
      if ("children" in current) {
        for (const child of current.children) {
          stack.push(child);
        }
      }
    }
    return out;
  }

  try {
    const candidates = collectInstanceNodes(node);
    const expected = Object.entries(TAGS_TOGGLE_PROP_MAP) as Array<
      [TagToggleProdutoKey, string]
    >;

    // Mapeia cada nome normalizado de propriedade para a primeira instância
    // que o expõe (candidatos percorridos com raiz primeiro, depois filhos).
    // Isso garante que propriedades em sub-instâncias distintas — como
    // "Tags Logística" em um nó separado — sejam aplicadas corretamente.
    const propToCandidate = new Map<
      string,
      { candidate: InstanceNode; actualKey: string }
    >();

    for (const candidate of candidates) {
      const compProps = candidate.componentProperties ?? {};
      for (const [key, prop] of Object.entries(compProps)) {
        // Apenas propriedades BOOLEAN: evita erro de tipo ao chamar setProperties
        // com valor booleano em propriedades VARIANT/TEXT/INSTANCE_SWAP.
        if (prop.type !== "BOOLEAN") continue;
        const normalized = normalizePropName(key);
        if (!propToCandidate.has(normalized)) {
          propToCandidate.set(normalized, { candidate, actualKey: key });
        }
      }
    }

    // Agrupa propriedades por instância-destino
    const payloads = new Map<InstanceNode, Record<string, boolean>>();
    let matched = 0;

    for (const [produtoKey, figmaName] of expected) {
      const hit = propToCandidate.get(normalizePropName(figmaName));
      if (hit) {
        if (!payloads.has(hit.candidate)) payloads.set(hit.candidate, {});
        payloads.get(hit.candidate)![hit.actualKey] =
          produto[produtoKey] as boolean;
        matched++;
      }
    }

    if (matched === 0) {
      errors.push(
        `${cardLabel} · ${TAGS_BOTTOM_NODE_NAME}: nenhuma propriedade de toggle ` +
          `foi encontrada em ${TAGS_BOTTOM_NODE_NAME} ou instâncias filhas.`
      );
      return;
    }

    // Try-catch por candidato: falha em um não impede os demais
    for (const [candidate, payload] of payloads) {
      try {
        candidate.setProperties(payload);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(
          `${cardLabel} · ${TAGS_BOTTOM_NODE_NAME}: erro ao aplicar ` +
            `[${Object.keys(payload).join(", ")}] (${msg}).`
        );
      }
    }

    if (matched < expected.length) {
      const missingLabels = expected
        .map(([, figmaName]) => figmaName)
        .filter(
          (name) => !propToCandidate.has(normalizePropName(name))
        );
      errors.push(
        `${cardLabel} · ${TAGS_BOTTOM_NODE_NAME}: ${expected.length - matched} ` +
          `toggle(s) não encontrados (${missingLabels.join(", ")}).`
      );
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    errors.push(
      `${cardLabel} · ${TAGS_BOTTOM_NODE_NAME}: falha ao aplicar toggles ` +
        `(verifique se as propriedades booleanas existem no componente: ` +
        `${Object.values(TAGS_TOGGLE_PROP_MAP).join(", ")}) (${msg}).`
    );
  }
}

function diagnoseSelection(): void {
  const selection = figma.currentPage.selection;
  if (selection.length === 0) {
    sendDiagnosticResult(
      "Diagnóstico",
      ["Nenhum card selecionado.", "Selecione ao menos 1 card e tente novamente."],
      "error"
    );
    return;
  }

  const expectedTagProps = Object.values(TAGS_TOGGLE_PROP_MAP);
  const cards = resolveSelectionToCards(selection);
  const details: string[] = [];

  details.push(`Cards selecionados: ${selection.length} (analisando ${cards.length}).`);

  for (let i = 0; i < cards.length; i++) {
    const card = cards[i];
    const nodes = collectDescendants(card);
    details.push("");
    details.push(`Card ${i + 1}: ${card.name}`);

    const expectedLayers = [
      "#titulo",
      "#desconto",
      "#preco-pix",
      "#centavos",
      "#preco-parcelado",
      "#descricao",
      IMAGE_NODE_NAME,
      TAGS_BOTTOM_NODE_NAME,
    ];

    for (const layerName of expectedLayers) {
      const found = nodes.find((n) => n.name === layerName);
      details.push(
        `- ${layerName}: ${found ? `OK (${found.type})` : "NAO ENCONTRADO"}`
      );
    }

    const tagsNode = nodes.find((n) => n.name === TAGS_BOTTOM_NODE_NAME);
    if (tagsNode && tagsNode.type === "INSTANCE") {
      const compProps = tagsNode.componentProperties ?? {};
      const propEntries = Object.entries(compProps);
      details.push(`- Propriedades expostas em ${TAGS_BOTTOM_NODE_NAME}: ${propEntries.length}`);
      details.push(
        `  ${propEntries.map(([k, p]) => `${k} (${p.type})`).join(", ") || "(nenhuma)"}`
      );

      // Compara com normalização para ignorar o sufixo #id das chaves do Figma
      function normProp(name: string): string {
        return name.split("#")[0].trim().toLowerCase()
          .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
          .replace(/[._-]+/g, " ").replace(/\s+/g, " ");
      }
      const booleanProps = propEntries
        .filter(([, p]) => p.type === "BOOLEAN")
        .map(([k]) => normProp(k));
      const missing = expectedTagProps.filter(
        (p) => !booleanProps.includes(normProp(p))
      );
      if (missing.length > 0) {
        details.push(`- Toggles BOOLEAN faltando: ${missing.join(", ")}`);
      } else {
        details.push("- Todos os toggles BOOLEAN esperados foram encontrados.");
      }
    }
  }

  sendDiagnosticResult("Diagnóstico da seleção", details, "info");
}

async function populateCard(
  card: SceneNode,
  produto: Produto,
  cardIndex: number,
  errors: string[]
): Promise<void> {
  const cardLabel = `Card ${cardIndex + 1} (${card.name})`;
  const nodes = collectDescendants(card);

  let matched = 0;

  for (const node of nodes) {
    const name = node.name;

    if (name === IMAGE_NODE_NAME) {
      if (node.type === "INSTANCE") {
        setImageVariant(node, produto.imagem, cardLabel, errors);
        matched++;
      } else {
        errors.push(
          `${cardLabel} · ${IMAGE_NODE_NAME}: esperado InstanceNode, ` +
            `encontrado ${node.type}.`
        );
      }
      continue;
    }

    if (name === TAGS_BOTTOM_NODE_NAME) {
      if (node.type === "INSTANCE") {
        setBottomTagsToggles(node, produto, cardLabel, errors);
        matched++;
      } else {
        errors.push(
          `${cardLabel} · ${TAGS_BOTTOM_NODE_NAME}: esperado InstanceNode, ` +
            `encontrado ${node.type}.`
        );
      }
      continue;
    }

    const field = FIELD_MAP[name];
    if (field) {
      if (node.type === "TEXT") {
        await setTextSafely(node, produto[field], cardLabel, errors);
        matched++;
      } else {
        errors.push(
          `${cardLabel} · ${name}: esperado TextNode, encontrado ${node.type}.`
        );
      }
    }
  }

  if (matched === 0) {
    errors.push(
      `${cardLabel}: nenhuma camada com nomes esperados (#titulo, #preco-pix, ` +
        `#desconto, #centavos, #preco-parcelado, #descricao, #imagem, ` +
        `${TAGS_BOTTOM_NODE_NAME}) foi encontrada.`
    );
  }
}

// ---------- Handler ----------

figma.ui.onmessage = async (msg: { type: string; [k: string]: unknown }) => {
  if (msg.type === "request-saved-url") {
    const url = await figma.clientStorage.getAsync(STORAGE_KEY);
    figma.ui.postMessage({ type: "saved-url", url: url ?? "" });
    return;
  }

  // ---------- Fetch de CSV sem CORS ----------
  // O sandbox (main thread) não possui as restrições de CORS do browser.
  // Com networkAccess.allowedDomains: ["*"] no manifest, fetch funciona
  // diretamente para qualquer URL, incluindo Google Sheets publicados.
  if (msg.type === "fetch-csv") {
    const url = msg.url as string;
    const requestId = msg.requestId as number;
    try {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ao acessar: ${url}`);
      }
      const text = await response.text();
      figma.ui.postMessage({ type: "csv-result", requestId, text });
    } catch (err) {
      let error: string;
      if (err instanceof Error) {
        error = err.message;
      } else if (typeof err === "string") {
        error = err;
      } else {
        // O sandbox do Figma pode lançar objetos não-Error; tenta serializar
        try {
          const serialized = JSON.stringify(err);
          error = serialized && serialized !== "{}"
            ? `Erro ao fazer fetch: ${serialized}`
            : "Falha na requisição (sandbox)";
        } catch {
          error = "Falha na requisição (erro não serializável)";
        }
      }
      figma.ui.postMessage({ type: "csv-result", requestId, error });
    }
    return;
  }

  if (msg.type === "populate") {
    try {
      const produtos = msg.produtos as Produto[] | undefined;
      const url = msg.url as string | undefined;
      const diagnosticMode = msg.diagnostic === true;

      if (!Array.isArray(produtos) || produtos.length === 0) {
        sendError("Nenhum produto recebido da planilha.");
        return;
      }

      if (typeof url === "string" && url.length > 0) {
        await figma.clientStorage.setAsync(STORAGE_KEY, url);
      }

      const selection = figma.currentPage.selection;
      if (selection.length === 0) {
        sendError(
          "Selecione ao menos 1 card no Figma antes de popular."
        );
        return;
      }

      const cards = resolveSelectionToCards(selection);
      const errors: string[] = [];

      for (let i = 0; i < cards.length; i++) {
        const produto = produtos[i % produtos.length];
        await populateCard(cards[i], produto, i, errors);
      }

      sendDone(cards.length, errors);
      if (diagnosticMode) {
        diagnoseSelection();
      }
    } catch (err) {
      // Garante que o botão nunca fique preso em caso de erro inesperado
      const msg2 = err instanceof Error ? err.message : String(err);
      sendError(`Erro inesperado no plugin: ${msg2}`);
    }
    return;
  }

  if (msg.type === "diagnose") {
    try {
      diagnoseSelection();
    } catch (err) {
      const msg2 = err instanceof Error ? err.message : String(err);
      sendDiagnosticResult("Diagnóstico", [`Falha ao diagnosticar: ${msg2}`], "error");
    }
    return;
  }
};
