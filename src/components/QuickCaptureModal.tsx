import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Code2,
  FileText,
  Globe,
  Mic,
  MicOff,
  Sparkles,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { useWorkspace } from '../context/WorkspaceContext';
import { classifyCaptureHeuristic } from '../lib/heimdalV2Helpers';
import { CaptureCategory, CaptureInputType } from '../types/neuralTrack';
import { useFocusTrap } from '../hooks/useFocusTrap';

const CATEGORIES: CaptureCategory[] = [
  'Task',
  'Idea',
  'Project',
  'Business',
  'Client',
  'Research',
  'Academic',
  'Personal',
  'Financial',
  'Reference',
];

export const QuickCaptureModal: React.FC = () => {
  const { quickCaptureOpen, setQuickCaptureOpen, addCaptureItem, updateCaptureItem, addNote, addCRMContact, addOpportunity } =
    useHeimdalV2();
  const { addWaitlistIdea, pushToast, addPriorityTask } = useWorkspace();

  const [inputType, setInputType] = useState<CaptureInputType>('text');
  const [title, setTitle] = useState('');
  const [rawContent, setRawContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [fileName, setFileName] = useState<string | undefined>();
  const [mimeType, setMimeType] = useState<string | undefined>();
  const [sizeBytes, setSizeBytes] = useState<number | undefined>();
  const [extractedText, setExtractedText] = useState<string | undefined>();
  const [categoryOverride, setCategoryOverride] = useState<CaptureCategory | ''>('');
  const [routeTarget, setRouteTarget] = useState<'inbox' | 'task' | 'note' | 'idea' | 'crm'>('inbox');
  const [listening, setListening] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dialogRef = useRef<HTMLFormElement>(null);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  useFocusTrap(dialogRef, quickCaptureOpen, { initialFocus: false });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        setQuickCaptureOpen(!quickCaptureOpen);
      } else if (e.key === 'Escape' && quickCaptureOpen) {
        setQuickCaptureOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [quickCaptureOpen, setQuickCaptureOpen]);

  useEffect(() => {
    if (quickCaptureOpen) {
      window.setTimeout(() => textareaRef.current?.focus(), 60);
    } else if (recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
    }
  }, [quickCaptureOpen]);

  useEffect(() => {
    const onPrefill = (e: Event) => {
      const detail = (e as CustomEvent<{ title?: string; text?: string; url?: string }>).detail;
      if (!detail) return;
      if (detail.title) setTitle(detail.title.slice(0, 160));
      if (detail.text) setRawContent(detail.text);
      if (detail.url) {
        setSourceUrl(detail.url);
        setInputType('link');
      }
    };
    window.addEventListener('heimdal:prefill-capture', onPrefill);
    return () => window.removeEventListener('heimdal:prefill-capture', onPrefill);
  }, []);

  const previewClassification = useMemo(() => {
    const text = `${title} ${rawContent} ${sourceUrl} ${extractedText ?? ''}`.trim();
    if (!text) return null;
    return classifyCaptureHeuristic(text, inputType);
  }, [title, rawContent, sourceUrl, extractedText, inputType]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    setMimeType(file.type);
    setSizeBytes(file.size);
    if (!title.trim()) setTitle(file.name);

    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    if (file.type.startsWith('image/')) {
      setInputType('image');
    } else if (ext === 'pdf' || file.type === 'application/pdf') {
      setInputType('pdf');
    } else if (file.type.startsWith('audio/')) {
      setInputType('audio');
    } else {
      setInputType('document');
    }

    if (
      file.type.startsWith('text/') ||
      ['md', 'txt', 'csv', 'json', 'ts', 'tsx', 'js', 'py'].includes(ext)
    ) {
      const text = await file.text();
      setExtractedText(text.slice(0, 12000));
      if (!rawContent.trim()) {
        setRawContent(text.slice(0, 600));
      }
    } else {
      setExtractedText(`Uploaded ${file.name} (${Math.round(file.size / 1024)} KB)`);
    }
  };

  const toggleVoiceDictation = () => {
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: (ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void;
        onend: () => void;
        onerror: () => void;
        start: () => void;
        stop: () => void;
      };
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      pushToast('Speech recognition is unavailable in this browser.', 'warning');
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-US';
    rec.onresult = (ev) => {
      const transcripts: string[] = [];
      for (let i = 0; i < ev.results.length; i++) {
        transcripts.push(ev.results[i][0].transcript);
      }
      setRawContent((prev) => `${prev ? prev + ' ' : ''}${transcripts.join(' ').trim()}`);
      setInputType('voice');
    };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recognitionRef.current = rec;
    rec.start();
    setListening(true);
  };

  const handleReset = () => {
    setTitle('');
    setRawContent('');
    setSourceUrl('');
    setFileName(undefined);
    setMimeType(undefined);
    setSizeBytes(undefined);
    setExtractedText(undefined);
    setCategoryOverride('');
    setRouteTarget('inbox');
    setInputType('text');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!rawContent.trim() && !title.trim() && !sourceUrl.trim() && !fileName) return;

    const item = addCaptureItem({
      inputType,
      title: title.trim() || undefined,
      rawContent: rawContent.trim() || sourceUrl.trim() || fileName || 'Captured item',
      extractedText,
      sourceUrl: sourceUrl.trim() || undefined,
      fileName,
      mimeType,
      sizeBytes,
    });

    const finalCategory = categoryOverride || item.aiCategory;
    if (categoryOverride) {
      updateCaptureItem(item.id, { aiCategory: categoryOverride });
    }

    if (routeTarget === 'note') {
      addNote({
        title: item.title,
        content: [item.rawContent, item.extractedText, item.sourceUrl]
          .filter(Boolean)
          .join('\n\n'),
        category: finalCategory,
        tags: [finalCategory.toLowerCase()],
        pinned: false,
      });
      updateCaptureItem(item.id, {
        status: 'approved',
        routedModule: 'knowledge',
      });
    } else if (routeTarget === 'idea') {
      addOpportunity({
        name: item.title,
        description: item.rawContent,
        problem: item.rawContent,
        solution: '',
        targetMarket: '',
        revenueModel: '',
        estimatedCapitalKes: 0,
        requiredResources: '',
        skillsRequired: '',
        competition: '',
        risks: '',
        lifecycleStage: 'Captured',
        scores: {
          marketDemand: 5,
          revenuePotential: 5,
          startupCost: 5,
          competition: 5,
          technicalFeasibility: 5,
          operationalComplexity: 5,
          timeToLaunch: 5,
          strategicRelevance: 5,
          risk: 5,
        },
        researchNotes: item.sourceUrl
          ? [{ id: `rn-${Date.now()}`, title: 'Captured Source', sourceUrl: item.sourceUrl, findings: item.rawContent, createdAt: new Date().toISOString() }]
          : [],
        nextActions: ['Evaluate market & problem fit'],
      });
      addWaitlistIdea(item.title, 'Ventures', 'High Impact', 'Low Effort', 'quick-win');
      updateCaptureItem(item.id, { status: 'approved', routedModule: 'ventures' });
    } else if (routeTarget === 'crm') {
      addCRMContact({
        name: item.title,
        organization: '',
        jobTitle: '',
        email: '',
        phone: '',
        website: '',
        location: '',
        industry: '',
        leadSource: 'Quick Capture',
        notes: item.rawContent,
        tags: ['captured'],
        relationshipOwner: 'Heimdal User',
        stage: 'New prospect',
        opportunityValue: 0,
        currency: 'KES',
      });
      updateCaptureItem(item.id, { status: 'approved', routedModule: 'clients' });
    } else if (routeTarget === 'task') {
      addPriorityTask(item.title, 'Deep Focus', '30m');
      updateCaptureItem(item.id, { status: 'approved', routedModule: 'productivity' });
    }

    pushToast(
      routeTarget === 'inbox'
        ? `Captured "${item.title}" (${finalCategory})`
        : `Captured & routed "${item.title}"`,
      'success'
    );
    handleReset();
    setQuickCaptureOpen(false);
  };

  if (!quickCaptureOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#020614]/65 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quick-capture-title"
      onClick={() => setQuickCaptureOpen(false)}
    >
      <form
        ref={dialogRef}
        tabIndex={-1}
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl glass-modal rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 flex flex-col gap-4 max-h-[90dvh] overflow-y-auto"
      >
        <header className="flex items-center justify-between border-b border-outline-variant pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg glass-tint-cyan flex items-center justify-center text-primary">
              <Zap className="w-4 h-4" />
            </div>
            <div>
              <h2 id="quick-capture-title" className="font-headline text-headline-md text-on-surface">
                Universal Quick Capture
              </h2>
              <p className="text-body-sm text-on-surface-variant">
                Capture text, links, code, voice notes, or files (Ctrl+Shift+C)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setQuickCaptureOpen(false)}
            aria-label="Close quick capture"
            className="w-8 h-8 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </header>

        {/* Input Type Selector */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: 'text', label: 'Note / Text', icon: FileText },
              { id: 'link', label: 'Link / URL', icon: Globe },
              { id: 'code', label: 'Code Snippet', icon: Code2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setInputType(t.id)}
                className={`px-2.5 py-1.5 rounded-lg font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
                  inputType === t.id ? 'glass-btn-cyan text-primary' : 'glass-btn text-on-surface-variant'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={toggleVoiceDictation}
            className={`px-2.5 py-1.5 rounded-lg font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              listening ? 'glass-btn-rose text-danger animate-pulse' : 'glass-btn text-on-surface-variant'
            }`}
          >
            {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span>{listening ? 'Stop Dictation' : 'Voice Note'}</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-2.5 py-1.5 rounded-lg glass-btn text-on-surface-variant hover:text-on-surface font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Attach File</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,.md,.csv,.json,.ts,.tsx,.js,.py,image/*,audio/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>

        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Short title (optional — auto-derived from content)"
          className="w-full glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none"
        />

        {inputType === 'link' && (
          <input
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://..."
            className="w-full glass-input rounded-lg px-3 py-2 font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
          />
        )}

        <textarea
          ref={textareaRef}
          rows={4}
          value={rawContent}
          onChange={(e) => setRawContent(e.target.value)}
          placeholder="Type thought, meeting summary, prospect info, expense note, study question, or code snippet..."
          className={`w-full glass-input rounded-lg px-3 py-2 text-body-sm text-on-surface focus:border-primary focus:outline-none resize-y ${
            inputType === 'code' ? 'font-mono text-[12px]' : ''
          }`}
        />

        {fileName && (
          <div className="glass-panel rounded-lg px-3 py-2 flex items-center justify-between text-body-sm">
            <span className="truncate font-mono text-mono-sm text-on-surface">
              {fileName} ({sizeBytes ? `${Math.round(sizeBytes / 1024)} KB` : ''})
            </span>
            <button
              type="button"
              onClick={() => {
                setFileName(undefined);
                setExtractedText(undefined);
              }}
              className="text-xs text-danger hover:underline cursor-pointer"
            >
              Remove
            </button>
          </div>
        )}

        {/* Auto-classification Preview */}
        {previewClassification && (
          <div className="glass-tint-cyan rounded-lg px-3 py-2.5 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-label text-primary uppercase">
                <Sparkles className="w-3.5 h-3.5" />
                Suggested Category: {categoryOverride || previewClassification.category}
              </span>
              <span className="font-mono text-on-surface-variant tabular-nums">
                {Math.round(previewClassification.confidence * 100)}% conf · {previewClassification.suggestedAction}
              </span>
            </div>
            {previewClassification.clarificationQuestion && !categoryOverride && (
              <p className="text-xs text-on-warning-container">
                {previewClassification.clarificationQuestion}
              </p>
            )}
          </div>
        )}

        {/* Classification & Route Overrides */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex flex-col gap-1">
            <span className="text-xs text-on-surface-variant">Category Override</span>
            <select
              value={categoryOverride}
              onChange={(e) => setCategoryOverride(e.target.value as CaptureCategory | '')}
              className="glass-input rounded-lg px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="">
                Auto ({previewClassification?.category ?? 'Note'})
              </option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-xs text-on-surface-variant">Route Destination</span>
            <select
              value={routeTarget}
              onChange={(e) =>
                setRouteTarget(e.target.value as 'inbox' | 'task' | 'note' | 'idea' | 'crm')
              }
              className="glass-input rounded-lg px-3 py-1.5 text-body-sm text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="inbox">Hold in Capture Inbox for Review</option>
              <option value="task">Create Task / Deliverable Now</option>
              <option value="note">Save Directly to Knowledge Notes</option>
              <option value="idea">Send to Opportunity Intelligence</option>
              <option value="crm">Create CRM Prospect</option>
            </select>
          </label>
        </div>

        <footer className="flex items-center justify-end gap-2.5 pt-2 border-t border-outline-variant">
          <button
            type="button"
            onClick={() => setQuickCaptureOpen(false)}
            className="px-4 py-2 rounded-lg glass-btn text-on-surface font-label text-label-sm cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg glass-btn-primary text-on-primary font-label text-label-lg cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Capture</span>
          </button>
        </footer>
      </form>
    </div>
  );
};
