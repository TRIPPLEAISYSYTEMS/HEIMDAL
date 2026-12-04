import React, { useState } from 'react';
import { EffortTier, VentureProduct } from '../../types/neuralTrack';
import { createId } from '../../lib/id';
import { getDefaultVentureStartDate } from '../../lib/ventures';
import { EFFORT_TIERS, getEffortUrgencyMeta } from '../../lib/effortUrgency';

interface AddVentureFormProps {
  onAdd: (venture: Omit<VentureProduct, 'id'>) => void;
  onCancel: () => void;
}

export const AddVentureForm: React.FC<AddVentureFormProps> = ({ onAdd, onCancel }) => {
  const [name, setName] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [vision, setVision] = useState('');
  const [estimatedTimeline, setEstimatedTimeline] = useState('');
  const [successCriteria, setSuccessCriteria] = useState('');
  const [startedAt, setStartedAt] = useState(() => getDefaultVentureStartDate());
  const [initialTasksText, setInitialTasksText] = useState('');
  const [effort, setEffort] = useState<EffortTier>('Medium Effort');
  const [tone, setTone] = useState<VentureProduct['tone']>('success');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const tasks = initialTasksText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((title) => ({
        id: createId('vt'),
        title,
        completed: false,
      }));

    onAdd({
      name: name.trim(),
      shortDescription: shortDescription.trim(),
      vision: vision.trim(),
      estimatedTimeline: estimatedTimeline.trim(),
      successCriteria: successCriteria.trim(),
      startedAt: startedAt || getDefaultVentureStartDate(),
      effort,
      tasks,
      tone,
    });

    onCancel();
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-surface-container border border-success/45 rounded-md p-4 sm:p-5 flex flex-col gap-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-label text-label-sm text-success uppercase tracking-wider">
          New Business Undertaking
        </span>
        <span className="font-mono text-[11px] text-on-surface-variant">
          Effort tier sets execution urgency automatically
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <label className="sm:col-span-2 flex flex-col gap-1 min-w-0">
          <span className="text-body-sm text-on-surface-variant">Venture Title *</span>
          <input
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Local Fleet SaaS / Boutique Agency..."
            className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-success focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 min-w-0">
          <span className="text-body-sm text-on-surface-variant">Effort &amp; Urgency Tier</span>
          <select
            value={effort}
            onChange={(e) => setEffort(e.target.value as EffortTier)}
            className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-success focus:outline-none"
          >
            {EFFORT_TIERS.map((tier) => (
              <option key={tier} value={tier}>
                {tier} ({getEffortUrgencyMeta(tier).urgencyShort})
              </option>
            ))}
          </select>
        </label>

        <label className="flex flex-col gap-1 min-w-0">
          <span className="text-body-sm text-on-surface-variant">Start Date (Days Active)</span>
          <input
            type="date"
            value={startedAt}
            onChange={(e) => setStartedAt(e.target.value)}
            className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-3 py-2 font-mono text-body-sm text-on-surface focus:border-success focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1 min-w-0">
          <span className="text-body-sm text-on-surface-variant">Accent</span>
          <select
            value={tone}
            onChange={(e) => setTone(e.target.value as VentureProduct['tone'])}
            className="w-full min-w-0 bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-success focus:outline-none"
          >
            <option value="success">Growth (Emerald)</option>
            <option value="primary">Focus (Cyan)</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">Short Description</span>
          <input
            type="text"
            value={shortDescription}
            onChange={(e) => setShortDescription(e.target.value)}
            placeholder="What this venture does and who it serves..."
            className="bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-success focus:outline-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">
            Estimated Timeline of Completion
          </span>
          <input
            type="text"
            value={estimatedTimeline}
            onChange={(e) => setEstimatedTimeline(e.target.value)}
            placeholder="e.g. 8 weeks · Target Launch May 2026"
            className="bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-success focus:outline-none"
          />
        </label>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <label className="flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">Vision for Venture</span>
          <textarea
            rows={2}
            value={vision}
            onChange={(e) => setVision(e.target.value)}
            placeholder="Long-term outcome and direction..."
            className="bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-success focus:outline-none resize-none"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-body-sm text-on-surface-variant">Criteria for Success</span>
          <textarea
            rows={2}
            value={successCriteria}
            onChange={(e) => setSuccessCriteria(e.target.value)}
            placeholder="Concrete measurable outcome that defines success..."
            className="bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-success focus:outline-none resize-none"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-body-sm text-on-surface-variant">
          Initial Tasks Checklist (optional, one task per line)
        </span>
        <textarea
          rows={2}
          value={initialTasksText}
          onChange={(e) => setInitialTasksText(e.target.value)}
          placeholder={'Validate offer with 5 prospects\nBuild MVP landing page\nClose first pilot client'}
          className="bg-surface-container-low border border-outline-variant rounded px-3 py-2 text-body-sm text-on-surface focus:border-success focus:outline-none resize-none"
        />
      </label>

      <div className="flex items-center justify-end gap-2 pt-1">
        <button
          type="button"
          onClick={onCancel}
          className="px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant font-label text-label-sm cursor-pointer"
        >
          Cancel
        </button>
        <button
          type="submit"
          className="px-4 py-2 rounded bg-success text-on-success font-label text-label-lg hover:opacity-90 cursor-pointer"
        >
          Save Venture
        </button>
      </div>
    </form>
  );
};
