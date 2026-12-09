import { db } from './db.ts';

export interface CepAddress {
  cep: string;
  street: string;
  neighborhood: string;
  city: string;
  state: string;
  source: 'viacep' | 'regional_table';
}

export interface ShippingQuote {
  id: string;
  carrier: string;
  service: string;
  price_cents: number;
  eta_days: number;
  provider: 'melhor_envio' | 'correios_estimado' | 'atelier_retirada';
}

const CEP_PREFIX_REGIONS: Record<string, { city: string; state: string; zoneFactor: number; baseDays: number }> = {
  '0': { city: 'São Paulo', state: 'SP', zoneFactor: 1.0, baseDays: 2 },
  '1': { city: 'Campinas / Interior', state: 'SP', zoneFactor: 1.15, baseDays: 3 },
  '2': { city: 'Rio de Janeiro', state: 'RJ', zoneFactor: 1.25, baseDays: 3 },
  '3': { city: 'Belo Horizonte', state: 'MG', zoneFactor: 1.3, baseDays: 4 },
  '4': { city: 'Salvador', state: 'BA', zoneFactor: 1.55, baseDays: 6 },
  '5': { city: 'Recife', state: 'PE', zoneFactor: 1.65, baseDays: 7 },
  '6': { city: 'Fortaleza / Norte', state: 'CE', zoneFactor: 1.8, baseDays: 8 },
  '7': { city: 'Brasília / Centro-Oeste', state: 'DF', zoneFactor: 1.4, baseDays: 5 },
  '8': { city: 'Curitiba', state: 'PR', zoneFactor: 1.28, baseDays: 3 },
  '9': { city: 'Porto Alegre', state: 'RS', zoneFactor: 1.38, baseDays: 4 },
};

export function normalizeCep(cep: string): string {
  return cep.replace(/\D/g, '').slice(0, 8);
}

export async function lookupCepAddress(rawCep: string): Promise<CepAddress | null> {
  const cep = normalizeCep(rawCep);
  if (cep.length !== 8) return null;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const resp = await fetch(`https://viacep.com.br/ws/${cep}/json/`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (resp.ok) {
      const data = (await resp.json()) as {
        erro?: boolean;
        logradouro?: string;
        bairro?: string;
        localidade?: string;
        uf?: string;
      };
      if (!data.erro && data.localidade && data.uf) {
        return {
          cep,
          street: data.logradouro || '',
          neighborhood: data.bairro || '',
          city: data.localidade,
          state: data.uf,
          source: 'viacep',
        };
      }
    }
  } catch {
    // Fallback to deterministic Brazilian CEP region table when offline
  }

  const region = CEP_PREFIX_REGIONS[cep[0]] || CEP_PREFIX_REGIONS['0'];
  return {
    cep,
    street: '',
    neighborhood: '',
    city: region.city,
    state: region.state,
    source: 'regional_table',
  };
}

export async function calculateShippingQuotes(params: {
  cep: string;
  weightGrams: number;
  subtotalCents: number;
  freeShippingByLoyaltyOrCoupon?: boolean;
}): Promise<{ quotes: ShippingQuote[]; address: CepAddress | null; integrationMode: 'melhor_envio' | 'correios_tabela' }> {
  const cleanCep = normalizeCep(params.cep);
  if (cleanCep.length !== 8) {
    throw new Error('CEP inválido. Informe 8 dígitos.');
  }

  const address = await lookupCepAddress(cleanCep);
  const weightKg = Math.max(0.3, params.weightGrams / 1000);
  const originCep = normalizeCep(process.env.CORREIOS_CEP_ORIGEM || '01310100') || '01310100';

  const thresholdSetting = db
    .prepare(`SELECT value FROM store_settings WHERE key = 'free_shipping_threshold_cents'`)
    .get() as { value: string } | undefined;
  const freeThreshold = Number(thresholdSetting?.value || '49900');
  const qualifiesFreeStandard =
    Boolean(params.freeShippingByLoyaltyOrCoupon) || params.subtotalCents >= freeThreshold;

  const pickupSetting = db
    .prepare(`SELECT value FROM store_settings WHERE key = 'pickup_enabled'`)
    .get() as { value: string } | undefined;
  const pickupEnabled = pickupSetting?.value !== 'false';

  const quotes: ShippingQuote[] = [];
  let integrationMode: 'melhor_envio' | 'correios_tabela' = 'correios_tabela';

  const melhorEnvioToken = process.env.MELHOR_ENVIO_TOKEN?.trim();
  if (melhorEnvioToken) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const resp = await fetch('https://melhorenvio.com.br/api/v2/me/shipment/calculate', {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${melhorEnvioToken}`,
          'User-Agent': 'NEUROTIC Streetwear (contato@neurotic.com.br)',
        },
        body: JSON.stringify({
          from: { postal_code: originCep },
          to: { postal_code: cleanCep },
          package: {
            height: 12,
            width: 28,
            length: 36,
            weight: weightKg,
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (resp.ok) {
        const list = (await resp.json()) as Array<{
          id: number;
          name: string;
          price?: string;
          delivery_time?: number;
          error?: string;
          company?: { name: string };
        }>;
        const valid = list.filter((q) => !q.error && q.price);
        if (valid.length > 0) {
          integrationMode = 'melhor_envio';
          for (const item of valid.slice(0, 3)) {
            const rawCents = Math.round(Number(item.price) * 100);
            const isEcon = item.name.toLowerCase().includes('pac') || item.name.toLowerCase().includes('econ');
            quotes.push({
              id: `me_${item.id}`,
              carrier: item.company?.name || 'Melhor Envio',
              service: item.name,
              price_cents: qualifiesFreeStandard && isEcon ? 0 : rawCents,
              eta_days: item.delivery_time || 5,
              provider: 'melhor_envio',
            });
          }
        }
      }
    } catch {
      // Fall back smoothly to regional Correios table if Melhor Envio times out
    }
  }

  if (quotes.length === 0) {
    const region = CEP_PREFIX_REGIONS[cleanCep[0]] || CEP_PREFIX_REGIONS['0'];
    const weightExtra = Math.max(0, weightKg - 0.5) * 650;
    const pacCents = Math.round((1990 + weightExtra) * region.zoneFactor);
    const sedexCents = Math.round((3490 + weightExtra * 1.35) * region.zoneFactor);

    quotes.push({
      id: 'correios_pac',
      carrier: 'Correios',
      service: qualifiesFreeStandard ? 'PAC (Frete Grátis)' : 'PAC Econômico',
      price_cents: qualifiesFreeStandard ? 0 : pacCents,
      eta_days: region.baseDays + 3,
      provider: 'correios_estimado',
    });

    quotes.push({
      id: 'correios_sedex',
      carrier: 'Correios',
      service: 'SEDEX Expresso',
      price_cents: sedexCents,
      eta_days: Math.max(1, region.baseDays),
      provider: 'correios_estimado',
    });
  }

  if (pickupEnabled) {
    quotes.push({
      id: 'atelier_pickup',
      carrier: 'NEURÓTIC Atelier',
      service: 'Retirada em Loja (São Paulo - SP)',
      price_cents: 0,
      eta_days: 1,
      provider: 'atelier_retirada',
    });
  }

  return { quotes, address, integrationMode };
}
