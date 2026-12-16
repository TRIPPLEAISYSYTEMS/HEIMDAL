import React, { useEffect, useRef, useState } from 'react';
import { Download, ExternalLink, FileText, Film, Image as ImageIcon, Link2, Music, X, AlertCircle } from 'lucide-react';
import { AttachmentItem } from '../../types/neuralTrack';
import { formatFileBytes, getAttachmentBlob } from '../../lib/attachmentStorage';
import { safeHttpUrl } from '../../lib/workspaceSync';
import { useAuth } from '../../context/AuthContext';
import { useFocusTrap } from '../../hooks/useFocusTrap';

interface AttachmentPreviewModalProps {
  attachment: AttachmentItem | null;
  onClose: () => void;
}

const TEXT_MIME_PREFIXES = ['text/plain', 'text/csv', 'text/markdown', 'application/json'];
const TEXT_EXTENSIONS = new Set(['txt', 'md', 'csv', 'json', 'log', 'rtf']);

function getExt(name: string): string {
  const idx = name.lastIndexOf('.');
  return idx > 0 ? name.slice(idx + 1).toLowerCase() : '';
}

export const AttachmentPreviewModal: React.FC<AttachmentPreviewModalProps> = ({
  attachment,
  onClose,
}) => {
  const { user } = useAuth();
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [missingLocally, setMissingLocally] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  useFocusTrap(dialogRef, Boolean(attachment));

  useEffect(() => {
    if (!attachment) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [attachment, onClose]);

  useEffect(() => {
    if (!attachment) {
      setObjectUrl(null);
      setTextPreview(null);
      setMissingLocally(false);
      return;
    }

    let cancelled = false;
    let activeUrl: string | null = null;

    const load = async () => {
      setLoading(true);
      setMissingLocally(false);
      setTextPreview(null);
      setObjectUrl(null);

      if (!attachment.storageKey) {
        if (!cancelled) {
          setMissingLocally(true);
          setLoading(false);
        }
        return;
      }

      const record = await getAttachmentBlob(
        attachment.storageKey,
        attachment.storagePath,
        user?.uid ?? null,
        attachment.name,
        attachment.mimeType
      );
      if (cancelled) return;

      if (!record) {
        setMissingLocally(true);
        setLoading(false);
        return;
      }

      activeUrl = URL.createObjectURL(record.blob);
      setObjectUrl(activeUrl);

      const mime = (record.mimeType || attachment.mimeType || '').toLowerCase();
      const ext = getExt(attachment.name);
      const isText =
        TEXT_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix)) || TEXT_EXTENSIONS.has(ext);

      if (isText && record.sizeBytes <= 512 * 1024) {
        try {
          const text = await record.blob.text();
          if (!cancelled) {
            setTextPreview(text.slice(0, 50_000));
          }
        } catch {
          // Ignore text preview decoding errors
        }
      }

      if (!cancelled) {
        setLoading(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (activeUrl) {
        URL.revokeObjectURL(activeUrl);
      }
    };
  }, [attachment, user?.uid]);

  if (!attachment) return null;

  const mime = (attachment.mimeType || '').toLowerCase();
  const ext = getExt(attachment.name);
  const isImage =
    mime.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp'].includes(ext);
  const isVideo = mime.startsWith('video/') || ['mp4', 'webm', 'mov', 'm4v'].includes(ext);
  const isAudio =
    mime.startsWith('audio/') || ['mp3', 'wav', 'm4a', 'ogg', 'flac', 'aac'].includes(ext);
  const isPdf = mime === 'application/pdf' || ext === 'pdf';

  const HeaderIcon = isImage
    ? ImageIcon
    : isVideo
    ? Film
    : isAudio
    ? Music
    : FileText;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${attachment.name}`}
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="w-full max-w-3xl max-h-[90vh] glass-modal rounded-md flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-4 py-3 border-b border-outline-variant glass-chrome flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <HeaderIcon className="w-4 h-4 text-primary shrink-0" />
            <div className="min-w-0">
              <h3 className="font-title text-title-sm text-on-surface truncate">
                {attachment.name}
              </h3>
              <span className="font-mono text-[11px] text-on-surface-variant">
                {attachment.meta ||
                  (attachment.sizeBytes ? formatFileBytes(attachment.sizeBytes) : 'Document')}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {objectUrl && (
              <a
                href={objectUrl}
                download={attachment.name}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded glass-btn-primary font-label text-label-sm whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="p-1.5 rounded glass-btn text-on-surface-variant hover:text-on-surface cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        <div className="p-4 overflow-y-auto flex-1 flex flex-col items-center justify-center min-h-[220px]">
          {loading ? (
            <span className="font-mono text-mono-sm text-on-surface-variant">
              Loading attachment preview...
            </span>
          ) : attachment.type === 'link' ? (
            <div className="bg-surface-container-low border border-outline-variant rounded p-5 text-center max-w-md flex flex-col items-center gap-3">
              <Link2 className="w-6 h-6 text-primary" />
              <span className="font-title text-title-sm text-on-surface">{attachment.name}</span>
              <span className="font-mono text-mono-sm text-on-surface-variant break-all">
                {safeHttpUrl(attachment.meta) || attachment.meta}
              </span>
              {safeHttpUrl(attachment.meta) && (
                <a
                  href={safeHttpUrl(attachment.meta)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded glass-btn-primary font-label text-label-sm"
                >
                  <ExternalLink className="w-4 h-4" />
                  <span>Open External Link</span>
                </a>
              )}
            </div>
          ) : missingLocally || !objectUrl ? (
            <div className="bg-surface-container-low border border-outline-variant rounded p-5 text-center max-w-md flex flex-col items-center gap-2">
              <AlertCircle className="w-6 h-6 text-warning" />
              <span className="font-title text-title-sm text-on-surface">
                File unavailable right now
              </span>
              <p className="text-body-sm text-on-surface-variant">
                This file could not be downloaded from Supabase Storage or found in your local offline cache. Check your connection or verify the Supabase storage bucket policy in <code className="font-mono text-primary">supabase/schema.sql</code>.
              </p>
            </div>
          ) : isImage ? (
            <img
              src={objectUrl}
              alt={attachment.name}
              className="max-h-[65vh] w-auto max-w-full rounded border border-outline-variant object-contain"
            />
          ) : isVideo ? (
            <video
              controls
              playsInline
              src={objectUrl}
              className="max-h-[65vh] w-full rounded border border-outline-variant bg-black"
            />
          ) : isAudio ? (
            <div className="w-full max-w-md bg-surface-container-low border border-outline-variant rounded p-4 flex flex-col gap-3 items-center">
              <Music className="w-8 h-8 text-primary" />
              <audio controls src={objectUrl} className="w-full" />
            </div>
          ) : isPdf ? (
            <object
              data={objectUrl}
              type="application/pdf"
              className="w-full h-[65vh] rounded border border-outline-variant bg-surface-container-low"
            >
              <div className="p-6 text-center flex flex-col items-center gap-3">
                <FileText className="w-8 h-8 text-primary" />
                <p className="text-body-sm text-on-surface-variant">
                  Inline PDF preview is not supported in this view. Use Download above to open the PDF.
                </p>
              </div>
            </object>
          ) : textPreview !== null ? (
            <pre className="w-full max-h-[65vh] overflow-auto bg-surface-container-low border border-outline-variant rounded p-4 font-mono text-[12px] text-on-surface whitespace-pre-wrap break-words">
              {textPreview}
            </pre>
          ) : (
            <div className="bg-surface-container-low border border-outline-variant rounded p-6 text-center flex flex-col items-center gap-3 max-w-md">
              <FileText className="w-8 h-8 text-primary" />
              <span className="font-title text-title-sm text-on-surface">{attachment.name}</span>
              <p className="text-body-sm text-on-surface-variant">
                Ready for download ({attachment.meta || 'Document'}).
              </p>
              <a
                href={objectUrl}
                download={attachment.name}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded glass-btn-primary font-label text-label-sm"
              >
                <Download className="w-4 h-4" />
                <span>Download File</span>
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
