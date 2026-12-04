import React, { useRef, useState } from 'react';
import {
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Link2,
  Music,
  Paperclip,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { AttachmentItem } from '../../types/neuralTrack';
import { AttachmentEntityDomain, useWorkspace } from '../../context/WorkspaceContext';
import { useAuth } from '../../context/AuthContext';
import {
  ATTACHMENT_FILE_ACCEPT,
  buildAttachmentFromFile,
  getAttachmentBlob,
  normalizeExternalUrl,
  validateUploadFile,
} from '../../lib/attachmentStorage';
import { safeHttpUrl } from '../../lib/workspaceSync';
import { AttachmentPreviewModal } from './AttachmentPreviewModal';

interface ResourceAttachmentsProps {
  domain: AttachmentEntityDomain;
  entityId: string;
  attachments?: AttachmentItem[];
  compact?: boolean;
}

function getMediaIcon(attachment: AttachmentItem) {
  if (attachment.type === 'link') return Link2;
  if (attachment.type === 'media') {
    const mime = (attachment.mimeType || '').toLowerCase();
    const lower = attachment.name.toLowerCase();
    if (mime.startsWith('video/') || /\.(mp4|webm|mov|m4v)$/.test(lower)) return Film;
    if (mime.startsWith('audio/') || /\.(mp3|wav|m4a|ogg|flac|aac)$/.test(lower)) return Music;
    return ImageIcon;
  }
  return FileText;
}

function formatLinkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'External link';
  }
}

export const ResourceAttachments: React.FC<ResourceAttachmentsProps> = ({
  domain,
  entityId,
  attachments = [],
  compact = false,
}) => {
  const { addEntityAttachment, deleteEntityAttachment, pushToast } = useWorkspace();
  const { user } = useAuth();

  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<'upload' | 'link'>('upload');
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [linkLabel, setLinkLabel] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [previewItem, setPreviewItem] = useState<AttachmentItem | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    try {
      const files = Array.from(fileList);
      let addedCount = 0;
      for (const file of files) {
        const check = validateUploadFile(file);
        if (!check.ok) {
          pushToast(check.reason, 'warning');
          continue;
        }
        const { item } = buildAttachmentFromFile(file, user?.uid ?? null);
        const ok = await addEntityAttachment(domain, entityId, item, file);
        if (ok) addedCount += 1;
      }
      if (addedCount > 0) {
        setIsOpen(false);
      }
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleAddLink = async () => {
    const validUrl = normalizeExternalUrl(linkUrl);
    if (!validUrl) {
      pushToast('Enter a valid http:// or https:// URL', 'warning');
      return;
    }
    const label = linkLabel.trim() || formatLinkHost(validUrl);
    const ok = await addEntityAttachment(domain, entityId, {
      name: label,
      meta: validUrl,
      type: 'link',
    });
    if (ok) {
      setLinkLabel('');
      setLinkUrl('');
      setIsOpen(false);
    }
  };

  const handleDownloadLocal = async (att: AttachmentItem) => {
    if (!att.storageKey) {
      setPreviewItem(att);
      return;
    }
    const record = await getAttachmentBlob(
      att.storageKey,
      att.storagePath,
      user?.uid ?? null,
      att.name,
      att.mimeType
    );
    if (!record) {
      setPreviewItem(att);
      return;
    }
    const url = URL.createObjectURL(record.blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = att.name;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div
      className={`flex flex-col gap-2 pt-2 border-t border-outline-variant min-w-0 w-full ${
        compact ? 'mt-1' : ''
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 font-label text-[11px] text-on-surface-variant uppercase tracking-wider">
          <Paperclip className="w-3.5 h-3.5 text-primary shrink-0" />
          <span>
            Docs, Media &amp; Links{attachments.length > 0 ? ` (${attachments.length})` : ''}
          </span>
        </span>
        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-surface-container-high border border-outline-variant text-[11px] font-label text-primary hover:border-primary/50 cursor-pointer whitespace-nowrap shrink-0"
        >
          {isOpen ? <X className="w-3 h-3" /> : <Plus className="w-3 h-3" />}
          <span>{isOpen ? 'Close' : 'Attach'}</span>
        </button>
      </div>

      {isOpen && (
        <div className="bg-surface-container-low border border-primary/40 rounded p-2.5 flex flex-col gap-2.5">
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setMode('upload')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-label cursor-pointer transition-colors ${
                mode === 'upload'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container border border-outline-variant text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">File / Media</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('link')}
              className={`inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-label cursor-pointer transition-colors ${
                mode === 'link'
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container border border-outline-variant text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">Attach Link</span>
            </button>
          </div>

          {mode === 'upload' ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                void handleFilesSelected(e.dataTransfer.files);
              }}
              className={`border border-dashed rounded p-3 text-center flex flex-col items-center gap-1.5 transition-colors ${
                isDragging
                  ? 'border-primary bg-primary-container/25'
                  : 'border-outline-variant bg-surface-container/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept={ATTACHMENT_FILE_ACCEPT}
                onChange={(e) => void handleFilesSelected(e.target.files)}
                className="hidden"
                aria-label="Upload supporting documents or media"
              />
              <button
                type="button"
                disabled={uploading}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface hover:border-primary/50 hover:text-primary font-label text-label-sm cursor-pointer disabled:opacity-60"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? 'Saving...' : 'Choose Docs or Media'}</span>
              </button>
              <span className="text-[11px] text-on-surface-variant">
                Drop PDF, Office docs, images, audio, or video (max 25 MB each)
              </span>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <input
                type="text"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleAddLink();
                  }
                }}
                placeholder="Link title (e.g. Pitch Deck, Repo, Syllabus)"
                className="w-full min-w-0 bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 text-body-sm text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
              />
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="url"
                  value={linkUrl}
                  onChange={(e) => setLinkUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleAddLink();
                    }
                  }}
                  placeholder="https://..."
                  className="flex-1 min-w-[140px] bg-surface-container border border-outline-variant rounded px-2.5 py-1.5 font-mono text-[12px] text-on-surface placeholder:text-on-surface-variant focus:border-primary focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void handleAddLink()}
                  className="px-3 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm hover:opacity-90 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Save Link
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {attachments.length > 0 && (
        <div className="flex flex-col gap-1.5">
          {attachments.map((att) => {
            const Icon = getMediaIcon(att);
            const safeLink = att.type === 'link' ? safeHttpUrl(att.meta) : '';

            return (
              <div
                key={att.id}
                className="group/att flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-surface-container-low border border-outline-variant hover:border-primary/40 transition-colors min-w-0"
              >
                {att.type === 'link' && safeLink ? (
                  <a
                    href={safeLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 min-w-0 flex-1 text-left hover:text-primary transition-colors"
                    title={safeLink}
                  >
                    <Icon className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="text-[12px] text-on-surface truncate">{att.name}</span>
                    <span className="font-mono text-[10px] text-on-surface-variant truncate hidden sm:inline">
                      {formatLinkHost(safeLink)}
                    </span>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={() => setPreviewItem(att)}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer hover:text-primary transition-colors"
                    title="Preview or download attachment"
                  >
                    <Icon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        att.type === 'media' ? 'text-success' : 'text-primary'
                      }`}
                    />
                    <span className="text-[12px] text-on-surface truncate">{att.name}</span>
                    {att.meta && (
                      <span className="font-mono text-[10px] text-on-surface-variant shrink-0">
                        {att.meta}
                      </span>
                    )}
                  </button>
                )}

                <div className="flex items-center gap-1 shrink-0">
                  {att.type === 'link' && safeLink ? (
                    <a
                      href={safeLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Open ${att.name}`}
                      className="p-1 text-on-surface-variant hover:text-primary"
                    >
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleDownloadLocal(att)}
                      aria-label={`Download ${att.name}`}
                      title="Download"
                      className="p-1 text-on-surface-variant hover:text-primary cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void deleteEntityAttachment(domain, entityId, att.id)}
                    aria-label={`Remove ${att.name}`}
                    title="Remove attachment"
                    className="p-1 text-on-surface-variant hover:text-warning cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <AttachmentPreviewModal
        attachment={previewItem}
        onClose={() => setPreviewItem(null)}
      />
    </div>
  );
};
