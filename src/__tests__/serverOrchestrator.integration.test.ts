import { describe, expect, it } from 'vitest';
import {
  evaluateToolPermission,
  selectOrchestratedAgent,
  validateExternalHttpUrl,
  validateToolArgs,
} from '../../server/orchestrator';
import { validateChatRequest } from '../../server/agentService';
import { DEFAULT_AGENT_SETTINGS } from '../lib/agentProviders';

describe('Server Orchestrator Governance, Routing & Validation', () => {
  it('enforces AI Permission Levels L1 through L4 accurately', () => {
    // Read tool allowed even at L1 Observer
    expect(evaluateToolPermission('search_knowledge', 1).allowed).toBe(true);

    // Reversible write blocked until confirmed at L1/L2/L3, auto-allowed at L4
    expect(evaluateToolPermission('create_task', 1).allowed).toBe(false);
    expect(evaluateToolPermission('create_task', 2).allowed).toBe(false);
    expect(evaluateToolPermission('create_task', 3).allowed).toBe(false);
    expect(evaluateToolPermission('create_task', 4).allowed).toBe(true);

    // Consequential actions ALWAYS require confirmation even at L4
    expect(evaluateToolPermission('create_client', 4).allowed).toBe(false);
    expect(evaluateToolPermission('create_client', 4).requiresConfirmation).toBe(true);
    expect(evaluateToolPermission('update_lead_stage', 4).allowed).toBe(false);
  });

  it('auto-routes executive prompts to specialized domain agents when relevant', () => {
    expect(selectOrchestratedAgent('executive', 'Analyze my KES expenses this month').routedAgentId).toBe(
      'finance'
    );
    expect(selectOrchestratedAgent('executive', 'Update CRM proposal pipeline stage').routedAgentId).toBe(
      'crm-client'
    );
    expect(selectOrchestratedAgent('executive', 'Prepare flashcards for my CAT exam').routedAgentId).toBe(
      'academic'
    );
    expect(selectOrchestratedAgent('executive', 'Evaluate startup MVP opportunity score').routedAgentId).toBe(
      'business-intelligence'
    );
    // Explicit agent override stays pinned
    expect(selectOrchestratedAgent('research', 'Analyze my KES budget').routedAgentId).toBe('research');
  });

  it('blocks SSRF targets on private IPs and localhost unless allowLocal=true', () => {
    expect(validateExternalHttpUrl('https://n8n.example.com/webhook/abc').ok).toBe(true);
    expect(validateExternalHttpUrl('http://127.0.0.1:5678/webhook', false).ok).toBe(false);
    expect(validateExternalHttpUrl('http://169.254.169.254/latest/meta-data', false).ok).toBe(false);
    expect(validateExternalHttpUrl('http://192.168.1.50/hook', false).ok).toBe(false);
    expect(validateExternalHttpUrl('ftp://example.com/file', false).ok).toBe(false);
    expect(validateExternalHttpUrl('http://localhost:5678/hook', true).ok).toBe(true);
  });

  it('validates structured AI tool arguments via Zod schemas', () => {
    expect(validateToolArgs('create_task', { title: 'Ship V2' }).ok).toBe(true);
    expect(validateToolArgs('create_task', { title: '' }).ok).toBe(false);
    expect(validateToolArgs('update_task', { title: 'Ship', urgency: 9 }).ok).toBe(false);
    expect(validateToolArgs('create_client', { name: 'Acme', estimatedValueKes: -50 }).ok).toBe(false);
  });

  it('validates and sanitizes incoming /api/agent/chat requests', () => {
    const invalid = validateChatRequest({});
    expect(invalid.ok).toBe(false);

    const valid = validateChatRequest({
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      agentId: 'finance',
      agentConfig: DEFAULT_AGENT_SETTINGS,
      messages: [{ id: 'm1', role: 'user', text: 'Summarize KES income' }],
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.data.agentId).toBe('finance');
      expect(valid.data.provider).toBe('gemini');
    }
  });
});
