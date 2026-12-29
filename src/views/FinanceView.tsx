import React, { useMemo, useState } from 'react';
import {
  Wallet,
  Plus,
  Trash2,
  Upload,
  Download,
  AlertTriangle,
  ShieldCheck,
  PiggyBank,
  Receipt,
  PieChart,
} from 'lucide-react';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import { useSectionNav } from '../context/SectionNavContext';
import {
  CurrencyCode,
  FinanceTransaction,
  FinancialAccount,
} from '../types/neuralTrack';
import {
  convertToKes,
  findDuplicateTransactions,
  formatMoney,
  parseFinanceCsv,
} from '../lib/heimdalV2Helpers';
import { BarChart, DonutChart, LineTrendChart } from '../components/ui/SimpleCharts';

const CATEGORY_COLORS = [
  'var(--heimdal-primary)',
  'var(--heimdal-success)',
  'var(--heimdal-warning)',
  'var(--heimdal-accent)',
  '#f472b6',
  '#38bdf8',
];

export const FinanceView: React.FC = () => {
  const { state: workspaceState, pushToast } = useWorkspace();
  const {
    data,
    addFinancialAccount,
    deleteFinancialAccount,
    addTransaction,
    deleteTransaction,
    upsertBudget,
    addFinancialGoal,
    updateFinancialGoal,
  } = useHeimdalV2();

  const { subTabs, setSubTab } = useSectionNav();
  const tab = subTabs.finance;
  const setTab = (next: 'overview' | 'ledger' | 'accounts') => setSubTab('finance', next);

  // New transaction state
  const [txAccountId, setTxAccountId] = useState(
    data.financialAccounts[0]?.id ?? 'acc-mpesa'
  );
  const [txVentureId, setTxVentureId] = useState('');
  const [txType, setTxType] = useState<FinanceTransaction['type']>('expense');
  const [txAmount, setTxAmount] = useState('');
  const [txCurrency, setTxCurrency] = useState<CurrencyCode>('KES');
  const [txCategory, setTxCategory] = useState('Operations');
  const [txDesc, setTxDesc] = useState('');
  const [txStatus, setTxStatus] = useState<FinanceTransaction['paymentStatus']>('paid');
  const [txDate, setTxDate] = useState(new Date().toISOString().slice(0, 10));

  // Filter & CSV import state
  const [typeFilter, setTypeFilter] = useState<'all' | FinanceTransaction['type']>('all');
  const [csvPreviewRows, setCsvPreviewRows] = useState<
    Omit<FinanceTransaction, 'id' | 'createdAt'>[]
  >([]);
  const [csvDuplicateCount, setCsvDuplicateCount] = useState(0);

  // Account, Budget, Goal forms
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<FinancialAccount['type']>('bank');
  const [accCurrency, setAccCurrency] = useState<CurrencyCode>('KES');
  const [accBalance, setAccBalance] = useState('0');
  const [accInstitution, setAccInstitution] = useState('');

  const [budgetCategory, setBudgetCategory] = useState('Operations');
  const [budgetLimit, setBudgetLimit] = useState('15000');

  const [goalTitle, setGoalTitle] = useState('');
  const [goalTarget, setGoalTarget] = useState('100000');

  const currentMonthKey = new Date().toISOString().slice(0, 7);

  const summary = useMemo(() => {
    const accountsTotalKes = data.financialAccounts.reduce(
      (s, a) => s + convertToKes(a.balance, a.currency),
      0
    );
    const monthTxs = data.transactions.filter((t) => t.date.startsWith(currentMonthKey));
    const monthlyIncomeKes = monthTxs
      .filter((t) => t.type === 'income' || t.type === 'refund')
      .reduce((s, t) => s + t.amountKes, 0);
    const monthlyExpenseKes = monthTxs
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amountKes, 0);
    const totalIncomeAll = data.transactions
      .filter((t) => t.type === 'income' || t.type === 'refund')
      .reduce((s, t) => s + t.amountKes, 0);
    const totalExpenseAll = data.transactions
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + t.amountKes, 0);

    return {
      totalBalanceKes: accountsTotalKes + totalIncomeAll - totalExpenseAll,
      monthlyIncomeKes,
      monthlyExpenseKes,
      netMonthlyKes: monthlyIncomeKes - monthlyExpenseKes,
    };
  }, [data.financialAccounts, data.transactions, currentMonthKey]);

  const monthlyFlowChart = useMemo(() => {
    const map = new Map<string, { inc: number; exp: number }>();
    for (const tx of data.transactions) {
      const mk = tx.date.slice(0, 7);
      const cur = map.get(mk) ?? { inc: 0, exp: 0 };
      if (tx.type === 'income' || tx.type === 'refund') cur.inc += tx.amountKes;
      else if (tx.type === 'expense') cur.exp += tx.amountKes;
      map.set(mk, cur);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-6)
      .map(([month, v]) => ({
        label: month,
        value: v.inc,
        secondaryValue: v.exp,
      }));
  }, [data.transactions]);

  const categoryBreakdown = useMemo(() => {
    const map = new Map<string, number>();
    for (const tx of data.transactions) {
      if (tx.type !== 'expense') continue;
      map.set(tx.category, (map.get(tx.category) ?? 0) + tx.amountKes);
    }
    return [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([label, value], i) => ({
        label,
        value,
        color: CATEGORY_COLORS[i % CATEGORY_COLORS.length],
      }));
  }, [data.transactions]);

  const balanceTrajectory = useMemo(() => {
    const sorted = [...data.transactions].sort((a, b) => a.date.localeCompare(b.date));
    let running = data.financialAccounts.reduce(
      (s, a) => s + convertToKes(a.balance, a.currency),
      0
    );
    return sorted.slice(-10).map((tx) => {
      if (tx.type === 'income' || tx.type === 'refund') running += tx.amountKes;
      else if (tx.type === 'expense') running -= tx.amountKes;
      return { label: tx.date.slice(5), value: running };
    });
  }, [data.transactions, data.financialAccounts]);

  const filteredTransactions = useMemo(
    () =>
      data.transactions
        .filter((t) => (typeFilter === 'all' ? true : t.type === typeFilter))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [data.transactions, typeFilter]
  );

  const handleAddTransaction = (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.max(0, Number(txAmount) || 0);
    if (amt <= 0 || !txDesc.trim()) return;
    addTransaction({
      accountId: txAccountId || data.financialAccounts[0]?.id || 'acc-mpesa',
      ventureId: txVentureId || undefined,
      type: txType,
      amount: amt,
      currency: txCurrency,
      category: txCategory.trim() || 'General',
      description: txDesc.trim(),
      notes: '',
      paymentStatus: txStatus,
      reconciled: txStatus === 'reconciled',
      date: txDate,
    });
    setTxAmount('');
    setTxDesc('');
    pushToast('Transaction recorded in KES ledger.', 'success');
  };

  const handleCsvUpload = async (file: File) => {
    const text = await file.text();
    const parsed = parseFinanceCsv(
      text,
      txAccountId || data.financialAccounts[0]?.id || 'acc-mpesa'
    );
    const { unique, duplicates } = findDuplicateTransactions(parsed, data.transactions);
    setCsvPreviewRows(unique);
    setCsvDuplicateCount(duplicates.length);
    if (parsed.length === 0) {
      pushToast('No valid rows recognized in CSV (expect Date, Description, Amount columns).', 'warning');
    } else {
      pushToast(
        `Parsed ${parsed.length} CSV rows (${unique.length} new, ${duplicates.length} duplicates skipped).`,
        'primary'
      );
    }
  };

  const commitCsvImport = () => {
    for (const row of csvPreviewRows) {
      addTransaction({
        accountId: row.accountId,
        type: row.type,
        amount: row.amount,
        currency: row.currency,
        category: row.category,
        description: row.description,
        notes: row.notes,
        paymentStatus: row.paymentStatus,
        reconciled: row.reconciled,
        date: row.date,
      });
    }
    pushToast(`Imported ${csvPreviewRows.length} unique transactions.`, 'success');
    setCsvPreviewRows([]);
    setCsvDuplicateCount(0);
  };

  const handleExportCsv = () => {
    const header = 'Date,Type,Description,Category,Amount,Currency,AmountKES,Status';
    const rows = data.transactions.map((t) =>
      [
        t.date,
        t.type,
        `"${t.description.replace(/"/g, '""')}"`,
        `"${t.category.replace(/"/g, '""')}"`,
        t.amount,
        t.currency,
        t.amountKes,
        t.paymentStatus,
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `heimdal-finance-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-gutter-lg">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">
            Personal &amp; Venture Finance
          </h1>
          <p className="text-body-md text-on-surface-variant">
            KES-primary cash-flow tracking, multi-currency conversions, monthly budgets, savings goals &amp; CSV deduplication.
          </p>
        </div>

        <div className="inline-flex lg:hidden rounded-lg glass-panel p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('overview')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'overview' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <PieChart className="w-3.5 h-3.5" />
            Overview
          </button>
          <button
            type="button"
            onClick={() => setTab('ledger')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'ledger' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            Ledger &amp; CSV ({data.transactions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('accounts')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'accounts' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <PiggyBank className="w-3.5 h-3.5" />
            Accounts, Budgets &amp; Goals
          </button>
        </div>
      </div>

      {/* Security / Read-Only Guarantee Banner */}
      <div className="glass-tint-emerald rounded-md px-4 py-2.5 flex items-center gap-2.5 text-body-sm text-on-surface">
        <ShieldCheck className="w-4 h-4 text-success shrink-0" />
        <span>
          Manual &amp; CSV ledger only — Heimdal never asks for bank credentials or executes automated money movement. AI insights remain strictly read-only.
        </span>
      </div>

      {/* KPI Row */}
      <section className="grid grid-cols-1 sm:grid-cols-2 2xl:grid-cols-4 gap-gutter-md">
        <article className="glass-tint-cyan rounded-md p-4 flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">
            Net Balance (KES)
          </span>
          <span className="font-mono text-mono-lg text-primary tabular-nums">
            {formatMoney(summary.totalBalanceKes, 'KES')}
          </span>
        </article>
        <article className="glass-tint-emerald rounded-md p-4 flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">
            This Month Income
          </span>
          <span className="font-mono text-mono-lg text-success tabular-nums">
            {formatMoney(summary.monthlyIncomeKes, 'KES')}
          </span>
        </article>
        <article className="glass-tint-amber rounded-md p-4 flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">
            This Month Expenses
          </span>
          <span className="font-mono text-mono-lg text-warning tabular-nums">
            {formatMoney(summary.monthlyExpenseKes, 'KES')}
          </span>
        </article>
        <article className="glass-panel rounded-md p-4 flex flex-col gap-1.5">
          <span className="font-label text-label-sm text-on-surface-variant uppercase">
            Monthly Net Cash Flow
          </span>
          <span
            className={`font-mono text-mono-lg tabular-nums ${
              summary.netMonthlyKes >= 0 ? 'text-success' : 'text-error'
            }`}
          >
            {formatMoney(summary.netMonthlyKes, 'KES')}
          </span>
        </article>
      </section>

      {tab === 'overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-gutter-md">
          <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-on-surface">
              Monthly Income vs Expenses (KES)
            </h2>
            <BarChart
              data={monthlyFlowChart}
              valueFormatter={(v) => formatMoney(v, 'KES')}
              primaryColor="var(--heimdal-success)"
              secondaryColor="var(--heimdal-warning)"
              emptyLabel="Record income or expense transactions to chart monthly cash flow."
            />
          </section>

          <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-on-surface">
              Spending Breakdown by Category
            </h2>
            <DonutChart
              segments={categoryBreakdown}
              centerLabel="Expenses"
              valueFormatter={(v) => formatMoney(v, 'KES')}
            />
          </section>

          <section className="xl:col-span-2 glass-panel rounded-md p-4 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-on-surface">
              Cumulative Balance Trajectory (KES)
            </h2>
            <LineTrendChart
              data={balanceTrajectory}
              valueFormatter={(v) => formatMoney(v, 'KES')}
              emptyLabel="Add transactions to plot cumulative balance trend."
            />
          </section>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="flex flex-col gap-gutter-md">
          {/* Quick Transaction Entry */}
          <form
            onSubmit={handleAddTransaction}
            className="glass-panel rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end"
          >
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="text-[11px] font-label text-on-surface-variant">Type</span>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as FinanceTransaction['type'])}
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              >
                <option value="expense">Expense</option>
                <option value="income">Income</option>
                <option value="transfer">Transfer</option>
                <option value="refund">Refund</option>
              </select>
            </label>
            <label className="lg:col-span-3 flex flex-col gap-1">
              <span className="text-[11px] font-label text-on-surface-variant">Description</span>
              <input
                type="text"
                required
                value={txDesc}
                onChange={(e) => setTxDesc(e.target.value)}
                placeholder="Client invoice, AWS, transport..."
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
            </label>
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="text-[11px] font-label text-on-surface-variant">Amount</span>
              <input
                type="number"
                min={0}
                step="0.01"
                required
                value={txAmount}
                onChange={(e) => setTxAmount(e.target.value)}
                placeholder="0.00"
                className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
              />
            </label>
            <label className="lg:col-span-1 flex flex-col gap-1">
              <span className="text-[11px] font-label text-on-surface-variant">Curr</span>
              <select
                value={txCurrency}
                onChange={(e) => setTxCurrency(e.target.value as CurrencyCode)}
                className="glass-input rounded px-2 py-1.5 text-body-sm text-on-surface"
              >
                <option value="KES">KES</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="UGX">UGX</option>
                <option value="TZS">TZS</option>
              </select>
            </label>
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="text-[11px] font-label text-on-surface-variant">Category</span>
              <input
                type="text"
                value={txCategory}
                onChange={(e) => setTxCategory(e.target.value)}
                placeholder="Operations"
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
            </label>
            <label className="lg:col-span-2 flex flex-col gap-1">
              <span className="text-[11px] font-label text-on-surface-variant">Date</span>
              <input
                type="date"
                value={txDate}
                onChange={(e) => setTxDate(e.target.value)}
                className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
              />
            </label>

            <label className="lg:col-span-3 flex flex-col gap-1">
              <span className="text-[11px] font-label text-on-surface-variant">Account</span>
              <select
                value={txAccountId}
                onChange={(e) => setTxAccountId(e.target.value)}
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              >
                {data.financialAccounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.name} ({acc.currency})
                  </option>
                ))}
              </select>
            </label>
            <label className="lg:col-span-3 flex flex-col gap-1">
              <span className="text-[11px] font-label text-on-surface-variant">
                Attribute to Venture (optional)
              </span>
              <select
                value={txVentureId}
                onChange={(e) => setTxVentureId(e.target.value)}
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              >
                <option value="">Personal / Unattributed</option>
                {workspaceState.ventures.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="lg:col-span-3 flex flex-col gap-1">
              <span className="text-[11px] font-label text-on-surface-variant">Status</span>
              <select
                value={txStatus}
                onChange={(e) =>
                  setTxStatus(e.target.value as FinanceTransaction['paymentStatus'])
                }
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              >
                <option value="paid">Paid</option>
                <option value="reconciled">Reconciled</option>
                <option value="pending">Pending</option>
                <option value="overdue">Overdue</option>
              </select>
            </label>
            <button
              type="submit"
              className="lg:col-span-3 glass-btn-emerald min-h-[38px] px-4 py-1.5 rounded font-label text-label-sm inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Record Transaction
            </button>
          </form>

          {/* CSV Import / Export Bar */}
          <div className="glass-panel rounded-md p-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <label className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Import CSV Statement</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleCsvUpload(f);
                  }}
                />
              </label>
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={data.transactions.length === 0}
                className="glass-btn px-3 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
            </div>
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | FinanceTransaction['type'])}
              className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
            >
              <option value="all">All Types ({data.transactions.length})</option>
              <option value="income">Income</option>
              <option value="expense">Expense</option>
              <option value="transfer">Transfer</option>
              <option value="refund">Refund</option>
            </select>
          </div>

          {csvPreviewRows.length > 0 && (
            <div className="glass-tint-cyan rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="font-title text-title-sm text-on-surface">
                  CSV Import Preview: {csvPreviewRows.length} unique rows ready
                </p>
                <p className="text-body-sm text-on-surface-variant">
                  {csvDuplicateCount} duplicate rows automatically filtered out.
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setCsvPreviewRows([])}
                  className="glass-btn px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  Discard
                </button>
                <button
                  type="button"
                  onClick={commitCsvImport}
                  className="glass-btn-emerald px-3.5 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  Import {csvPreviewRows.length} Transactions
                </button>
              </div>
            </div>
          )}

          {/* Transactions Table */}
          <div className="glass-panel rounded-md p-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-left border-collapse">
              <thead>
                <tr className="border-b border-outline-variant text-label-sm text-on-surface-variant uppercase">
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Description</th>
                  <th className="py-2 pr-3">Category</th>
                  <th className="py-2 pr-3">Type</th>
                  <th className="py-2 pr-3">Amount (KES)</th>
                  <th className="py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant text-body-sm">
                {filteredTransactions.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-6 text-center text-on-surface-variant">
                      No transactions recorded yet. Add one above or import a CSV statement.
                    </td>
                  </tr>
                ) : (
                  filteredTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-surface-container-low/60">
                      <td className="py-2.5 pr-3 font-mono text-on-surface-variant tabular-nums">
                        {tx.date}
                      </td>
                      <td className="py-2.5 pr-3 text-on-surface">{tx.description}</td>
                      <td className="py-2.5 pr-3 text-on-surface-variant">{tx.category}</td>
                      <td className="py-2.5 pr-3 uppercase font-mono text-[11px]">{tx.type}</td>
                      <td
                        className={`py-2.5 pr-3 font-mono tabular-nums ${
                          tx.type === 'income' || tx.type === 'refund'
                            ? 'text-success'
                            : 'text-on-surface'
                        }`}
                      >
                        {tx.type === 'expense' ? '-' : '+'}
                        {formatMoney(tx.amountKes, 'KES')}
                        {tx.currency !== 'KES' && (
                          <span className="block text-[10px] text-on-surface-variant">
                            ({formatMoney(tx.amount, tx.currency)})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => deleteTransaction(tx.id)}
                          aria-label={`Delete ${tx.description}`}
                          className="p-1 text-on-surface-variant hover:text-error cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'accounts' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md">
          {/* Accounts */}
          <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-on-surface flex items-center gap-2">
              <Wallet className="w-4 h-4 text-primary" />
              Financial Accounts (Manual)
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!accName.trim()) return;
                addFinancialAccount({
                  name: accName.trim(),
                  type: accType,
                  currency: accCurrency,
                  balance: Number(accBalance) || 0,
                  institution: accInstitution.trim(),
                  notes: '',
                });
                setAccName('');
                setAccBalance('0');
                setAccInstitution('');
              }}
              className="grid grid-cols-2 gap-2"
            >
              <input
                type="text"
                required
                value={accName}
                onChange={(e) => setAccName(e.target.value)}
                placeholder="Account name (e.g. KCB Business)"
                className="col-span-2 glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <select
                value={accType}
                onChange={(e) => setAccType(e.target.value as FinancialAccount['type'])}
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              >
                <option value="mobile_money">Mobile Money (M-Pesa)</option>
                <option value="bank">Bank Account</option>
                <option value="cash">Cash</option>
                <option value="savings">Savings</option>
                <option value="investment">Investment</option>
              </select>
              <select
                value={accCurrency}
                onChange={(e) => setAccCurrency(e.target.value as CurrencyCode)}
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              >
                <option value="KES">KES</option>
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
              <input
                type="number"
                value={accBalance}
                onChange={(e) => setAccBalance(e.target.value)}
                placeholder="Opening balance"
                className="glass-input rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
              />
              <button
                type="submit"
                className="glass-btn-primary rounded px-3 py-1.5 font-label text-label-sm cursor-pointer"
              >
                + Add Account
              </button>
            </form>

            <div className="flex flex-col gap-2">
              {data.financialAccounts.map((acc) => (
                <div
                  key={acc.id}
                  className="glass-tint-slate rounded p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <div className="font-title text-title-sm text-on-surface">{acc.name}</div>
                    <div className="text-[11px] font-mono text-on-surface-variant uppercase">
                      {acc.type} · Opening {formatMoney(acc.balance, acc.currency)}
                    </div>
                  </div>
                  {data.financialAccounts.length > 1 && (
                    <button
                      type="button"
                      onClick={() => deleteFinancialAccount(acc.id)}
                      aria-label={`Delete ${acc.name}`}
                      className="p-1.5 text-on-surface-variant hover:text-error cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* Budgets & Savings Goals */}
          <div className="flex flex-col gap-gutter-md">
            <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface">
                Monthly Category Budgets ({currentMonthKey})
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const limitKes = Math.max(100, Number(budgetLimit) || 1000);
                  upsertBudget({
                    category: budgetCategory.trim() || 'Operations',
                    monthKey: currentMonthKey,
                    limitKes,
                    alertThresholdPct: 85,
                  });
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  value={budgetCategory}
                  onChange={(e) => setBudgetCategory(e.target.value)}
                  placeholder="Category"
                  className="glass-input flex-1 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="number"
                  min={100}
                  value={budgetLimit}
                  onChange={(e) => setBudgetLimit(e.target.value)}
                  placeholder="Limit KES"
                  className="glass-input w-28 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                />
                <button
                  type="submit"
                  className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  Save Budget
                </button>
              </form>

              <div className="flex flex-col gap-2">
                {data.budgets.map((b) => {
                  const spent = data.transactions
                    .filter(
                      (t) =>
                        t.type === 'expense' &&
                        t.date.startsWith(b.monthKey) &&
                        t.category.toLowerCase() === b.category.toLowerCase()
                    )
                    .reduce((s, t) => s + t.amountKes, 0);
                  const pct = Math.min(100, Math.round((spent / Math.max(1, b.limitKes)) * 100));
                  const over = spent > b.limitKes;
                  return (
                    <div key={b.id} className="glass-tint-slate rounded p-2.5 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-body-sm">
                        <span className="font-medium text-on-surface flex items-center gap-1.5">
                          {over && <AlertTriangle className="w-3.5 h-3.5 text-warning" />}
                          {b.category}
                        </span>
                        <span className="font-mono text-[12px] tabular-nums text-on-surface-variant">
                          {formatMoney(spent, 'KES')} / {formatMoney(b.limitKes, 'KES')} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                        <div
                          className={`h-full rounded-full ${over ? 'bg-warning' : 'bg-primary'}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="glass-panel rounded-md p-4 flex flex-col gap-3">
              <h2 className="font-headline text-headline-md text-on-surface">
                Savings &amp; Capital Goals (KES)
              </h2>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!goalTitle.trim()) return;
                  addFinancialGoal({
                    title: goalTitle.trim(),
                    targetKes: Math.max(1000, Number(goalTarget) || 10000),
                    currentKes: 0,
                  });
                  setGoalTitle('');
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  type="text"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="Savings / emergency reserve goal..."
                  className="glass-input flex-1 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
                />
                <input
                  type="number"
                  min={100}
                  value={goalTarget}
                  onChange={(e) => setGoalTarget(e.target.value)}
                  placeholder="Target KES"
                  className="glass-input w-28 rounded px-2.5 py-1.5 font-mono text-body-sm text-on-surface"
                />
                <button
                  type="submit"
                  className="glass-btn-emerald px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  + Add Goal
                </button>
              </form>

              <div className="flex flex-col gap-2">
                {data.financialGoals.map((g) => {
                  const pct = Math.min(100, Math.round((g.currentKes / Math.max(1, g.targetKes)) * 100));
                  return (
                    <div key={g.id} className="glass-tint-slate rounded p-2.5 flex flex-col gap-1.5">
                      <div className="flex items-center justify-between text-body-sm">
                        <span className="font-medium text-on-surface">{g.title}</span>
                        <span className="font-mono text-[12px] text-success tabular-nums">
                          {formatMoney(g.currentKes, 'KES')} / {formatMoney(g.targetKes, 'KES')} ({pct}%)
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <div className="flex-1 h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                          <div className="h-full bg-success rounded-full" style={{ width: `${pct}%` }} />
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            updateFinancialGoal(g.id, { currentKes: g.currentKes + 5000 })
                          }
                          className="glass-btn-emerald px-2 py-0.5 rounded font-mono text-[11px] cursor-pointer"
                        >
                          +KES 5,000
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>
      )}
    </main>
  );
};
