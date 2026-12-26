import crypto from 'crypto';

export interface ServerCustomModuleRecord {
  id: string;
  ownerId: string;
  name: string;
  slug: string;
  description: string;
  layout: 'table' | 'kanban' | 'metrics' | 'form' | 'json';
  fields: {
    id: string;
    key: string;
    label: string;
    type: 'text' | 'number' | 'currency' | 'date' | 'boolean' | 'select' | 'json';
    options?: string[];
    required?: boolean;
  }[];
  records: Record<string, unknown>[];
  createdAt: string;
  updatedAt: string;
}

export interface ServerCustomToolRecord {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  parametersSchema: Record<string, unknown>;
  actionType: 'create_note' | 'create_task' | 'log_memory' | 'custom_record' | 'webhook_dispatch';
  targetModuleSlug?: string;
  createdAt: string;
}

export interface A2ATaskRecord {
  id: string;
  ownerId: string;
  senderAgent: string;
  intent: string;
  input: Record<string, unknown>;
  status: 'completed' | 'submitted';
  artifacts: { name: string; mimeType: string; content: unknown }[];
  createdAt: string;
}

const customModulesByOwner = new Map<string, ServerCustomModuleRecord[]>();
const customToolsByOwner = new Map<string, ServerCustomToolRecord[]>();
const a2aTasksByOwner = new Map<string, A2ATaskRecord[]>();

export function listOwnerModules(ownerId: string): ServerCustomModuleRecord[] {
  return customModulesByOwner.get(ownerId) ?? [];
}

export function upsertOwnerModule(
  ownerId: string,
  mod: Omit<ServerCustomModuleRecord, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'> & {
    id?: string;
  }
): ServerCustomModuleRecord {
  const now = new Date().toISOString();
  const list = customModulesByOwner.get(ownerId) ?? [];
  const existingIdx = mod.id ? list.findIndex((m) => m.id === mod.id) : -1;
  if (existingIdx >= 0) {
    const next: ServerCustomModuleRecord = {
      ...list[existingIdx],
      ...mod,
      ownerId,
      updatedAt: now,
    };
    list[existingIdx] = next;
    customModulesByOwner.set(ownerId, list);
    return next;
  }
  const created: ServerCustomModuleRecord = {
    ...mod,
    id: mod.id || `mod_${crypto.randomUUID()}`,
    ownerId,
    createdAt: now,
    updatedAt: now,
  };
  list.unshift(created);
  customModulesByOwner.set(ownerId, list);
  return created;
}

export function deleteOwnerModule(ownerId: string, moduleId: string): boolean {
  const list = customModulesByOwner.get(ownerId) ?? [];
  const next = list.filter((m) => m.id !== moduleId);
  if (next.length === list.length) return false;
  customModulesByOwner.set(ownerId, next);
  return true;
}

export function listOwnerTools(ownerId: string): ServerCustomToolRecord[] {
  return customToolsByOwner.get(ownerId) ?? [];
}

export function addOwnerTool(
  ownerId: string,
  tool: Omit<ServerCustomToolRecord, 'id' | 'ownerId' | 'createdAt'>
): ServerCustomToolRecord {
  const created: ServerCustomToolRecord = {
    ...tool,
    id: `tool_${crypto.randomUUID()}`,
    ownerId,
    createdAt: new Date().toISOString(),
  };
  const list = customToolsByOwner.get(ownerId) ?? [];
  list.unshift(created);
  customToolsByOwner.set(ownerId, list);
  return created;
}

export function deleteOwnerTool(ownerId: string, toolId: string): boolean {
  const list = customToolsByOwner.get(ownerId) ?? [];
  const next = list.filter((t) => t.id !== toolId);
  if (next.length === list.length) return false;
  customToolsByOwner.set(ownerId, next);
  return true;
}

export function recordA2ATask(
  ownerId: string,
  task: Omit<A2ATaskRecord, 'id' | 'ownerId' | 'createdAt'>
): A2ATaskRecord {
  const created: A2ATaskRecord = {
    ...task,
    id: `a2a_${crypto.randomUUID()}`,
    ownerId,
    createdAt: new Date().toISOString(),
  };
  const list = a2aTasksByOwner.get(ownerId) ?? [];
  list.unshift(created);
  a2aTasksByOwner.set(ownerId, list.slice(0, 100));
  return created;
}

export function listA2ATasks(ownerId: string): A2ATaskRecord[] {
  return a2aTasksByOwner.get(ownerId) ?? [];
}

export function deleteOwnerCustomData(ownerId: string): {
  deletedModules: number;
  deletedTools: number;
  deletedA2ATasks: number;
} {
  const deletedModules = customModulesByOwner.get(ownerId)?.length ?? 0;
  customModulesByOwner.delete(ownerId);

  const deletedTools = customToolsByOwner.get(ownerId)?.length ?? 0;
  customToolsByOwner.delete(ownerId);

  const deletedA2ATasks = a2aTasksByOwner.get(ownerId)?.length ?? 0;
  a2aTasksByOwner.delete(ownerId);

  return {
    deletedModules,
    deletedTools,
    deletedA2ATasks,
  };
}
