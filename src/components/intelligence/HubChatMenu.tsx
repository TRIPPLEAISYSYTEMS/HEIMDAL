import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Brain,
  Check,
  Copy,
  Edit3,
  KeyRound,
  MessageSquare,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { AgentProviderId } from '../../lib/agentProviders';
import type { HubProviderEntry } from '../../lib/ai/intelligenceHubLogic';
import type { AIConversation } from '../../types/neuralTrack';
import { MarkdownRenderer } from '../ui/MarkdownRenderer';
import { ConfirmDialogModal } from '../ui/UiPrimitives';

export interface AttachedChatFile {
  name: string;
  mimeType: string;
  sizeBytes: number;
  textContent?: string;
  base64Data?: string;
}

interface HubChatMenuProps {
  conversations: AIConversation[];
  activeConversation: AIConversation | null;
  providers: HubProviderEntry[];
  activeProviderId: AgentProviderId;
  activeModelId: string;
  activeMemoryCount: number;
  streaming: boolean;
  streamDraft: string;
  streamStatus?: string | null;
  chatError: string | null;
  suggestedFastModel?: string | null;
  onSelectConversation: (id: string) => void;
  onCreateConversation: () => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onSelectModel: (providerId: AgentProviderId, modelId: string) => void;
  onOpenModelLibraryForKey: (providerId: AgentProviderId) => void;
  onOpenMemoryTab: () => void;
  onSendMessage: (text: string, files: AttachedChatFile[]) => Promise<void>;
  onStopStreaming: () => void;
  onRetryLast: () => void;
  onSwitchToFastModel?: (modelId: string) => void;
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Unable to read file.'));
    reader.readAsDataURL(file);
  });
}

export const HubChatMenu: React.FC<HubChatMenuProps> = ({
  conversations,
  activeConversation,
  providers,
  activeProviderId,
  activeModelId,
  activeMemoryCount,
  streaming,
  streamDraft,
  streamStatus,
  chatError,
  suggestedFastModel,
  onSelectConversation,
  onCreateConversation,
  onRenameConversation,
  onDeleteConversation,
  onSelectModel,
  onOpenModelLibraryForKey,
  onOpenMemoryTab,
  onSendMessage,
  onStopStreaming,
  onRetryLast,
  onSwitchToFastModel,
}) => {
  const [threadSearch, setThreadSearch] = useState('');
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!streaming || streamDraft) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [streaming, streamDraft]);
  const [deleteTarget, setDeleteTarget] = useState<AIConversation | null>(null);

  const [promptInput, setPromptInput] = useState('');
  const [attachedFiles, setAttachedFiles] = useState<AttachedChatFile[]>([]);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filteredConversations = useMemo(() => {
    const q = threadSearch.trim().toLowerCase();
    return [...conversations]
      .filter((c) => (!q ? true : c.title.toLowerCase().includes(q)))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  }, [conversations, threadSearch]);

  const activeProvider = useMemo(
    () => providers.find((p) => p.id === activeProviderId) ?? providers[0],
    [providers, activeProviderId]
  );

  const activeModelOptions = useMemo(() => {
    const list: { value: string; label: string; providerId: AgentProviderId; modelId: string }[] =
      [];
    for (const p of providers) {
      for (const m of p.models) {
        list.push({
          value: `${p.id}::${m.modelId}`,
          label: `${p.name} · ${m.displayName}${p.configured ? '' : ' (No Key)'}`,
          providerId: p.id,
          modelId: m.modelId,
        });
      }
    }
    return list;
  }, [providers]);

  const handleAttachFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    if (files.length === 0) return;

    const next: AttachedChatFile[] = [];
    for (const f of files.slice(0, 4)) {
      if (f.type.startsWith('image/')) {
        const base64Data = await readFileAsBase64(f);
        next.push({ name: f.name, mimeType: f.type, sizeBytes: f.size, base64Data });
      } else {
        const textContent = await f.text().catch(() => '');
        next.push({
          name: f.name,
          mimeType: f.type || 'text/plain',
          sizeBytes: f.size,
          textContent: textContent.slice(0, 32000),
        });
      }
    }
    setAttachedFiles((prev) => [...prev, ...next].slice(0, 4));
    e.target.value = '';
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = promptInput.trim();
    if (!trimmed && attachedFiles.length === 0) return;
    if (streaming) return;
    const filesToSend = [...attachedFiles];
    setPromptInput('');
    setAttachedFiles([]);
    await onSendMessage(trimmed, filesToSend);
  };

  const handleCopy = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedMsgId(id);
    window.setTimeout(() => setCopiedMsgId((curr) => (curr === id ? null : curr)), 1800);
  };

  const messages = activeConversation?.messages ?? [];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)] gap-4 items-start">
      {/* Left Thread Menu */}
      <aside className="glass-panel rounded-xl p-3 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-title text-title-sm text-on-surface">AI Chats</h2>
          <button
            type="button"
            onClick={onCreateConversation}
            className="px-2.5 py-1 rounded-lg glass-btn-cyan text-xs font-label text-primary inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-on-surface-variant absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={threadSearch}
            onChange={(e) => setThreadSearch(e.target.value)}
            placeholder="Search chats..."
            className="w-full glass-input rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-on-surface"
          />
        </div>

        <div className="flex flex-col gap-1 max-h-[520px] overflow-y-auto pr-0.5">
          {filteredConversations.length === 0 ? (
            <p className="text-xs text-on-surface-variant py-6 text-center">
              No chat threads yet. Click New Chat to start.
            </p>
          ) : (
            filteredConversations.map((conv) => {
              const isActive = activeConversation?.id === conv.id;
              const isEditing = editingThreadId === conv.id;

              return (
                <div
                  key={conv.id}
                  className={`rounded-lg px-2.5 py-2 border transition-colors ${
                    isActive
                      ? 'border-primary bg-primary/8'
                      : 'border-transparent hover:border-outline-variant hover:bg-surface-container/60'
                  }`}
                >
                  {isEditing ? (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        if (renameDraft.trim()) {
                          onRenameConversation(conv.id, renameDraft.trim());
                        }
                        setEditingThreadId(null);
                      }}
                      className="flex items-center gap-1"
                    >
                      <input
                        type="text"
                        value={renameDraft}
                        onChange={(e) => setRenameDraft(e.target.value)}
                        autoFocus
                        className="flex-1 min-w-0 glass-input rounded px-2 py-1 text-xs text-on-surface"
                      />
                      <button
                        type="submit"
                        aria-label="Save thread title"
                        className="p-1 text-success cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingThreadId(null)}
                        aria-label="Cancel rename"
                        className="p-1 text-on-surface-variant cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </form>
                  ) : (
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => onSelectConversation(conv.id)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <p className="text-xs font-medium text-on-surface truncate">
                          {conv.title || 'Untitled Chat'}
                        </p>
                        <p className="font-mono text-[11px] text-on-surface-variant tabular-nums mt-0.5">
                          {conv.messages.length}{' '}
                          {conv.messages.length === 1 ? 'message' : 'messages'}
                        </p>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`Rename ${conv.title}`}
                          onClick={() => {
                            setEditingThreadId(conv.id);
                            setRenameDraft(conv.title);
                          }}
                          className="p-1 text-on-surface-variant hover:text-on-surface cursor-pointer"
                        >
                          <Edit3 className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${conv.title}`}
                          onClick={() => setDeleteTarget(conv)}
                          className="p-1 text-on-surface-variant hover:text-danger cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Main Chat Canvas */}
      <section className="glass-panel rounded-xl flex flex-col min-h-[540px] lg:min-h-[calc(100dvh-235px)] max-h-[760px]">
        {/* Top Bar: Selected Model + Memory Grounding Indicator */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-outline-variant">
          <div className="flex flex-wrap items-center gap-2 min-w-0 w-full sm:w-auto">
            <select
              aria-label="Active chat model"
              value={`${activeProviderId}::${activeModelId}`}
              onChange={(e) => {
                const [pid, ...rest] = e.target.value.split('::');
                const mid = rest.join('::');
                if (pid && mid) onSelectModel(pid as AgentProviderId, mid);
              }}
              className="glass-input rounded-lg px-2.5 py-1.5 text-xs text-on-surface w-full sm:w-auto sm:max-w-[340px]"
            >
              {activeModelOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            {activeProvider && !activeProvider.configured && (
              <button
                type="button"
                onClick={() => onOpenModelLibraryForKey(activeProvider.id)}
                className="px-2.5 py-1 rounded-lg glass-btn-cyan text-xs font-label text-primary inline-flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
              >
                <KeyRound className="w-3 h-3" />
                <span>Plug In {activeProvider.name} Key</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenMemoryTab}
            className="text-xs font-mono text-on-surface-variant hover:text-primary inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Brain className="w-3.5 h-3.5 text-primary" />
            <span className="tabular-nums">
              {activeMemoryCount} {activeMemoryCount === 1 ? 'memory' : 'memories'} active
            </span>
          </button>
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4 bg-surface/40">
          {messages.length === 0 && !streaming ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center py-12 px-4">
              <MessageSquare className="w-8 h-8 text-primary/70 mb-2" />
              <h3 className="font-title text-title-sm text-on-surface">
                Ready to chat with {activeModelId}
              </h3>
              <p className="text-xs text-on-surface-variant max-w-md mt-1 leading-relaxed">
                {activeProvider?.configured
                  ? `Connected via ${activeProvider.name}. Your active AI Agent Memories are automatically grounded in every prompt.`
                  : `Plug in an API key for ${activeProvider?.name ?? 'your chosen provider'} in Model Library & Keys to start sending prompts.`}
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col gap-1 ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm border ${
                      isUser
                        ? 'glass-tint-cyan border-primary/30 text-on-surface'
                        : 'glass-tint-slate border-outline-variant text-on-surface'
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap break-words leading-relaxed">{msg.content}</p>
                    ) : (
                      <MarkdownRenderer content={msg.content} />
                    )}

                    {msg.attachments && msg.attachments.length > 0 && (
                      <p className="font-mono text-[11px] text-on-surface-variant mt-1.5">
                        Attached: {msg.attachments.map((a) => a.name).join(', ')}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3 px-1 text-[11px] font-mono text-on-surface-variant">
                    <span className="tabular-nums">
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                      {msg.modelId ? ` · ${msg.modelId}` : ''}
                    </span>

                    <button
                      type="button"
                      onClick={() => handleCopy(msg.id, msg.content)}
                      className="hover:text-primary inline-flex items-center gap-1 cursor-pointer"
                    >
                      {copiedMsgId === msg.id ? (
                        <>
                          <Check className="w-3 h-3 text-success" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3 h-3" />
                          <span>Copy</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )}

          {streaming && (
            <div className="flex flex-col items-start gap-1">
              <div className="max-w-[85%] rounded-xl px-3.5 py-2.5 text-sm border border-primary/40 glass-tint-slate text-on-surface">
                {streamDraft ? (
                  <MarkdownRenderer content={streamDraft} />
                ) : (
                  <span className="text-xs font-mono text-on-surface-variant tabular-nums">
                    {streamStatus || `Generating response with ${activeModelId}...`}
                    {elapsedSec > 0 ? ` · ${elapsedSec}s` : ''}
                  </span>
                )}
              </div>
            </div>
          )}

          {chatError && (
            <div className="rounded-xl glass-tint-amber border border-warning/40 px-3.5 py-2.5 text-xs text-warning flex flex-wrap items-center justify-between gap-2">
              <span className="flex-1 min-w-[200px]">{chatError}</span>
              <div className="flex flex-wrap items-center gap-3 shrink-0">
                {!activeProvider?.configured && activeProvider && (
                  <button
                    type="button"
                    onClick={() => onOpenModelLibraryForKey(activeProvider.id)}
                    className="font-label text-primary hover:underline cursor-pointer"
                  >
                    Plug In Key
                  </button>
                )}
                {suggestedFastModel && onSwitchToFastModel && (
                  <button
                    type="button"
                    onClick={() => onSwitchToFastModel(suggestedFastModel)}
                    className="font-label text-primary hover:underline cursor-pointer"
                  >
                    Try {suggestedFastModel.split('/').pop()}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onRetryLast}
                  className="font-label inline-flex items-center gap-1 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Retry</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="p-3 border-t border-outline-variant flex flex-col gap-2"
        >
          {attachedFiles.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-on-surface-variant">
              {attachedFiles.map((file, idx) => (
                <span
                  key={`${file.name}-${idx}`}
                  className="inline-flex items-center gap-1.5 bg-surface-container px-2 py-1 rounded-md border border-outline-variant"
                >
                  <span className="truncate max-w-[160px]">{file.name}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachedFiles((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="hover:text-danger cursor-pointer"
                    aria-label={`Remove ${file.name}`}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          <div className="flex items-end gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/*,.txt,.md,.csv,.json,.ts,.tsx,.js,.py"
              onChange={(e) => void handleAttachFiles(e)}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach file"
              className="p-2 rounded-lg glass-btn text-on-surface-variant hover:text-primary cursor-pointer shrink-0"
            >
              <Paperclip className="w-4 h-4" />
            </button>

            <textarea
              rows={2}
              value={promptInput}
              onChange={(e) => setPromptInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSubmit();
                }
              }}
              placeholder="Ask anything... (Shift+Enter for new line)"
              className="flex-1 min-w-0 glass-input rounded-lg px-3 py-2 text-sm text-on-surface resize-none"
            />

            {streaming ? (
              <button
                type="button"
                onClick={onStopStreaming}
                className="px-3.5 py-2 rounded-lg glass-btn-rose text-xs font-label text-danger inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="submit"
                disabled={!promptInput.trim() && attachedFiles.length === 0}
                className="px-3.5 py-2 rounded-lg glass-btn-cyan text-xs font-label text-primary inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            )}
          </div>
        </form>
      </section>

      <ConfirmDialogModal
        open={Boolean(deleteTarget)}
        title="Delete Chat Thread"
        description={`Delete "${deleteTarget?.title ?? 'this chat'}" and all its messages?`}
        confirmLabel="Delete"
        danger
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) onDeleteConversation(deleteTarget.id);
          setDeleteTarget(null);
        }}
      />
    </div>
  );
};
