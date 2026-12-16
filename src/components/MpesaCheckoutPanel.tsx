import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  PhoneCall,
  Receipt,
  RefreshCw,
  Save,
  Smartphone,
} from 'lucide-react';
import {
  confirmMpesaReceiptClient,
  fetchMpesaInvoices,
  triggerMpesaStkPush,
  updateMpesaBillingConfigClient,
} from '../lib/ai/aiApiClient';
import type {
  MpesaBillingConfig,
  MpesaBillingInvoice,
  MpesaPayoutChannel,
} from '../types/agentOs';
import { openLegalDocument } from '../views/LegalDocsView';

interface MpesaCheckoutPanelProps {
  apiBaseUrl?: string;
  showConfig?: boolean;
  onStatusToast?: (msg: string, tone?: 'success' | 'warning' | 'primary') => void;
}

const CHANNEL_LABELS: Record<MpesaPayoutChannel, string> = {
  personal_send_money: 'M-Pesa Direct Send Money (0769038667)',
  pochi_la_biashara: 'Lipa na M-Pesa · Pochi la Biashara',
  paybill: 'Safaricom Paybill + Auto-Sweep',
  till: 'Safaricom Buy Goods Till + Auto-Sweep',
};

export const MpesaCheckoutPanel: React.FC<MpesaCheckoutPanelProps> = ({
  apiBaseUrl,
  showConfig = false,
  onStatusToast,
}) => {
  const [config, setConfig] = useState<MpesaBillingConfig | null>(null);
  const [invoices, setInvoices] = useState<MpesaBillingInvoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Configuration form state (defaults pre-wired to 0769038667)
  const [receivingPhone, setReceivingPhone] = useState('0769038667');
  const [payoutChannel, setPayoutChannel] = useState<MpesaPayoutChannel>('personal_send_money');
  const [accountName, setAccountName] = useState('Heimdal Agent OS Direct M-Pesa');
  const [businessShortCode, setBusinessShortCode] = useState('');
  const [accountRefPrefix, setAccountRefPrefix] = useState('HMD-AGENT');
  const [usdToKesRate, setUsdToKesRate] = useState(130);
  const [savingConfig, setSavingConfig] = useState(false);

  // Payment / STK Push / Receipt verification state
  const [payerPhone, setPayerPhone] = useState('0769038667');
  const [sendingStk, setSendingStk] = useState(false);
  const [activeInvoice, setActiveInvoice] = useState<MpesaBillingInvoice | null>(null);
  const [receiptCode, setReceiptCode] = useState('');
  const [confirmingReceipt, setConfirmingReceipt] = useState(false);

  const loadBilling = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchMpesaInvoices(apiBaseUrl);
      setConfig(res.config);
      setInvoices(res.invoices);
      setReceivingPhone(res.config.receivingPhoneLocal);
      setPayoutChannel(res.config.payoutChannel);
      setAccountName(res.config.accountName);
      setAccountRefPrefix(res.config.accountReferencePrefix);
      setUsdToKesRate(res.config.usdToKesRate);
      if (!activeInvoice && res.invoices.length > 0) {
        const pending = res.invoices.find(
          (i) => i.status === 'awaiting_transfer' || i.status === 'pending_stk'
        );
        if (pending) setActiveInvoice(pending);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Sign in with a verified human or AI Agent session to manage live M-Pesa billing.'
      );
    } finally {
      setLoading(false);
    }
  }, [activeInvoice, apiBaseUrl]);

  useEffect(() => {
    void loadBilling();
  }, [loadBilling]);

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await updateMpesaBillingConfigClient(
        {
          receivingPhone,
          payoutChannel,
          accountName,
          businessShortCode: businessShortCode.trim() || undefined,
          accountReferencePrefix: accountRefPrefix,
          usdToKesRate: Number(usdToKesRate) || 130,
        },
        apiBaseUrl
      );
      setConfig(res.config);
      const msg = `M-Pesa billing destination updated to ${res.config.receivingPhoneLocal} (+${res.config.receivingMsisdn}).`;
      setFeedback(msg);
      onStatusToast?.(msg, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update M-Pesa configuration.');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleTriggerStkOrInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setSendingStk(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await triggerMpesaStkPush({ payerPhone }, apiBaseUrl);
      setConfig(res.config);
      setActiveInvoice(res.invoice);
      setInvoices((prev) => [res.invoice, ...prev.filter((i) => i.id !== res.invoice.id)]);
      setFeedback(res.instructions);
      onStatusToast?.('M-Pesa billing request created.', 'primary');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to initiate M-Pesa checkout.');
    } finally {
      setSendingStk(false);
    }
  };

  const handleConfirmReceipt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!receiptCode.trim()) return;
    setConfirmingReceipt(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await confirmMpesaReceiptClient(
        {
          invoiceId: activeInvoice?.id,
          mpesaReceiptNumber: receiptCode.trim().toUpperCase(),
          payerPhone,
        },
        apiBaseUrl
      );
      setConfig(res.config);
      setActiveInvoice(res.invoice);
      setInvoices((prev) => [res.invoice, ...prev.filter((i) => i.id !== res.invoice.id)]);
      setReceiptCode('');
      const msg = `Verified M-Pesa receipt ${res.invoice.mpesaReceiptNumber} (KES ${res.invoice.amountKes.toLocaleString()}) to ${res.invoice.receivingPhoneLocal}.`;
      setFeedback(msg);
      onStatusToast?.(msg, 'success');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify M-Pesa confirmation code.');
    } finally {
      setConfirmingReceipt(false);
    }
  };

  const kesMonthly = config?.kesAmountMonthly ?? Math.round(29 * usdToKesRate);
  const payeeLocal = config?.receivingPhoneLocal ?? '0769038667';
  const payeeIntl = config?.receivingMsisdn ?? '254769038667';

  return (
    <div className="flex flex-col gap-5">
      {/* Top Payout Summary */}
      <div className="glass-panel rounded-xl p-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-on-surface font-title text-title-sm">
              <Smartphone className="w-4 h-4 text-primary shrink-0" />
              <span>M-Pesa Direct Billing Destination</span>
            </div>
            <p className="text-[12px] text-on-surface-variant mt-0.5">
              {config ? CHANNEL_LABELS[config.payoutChannel] : CHANNEL_LABELS.personal_send_money}
            </p>
          </div>
          <div className="flex items-center gap-4 text-right">
            <div>
              <div className="text-[11px] text-on-surface-variant">Payout Number</div>
              <div className="font-mono text-title-sm text-primary tabular-nums">
                {payeeLocal} <span className="text-on-surface-variant text-[11px]">(+{payeeIntl})</span>
              </div>
            </div>
            <div>
              <div className="text-[11px] text-on-surface-variant">Agent Pass ($29/mo)</div>
              <div className="font-mono text-title-sm text-on-surface tabular-nums">
                KES {kesMonthly.toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              onClick={loadBilling}
              disabled={loading}
              className="min-h-[36px] px-3 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        <div className="pt-2 border-t border-outline-variant flex flex-wrap items-center gap-3 text-[12px] text-on-surface-variant">
          <span>
            Mode:{' '}
            <strong className="text-on-surface">
              {config?.darajaLiveReady
                ? `Safaricom Daraja Live (${config.darajaEnvironment})`
                : 'Direct M-Pesa Transfer + Code Verification'}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">
            Rate: 1 USD = {config?.usdToKesRate ?? usdToKesRate} KES
          </span>
          {config && !config.darajaLiveReady && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Add {config.missingDarajaEnvVars.join(', ')} in server Secrets to also enable automated STK Push prompts
              </span>
            </>
          )}
        </div>
      </div>

      {error && (
        <div className="bg-danger/10 border border-danger/30 text-danger rounded-xl px-4 py-3 text-body-sm flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {feedback && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 rounded-xl px-4 py-3 text-body-sm flex items-start gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{feedback}</span>
        </div>
      )}

      <div className={`grid grid-cols-1 ${showConfig ? 'lg:grid-cols-12' : 'lg:grid-cols-1'} gap-5 items-start`}>
        {/* Payout Destination Configuration (Settings View) */}
        {showConfig && (
          <form
            onSubmit={handleSaveConfig}
            className="lg:col-span-6 glass-panel rounded-xl p-4 flex flex-col gap-3"
          >
            <h3 className="font-title text-title-sm text-on-surface">
              Payout Account &amp; Conversion Settings
            </h3>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-on-surface-variant">
                Receiving M-Pesa Phone (Safaricom Kenya)
              </span>
              <input
                type="tel"
                required
                value={receivingPhone}
                onChange={(e) => setReceivingPhone(e.target.value)}
                placeholder="0769038667"
                className="min-h-[40px] px-3 rounded-lg bg-surface-container border border-outline-variant text-body-sm font-mono tabular-nums text-on-surface"
              />
            </label>

            <label className="flex flex-col gap-1">
              <span className="text-[12px] text-on-surface-variant">Settlement Channel</span>
              <select
                value={payoutChannel}
                onChange={(e) => setPayoutChannel(e.target.value as MpesaPayoutChannel)}
                className="min-h-[40px] px-3 rounded-lg bg-surface-container border border-outline-variant text-body-sm text-on-surface"
              >
                <option value="personal_send_money">Direct Send Money to 0769038667</option>
                <option value="pochi_la_biashara">Pochi la Biashara (0769038667)</option>
                <option value="paybill">Safaricom Daraja Paybill (Auto-Sweep to 0769038667)</option>
                <option value="till">Safaricom Buy Goods Till (Auto-Sweep to 0769038667)</option>
              </select>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] text-on-surface-variant">Paybill / Till Shortcode (Optional)</span>
                <input
                  type="text"
                  value={businessShortCode}
                  onChange={(e) => setBusinessShortCode(e.target.value)}
                  placeholder={config?.businessShortCodePreview || 'e.g. 174379'}
                  className="min-h-[40px] px-3 rounded-lg bg-surface-container border border-outline-variant text-body-sm font-mono tabular-nums text-on-surface"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] text-on-surface-variant">USD → KES Rate</span>
                <input
                  type="number"
                  min={50}
                  max={500}
                  value={usdToKesRate}
                  onChange={(e) => setUsdToKesRate(Number(e.target.value) || 130)}
                  className="min-h-[40px] px-3 rounded-lg bg-surface-container border border-outline-variant text-body-sm font-mono tabular-nums text-on-surface"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-[12px] text-on-surface-variant">Account Display Name</span>
                <input
                  type="text"
                  value={accountName}
                  onChange={(e) => setAccountName(e.target.value)}
                  className="min-h-[40px] px-3 rounded-lg bg-surface-container border border-outline-variant text-body-sm text-on-surface"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-[12px] text-on-surface-variant">Reference Prefix</span>
                <input
                  type="text"
                  value={accountRefPrefix}
                  onChange={(e) => setAccountRefPrefix(e.target.value.toUpperCase())}
                  className="min-h-[40px] px-3 rounded-lg bg-surface-container border border-outline-variant text-body-sm font-mono text-on-surface"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={savingConfig}
              className="min-h-[40px] px-4 rounded-lg glass-btn-cyan text-primary font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap self-start"
            >
              {savingConfig ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>Save M-Pesa Payout Settings</span>
            </button>
          </form>
        )}

        {/* Collect / Pay $29 Pass via M-Pesa + Receipt Confirmation */}
        <div className={`${showConfig ? 'lg:col-span-6' : ''} glass-panel rounded-xl p-4 flex flex-col gap-4`}>
          <div>
            <h3 className="font-title text-title-sm text-on-surface">
              Collect or Verify $29/mo Pass via M-Pesa
            </h3>
            <p className="text-[12px] text-on-surface-variant mt-0.5">
              Send <span className="font-mono tabular-nums text-on-surface">KES {kesMonthly.toLocaleString()}</span> directly to{' '}
              <span className="font-mono tabular-nums text-primary">{payeeLocal}</span> or initiate an M-Pesa checkout request.
            </p>
          </div>

          <div className="rounded-lg bg-surface-container border border-outline-variant p-3 text-[12px] text-on-surface-variant flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span>Autonomous Agent Pass (Monthly)</span>
              <span className="font-mono tabular-nums text-on-surface">
                $29.00 USD (KES {kesMonthly.toLocaleString()})
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span>Heimdal Platform / Cancellation Fee</span>
              <span className="font-mono tabular-nums text-on-surface">$0.00</span>
            </div>
            <p className="text-[11px] leading-relaxed pt-1 border-t border-outline-variant/60">
              Standard Safaricom M-Pesa carrier tariffs may apply on sender transfers. Cancel anytime with zero penalty.{' '}
              <button
                type="button"
                onClick={() => openLegalDocument('refunds')}
                className="text-primary underline cursor-pointer"
              >
                Refund &amp; Cancellation Policy
              </button>
              .
            </p>
          </div>

          <form onSubmit={handleTriggerStkOrInvoice} className="flex flex-wrap items-end gap-2">
            <label className="flex-1 min-w-[190px] flex flex-col gap-1">
              <span className="text-[12px] text-on-surface-variant">Payer M-Pesa Phone</span>
              <input
                type="tel"
                required
                value={payerPhone}
                onChange={(e) => setPayerPhone(e.target.value)}
                placeholder="07XXXXXXXX"
                className="min-h-[40px] px-3 rounded-lg bg-surface-container border border-outline-variant text-body-sm font-mono tabular-nums text-on-surface"
              />
            </label>
            <button
              type="submit"
              disabled={sendingStk}
              className="min-h-[40px] px-4 rounded-lg glass-btn-cyan text-primary font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              {sendingStk ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <PhoneCall className="w-4 h-4" />
              )}
              <span>
                {config?.darajaLiveReady ? 'Send M-Pesa STK Push' : 'Create Direct M-Pesa Invoice'}
              </span>
            </button>
          </form>

          <form
            onSubmit={handleConfirmReceipt}
            className="pt-3 border-t border-outline-variant flex flex-wrap items-end gap-2"
          >
            <label className="flex-1 min-w-[190px] flex flex-col gap-1">
              <span className="text-[12px] text-on-surface-variant">
                Verify M-Pesa Confirmation Code (sent to {payeeLocal})
              </span>
              <input
                type="text"
                required
                value={receiptCode}
                onChange={(e) => setReceiptCode(e.target.value.toUpperCase())}
                placeholder="e.g. SJK8X29Q1L"
                className="min-h-[40px] px-3 rounded-lg bg-surface-container border border-outline-variant text-body-sm font-mono uppercase text-on-surface"
              />
            </label>
            <button
              type="submit"
              disabled={confirmingReceipt || !receiptCode.trim()}
              className="min-h-[40px] px-4 rounded-lg glass-btn-emerald font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-60"
            >
              {confirmingReceipt ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Receipt className="w-4 h-4" />
              )}
              <span>Confirm M-Pesa Payment</span>
            </button>
          </form>
        </div>
      </div>

      {/* Billing Ledger Table */}
      <div className="glass-panel rounded-xl p-4 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-title text-title-sm text-on-surface">
            M-Pesa Billing Invoices ({invoices.length})
          </h3>
          <span className="text-[12px] text-on-surface-variant font-mono tabular-nums">
            Payee: {payeeLocal}
          </span>
        </div>

        {loading ? (
          <div className="text-body-sm text-on-surface-variant py-4">Loading billing ledger…</div>
        ) : invoices.length === 0 ? (
          <div className="text-body-sm text-on-surface-variant py-3">
            No M-Pesa billing invoices recorded for this session yet. Create an invoice above or verify an M-Pesa confirmation code sent to <span className="font-mono tabular-nums text-on-surface">{payeeLocal}</span>.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-outline-variant text-on-surface-variant">
                  <th className="py-2 pr-3 font-medium">Invoice</th>
                  <th className="py-2 pr-3 font-medium">Payer</th>
                  <th className="py-2 pr-3 font-medium">Destination</th>
                  <th className="py-2 pr-3 font-medium text-right">Amount (KES)</th>
                  <th className="py-2 pr-3 font-medium">Receipt</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {invoices.map((inv) => (
                  <tr key={inv.id} className="border-b border-outline-variant/60 hover:bg-surface-container/50">
                    <td className="py-2 pr-3 font-mono tabular-nums text-on-surface">{inv.accountReference}</td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-on-surface-variant">
                      {inv.payerPhoneLocal}
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-primary">
                      {inv.receivingPhoneLocal}
                    </td>
                    <td className="py-2 pr-3 font-mono tabular-nums text-right text-on-surface">
                      {inv.amountKes.toLocaleString()}
                    </td>
                    <td className="py-2 pr-3 font-mono text-on-surface">
                      {inv.mpesaReceiptNumber || 'Pending'}
                    </td>
                    <td className="py-2 font-mono text-on-surface-variant">{inv.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
