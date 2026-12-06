import React, { useMemo, useState } from 'react';
import {
  Plus,
  BookOpen,
  Layers,
  GraduationCap,
  CheckCircle2,
  Trash2,
  Upload,
  Sparkles,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { useHeimdalV2 } from '../context/HeimdalV2Context';
import { GraduationHeroBanner } from '../components/academic/GraduationHeroBanner';
import { AddAcademicUnitForm } from '../components/academic/AddAcademicUnitForm';
import { AcademicUnitCard } from '../components/academic/AcademicUnitCard';
import { StudyBlocksQueue } from '../components/academic/StudyBlocksQueue';
import { DegreeMilestoneSummary } from '../components/academic/DegreeMilestoneSummary';
import { DeliverablesTracker } from '../components/academic/DeliverablesTracker';
import { createId } from '../lib/id';

export const AcademicUnitsView: React.FC = () => {
  const {
    state,
    setSettingsOpen,
    promoteToPrimaryFocus,
    addAcademicUnit,
    updateAcademicUnit,
    deleteAcademicUnit,
    toggleAssignment,
    addAssignment,
    deleteAssignment,
    addAcademicDeliverable,
    toggleAcademicDeliverable,
    updateAcademicDeliverable,
    deleteAcademicDeliverable,
    toggleStudyBlock,
    addStudyBlock,
    updateStudyBlock,
    deleteStudyBlock,
    pushToast,
  } = useWorkspace();

  const {
    data,
    addLearningResource,
    addFlashcards,
    reviewFlashcard,
    deleteFlashcard,
    addQuiz,
    recordQuizAttempt,
  } = useHeimdalV2();

  const [tab, setTab] = useState<'courses' | 'flashcards' | 'quizzes'>('courses');
  const [showAddUnit, setShowAddUnit] = useState(false);

  // Study resource & flashcards state
  const [selectedUnitId, setSelectedUnitId] = useState(
    state.academicUnits[0]?.id ?? 'general'
  );
  const [resTitle, setResTitle] = useState('');
  const [resText, setResText] = useState('');
  const [fcFront, setFcFront] = useState('');
  const [fcBack, setFcBack] = useState('');
  const [fcTopic, setFcTopic] = useState('');
  const [reviewIdx, setReviewIdx] = useState(0);
  const [showBack, setShowBack] = useState(false);

  // Quiz state
  const [quizTitle, setQuizTitle] = useState('');
  const [qPrompt, setQPrompt] = useState('');
  const [qAnswer, setQAnswer] = useState('');
  const [qTopic, setQTopic] = useState('');
  const [activeQuizId, setActiveQuizId] = useState<string | null>(null);
  const [quizAnswers, setQuizAnswers] = useState<Record<string, string>>({});

  const finishLinePct = Math.min(
    100,
    Math.round(
      (state.settings.degreeCreditsDone / Math.max(1, state.settings.degreeCreditsTotal)) * 1000
    ) / 10
  );

  const dueFlashcards = useMemo(() => {
    const nowMs = Date.now();
    return data.flashcards.filter((c) => new Date(c.nextReviewAt).getTime() <= nowMs);
  }, [data.flashcards]);

  const currentReviewCard = dueFlashcards[reviewIdx] ?? dueFlashcards[0] ?? null;

  const activeQuiz = useMemo(
    () => data.quizzes.find((q) => q.id === activeQuizId) ?? null,
    [data.quizzes, activeQuizId]
  );

  const adaptivePlan = useMemo(() => {
    const weakSet = new Set<string>();
    for (const q of data.quizzes) {
      for (const wt of q.weakTopics ?? []) weakSet.add(wt);
    }
    const pendingDeliverables = state.academicDeliverables
      .filter((d) => !d.completed)
      .slice(0, 4);
    const items = [
      ...[...weakSet].map((topic) => ({
        title: `Remediation Drill: ${topic}`,
        reason: 'Flagged weak topic from recent quiz',
        minutes: 30,
      })),
      ...pendingDeliverables.map((d) => ({
        title: `${d.unitCode}: ${d.title}`,
        reason: `Due ${d.dueDate} (${d.type})`,
        minutes: 45,
      })),
    ];
    if (dueFlashcards.length > 0) {
      items.unshift({
        title: `Clear ${dueFlashcards.length} due SM-2 flashcards`,
        reason: 'Optimal memory retention window active now',
        minutes: Math.max(10, Math.min(35, dueFlashcards.length * 2)),
      });
    }
    return items.slice(0, 6);
  }, [data.quizzes, state.academicDeliverables, dueFlashcards.length]);

  const handleExtractAndAddResource = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resTitle.trim() || !resText.trim()) return;
    const lines = resText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const concepts = lines
      .filter((l) => l.length > 8 && l.length < 90)
      .slice(0, 6);
    const chapters = lines
      .filter((l) => l.startsWith('#') || l.endsWith(':'))
      .slice(0, 5)
      .map((heading) => ({
        title: heading.replace(/^#+\s*/, ''),
        summary: 'Extracted section',
      }));

    const created = addLearningResource({
      unitId: selectedUnitId,
      title: resTitle.trim(),
      mimeType: 'text/plain',
      extractedText: resText.trim(),
      summary: lines.slice(0, 3).join(' ').slice(0, 260),
      chapters,
      concepts,
    });

    // Auto-build starter flashcards from extracted bullet / colon lines
    const autoCards = lines
      .filter((l) => l.includes(':') && l.length > 10)
      .slice(0, 5)
      .map((line) => {
        const [frontPart, ...rest] = line.split(':');
        return {
          unitId: selectedUnitId,
          topic: created.title,
          front: frontPart.trim(),
          back: rest.join(':').trim(),
          sourceRef: created.title,
        };
      });
    if (autoCards.length > 0) {
      addFlashcards(autoCards);
    }

    setResTitle('');
    setResText('');
    pushToast(
      `Resource saved${autoCards.length > 0 ? ` + ${autoCards.length} flashcards extracted` : ''}.`,
      'success'
    );
  };

  const handleMaterialFileUpload = async (file: File) => {
    if (file.type.startsWith('text/') || /\.(md|txt|csv|json)$/i.test(file.name)) {
      const text = await file.text();
      setResTitle(file.name.replace(/\.[^.]+$/, ''));
      setResText(text.slice(0, 12000));
      pushToast(`Loaded text from ${file.name}.`, 'primary');
    } else {
      pushToast(
        `Attached "${file.name}". For binary PDF/DOCX, paste key notes or upload .txt/.md for instant extraction.`,
        'primary'
      );
      if (!resTitle) setResTitle(file.name);
    }
  };

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-4 sm:gap-gutter-lg">
      {/* Module Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-display-sm text-on-surface">
            Learning &amp; Academic LMS
          </h1>
          <p className="text-body-md text-on-surface-variant">
            Course units, deliverables, study materials, SM-2 spaced repetition flashcards, and adaptive study scheduling.
          </p>
        </div>

        <div className="inline-flex rounded-lg glass-panel p-1 gap-1">
          <button
            type="button"
            onClick={() => setTab('courses')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'courses' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <GraduationCap className="w-3.5 h-3.5" />
            Courses &amp; Units ({state.academicUnits.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('flashcards')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'flashcards' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Materials &amp; SM-2 ({dueFlashcards.length} due)
          </button>
          <button
            type="button"
            onClick={() => setTab('quizzes')}
            className={`px-3 py-1.5 rounded-md font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer ${
              tab === 'quizzes' ? 'glass-btn-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            Quizzes &amp; Adaptive Plan
          </button>
        </div>
      </div>

      {tab === 'courses' && (
        <>
          <GraduationHeroBanner
            settings={state.settings}
            finishLinePct={finishLinePct}
            onEditTargets={() => setSettingsOpen(true)}
          />

          <DeliverablesTracker
            deliverables={state.academicDeliverables}
            academicUnits={state.academicUnits}
            focusedEntityId={
              state.settings.primaryFocusCategory === 'School'
                ? state.settings.primaryFocusEntityId
                : undefined
            }
            onPromoteDeliverable={(item) =>
              promoteToPrimaryFocus({
                category: 'School',
                entityId: item.id,
                title: `${item.unitCode} · ${item.title}`,
              })
            }
            onAddDeliverable={addAcademicDeliverable}
            onToggleDeliverable={toggleAcademicDeliverable}
            onUpdateDeliverable={updateAcademicDeliverable}
            onDeleteDeliverable={deleteAcademicDeliverable}
          />

          <section aria-label="Academic Units" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Active Course Units
                </h2>
                <p className="text-body-sm text-on-surface-variant">
                  Edit unit grades, milestones, or add deliverables directly inside each course card
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddUnit((prev) => !prev)}
                className="glass-btn-cyan inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Course Unit</span>
              </button>
            </div>

            {showAddUnit && (
              <AddAcademicUnitForm
                onAdd={addAcademicUnit}
                onDone={() => setShowAddUnit(false)}
              />
            )}

            {state.academicUnits.length === 0 ? (
              <div className="glass-tint-slate border-dashed rounded-md p-6 text-center flex flex-col items-center gap-2.5">
                <span className="font-title text-title-sm text-on-surface">
                  No course units added yet
                </span>
                <p className="text-body-sm text-on-surface-variant max-w-md">
                  Add your active courses to track grades, upcoming milestones, and deliverables.
                </p>
                <button
                  type="button"
                  onClick={() => setShowAddUnit(true)}
                  className="glass-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded font-label text-label-sm cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add First Course Unit</span>
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-4 gap-gutter-md items-stretch">
                {state.academicUnits.map((unit) => (
                  <AcademicUnitCard
                    key={unit.id}
                    unit={unit}
                    isFocused={
                      state.settings.primaryFocusCategory === 'School' &&
                      state.settings.primaryFocusEntityId === unit.id
                    }
                    onPromoteToFocus={(u) =>
                      promoteToPrimaryFocus({
                        category: 'School',
                        entityId: u.id,
                        title: `${u.code} · ${u.title}`,
                      })
                    }
                    onUpdateUnit={updateAcademicUnit}
                    onDeleteUnit={deleteAcademicUnit}
                    onToggleAssignment={toggleAssignment}
                    onAddAssignment={addAssignment}
                    onDeleteAssignment={deleteAssignment}
                  />
                ))}
              </div>
            )}
          </section>

          <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-md items-stretch">
            <StudyBlocksQueue
              studyBlocks={state.studyBlocks}
              dailyStudyFloorMins={state.settings.dailyStudyFloorMins}
              onToggleBlock={toggleStudyBlock}
              onAddBlock={addStudyBlock}
              onUpdateBlock={updateStudyBlock}
              onDeleteBlock={deleteStudyBlock}
            />

            <DegreeMilestoneSummary
              academicUnits={state.academicUnits}
              settings={state.settings}
              finishLinePct={finishLinePct}
            />
          </section>
        </>
      )}

      {tab === 'flashcards' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md">
          {/* Interactive SM-2 Review Deck */}
          <section className="xl:col-span-6 glass-tint-cyan rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  SM-2 Spaced Repetition Deck
                </h2>
                <p className="text-body-sm text-on-surface-variant">
                  {dueFlashcards.length} due now · {data.flashcards.length} total cards
                </p>
              </div>
            </div>

            {currentReviewCard ? (
              <div className="glass-panel rounded-md p-5 flex flex-col gap-4 min-h-[210px] justify-between">
                <div>
                  <span className="font-mono text-[11px] uppercase text-primary">
                    {currentReviewCard.topic} · Interval {currentReviewCard.intervalDays}d
                  </span>
                  <h3 className="font-title text-title-md text-on-surface mt-2">
                    {currentReviewCard.front}
                  </h3>
                  {showBack && (
                    <div className="mt-3 pt-3 border-t border-outline-variant text-body-md text-on-surface">
                      {currentReviewCard.back}
                    </div>
                  )}
                </div>

                {!showBack ? (
                  <button
                    type="button"
                    onClick={() => setShowBack(true)}
                    className="glass-btn-primary py-2 rounded font-label text-label-sm cursor-pointer"
                  >
                    Reveal Answer
                  </button>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {[
                      { q: 1 as const, label: 'Again (1d)', cls: 'glass-btn-rose' },
                      { q: 3 as const, label: 'Hard', cls: 'glass-btn-amber' },
                      { q: 4 as const, label: 'Good', cls: 'glass-btn-cyan' },
                      { q: 5 as const, label: 'Easy', cls: 'glass-btn-emerald' },
                    ].map((btn) => (
                      <button
                        key={btn.q}
                        type="button"
                        onClick={() => {
                          reviewFlashcard(currentReviewCard.id, btn.q);
                          setShowBack(false);
                          setReviewIdx(0);
                        }}
                        className={`flex-1 py-2 px-2 rounded font-label text-label-sm cursor-pointer ${btn.cls}`}
                      >
                        {btn.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="glass-panel rounded-md p-6 text-center text-body-sm text-on-surface-variant">
                <CheckCircle2 className="w-6 h-6 text-success mx-auto mb-2" />
                All scheduled flashcards are caught up! Add flashcards or upload study notes on the right.
              </div>
            )}

            {/* Quick Flashcard Creator */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!fcFront.trim() || !fcBack.trim()) return;
                addFlashcards([
                  {
                    unitId: selectedUnitId,
                    topic: fcTopic.trim() || 'General',
                    front: fcFront.trim(),
                    back: fcBack.trim(),
                  },
                ]);
                setFcFront('');
                setFcBack('');
                pushToast('Flashcard added to SM-2 queue.', 'success');
              }}
              className="glass-panel rounded-md p-3 flex flex-col gap-2"
            >
              <span className="font-label text-label-sm text-on-surface-variant uppercase">
                Add Manual Flashcard
              </span>
              <input
                type="text"
                value={fcTopic}
                onChange={(e) => setFcTopic(e.target.value)}
                placeholder="Topic / Unit (e.g. Distributed Consensus)"
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <input
                type="text"
                required
                value={fcFront}
                onChange={(e) => setFcFront(e.target.value)}
                placeholder="Prompt / Question side..."
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <input
                type="text"
                required
                value={fcBack}
                onChange={(e) => setFcBack(e.target.value)}
                placeholder="Answer / Explanation side..."
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <button
                type="submit"
                className="glass-btn-emerald py-1.5 rounded font-label text-label-sm cursor-pointer"
              >
                + Add Flashcard
              </button>
            </form>

            {data.flashcards.length > 0 && (
              <div className="flex flex-col gap-1.5 max-h-44 overflow-y-auto">
                {data.flashcards.map((card) => (
                  <div
                    key={card.id}
                    className="glass-panel rounded px-3 py-2 flex items-center justify-between gap-2 text-body-sm"
                  >
                    <span className="truncate text-on-surface">{card.front}</span>
                    <button
                      type="button"
                      onClick={() => deleteFlashcard(card.id)}
                      aria-label={`Delete flashcard ${card.front}`}
                      className="text-on-surface-variant hover:text-error cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Document & Note Ingestion -> Auto-Extraction */}
          <section className="xl:col-span-6 glass-panel rounded-md p-4 sm:p-gutter-lg flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Study Material Ingestion &amp; Concept Extractor
                </h2>
                <p className="text-body-sm text-on-surface-variant">
                  Upload .txt/.md syllabus notes or paste definitions (`Term: explanation`) to auto-build flashcards.
                </p>
              </div>
              <label className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload File</span>
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleMaterialFileUpload(f);
                  }}
                />
              </label>
            </div>

            <form onSubmit={handleExtractAndAddResource} className="flex flex-col gap-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <select
                  value={selectedUnitId}
                  onChange={(e) => setSelectedUnitId(e.target.value)}
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                >
                  <option value="general">General Study</option>
                  {state.academicUnits.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.code} · {u.title}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={resTitle}
                  onChange={(e) => setResTitle(e.target.value)}
                  placeholder="Material title (e.g. Week 4 Distributed Systems)"
                  className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                />
              </div>
              <textarea
                rows={6}
                required
                value={resText}
                onChange={(e) => setResText(e.target.value)}
                placeholder="Paste lecture notes, key terms (e.g. Raft Consensus: Leader-based consensus algorithm...) or syllabus..."
                className="glass-input rounded p-3 text-body-sm text-on-surface font-sans"
              />
              <button
                type="submit"
                className="glass-btn-primary py-2 rounded font-label text-label-sm cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                Save Material &amp; Extract Flashcards
              </button>
            </form>

            <div className="flex flex-col gap-2 max-h-56 overflow-y-auto">
              {data.learningResources.map((r) => (
                <div key={r.id} className="glass-tint-slate rounded p-3 text-body-sm">
                  <div className="flex items-center justify-between">
                    <span className="font-title text-on-surface">{r.title}</span>
                    <span className="font-mono text-[11px] text-on-surface-variant">
                      {r.concepts.length} concepts
                    </span>
                  </div>
                  <p className="text-on-surface-variant mt-1 line-clamp-2">{r.summary}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {tab === 'quizzes' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-md">
          <section className="xl:col-span-7 glass-panel rounded-md p-4 flex flex-col gap-4">
            <h2 className="font-headline text-headline-md text-on-surface">
              Practice Quizzes &amp; Weak-Topic Diagnostics
            </h2>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!quizTitle.trim() || !qPrompt.trim() || !qAnswer.trim()) return;
                const q = addQuiz({
                  unitId: selectedUnitId,
                  title: quizTitle.trim(),
                  questions: [
                    {
                      id: createId('qq'),
                      type: 'short',
                      prompt: qPrompt.trim(),
                      correctAnswer: qAnswer.trim(),
                      explanation: qAnswer.trim(),
                      topic: qTopic.trim() || 'Core Concepts',
                    },
                  ],
                });
                setActiveQuizId(q.id);
                setQuizTitle('');
                setQPrompt('');
                setQAnswer('');
                setQTopic('');
              }}
              className="glass-tint-slate rounded p-3 grid grid-cols-1 sm:grid-cols-2 gap-2"
            >
              <input
                type="text"
                required
                value={quizTitle}
                onChange={(e) => setQuizTitle(e.target.value)}
                placeholder="Quiz title (e.g. Systems Mock 1)"
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <input
                type="text"
                value={qTopic}
                onChange={(e) => setQTopic(e.target.value)}
                placeholder="Topic tag (e.g. CAP Theorem)"
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <input
                type="text"
                required
                value={qPrompt}
                onChange={(e) => setQPrompt(e.target.value)}
                placeholder="Question prompt..."
                className="glass-input sm:col-span-2 rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <input
                type="text"
                required
                value={qAnswer}
                onChange={(e) => setQAnswer(e.target.value)}
                placeholder="Expected answer keywords..."
                className="glass-input rounded px-2.5 py-1.5 text-body-sm text-on-surface"
              />
              <button
                type="submit"
                className="glass-btn-primary rounded px-3 py-1.5 font-label text-label-sm cursor-pointer"
              >
                + Create Quiz Question
              </button>
            </form>

            {data.quizzes.length > 0 && (
              <div className="flex flex-col gap-2">
                {data.quizzes.map((qz) => (
                  <div
                    key={qz.id}
                    className="glass-tint-slate rounded p-3 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-title text-title-sm text-on-surface">{qz.title}</div>
                      <div className="text-[12px] font-mono text-on-surface-variant">
                        {qz.questions.length} question(s)
                        {typeof qz.lastScorePct === 'number' ? ` · Last score ${qz.lastScorePct}%` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveQuizId(qz.id);
                        setQuizAnswers({});
                      }}
                      className="glass-btn-cyan px-3 py-1.5 rounded font-label text-label-sm cursor-pointer"
                    >
                      Take Quiz
                    </button>
                  </div>
                ))}
              </div>
            )}

            {activeQuiz && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  let correct = 0;
                  const weakTopics: string[] = [];
                  for (const q of activeQuiz.questions) {
                    const given = (quizAnswers[q.id] ?? '').trim().toLowerCase();
                    const expected = q.correctAnswer.trim().toLowerCase();
                    if (given && (given.includes(expected) || expected.includes(given))) {
                      correct += 1;
                    } else {
                      weakTopics.push(q.topic);
                    }
                  }
                  const scorePct = Math.round(
                    (correct / Math.max(1, activeQuiz.questions.length)) * 100
                  );
                  recordQuizAttempt(activeQuiz.id, scorePct, weakTopics);
                  pushToast(`Quiz graded: ${scorePct}% (${weakTopics.length} weak topic(s)).`, 'primary');
                }}
                className="glass-tint-cyan rounded p-4 flex flex-col gap-3"
              >
                <h3 className="font-title text-title-sm text-on-surface">{activeQuiz.title}</h3>
                {activeQuiz.questions.map((q) => (
                  <label key={q.id} className="flex flex-col gap-1">
                    <span className="text-body-sm text-on-surface">{q.prompt}</span>
                    <input
                      type="text"
                      value={quizAnswers[q.id] ?? ''}
                      onChange={(e) =>
                        setQuizAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      placeholder="Your answer..."
                      className="glass-input rounded px-3 py-1.5 text-body-sm text-on-surface"
                    />
                  </label>
                ))}
                <button
                  type="submit"
                  className="glass-btn-emerald py-2 rounded font-label text-label-sm cursor-pointer"
                >
                  Grade Quiz &amp; Update Weak Topics
                </button>
              </form>
            )}
          </section>

          <section className="xl:col-span-5 glass-panel rounded-md p-4 flex flex-col gap-3">
            <h2 className="font-headline text-headline-md text-on-surface">
              Adaptive Study Plan
            </h2>
            <p className="text-body-sm text-on-surface-variant">
              Prioritizes due SM-2 cards, weak quiz topics, and upcoming CAT/Exam deliverables.
            </p>
            {adaptivePlan.length === 0 ? (
              <div className="glass-tint-slate border-dashed rounded p-4 text-center text-body-sm text-on-surface-variant">
                Add deliverables, flashcards, or quizzes to generate your personalized study plan.
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {adaptivePlan.map((item, idx) => (
                  <div
                    key={`${item.title}-${idx}`}
                    className="glass-tint-slate rounded p-3 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-title text-title-sm text-on-surface truncate">
                        {item.title}
                      </div>
                      <div className="text-[12px] text-on-surface-variant">{item.reason}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        addStudyBlock(item.title, item.minutes);
                        pushToast(`Added "${item.title}" (${item.minutes}m) to Study Queue.`, 'success');
                      }}
                      className="glass-btn-cyan px-2.5 py-1 rounded font-mono text-[11px] shrink-0 cursor-pointer"
                    >
                      + {item.minutes}m Block
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </main>
  );
};
