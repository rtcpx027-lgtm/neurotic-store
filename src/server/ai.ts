import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import { db, getLoyaltyTier } from './db.ts';

let aiClient: GoogleGenAI | null = null;

function getAiClient(): GoogleGenAI | null {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return null;
  if (!aiClient) {
    aiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return aiClient;
}

export const NEUROTIC_BRAND_STORY = `NEURÓTIC STREETWEAR — Uma história de origem, resistência e conexão internacional.

Toda grande história começa de algum lugar. A da NEURÓTIC começou nas ruas da comunidade de Itararé, no Espírito Santo, através de um jovem chamado Roni, conhecido como Coni Barbeiro, o Roni do Corte.

Criado na realidade da periferia, Roni conheceu desde cedo as dificuldades que milhares de jovens brasileiros enfrentam diariamente: poucas oportunidades, falta de apoio, dificuldades para estudar, limitações financeiras e uma realidade em que muitas vezes parece que o mundo não oferece caminhos para quem nasce longe dos grandes centros.

Mas Roni tinha uma coisa que nenhuma dificuldade conseguiu tirar dele: a vontade de vencer. Enquanto muitos caminhos pareciam não levar a lugar algum, ele decidiu continuar acreditando no próprio potencial. Conheceu as dificuldades da rua, viu de perto as escolhas difíceis que a vida coloca diante de um jovem da comunidade, mas não deixou que o submundo definisse seu destino. Sua escolha foi trabalhar, persistir, evoluir e construir seu próprio caminho.

Com o tempo, a vida o levou para a Europa. Longe de suas origens, Roni construiu sua família, ampliou sua visão de mundo e começou a transformar seus sonhos em realidade. Foi dessa trajetória que nasceu a NEURÓTIC STREETWEAR.

Muito mais do que uma marca de roupas, a NEURÓTIC representa uma mentalidade: a de quem veio de baixo, enfrentou dificuldades e não aceitou que sua origem determinasse até onde poderia chegar. Uma marca que carrega a identidade das ruas, a personalidade da periferia e a visão de quem acredita que o mundo não tem fronteiras para os seus sonhos.

Hoje, a NEURÓTIC representa uma conexão entre diferentes culturas e territórios: do Espírito Santo ao Rio de Janeiro, de São Paulo ao Brasil inteiro; do Brasil a Portugal, Luxemburgo e Alemanha (BRASIL conectado à EUROPA).

Não importa seu CEP, seu passado ou de onde você veio. O que importa é sua mentalidade, sua caminhada e até onde você está disposto a chegar.
Não é sobre vestir uma etiqueta. É sobre vestir uma história.

NEURÓTIC STREETWEAR — DA COMUNIDADE PARA O MUNDO · BRAZIL CONNECTION EUROPE.
Criada por Roni (Coni Barbeiro / Roni do Corte).`;

interface DbProductSummary {
  id: number;
  sku: string;
  name: string;
  category_slug: string;
  price_cents: number;
  promo_price_cents: number | null;
  bundle_qty: number | null;
  bundle_price_cents: number | null;
  is_new_release: number;
  is_best_seller: number;
  is_exclusive: number;
}

interface DbVariantSummary {
  product_id: number;
  size: string;
  color: string;
  stock: number;
}

function formatReais(cents: number): string {
  return `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`;
}

function formatProductLine(p: DbProductSummary, variants: DbVariantSummary[]): string {
  const unit = formatReais(p.promo_price_cents ?? p.price_cents);
  const combo =
    p.bundle_qty && p.bundle_price_cents
      ? ` · Promoção ${p.bundle_qty} por ${formatReais(p.bundle_price_cents)}`
      : '';
  const availableVars = variants.filter((v) => v.product_id === p.id && v.stock > 0);
  const sizes = Array.from(new Set(availableVars.map((v) => v.size))).join(', ');
  const colors = Array.from(new Set(availableVars.map((v) => v.color))).join(', ');
  const details = [sizes ? `Tamanhos: ${sizes}` : '', colors ? `Cores: ${colors}` : '']
    .filter(Boolean)
    .join(' | ');
  return `• **${p.name}** — ${unit}${combo}${details ? `\n  (${details})` : ''}`;
}

function buildDeterministicAssistantReply(params: {
  message: string;
  products: DbProductSummary[];
  variants: DbVariantSummary[];
  whatsappUrl: string;
  locale?: string;
}): string {
  const loc = (params.locale || 'pt').toLowerCase().slice(0, 2);
  if (loc !== 'pt') {
    const quickMap: Record<string, string> = {
      en: `Hello! I am **NEURÓTIC IA** from **NEURÓTIC STREETWEAR** (Brazil ↔ Europe). Tees & Tanks are **R$ 59.99** (**2 for R$ 100** auto-combo in bag) and Bucket Hats are **R$ 75.00**. You can buy directly or send your order straight to our WhatsApp (+352 661 339 966) below!`,
      fr: `Bonjour ! Je suis **NEURÓTIC IA** (**NEURÓTIC STREETWEAR**, Brésil ↔ Europe). T-shirts à **R$ 59,99** (offre **2 pour R$ 100**) et Bucket Hats à **R$ 75,00**. Finalisez en ligne ou envoyez votre commande directement sur WhatsApp (+352 661 339 966) ci-dessous !`,
      es: `¡Hola! Soy **NEURÓTIC IA** (**NEURÓTIC STREETWEAR**, Brasil ↔ Europa). Camisetas a **R$ 59,99** (**2 por R$ 100**) y Bucket Hats a **R$ 75,00**. Finaliza online o envía tu pedido directo a WhatsApp (+352 661 339 966).`,
      de: `Hallo! Ich bin **NEURÓTIC IA** (**NEURÓTIC STREETWEAR**, Brasilien ↔ Europa). Shirts für **R$ 59,99** (**2 für R$ 100** Kombi) und Bucket Hats für **R$ 75,00**. Bestellen Sie direkt oder über WhatsApp (+352 661 339 966).`,
      it: `Ciao! Sono **NEURÓTIC IA** (**NEURÓTIC STREETWEAR**, Brasile ↔ Europa). T-shirt a **R$ 59,99** (**2 a R$ 100**) e Bucket Hat a **R$ 75,00**. Ordina sul sito o invia su WhatsApp (+352 661 339 966).`,
      ru: `Здравствуйте! Я **NEURÓTIC IA** (**NEURÓTIC STREETWEAR**, Бразилия ↔ Европа). Футболки и майки стоят **R$ 59,99** (**акция 2 за R$ 100**), панамы Bucket Hat — **R$ 75,00**. Оформите заказ на сайте или отправьте прямо в наш WhatsApp (+352 661 339 966)!`,
    };
    const q = params.message.toLowerCase();
    if (/story|histor|истори|comb|100|pay|pag|оплат|size|talla|размер|ship|envi|достав/i.test(q) && loc === 'ru') {
      return `**NEURÓTIC STREETWEAR** создана Рони (Итараре, Бразилия → Европа). Футболки: **R$ 59,99** (комбо **2 за R$ 100**), панама Bucket Hat: **R$ 75,00**. Доступна оплата PIX, картой и быстрый заказ в WhatsApp (+352 661 339 966).`;
    }
    return quickMap[loc] || quickMap.en;
  }
  const q = params.message.toLowerCase();

  if (
    /hist[oó]ria|est[oó]ria|surgiu|veio|origem|roni|coni|itarar[eé]|quem criou|fundador|brasil|europa|portugal|luxemburgo|alemanha/.test(
      q
    )
  ) {
    return NEUROTIC_BRAND_STORY;
  }

  if (/bucket|chap[eé]u|bon[eé]|acess[oó]rio/.test(q)) {
    const hats = params.products.filter(
      (p) => /bucket|chap[eé]u/i.test(p.name) || p.category_slug === 'acessorios'
    );
    if (hats.length > 0) {
      return `Confira nossas opções de **Chapéu Bucket Hat & Acessórios** em estoque:\n\n${hats
        .map((p) => formatProductLine(p, params.variants))
        .join('\n\n')}\n\nVocê pode clicar direto em **Comprar Agora** para finalizar via PIX, Cartão de Crédito (até 6x) ou Débito.`;
    }
  }

  if (/camisa|camiseta|regata|cropped|racing|coroa|splash|ver[aã]o/.test(q)) {
    const shirts = params.products.filter(
      (p) =>
        p.bundle_qty === 2 ||
        /camis|regata|cropped/i.test(p.name) ||
        p.category_slug === 'camisetas'
    );
    if (shirts.length > 0) {
      return `Nossas **Camisetas e Regatas NEURÓTIC** saem a **R$ 59,99** (ou **2 por R$ 100,00** no combo automático — você pode misturar estampas, cores e tamanhos):\n\n${shirts
        .slice(0, 6)
        .map((p) => formatProductLine(p, params.variants))
        .join('\n\n')}`;
    }
  }

  if (/pix|cart[aã]o|cr[eé]dito|d[eé]bito|pagar|pagamento|parcel/.test(q)) {
    return 'Aceitamos **PIX** (QR Code instantâneo e Copia e Cola), **Cartão de Crédito** (em até 6x sem juros) e **Cartão de Débito**. Você pode finalizar direto clicando em **"Comprar Agora"** em qualquer peça ou usando o carrinho.';
  }

  if (/combo|100|promo|59|75|desconto|cupom|fidelidade|pontos|club/.test(q)) {
    const comboItems = params.products
      .filter((p) => p.bundle_qty && p.bundle_price_cents)
      .map((p) => formatProductLine(p, params.variants))
      .join('\n');
    return `Promoção ativa na loja:\n• **Camisetas e Regatas**: **R$ 59,99** cada ou **2 por R$ 100,00** (desconto automático no carrinho e na compra direta — pode misturar modelos e tamanhos!)\n• **Chapéu Bucket Hat NEURÓTIC 2020**: **R$ 75,00**\n\nPeças no combo 2 por R$ 100:\n${comboItems}\n\nNo **NEURÓTIC Black Club**, cada R$ 1,00 vira pontos para trocar por cupons exclusivos. Cupom inicial: **NEUROTIC10** (10% OFF acima de R$ 150).`;
  }

  if (/tamanho|estoque|dispon[ií]vel|p\b|m\b|g\b|gg\b|troca|devolu/.test(q)) {
    const recentDrop = [...params.products].sort((a, b) => b.id - a.id).slice(0, 6);
    return `Estoque real atualizado das nossas peças principais:\n\n${recentDrop
      .map((p) => formatProductLine(p, params.variants))
      .join('\n\n')}\n\nTroca garantida em até **30 dias** para ajuste de tamanho (ou 7 dias pelo CDC).`;
  }

  if (/frete|entrega|prazo|cep|envio|retirada/.test(q)) {
    return 'Calculamos frete **PAC e SEDEX** pelos Correios/Melhor Envio automaticamente pelo seu CEP na sacola ou no checkout. Compras acima de **R$ 499,00** ou membros **Monolith** contam com frete grátis elegível.';
  }

  const featuredDrop = [...params.products]
    .sort((a, b) => {
      const aPriority = a.bundle_qty === 2 || /bucket/i.test(a.name) ? 1 : 0;
      const bPriority = b.bundle_qty === 2 || /bucket/i.test(b.name) ? 1 : 0;
      if (aPriority !== bPriority) return bPriority - aPriority;
      return b.id - a.id;
    })
    .slice(0, 6);

  const topList = featuredDrop.map((p) => formatProductLine(p, params.variants)).join('\n');

  return `Olá! Sou a **NEURÓTIC IA**, assistente da **NEURÓTIC STREETWEAR** (de Itararé/ES para o Brasil e Europa).\n\nPrincipais destaques em estoque:\n${topList}\n\nPergunte sobre **combo 2 por R$ 100**, **Chapéu Bucket Hat (R$ 75)**, **tamanhos**, **história da NEURÓTIC**, **frete** ou **PIX / Cartão**!`;
}

export async function askNeuroticAssistant(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  userId?: number;
  locale?: string;
}): Promise<{ reply: string; whatsappUrl: string }> {
  const settingsRows = db.prepare(`SELECT key, value FROM store_settings`).all() as Array<{
    key: string;
    value: string;
  }>;
  const settings = Object.fromEntries(settingsRows.map((r) => [r.key, r.value]));
  const waNum = (settings.whatsapp_number || '352661339966').replace(/\D/g, '');
  const whatsappUrl = `https://wa.me/${waNum}?text=${encodeURIComponent(
    'Olá equipe NEURÓTIC! Fui encaminhado pela NEURÓTIC IA e preciso de atendimento.'
  )}`;

  const products = db
    .prepare(`
      SELECT id, sku, name, category_slug, price_cents, promo_price_cents, bundle_qty, bundle_price_cents, is_new_release, is_best_seller, is_exclusive
      FROM products WHERE active = 1 ORDER BY is_featured DESC, id DESC
    `)
    .all() as DbProductSummary[];

  const variants = db
    .prepare(`SELECT product_id, size, color, stock FROM product_variants`)
    .all() as DbVariantSummary[];

  const catalogContext = products.map((p) => {
    const pVars = variants
      .filter((v) => v.product_id === p.id)
      .map((v) => `${v.size}/${v.color}: ${v.stock} un.`)
      .join(', ');
    const effectivePrice = (p.promo_price_cents ?? p.price_cents) / 100;
    const origPrice = p.price_cents / 100;
    const bundleNote =
      p.bundle_qty && p.bundle_price_cents
        ? ` | Combo: ${p.bundle_qty} por R$ ${(p.bundle_price_cents / 100).toFixed(2)}`
        : '';
    return `- [${p.sku}] ${p.name} (cat: ${p.category_slug}) | R$ ${effectivePrice.toFixed(2)}${
      p.promo_price_cents ? ` (de R$ ${origPrice.toFixed(2)})` : ''
    }${bundleNote} | Estoque: ${pVars}`;
  });

  const publicCoupons = db
    .prepare(`SELECT code, type, value, min_order_cents, description FROM coupons WHERE active = 1 AND owner_user_id IS NULL`)
    .all() as Array<{ code: string; type: string; value: number; min_order_cents: number; description: string }>;

  let customerContext = 'Visitante não autenticado.';
  if (params.userId) {
    const user = db
      .prepare(`SELECT name, loyalty_points, lifetime_points FROM users WHERE id = ?`)
      .get(params.userId) as { name: string; loyalty_points: number; lifetime_points: number } | undefined;
    const orders = db
      .prepare(`SELECT order_number, order_status, payment_status, tracking_code, total_cents FROM orders WHERE user_id = ? ORDER BY id DESC LIMIT 3`)
      .all(params.userId) as Array<{
      order_number: string;
      order_status: string;
      payment_status: string;
      tracking_code: string;
      total_cents: number;
    }>;

    if (user) {
      const tier = getLoyaltyTier(user.lifetime_points);
      customerContext = `Cliente autenticado: ${user.name}. Pontos disponíveis: ${user.loyalty_points} pts (Nível ${tier.name} - ${tier.perk}). Pedidos recentes: ${
        orders.length
          ? orders
              .map(
                (o) =>
                  `${o.order_number} (status: ${o.order_status}, pagamento: ${o.payment_status}${
                    o.tracking_code ? `, rastreio: ${o.tracking_code}` : ''
                  })`
              )
              .join('; ')
          : 'Nenhum pedido registrado.'
      }`;
    }
  }

  const languageLabelMap: Record<string, string> = {
    pt: 'Português (BR)',
    en: 'English',
    fr: 'Français (French)',
    es: 'Español (Spanish)',
    de: 'Deutsch (German)',
    it: 'Italiano (Italian)',
    ru: 'Русский (Russian)',
  };
  const visitorLangLabel = languageLabelMap[(params.locale || 'pt').toLowerCase().slice(0, 2)] || 'Português (BR)';

  const systemInstruction = `Você é a NEURÓTIC IA, assistente oficial da marca de moda de rua e streetwear NEURÓTIC STREETWEAR (tema Clean Store em preto e branco).
IDIOMA OBRIGATÓRIO DA RESPOSTA: Responda SEMPRE no idioma do visitante detectado (${visitorLangLabel}), mantendo naturalidade, tom urbano, autêntico e direto.

HISTÓRIA OFICIAL DA MARCA (USE SEMPRE QUE PERGUNTAREM COMO SURGIU, QUAL A HISTÓRIA/ESTÓRIA OU DE ONDE VEIO A NEURÓTIC):
${NEUROTIC_BRAND_STORY}

REGRAS INVIOLÁVEIS:
1. NUNCA invente estoque, tamanhos, preços, prazos ou confirmações de pagamento. Use EXCLUSIVAMENTE os dados reais abaixo.
2. Se o tamanho/cor desejado estiver com estoque 0, informe claramente que está esgotado e sugira alternativas reais em estoque.
3. Compra direta e pagamentos aceitos: O cliente pode clicar em "Comprar Agora" diretamente em qualquer peça (sem precisar adicionar à sacola) ou usar o carrinho. Pagamentos aceitos: PIX (QR Code instantâneo), Cartão de Crédito (parcelamento até 6x) e Cartão de Débito.
4. Promoção Combo: Camisetas participantes de R$ 59,90 ou R$ 59,99 saem por 2 por R$ 100,00 (pode misturar estampas/modelos e tamanhos diferentes). Chapéu Bucket Hat NEURÓTIC 2020 sai por R$ 75,00.
5. Entrega: Cálculo por CEP via Correios/Melhor Envio (PAC e SEDEX). Frete grátis nacional a partir de R$ ${(
    Number(settings.free_shipping_threshold_cents || '49900') / 100
  ).toFixed(2)} ou para membros Monolith. Retirada gratuita disponível: ${
    settings.pickup_enabled === 'true' ? settings.pickup_address : 'Indisponível no momento'
  }.
6. Programa de Fidelidade NEURÓTIC Black Club: 1 ponto por R$ 1,00 em pedidos confirmados; níveis Member (1x), Obsidian (1.25x, >=1000 pts) e Monolith (1.5x, >=3000 pts).
7. Trocas/devoluções: até 7 dias corridos após o recebimento (CDC) ou 30 dias para troca de tamanho com etiqueta intacta.
8. Mantenha respostas limpas (sem links markdown longos; o botão do WhatsApp já aparece automaticamente abaixo da sua mensagem).

CATÁLOGO REAL ATUAL:
${catalogContext.join('\n')}

CUPONS PÚBLICOS ATIVOS:
${publicCoupons.map((c) => `- ${c.code}: ${c.description}`).join('\n') || 'Nenhum cupom público ativo no momento.'}

CONTEXTO DO CLIENTE:
${customerContext}`;

  const ai = getAiClient();
  if (!ai) {
    return {
      reply: buildDeterministicAssistantReply({
        message: params.message,
        products,
        variants,
        whatsappUrl,
        locale: params.locale,
      }),
      whatsappUrl,
    };
  }

  const formattedHistory = params.history
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'Cliente' : 'NEURÓTIC IA'}: ${h.text}`)
    .join('\n');

  const prompt = formattedHistory
    ? `${formattedHistory}\nCliente: ${params.message}\nNEURÓTIC IA:`
    : params.message;

  // Free-tier Gemini model (gemini-4-hydrogen) with strict 5.5s timeout so chat never hangs
  const controller = new AbortController();
  let timerId: ReturnType<typeof setTimeout> | undefined;
  try {
    const geminiPromise = ai.models
      .generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          abortSignal: controller.signal,
        },
      })
      .catch(() => null);

    const timeoutPromise = new Promise<null>((resolve) => {
      timerId = setTimeout(() => {
        controller.abort();
        resolve(null);
      }, 5500);
    });

    const response = await Promise.race([geminiPromise, timeoutPromise]);
    const text = response?.text?.trim();
    if (text) {
      return { reply: text, whatsappUrl };
    }
  } catch (err) {
    console.error('Gemini (gemini-4-hydrogen) unavailable, using zero-cost local concierge:', err);
  } finally {
    if (timerId) clearTimeout(timerId);
  }

  return {
    reply: buildDeterministicAssistantReply({
      message: params.message,
      products,
      variants,
      whatsappUrl,
      locale: params.locale,
    }),
    whatsappUrl,
  };
}
