import React, { useState } from 'react';
import { AcademicUnit } from '../../types/neuralTrack';

interface AddAcademicUnitFormProps {
  onAdd: (unit: Omit<AcademicUnit, 'id' | 'assignments'>) => void;
  onDone: () => void;
}

export const AddAcademicUnitForm: React.FC<AddAcademicUnitFormProps> = ({ onAdd, onDone }) => {
  const [unitCode, setUnitCode] = useState('');
  const [unitTitle, setUnitTitle] = useState('');
  const [unitGradePct, setUnitGradePct] = useState('88');
  const [unitGradeLetter, setUnitGradeLetter] = useState('A-');
  const [unitMilestone, setUnitMilestone] = useState('');
  const [unitDue, setUnitDue] = useState('Next Tue');
  const [unitTone, setUnitTone] = useState<AcademicUnit['tone']>('primary');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!unitTitle.trim() || !unitCode.trim()) return;
    onAdd({
      code: unitCode.trim().toUpperCase(),
      credits: 4,
      title: unitTitle.trim(),
      gradePct: Math.min(100, Math.max(0, Number(unitGradePct) || 85)),
      gradeLetter: unitGradeLetter.trim() || 'B+',
      nextMilestone: unitMilestone.trim() || 'Midterm Review',
      dueLabel: unitDue.trim() || 'TBD',
      tone: unitTone,
    });
    setUnitCode('');
    setUnitTitle('');
    setUnitMilestone('');
    onDone();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="glass-panel rounded-md p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5"
    >
      <input
        type="text"
        value={unitCode}
        onChange={(e) => setUnitCode(e.target.value)}
        placeholder="Code (e.g. CS-450)"
        className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
      />
      <input
        type="text"
        value={unitTitle}
        onChange={(e) => setUnitTitle(e.target.value)}
        placeholder="Course title..."
        className="glass-input w-full min-w-0 lg:col-span-4 rounded px-3 py-1.5 text-body-sm text-on-surface"
      />
      <input
        type="text"
        value={unitMilestone}
        onChange={(e) => setUnitMilestone(e.target.value)}
        placeholder="Next milestone..."
        className="glass-input w-full min-w-0 lg:col-span-3 rounded px-3 py-1.5 text-body-sm text-on-surface"
      />
      <input
        type="text"
        value={unitDue}
        onChange={(e) => setUnitDue(e.target.value)}
        placeholder="Due label"
        className="glass-input w-full min-w-0 lg:col-span-3 rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
      />
      <input
        type="number"
        min={0}
        max={100}
        value={unitGradePct}
        onChange={(e) => setUnitGradePct(e.target.value)}
        placeholder="%"
        className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
      />
      <input
        type="text"
        value={unitGradeLetter}
        onChange={(e) => setUnitGradeLetter(e.target.value)}
        placeholder="Grade"
        className="glass-input w-full min-w-0 lg:col-span-2 rounded px-3 py-1.5 font-mono text-body-sm text-on-surface"
      />
      <select
        value={unitTone}
        onChange={(e) => setUnitTone(e.target.value as AcademicUnit['tone'])}
        className="glass-input w-full min-w-0 lg:col-span-3 rounded px-3 py-1.5 text-body-sm text-on-surface"
      >
        <option value="primary">Primary</option>
        <option value="warning">Warning</option>
        <option value="success">Success</option>
      </select>
      <div className="sm:col-span-2 lg:col-span-5 flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onDone}
          className="glass-btn px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="glass-btn-primary px-4 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap"
        >
          Add Unit
        </button>
      </div>
    </form>
  );
};
