import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { db, getLoyaltyTier } from './db.ts';

export interface CreatePaymentResult {
  provider: string;
  external_id: string;
  status: 'pending' | 'approved' | 'rejected';
  is_sandbox: boolean;
  pix_qr_code: string | null;
  pix_copy_paste: string | null;
  card_brand: string | null;
  card_last4: string | null;
  installments: number;
  message: string;
}

function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function buildSandboxPixEmv(orderNumber: string, amountCents: number): string {
  const amountStr = (amountCents / 100).toFixed(2);
  const txid = orderNumber.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || 'NEUROTIC';
  const merchantInfo = `0014br.gov.bcb.pix0125sandbox@neurotic.com.br`;
  const mField = `26${String(merchantInfo.length).padStart(2, '0')}${merchantInfo}`;
  const amtField = `54${String(amountStr.length).padStart(2, '0')}${amountStr}`;
  const txField = `05${String(txid.length).padStart(2, '0')}${txid}`;
  const addField = `62${String(txField.length).padStart(2, '0')}${txField}`;
  const base =
    `000201010212${mField}520400005303986${amtField}5802BR5914NEUROTIC STORE6009SAO PAULO${addField}6304`;
  return `${base}${crc16Ccitt(base)}`;
}

export function isMercadoPagoConfigured(): boolean {
  return Boolean(process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim());
}

export async function createGatewayPayment(params: {
  orderId: number;
  orderNumber: string;
  amountCents: number;
  paymentMethod: 'pix' | 'credit_card' | 'debit_card';
  installments: number;
  customerEmail: string;
  customerName: string;
  cardToken?: string;
  cardBrand?: string;
  cardLast4?: string;
}): Promise<CreatePaymentResult> {
  const mpToken = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim();

  if (mpToken) {
    try {
      const idempotencyKey = `${params.orderNumber}-${crypto.randomUUID()}`;
      const bodyPayload: Record<string, unknown> = {
        transaction_amount: Number((params.amountCents / 100).toFixed(2)),
        description: `Pedido NEURÓTIC ${params.orderNumber}`,
        external_reference: params.orderNumber,
        payer: {
          email: params.customerEmail,
          first_name: params.customerName.split(' ')[0] || 'Cliente',
        },
      };

      if (params.paymentMethod === 'pix') {
        bodyPayload.payment_method_id = 'pix';
      } else {
        bodyPayload.token = params.cardToken;
        bodyPayload.installments = params.paymentMethod === 'debit_card' ? 1 : Math.min(12, Math.max(1, params.installments));
        bodyPayload.payment_method_id = params.cardBrand || 'visa';
      }

      const resp = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify(bodyPayload),
      });

      const data = (await resp.json()) as {
        id?: number;
        status?: string;
        status_detail?: string;
        point_of_interaction?: {
          transaction_data?: { qr_code?: string; qr_code_base64?: string };
        };
      };

      if (resp.ok && data.id) {
        const mappedStatus =
          data.status === 'approved' ? 'approved' : data.status === 'rejected' ? 'rejected' : 'pending';
        const qrBase64 = data.point_of_interaction?.transaction_data?.qr_code_base64;
        return {
          provider: 'mercado_pago',
          external_id: String(data.id),
          status: mappedStatus,
          is_sandbox: false,
          pix_qr_code: qrBase64 ? `data:image/png;base64,${qrBase64}` : null,
          pix_copy_paste: data.point_of_interaction?.transaction_data?.qr_code || null,
          card_brand: params.cardBrand || null,
          card_last4: params.cardLast4 || null,
          installments: params.installments,
          message: 'Transação criada no gateway Mercado Pago.',
        };
      }
    } catch (err) {
      console.error('Mercado Pago API call failed, falling back cleanly:', err);
      throw new Error('Erro de comunicação com o gateway de pagamento. Tente novamente em instantes.');
    }
  }

  // Explicit Sandbox Mode when MERCADO_PAGO_ACCESS_TOKEN is not configured
  const externalId = `MP-SANDBOX-${params.orderId}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  if (params.paymentMethod === 'pix') {
    const emv = buildSandboxPixEmv(params.orderNumber, params.amountCents);
    const qrDataUrl = await QRCode.toDataURL(emv, {
      width: 280,
      margin: 2,
      color: { dark: '#050505', light: '#FFFFFF' },
    });
    return {
      provider: 'mercado_pago_sandbox',
      external_id: externalId,
      status: 'pending',
      is_sandbox: true,
      pix_qr_code: qrDataUrl,
      pix_copy_paste: emv,
      card_brand: null,
      card_last4: null,
      installments: 1,
      message: 'Ambiente de Testes (Sandbox): credenciais reais do Mercado Pago não configuradas. Use o botão de confirmação via webhook autenticado para testar a aprovação.',
    };
  }

  // Tokenized card sandbox (never receives/stores PAN or CVV)
  return {
    provider: 'mercado_pago_sandbox',
    external_id: externalId,
    status: 'pending',
    is_sandbox: true,
    pix_qr_code: null,
    pix_copy_paste: null,
    card_brand: params.cardBrand || 'VISA',
    card_last4: params.cardLast4 || '4242',
    installments: params.paymentMethod === 'debit_card' ? 1 : Math.min(6, Math.max(1, params.installments)),
    message: 'Ambiente de Testes (Sandbox): cartão tokenizado aguardando confirmação de webhook.',
  };
}

export function getWebhookSecret(): string {
  return process.env.MERCADO_PAGO_WEBHOOK_SECRET || 'neurotic_sandbox_webhook_secret';
}

export function signWebhookPayload(dataId: string, requestId: string, ts: string): string {
  const manifest = `id:${dataId};request-id:${requestId};ts:${ts};`;
  const v1 = crypto.createHmac('sha256', getWebhookSecret()).update(manifest).digest('hex');
  return `ts=${ts},v1=${v1}`;
}

export function verifyMercadoPagoWebhookSignature(params: {
  xSignature: string | undefined;
  xRequestId: string | undefined;
  dataId: string;
}): boolean {
  if (!params.xSignature || !params.xRequestId || !params.dataId) return false;
  const parts = Object.fromEntries(
    params.xSignature.split(',').map((kv) => {
      const [k, v] = kv.trim().split('=');
      return [k, v];
    })
  );
  if (!parts.ts || !parts.v1) return false;

  const manifest = `id:${params.dataId};request-id:${params.xRequestId};ts:${parts.ts};`;
  const expected = crypto.createHmac('sha256', getWebhookSecret()).update(manifest).digest('hex');
  const a = Buffer.from(parts.v1, 'hex');
  const b = Buffer.from(expected, 'hex');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function finalizeOrderPayment(orderId: number, externalId: string, detail = 'Pagamento confirmado'): {
  alreadyPaid: boolean;
  pointsAwarded: number;
} {
  const tx = db.transaction(() => {
    const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as
      | {
          id: number;
          order_number: string;
          user_id: number | null;
          total_cents: number;
          payment_status: string;
          points_awarded: number;
        }
      | undefined;

    if (!order) {
      throw new Error('Pedido não encontrado.');
    }
    if (order.payment_status === 'paid') {
      return { alreadyPaid: true, pointsAwarded: 0 };
    }

    db.prepare(`
      UPDATE payment_transactions
      SET status = 'approved', raw_detail = ?, updated_at = datetime('now')
      WHERE order_id = ? AND external_id = ?
    `).run(detail, orderId, externalId);

    // Award NEURÓTIC Black Club Loyalty Points atomically
    let pointsAwarded = 0;
    if (order.user_id && order.points_awarded === 0) {
      const user = db.prepare(`SELECT id, lifetime_points FROM users WHERE id = ?`).get(order.user_id) as
        | { id: number; lifetime_points: number }
        | undefined;
      if (user) {
        const tier = getLoyaltyTier(user.lifetime_points);
        const rateSetting = db
          .prepare(`SELECT value FROM store_settings WHERE key = 'loyalty_points_per_real'`)
          .get() as { value: string } | undefined;
        const basePerReal = Number(rateSetting?.value || '1');
        pointsAwarded = Math.max(1, Math.floor((order.total_cents / 100) * basePerReal * tier.multiplier));

        db.prepare(`
          UPDATE users
          SET loyalty_points = loyalty_points + ?, lifetime_points = lifetime_points + ?, updated_at = datetime('now')
          WHERE id = ?
        `).run(pointsAwarded, pointsAwarded, user.id);

        db.prepare(`
          INSERT INTO loyalty_ledger (user_id, order_id, points_delta, reason)
          VALUES (?, ?, ?, ?)
        `).run(user.id, orderId, pointsAwarded, `Compra ${order.order_number} (${tier.name} ${tier.multiplier}x)`);
      }
    }

    db.prepare(`
      UPDATE orders
      SET payment_status = 'paid',
          order_status = CASE WHEN order_status = 'awaiting_payment' THEN 'confirmed' ELSE order_status END,
          points_awarded = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(pointsAwarded, orderId);

    return { alreadyPaid: false, pointsAwarded };
  });

  return tx();
}

export async function processOrderRefund(orderId: number, reason = 'Reembolso administrativo'): Promise<{
  is_sandbox: boolean;
  refunded_cents: number;
}> {
  const order = db.prepare(`SELECT * FROM orders WHERE id = ?`).get(orderId) as
    | { id: number; order_number: string; user_id: number | null; payment_status: string; total_cents: number; points_awarded: number }
    | undefined;
  if (!order) throw new Error('Pedido não encontrado.');
  if (order.payment_status !== 'paid') throw new Error('Somente pedidos pagos podem ser reembolsados.');

  const payment = db
    .prepare(`SELECT * FROM payment_transactions WHERE order_id = ? ORDER BY id DESC LIMIT 1`)
    .get(orderId) as { id: number; external_id: string; is_sandbox: number } | undefined;

  const mpToken = process.env.MERCADO_PAGO_ACCESS_TOKEN?.trim();
  if (mpToken && payment && !payment.is_sandbox) {
    const resp = await fetch(`https://api.mercadopago.com/v1/payments/${payment.external_id}/refunds`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${mpToken}`,
        'Content-Type': 'application/json',
      },
    });
    if (!resp.ok) {
      throw new Error('Falha ao solicitar reembolso no gateway Mercado Pago.');
    }
  }

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE orders SET payment_status = 'refunded', order_status = 'cancelled', cancellation_reason = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(reason, orderId);

    if (payment) {
      db.prepare(`
        UPDATE payment_transactions SET status = 'refunded', raw_detail = ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(reason, payment.id);
    }

    // Restore variant stock
    const items = db.prepare(`SELECT variant_id, quantity FROM order_items WHERE order_id = ?`).all(orderId) as Array<{
      variant_id: number;
      quantity: number;
    }>;
    for (const it of items) {
      db.prepare(`UPDATE product_variants SET stock = stock + ? WHERE id = ?`).run(it.quantity, it.variant_id);
    }

    // Reverse awarded points if any
    if (order.user_id && order.points_awarded > 0) {
      db.prepare(`
        UPDATE users SET loyalty_points = MAX(0, loyalty_points - ?), lifetime_points = MAX(0, lifetime_points - ?)
        WHERE id = ?
      `).run(order.points_awarded, order.points_awarded, order.user_id);

      db.prepare(`
        INSERT INTO loyalty_ledger (user_id, order_id, points_delta, reason)
        VALUES (?, ?, ?, ?)
      `).run(order.user_id, orderId, -order.points_awarded, `Estorno pedido ${order.order_number}`);
    }
  });
  tx();

  return { is_sandbox: !mpToken || Boolean(payment?.is_sandbox), refunded_cents: order.total_cents };
}
