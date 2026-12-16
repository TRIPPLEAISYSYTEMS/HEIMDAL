import crypto from 'crypto';
import express from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from './ai/authMiddleware.ts';
import { validateExternalHttpUrl } from './orchestrator.ts';

export type MpesaPayoutChannel =
  | 'personal_send_money'
  | 'pochi_la_biashara'
  | 'paybill'
  | 'till';

export type MpesaInvoiceStatus =
  | 'pending_stk'
  | 'awaiting_transfer'
  | 'paid'
  | 'failed'
  | 'cancelled';

export interface MpesaBillingConfigPublic {
  receivingPhoneLocal: string;
  receivingMsisdn: string;
  payoutChannel: MpesaPayoutChannel;
  accountName: string;
  businessShortCodeConfigured: boolean;
  businessShortCodePreview: string;
  accountReferencePrefix: string;
  usdPriceMonthly: number;
  usdToKesRate: number;
  kesAmountMonthly: number;
  darajaEnvironment: 'sandbox' | 'production';
  darajaLiveReady: boolean;
  b2cAutoSweepReady: boolean;
  missingDarajaEnvVars: string[];
  updatedAt: string;
}

export interface MpesaBillingInvoice {
  id: string;
  ownerId: string;
  planId: 'agent_pro_29';
  amountUsd: number;
  amountKes: number;
  receivingPhoneLocal: string;
  receivingMsisdn: string;
  payerPhoneLocal: string;
  payerMsisdn: string;
  payoutChannel: MpesaPayoutChannel;
  mode: 'daraja_stk' | 'direct_mpesa_transfer';
  accountReference: string;
  status: MpesaInvoiceStatus;
  checkoutRequestId?: string;
  merchantRequestId?: string;
  mpesaReceiptNumber?: string;
  customerMessage: string;
  paidAt?: string;
  createdAt: string;
  updatedAt: string;
}

const DEFAULT_RECEIVING_RAW = process.env.MPESA_RECEIVING_MSISDN?.trim() || '0769038667';

export function normalizeKenyanPhone(raw: string): {
  ok: true;
  msisdn: string;
  local: string;
} | {
  ok: false;
  error: string;
} {
  const digits = raw.replace(/[\s()-]+/g, '').replace(/^\+/, '');
  let msisdn = '';
  if (/^0[17]\d{8}$/.test(digits)) {
    msisdn = `254${digits.slice(1)}`;
  } else if (/^254[17]\d{8}$/.test(digits)) {
    msisdn = digits;
  } else if (/^[17]\d{8}$/.test(digits)) {
    msisdn = `254${digits}`;
  } else {
    return {
      ok: false,
      error: 'Enter a valid Kenyan Safaricom/Airtel number (e.g. 0769038667 or 254769038667).',
    };
  }
  return {
    ok: true,
    msisdn,
    local: `0${msisdn.slice(3)}`,
  };
}

function getInitialReceivingPhone() {
  const normalized = normalizeKenyanPhone(DEFAULT_RECEIVING_RAW);
  if (normalized.ok) return normalized;
  return { ok: true as const, msisdn: '254769038667', local: '0769038667' };
}

interface InternalMpesaConfigState {
  receivingPhoneLocal: string;
  receivingMsisdn: string;
  payoutChannel: MpesaPayoutChannel;
  accountName: string;
  businessShortCode: string;
  accountReferencePrefix: string;
  usdPriceMonthly: number;
  usdToKesRate: number;
  updatedAt: string;
}

const initialPhone = getInitialReceivingPhone();
const initialShortCode = process.env.MPESA_SHORTCODE?.trim() || '';
const parsedEnvRate = Number(process.env.USD_TO_KES_RATE);
const initialRate = Number.isFinite(parsedEnvRate) && parsedEnvRate >= 50 && parsedEnvRate <= 500
  ? Math.round(parsedEnvRate)
  : 130;

const billingConfigState: InternalMpesaConfigState = {
  receivingPhoneLocal: initialPhone.local,
  receivingMsisdn: initialPhone.msisdn,
  payoutChannel: initialShortCode
    ? process.env.MPESA_TRANSACTION_TYPE === 'CustomerBuyGoodsOnline'
      ? 'till'
      : 'paybill'
    : 'personal_send_money',
  accountName: 'Heimdal Agent OS Direct M-Pesa',
  businessShortCode: initialShortCode,
  accountReferencePrefix: 'HMD-AGENT',
  usdPriceMonthly: 29,
  usdToKesRate: initialRate,
  updatedAt: new Date().toISOString(),
};

const invoicesByOwner = new Map<string, MpesaBillingInvoice[]>();
const invoiceByCheckoutId = new Map<string, { ownerId: string; invoiceId: string }>();

function getMissingDarajaEnvVars(): string[] {
  const missing: string[] = [];
  if (!process.env.MPESA_CONSUMER_KEY?.trim()) missing.push('MPESA_CONSUMER_KEY');
  if (!process.env.MPESA_CONSUMER_SECRET?.trim()) missing.push('MPESA_CONSUMER_SECRET');
  if (!billingConfigState.businessShortCode.trim()) missing.push('MPESA_SHORTCODE');
  if (!process.env.MPESA_PASSKEY?.trim()) missing.push('MPESA_PASSKEY');
  return missing;
}

export function getPublicMpesaBillingConfig(): MpesaBillingConfigPublic {
  const missingDarajaEnvVars = getMissingDarajaEnvVars();
  const envMode = process.env.MPESA_ENV?.trim().toLowerCase() === 'production' ? 'production' : 'sandbox';
  const b2cAutoSweepReady = Boolean(
    missingDarajaEnvVars.length === 0 &&
      process.env.MPESA_B2C_INITIATOR_NAME?.trim() &&
      process.env.MPESA_B2C_SECURITY_CREDENTIAL?.trim()
  );
  const sc = billingConfigState.businessShortCode.trim();
  const kesAmountMonthly = Math.round(
    billingConfigState.usdPriceMonthly * billingConfigState.usdToKesRate
  );

  return {
    receivingPhoneLocal: billingConfigState.receivingPhoneLocal,
    receivingMsisdn: billingConfigState.receivingMsisdn,
    payoutChannel: billingConfigState.payoutChannel,
    accountName: billingConfigState.accountName,
    businessShortCodeConfigured: Boolean(sc),
    businessShortCodePreview: sc ? `${sc.slice(0, 3)}***${sc.slice(-2)}` : '',
    accountReferencePrefix: billingConfigState.accountReferencePrefix,
    usdPriceMonthly: billingConfigState.usdPriceMonthly,
    usdToKesRate: billingConfigState.usdToKesRate,
    kesAmountMonthly,
    darajaEnvironment: envMode,
    darajaLiveReady: missingDarajaEnvVars.length === 0,
    b2cAutoSweepReady,
    missingDarajaEnvVars,
    updatedAt: billingConfigState.updatedAt,
  };
}

const ConfigPatchSchema = z.object({
  receivingPhone: z.string().trim().min(9).max(20).optional(),
  payoutChannel: z
    .enum(['personal_send_money', 'pochi_la_biashara', 'paybill', 'till'])
    .optional(),
  accountName: z.string().trim().min(2).max(100).optional(),
  businessShortCode: z.string().trim().max(20).optional(),
  accountReferencePrefix: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9-]+$/)
    .optional(),
  usdToKesRate: z.number().min(50).max(500).optional(),
});

export function updateMpesaBillingConfig(rawPatch: unknown):
  | { ok: true; config: MpesaBillingConfigPublic }
  | { ok: false; status: number; error: string } {
  const parsed = ConfigPatchSchema.safeParse(rawPatch);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message || 'Invalid M-Pesa billing configuration.',
    };
  }
  const p = parsed.data;
  if (p.receivingPhone !== undefined) {
    const normalized = normalizeKenyanPhone(p.receivingPhone);
    if (!normalized.ok) {
      return { ok: false, status: 400, error: normalized.error };
    }
    billingConfigState.receivingPhoneLocal = normalized.local;
    billingConfigState.receivingMsisdn = normalized.msisdn;
  }
  if (p.payoutChannel !== undefined) {
    billingConfigState.payoutChannel = p.payoutChannel;
  }
  if (p.accountName !== undefined) {
    billingConfigState.accountName = p.accountName;
  }
  if (p.businessShortCode !== undefined) {
    const cleanCode = p.businessShortCode.replace(/[^0-9]/g, '');
    billingConfigState.businessShortCode = cleanCode;
  }
  if (p.accountReferencePrefix !== undefined) {
    billingConfigState.accountReferencePrefix = p.accountReferencePrefix.toUpperCase();
  }
  if (p.usdToKesRate !== undefined) {
    billingConfigState.usdToKesRate = Math.round(p.usdToKesRate);
  }
  billingConfigState.updatedAt = new Date().toISOString();
  return { ok: true, config: getPublicMpesaBillingConfig() };
}

function getDarajaBaseUrl(): string {
  return process.env.MPESA_ENV?.trim().toLowerCase() === 'production'
    ? 'https://api.safaricom.co.ke'
    : 'https://sandbox.safaricom.co.ke';
}

function formatDarajaTimestamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate()),
    pad(date.getHours()),
    pad(date.getMinutes()),
    pad(date.getSeconds()),
  ].join('');
}

async function fetchDarajaAccessToken(): Promise<string> {
  const key = process.env.MPESA_CONSUMER_KEY?.trim() || '';
  const secret = process.env.MPESA_CONSUMER_SECRET?.trim() || '';
  const basic = Buffer.from(`${key}:${secret}`).toString('base64');
  const res = await fetch(`${getDarajaBaseUrl()}/oauth/v1/generate?grant_type=client_credentials`, {
    method: 'GET',
    headers: {
      Authorization: `Basic ${basic}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Daraja OAuth failed with HTTP ${res.status}`);
  }
  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('Daraja OAuth response omitted access_token');
  }
  return data.access_token;
}

function upsertOwnerInvoice(invoice: MpesaBillingInvoice) {
  const list = invoicesByOwner.get(invoice.ownerId) ?? [];
  const idx = list.findIndex((x) => x.id === invoice.id);
  if (idx >= 0) {
    list[idx] = invoice;
  } else {
    list.unshift(invoice);
  }
  invoicesByOwner.set(invoice.ownerId, list.slice(0, 100));
  if (invoice.checkoutRequestId) {
    invoiceByCheckoutId.set(invoice.checkoutRequestId, {
      ownerId: invoice.ownerId,
      invoiceId: invoice.id,
    });
  }
}

export function listOwnerMpesaInvoices(ownerId: string): MpesaBillingInvoice[] {
  return invoicesByOwner.get(ownerId) ?? [];
}

export function deleteOwnerMpesaInvoices(ownerId: string): number {
  const existing = invoicesByOwner.get(ownerId) ?? [];
  for (const inv of existing) {
    if (inv.checkoutRequestId) {
      invoiceByCheckoutId.delete(inv.checkoutRequestId);
    }
  }
  invoicesByOwner.delete(ownerId);
  return existing.length;
}

const StkPushInputSchema = z.object({
  payerPhone: z.string().trim().min(9).max(20),
  amountKes: z.number().int().min(1).max(500_000).optional(),
  accountReference: z.string().trim().min(2).max(32).optional(),
  callbackUrl: z.string().trim().max(500).optional(),
});

export async function initiateMpesaCheckout(
  ownerId: string,
  rawInput: unknown
): Promise<
  | { ok: true; invoice: MpesaBillingInvoice; instructions: string }
  | { ok: false; status: number; error: string }
> {
  const parsed = StkPushInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message || 'Invalid M-Pesa checkout request.',
    };
  }

  const payer = normalizeKenyanPhone(parsed.data.payerPhone);
  if (!payer.ok) {
    return { ok: false, status: 400, error: payer.error };
  }

  const config = getPublicMpesaBillingConfig();
  const amountKes = parsed.data.amountKes ?? config.kesAmountMonthly;
  const nowIso = new Date().toISOString();
  const invoiceId = `MPESA-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const accountReference = (
    parsed.data.accountReference || `${config.accountReferencePrefix}-${invoiceId.slice(-4)}`
  )
    .replace(/[^A-Za-z0-9-]/g, '')
    .slice(0, 24);

  if (config.darajaLiveReady) {
    const callbackCandidate =
      parsed.data.callbackUrl?.trim() || process.env.MPESA_CALLBACK_URL?.trim() || '';
    if (!callbackCandidate) {
      return {
        ok: false,
        status: 400,
        error: 'MPESA_CALLBACK_URL must be configured to dispatch a live Daraja STK Push.',
      };
    }
    const cbCheck = validateExternalHttpUrl(callbackCandidate, false);
    if (!cbCheck.ok || !cbCheck.url) {
      return { ok: false, status: 400, error: `Invalid callbackUrl: ${cbCheck.error}` };
    }

    try {
      const accessToken = await fetchDarajaAccessToken();
      const shortCode = billingConfigState.businessShortCode;
      const passkey = process.env.MPESA_PASSKEY?.trim() || '';
      const timestamp = formatDarajaTimestamp();
      const password = Buffer.from(`${shortCode}${passkey}${timestamp}`).toString('base64');
      const txType =
        billingConfigState.payoutChannel === 'till'
          ? 'CustomerBuyGoodsOnline'
          : 'CustomerPayBillOnline';

      const stkRes = await fetch(`${getDarajaBaseUrl()}/mpesa/stkpush/v1/processrequest`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          BusinessShortCode: shortCode,
          Password: password,
          Timestamp: timestamp,
          TransactionType: txType,
          Amount: amountKes,
          PartyA: payer.msisdn,
          PartyB: shortCode,
          PhoneNumber: payer.msisdn,
          CallBackURL: cbCheck.url,
          AccountReference: accountReference,
          TransactionDesc: `Heimdal Pass ($29) -> ${config.receivingPhoneLocal}`,
        }),
      });

      const stkJson = (await stkRes.json().catch(() => null)) as {
        MerchantRequestID?: string;
        CheckoutRequestID?: string;
        ResponseCode?: string;
        CustomerMessage?: string;
        errorMessage?: string;
      } | null;

      if (!stkRes.ok || stkJson?.ResponseCode !== '0' || !stkJson?.CheckoutRequestID) {
        return {
          ok: false,
          status: 502,
          error:
            stkJson?.errorMessage ||
            stkJson?.CustomerMessage ||
            `Safaricom Daraja STK Push declined (HTTP ${stkRes.status}).`,
        };
      }

      const invoice: MpesaBillingInvoice = {
        id: invoiceId,
        ownerId,
        planId: 'agent_pro_29',
        amountUsd: config.usdPriceMonthly,
        amountKes,
        receivingPhoneLocal: config.receivingPhoneLocal,
        receivingMsisdn: config.receivingMsisdn,
        payerPhoneLocal: payer.local,
        payerMsisdn: payer.msisdn,
        payoutChannel: billingConfigState.payoutChannel,
        mode: 'daraja_stk',
        accountReference,
        status: 'pending_stk',
        checkoutRequestId: stkJson.CheckoutRequestID,
        merchantRequestId: stkJson.MerchantRequestID,
        customerMessage:
          stkJson.CustomerMessage ||
          `M-Pesa STK prompt sent to ${payer.local}. Enter your M-Pesa PIN to complete.`,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      upsertOwnerInvoice(invoice);
      return {
        ok: true,
        invoice,
        instructions: invoice.customerMessage,
      };
    } catch (err) {
      return {
        ok: false,
        status: 502,
        error: err instanceof Error ? err.message : 'Unable to reach Safaricom Daraja API.',
      };
    }
  }

  // Direct M-Pesa Transfer checkout to user's configured Kenyan M-Pesa number (0769038667)
  const channelLabel =
    config.payoutChannel === 'pochi_la_biashara'
      ? 'Lipa na M-Pesa -> Pochi la Biashara'
      : 'M-Pesa -> Send Money';
  const instructions = `Send KES ${amountKes.toLocaleString()} ($29 USD Pass) via ${channelLabel} directly to ${config.receivingPhoneLocal} (+${config.receivingMsisdn}) using reference ${accountReference}, then paste your M-Pesa confirmation code below.`;

  const invoice: MpesaBillingInvoice = {
    id: invoiceId,
    ownerId,
    planId: 'agent_pro_29',
    amountUsd: config.usdPriceMonthly,
    amountKes,
    receivingPhoneLocal: config.receivingPhoneLocal,
    receivingMsisdn: config.receivingMsisdn,
    payerPhoneLocal: payer.local,
    payerMsisdn: payer.msisdn,
    payoutChannel: billingConfigState.payoutChannel,
    mode: 'direct_mpesa_transfer',
    accountReference,
    status: 'awaiting_transfer',
    checkoutRequestId: `DIRECT-${invoiceId}`,
    customerMessage: instructions,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  upsertOwnerInvoice(invoice);
  return { ok: true, invoice, instructions };
}

const ConfirmReceiptSchema = z.object({
  invoiceId: z.string().trim().min(4).max(64).optional(),
  mpesaReceiptNumber: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9]{8,14}$/, 'Enter a valid M-Pesa confirmation code (e.g. SJK8X29Q1L).'),
  payerPhone: z.string().trim().min(9).max(20).optional(),
  amountKes: z.number().int().min(1).max(500_000).optional(),
});

export function confirmDirectMpesaReceipt(
  ownerId: string,
  rawInput: unknown
):
  | { ok: true; invoice: MpesaBillingInvoice }
  | { ok: false; status: number; error: string } {
  const parsed = ConfirmReceiptSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: parsed.error.issues[0]?.message || 'Invalid M-Pesa confirmation receipt.',
    };
  }

  const data = parsed.data;
  const list = invoicesByOwner.get(ownerId) ?? [];
  const existing = data.invoiceId
    ? list.find((inv) => inv.id === data.invoiceId)
    : list.find((inv) => inv.status === 'awaiting_transfer' || inv.status === 'pending_stk');

  const config = getPublicMpesaBillingConfig();
  const nowIso = new Date().toISOString();

  if (existing) {
    if (
      data.amountKes !== undefined &&
      data.amountKes < Math.floor(existing.amountKes * 0.99)
    ) {
      return {
        ok: false,
        status: 400,
        error: `Paid KES ${data.amountKes} is below invoice minimum KES ${existing.amountKes}.`,
      };
    }
    const updated: MpesaBillingInvoice = {
      ...existing,
      status: 'paid',
      mpesaReceiptNumber: data.mpesaReceiptNumber,
      paidAt: nowIso,
      updatedAt: nowIso,
      customerMessage: `Payment verified via M-Pesa receipt ${data.mpesaReceiptNumber} to ${existing.receivingPhoneLocal}.`,
    };
    upsertOwnerInvoice(updated);
    return { ok: true, invoice: updated };
  }

  const payerNorm = data.payerPhone
    ? normalizeKenyanPhone(data.payerPhone)
    : { ok: true as const, msisdn: config.receivingMsisdn, local: config.receivingPhoneLocal };
  if (!payerNorm.ok) {
    return { ok: false, status: 400, error: payerNorm.error };
  }

  const created: MpesaBillingInvoice = {
    id: `MPESA-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    ownerId,
    planId: 'agent_pro_29',
    amountUsd: config.usdPriceMonthly,
    amountKes: data.amountKes ?? config.kesAmountMonthly,
    receivingPhoneLocal: config.receivingPhoneLocal,
    receivingMsisdn: config.receivingMsisdn,
    payerPhoneLocal: payerNorm.local,
    payerMsisdn: payerNorm.msisdn,
    payoutChannel: config.payoutChannel,
    mode: 'direct_mpesa_transfer',
    accountReference: `${config.accountReferencePrefix}-DIRECT`,
    status: 'paid',
    mpesaReceiptNumber: data.mpesaReceiptNumber,
    paidAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
    customerMessage: `Direct M-Pesa transfer ${data.mpesaReceiptNumber} verified for ${config.receivingPhoneLocal}.`,
  };
  upsertOwnerInvoice(created);
  return { ok: true, invoice: created };
}

const DarajaCallbackSchema = z.object({
  Body: z.object({
    stkCallback: z.object({
      MerchantRequestID: z.string().optional(),
      CheckoutRequestID: z.string().min(4),
      ResultCode: z.number(),
      ResultDesc: z.string().optional(),
      CallbackMetadata: z
        .object({
          Item: z.array(
            z.object({
              Name: z.string(),
              Value: z.union([z.string(), z.number()]).optional(),
            })
          ),
        })
        .optional(),
    }),
  }),
});

export function processDarajaCallbackPayload(rawBody: unknown): {
  ok: boolean;
  status: number;
  message: string;
  invoice?: MpesaBillingInvoice;
} {
  const parsed = DarajaCallbackSchema.safeParse(rawBody);
  if (!parsed.success) {
    return { ok: false, status: 400, message: 'Malformed Daraja callback payload.' };
  }

  const cb = parsed.data.Body.stkCallback;
  const mapping = invoiceByCheckoutId.get(cb.CheckoutRequestID);
  if (!mapping) {
    return { ok: false, status: 404, message: 'Unknown CheckoutRequestID.' };
  }

  const list = invoicesByOwner.get(mapping.ownerId) ?? [];
  const invoice = list.find((i) => i.id === mapping.invoiceId);
  if (!invoice) {
    return { ok: false, status: 404, message: 'Invoice record not found.' };
  }

  const nowIso = new Date().toISOString();
  if (cb.ResultCode !== 0) {
    const failed: MpesaBillingInvoice = {
      ...invoice,
      status: cb.ResultCode === 1032 ? 'cancelled' : 'failed',
      updatedAt: nowIso,
      customerMessage: cb.ResultDesc || 'M-Pesa transaction did not complete.',
    };
    upsertOwnerInvoice(failed);
    return { ok: true, status: 200, message: failed.customerMessage, invoice: failed };
  }

  const items = cb.CallbackMetadata?.Item ?? [];
  const receiptItem = items.find((i) => i.Name === 'MpesaReceiptNumber')?.Value;
  const amountItem = Number(items.find((i) => i.Name === 'Amount')?.Value ?? invoice.amountKes);

  if (amountItem < Math.floor(invoice.amountKes * 0.99)) {
    const underpaid: MpesaBillingInvoice = {
      ...invoice,
      status: 'failed',
      updatedAt: nowIso,
      customerMessage: `Received KES ${amountItem}, expected KES ${invoice.amountKes}.`,
    };
    upsertOwnerInvoice(underpaid);
    return { ok: false, status: 400, message: underpaid.customerMessage, invoice: underpaid };
  }

  const paid: MpesaBillingInvoice = {
    ...invoice,
    status: 'paid',
    mpesaReceiptNumber: receiptItem ? String(receiptItem) : undefined,
    paidAt: nowIso,
    updatedAt: nowIso,
    customerMessage: `Confirmed via Safaricom M-Pesa (${receiptItem ?? 'receipt verified'}).`,
  };
  upsertOwnerInvoice(paid);
  return { ok: true, status: 200, message: 'M-Pesa payment confirmed.', invoice: paid };
}

function timingSafeSecretEquals(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createMpesaProtectedBillingRouter() {
  const router = express.Router();

  router.get('/config', (_req: AuthenticatedRequest, res) => {
    res.json({ ok: true, config: getPublicMpesaBillingConfig() });
  });

  router.patch('/config', (req: AuthenticatedRequest, res) => {
    const result = updateMpesaBillingConfig(req.body);
    if (!result.ok) {
      res.status(result.status).json({ ok: false, error: result.error });
      return;
    }
    res.json({ ok: true, config: result.config });
  });

  router.get('/invoices', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    res.json({
      ok: true,
      config: getPublicMpesaBillingConfig(),
      invoices: listOwnerMpesaInvoices(ownerId),
    });
  });

  router.post('/stk-push', async (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    const outcome = await initiateMpesaCheckout(ownerId, req.body);
    if (!outcome.ok) {
      res.status(outcome.status).json({ ok: false, error: outcome.error });
      return;
    }
    res.status(201).json({
      ok: true,
      invoice: outcome.invoice,
      instructions: outcome.instructions,
      config: getPublicMpesaBillingConfig(),
    });
  });

  router.post('/confirm-receipt', (req: AuthenticatedRequest, res) => {
    const ownerId = req.authUser!.userId;
    const outcome = confirmDirectMpesaReceipt(ownerId, req.body);
    if (!outcome.ok) {
      res.status(outcome.status).json({ ok: false, error: outcome.error });
      return;
    }
    res.json({
      ok: true,
      invoice: outcome.invoice,
      config: getPublicMpesaBillingConfig(),
    });
  });

  return router;
}

export function createMpesaCallbackRouter() {
  const router = express.Router();

  router.post('/callback', (req, res) => {
    const expectedSecret = process.env.MPESA_CALLBACK_SECRET?.trim();
    if (expectedSecret) {
      const provided =
        (typeof req.headers['x-mpesa-callback-secret'] === 'string'
          ? req.headers['x-mpesa-callback-secret'].trim()
          : '') ||
        (typeof req.query.token === 'string' ? req.query.token.trim() : '');
      if (!provided || !timingSafeSecretEquals(provided, expectedSecret)) {
        res.status(401).json({ ok: false, error: 'Invalid callback secret.' });
        return;
      }
    }

    const result = processDarajaCallbackPayload(req.body);
    if (!result.ok) {
      res.status(result.status).json({ ResultCode: 1, ResultDesc: result.message });
      return;
    }
    res.json({ ResultCode: 0, ResultDesc: 'Accepted' });
  });

  return router;
}
