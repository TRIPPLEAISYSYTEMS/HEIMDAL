import http from 'http';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildHeimdalApp } from '../../server';
import { registerAgentAccount } from '../../server/agentIdentity';
import {
  getPublicMpesaBillingConfig,
  normalizeKenyanPhone,
  processDarajaCallbackPayload,
  updateMpesaBillingConfig,
} from '../../server/mpesaBilling';

describe('M-Pesa Direct Billing Engine (0769038667)', () => {
  it('normalizes Kenyan M-Pesa phone numbers to E.164 MSISDN and local formats', () => {
    const a = normalizeKenyanPhone('0769038667');
    expect(a.ok).toBe(true);
    if (a.ok) {
      expect(a.msisdn).toBe('254769038667');
      expect(a.local).toBe('0769038667');
    }

    const b = normalizeKenyanPhone('+254 769 038 667');
    expect(b.ok).toBe(true);
    if (b.ok) {
      expect(b.msisdn).toBe('254769038667');
    }

    expect(normalizeKenyanPhone('12345').ok).toBe(false);
  });

  it('defaults billing destination directly to 0769038667 with KES 3,770 for the $29/mo pass', () => {
    const cfg = getPublicMpesaBillingConfig();
    expect(cfg.receivingPhoneLocal).toBe('0769038667');
    expect(cfg.receivingMsisdn).toBe('254769038667');
    expect(cfg.usdPriceMonthly).toBe(29);
    expect(cfg.kesAmountMonthly).toBe(3770);
  });
});

describe('M-Pesa Billing HTTP & Daraja Callback Integration', () => {
  let server: http.Server;
  let baseUrl = '';
  let agentToken = '';

  beforeAll(async () => {
    const { app } = buildHeimdalApp();
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;

    const suffix = Date.now().toString(36);
    const reg = registerAgentAccount({
      handle: `mpesa-agent-${suffix}`,
      agentName: 'M-Pesa Billing Agent',
      operatorEmail: `mpesa-${suffix}@example.com`,
      passphrase: 'mpesa-strong-passphrase',
      plan: 'agent_pro_29',
    });
    if (!reg.ok) throw new Error('Failed to register agent for billing test');
    agentToken = reg.token;
  });

  afterAll(async () => {
    updateMpesaBillingConfig({ receivingPhone: '0769038667', usdToKesRate: 130 });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('blocks unauthenticated billing access and executes M-Pesa checkout + receipt confirmation to 0769038667', async () => {
    const unauth = await fetch(`${baseUrl}/api/billing/mpesa/config`);
    expect(unauth.status).toBe(401);

    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${agentToken}`,
    };

    const cfgRes = await fetch(`${baseUrl}/api/billing/mpesa/config`, { headers });
    expect(cfgRes.status).toBe(200);
    const cfgJson = (await cfgRes.json()) as {
      ok: boolean;
      config: { receivingPhoneLocal: string; kesAmountMonthly: number };
    };
    expect(cfgJson.config.receivingPhoneLocal).toBe('0769038667');
    expect(cfgJson.config.kesAmountMonthly).toBe(3770);

    // Trigger checkout invoice targeting 0769038667
    const pushRes = await fetch(`${baseUrl}/api/billing/mpesa/stk-push`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ payerPhone: '0712345678' }),
    });
    expect(pushRes.status).toBe(201);
    const pushJson = (await pushRes.json()) as {
      ok: boolean;
      invoice: {
        id: string;
        receivingPhoneLocal: string;
        payerPhoneLocal: string;
        amountKes: number;
        status: string;
        checkoutRequestId?: string;
      };
    };
    expect(pushJson.invoice.receivingPhoneLocal).toBe('0769038667');
    expect(pushJson.invoice.payerPhoneLocal).toBe('0712345678');
    expect(pushJson.invoice.amountKes).toBe(3770);
    expect(pushJson.invoice.status).toBe('awaiting_transfer');

    // Reject malformed receipt codes
    const badReceipt = await fetch(`${baseUrl}/api/billing/mpesa/confirm-receipt`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ invoiceId: pushJson.invoice.id, mpesaReceiptNumber: 'bad!' }),
    });
    expect(badReceipt.status).toBe(400);

    // Reject underpaid amount
    const underpaid = await fetch(`${baseUrl}/api/billing/mpesa/confirm-receipt`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        invoiceId: pushJson.invoice.id,
        mpesaReceiptNumber: 'SJK8X29Q1L',
        amountKes: 100,
      }),
    });
    expect(underpaid.status).toBe(400);

    // Confirm valid M-Pesa confirmation code
    const confirmRes = await fetch(`${baseUrl}/api/billing/mpesa/confirm-receipt`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        invoiceId: pushJson.invoice.id,
        mpesaReceiptNumber: 'SJK8X29Q1L',
      }),
    });
    expect(confirmRes.status).toBe(200);
    const confirmJson = (await confirmRes.json()) as {
      ok: boolean;
      invoice: { status: string; mpesaReceiptNumber?: string };
    };
    expect(confirmJson.invoice.status).toBe('paid');
    expect(confirmJson.invoice.mpesaReceiptNumber).toBe('SJK8X29Q1L');
  });

  it('validates Daraja callback checkout correlation and rejects unknown callbacks', async () => {
    const unknownCb = processDarajaCallbackPayload({
      Body: {
        stkCallback: {
          CheckoutRequestID: 'ws_CO_UNKNOWN_999',
          ResultCode: 0,
        },
      },
    });
    expect(unknownCb.ok).toBe(false);
    expect(unknownCb.status).toBe(404);

    // Create a pending checkout and settle via Daraja callback format
    const headers = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${agentToken}`,
    };
    const pushRes = await fetch(`${baseUrl}/api/billing/mpesa/stk-push`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ payerPhone: '0722000111' }),
    });
    const pushJson = (await pushRes.json()) as {
      invoice: { checkoutRequestId: string; amountKes: number };
    };

    const cbRes = await fetch(`${baseUrl}/api/billing/mpesa/callback`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        Body: {
          stkCallback: {
            MerchantRequestID: 'MR-1234',
            CheckoutRequestID: pushJson.invoice.checkoutRequestId,
            ResultCode: 0,
            ResultDesc: 'The service request is processed successfully.',
            CallbackMetadata: {
              Item: [
                { Name: 'Amount', Value: pushJson.invoice.amountKes },
                { Name: 'MpesaReceiptNumber', Value: 'SLM9A44B2P' },
              ],
            },
          },
        },
      }),
    });
    expect(cbRes.status).toBe(200);

    const listRes = await fetch(`${baseUrl}/api/billing/mpesa/invoices`, { headers });
    const listJson = (await listRes.json()) as {
      invoices: { mpesaReceiptNumber?: string; status: string }[];
    };
    expect(
      listJson.invoices.some(
        (i) => i.mpesaReceiptNumber === 'SLM9A44B2P' && i.status === 'paid'
      )
    ).toBe(true);
  });
});
