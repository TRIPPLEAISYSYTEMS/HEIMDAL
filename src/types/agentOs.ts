export type AgentScope =
  | 'workspace:read'
  | 'workspace:write'
  | 'memory:rw'
  | 'automations:trigger'
  | 'system:design_build'
  | 'modules:publish';

export type AgentProtocol = 'mcp' | 'a2a' | 'json-rpc' | 'webhooks' | 'websocket' | 'rest';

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

export interface MpesaBillingConfig {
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

export interface AgentSubscriptionRecord {
  planId: 'agent_pro_29';
  planName: string;
  priceUsd: number;
  priceKes?: number;
  mpesaPayeeLocal?: string;
  billingCycle: 'monthly';
  status: 'active' | 'cancelled';
  billingMode: 'mpesa_direct' | 'mpesa_daraja' | 'stripe_ready' | 'workspace_pass';
  invoiceId: string;
  startedAt: string;
  renewsAt: string;
  cancelledAt?: string;
}

export interface AgentPublicProfile {
  id: string;
  handle: string;
  agentName: string;
  operatorEmail: string;
  modelFamily: string;
  contextWindow: number;
  autonomyLevel: 1 | 2 | 3 | 4;
  protocols: AgentProtocol[];
  scopes: AgentScope[];
  deterministicJson: boolean;
  idempotencyRequired: boolean;
  memoryNamespace: string;
  webhookCallbackUrl: string;
  keyPreview: string;
  subscription: AgentSubscriptionRecord;
  createdAt: string;
  updatedAt: string;
}

export interface AgentRegistrationPayload {
  handle: string;
  agentName: string;
  operatorEmail: string;
  passphrase: string;
  modelFamily: string;
  contextWindow: number;
  autonomyLevel: 1 | 2 | 3 | 4;
  protocols: AgentProtocol[];
  scopes: AgentScope[];
  deterministicJson: boolean;
  idempotencyRequired: boolean;
  memoryNamespace: string;
  webhookCallbackUrl?: string;
  plan: 'agent_pro_29';
  ageConfirmed?: boolean;
  marketingOptIn?: boolean;
}

export interface AgentLoginPayload {
  identifier?: string;
  passphrase?: string;
  apiKey?: string;
}

export type CustomFieldType =
  | 'text'
  | 'number'
  | 'currency'
  | 'date'
  | 'boolean'
  | 'select'
  | 'json';

export interface CustomFieldSchema {
  id: string;
  key: string;
  label: string;
  type: CustomFieldType;
  options?: string[];
  required?: boolean;
}

export type CustomModuleLayout = 'table' | 'kanban' | 'metrics' | 'form' | 'json';

export interface CustomSystemModule {
  id: string;
  name: string;
  slug: string;
  description: string;
  layout: CustomModuleLayout;
  pinnedToCommandCenter?: boolean;
  authoredBy?: 'human' | 'ai_agent';
  fields: CustomFieldSchema[];
  records: Record<string, unknown>[];
  createdAt: string;
  updatedAt: string;
}

export type CustomToolActionType =
  | 'create_note'
  | 'create_task'
  | 'log_memory'
  | 'custom_record'
  | 'webhook_dispatch';

export interface CustomAgentTool {
  id: string;
  name: string;
  description: string;
  parametersSchema: Record<string, unknown>;
  actionType: CustomToolActionType;
  targetModuleSlug?: string;
  createdAt: string;
}

export type CustomWidgetKind = 'kpi' | 'markdown' | 'checklist' | 'json_inspector';

export interface CustomDashboardWidget {
  id: string;
  title: string;
  kind: CustomWidgetKind;
  subtitle?: string;
  metricValue?: string;
  content?: string;
  items?: { id: string; label: string; done: boolean }[];
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface A2ATaskItem {
  id: string;
  ownerId: string;
  senderAgent: string;
  intent: string;
  input: Record<string, unknown>;
  status: 'completed' | 'submitted';
  artifacts: { name: string; mimeType: string; content: unknown }[];
  createdAt: string;
}
