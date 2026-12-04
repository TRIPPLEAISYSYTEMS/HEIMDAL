import React, { useState } from 'react';
import { Plus } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { GraduationHeroBanner } from '../components/academic/GraduationHeroBanner';
import { AddAcademicUnitForm } from '../components/academic/AddAcademicUnitForm';
import { AcademicUnitCard } from '../components/academic/AcademicUnitCard';
import { StudyBlocksQueue } from '../components/academic/StudyBlocksQueue';
import { DegreeMilestoneSummary } from '../components/academic/DegreeMilestoneSummary';
import { DeliverablesTracker } from '../components/academic/DeliverablesTracker';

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
  } = useWorkspace();

  const [showAddUnit, setShowAddUnit] = useState(false);

  const finishLinePct = Math.min(
    100,
    Math.round(
      (state.settings.degreeCreditsDone / Math.max(1, state.settings.degreeCreditsTotal)) * 1000
    ) / 10
  );

  return (
    <main className="flex-1 min-w-0 p-4 sm:p-5 lg:p-gutter-xl flex flex-col gap-4 sm:gap-gutter-lg">
      <GraduationHeroBanner
        settings={state.settings}
        finishLinePct={finishLinePct}
        onEditTargets={() => setSettingsOpen(true)}
      />

      {/* Dropdown-triggered tracker for CATs due, Reports & Assignments */}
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

      {/* Academic Units Section Header + Add Form */}
      <section aria-label="Academic Units" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">Active Course Units</h2>
            <p className="text-body-sm text-on-surface-variant">
              Edit unit grades, milestones, or add deliverables directly inside each course card
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowAddUnit((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-surface-container border border-outline-variant text-on-surface font-label text-label-sm hover:border-primary/50 hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Course Unit</span>
          </button>
        </div>

        {showAddUnit && (
          <AddAcademicUnitForm onAdd={addAcademicUnit} onDone={() => setShowAddUnit(false)} />
        )}

        {state.academicUnits.length === 0 ? (
          <div className="bg-surface-container border border-dashed border-outline-variant rounded-md p-6 text-center flex flex-col items-center gap-2.5">
            <span className="font-title text-title-sm text-on-surface">
              No course units added yet
            </span>
            <p className="text-body-sm text-on-surface-variant max-w-md">
              Add your active courses to track grades, upcoming milestones, and deliverables.
            </p>
            <button
              type="button"
              onClick={() => setShowAddUnit(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-primary text-on-primary font-label text-label-sm cursor-pointer"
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

      {/* Low-Friction Study Blocks + 5-Month Milestone Map */}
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
    </main>
  );
};
