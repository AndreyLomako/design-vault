import { useState, type FormEvent } from 'react';
import { X } from 'lucide-react';
import { api } from '../api';
import type { Project } from '../types';

interface CreateProjectModalProps {
  onClose: () => void;
  onCreated: (project: Project) => void;
}

export function CreateProjectModal({ onClose, onCreated }: CreateProjectModalProps) {
  const [name, setName] = useState('');
  const [niche, setNiche] = useState('');
  const [mood, setMood] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [designerNotes, setDesignerNotes] = useState('');
  const [isGold, setIsGold] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    setError('');
    try {
      const style_tags = tagsRaw
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);
      const { project } = await api.createProject({
        name: name.trim(),
        niche: niche.trim(),
        mood: mood.trim(),
        style_tags,
        designer_notes: designerNotes.trim(),
        is_gold_standard: isGold,
      });
      onCreated(project);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать проект');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-[#141413]/45 flex items-center justify-center p-4">
      <div className="bg-white border border-[#E3E0D8] w-full max-w-lg shadow-xl">
        <div className="flex items-center justify-between px-6 py-4 border-b border-[#E3E0D8]">
          <div>
            <h2 className="text-sm font-semibold">Новый проект в базе</h2>
            <p className="text-xs text-[#6B6963] mt-0.5">
              Создайте карточку, затем перетащите в неё 1–30+ скринов из Figma
            </p>
          </div>
          <button onClick={onClose} className="p-1 text-[#6B6963] hover:text-[#141413] cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
          )}

          <div>
            <label className="block text-xs font-medium mb-1.5">Название проекта *</label>
            <input
              type="text"
              required
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Например: Клиника эстетики Aura"
              className="w-full px-3 py-2 text-sm border border-[#E3E0D8] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium mb-1.5">Ниша / сфера</label>
              <input
                type="text"
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                placeholder="медицина, финтех, SaaS..."
                className="w-full px-3 py-2 text-sm border border-[#E3E0D8] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5">Настроение / стиль</label>
              <input
                type="text"
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                placeholder="чистый премиум, editorial..."
                className="w-full px-3 py-2 text-sm border border-[#E3E0D8] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5">Теги стиля (через запятую)</label>
            <input
              type="text"
              value={tagsRaw}
              onChange={(e) => setTagsRaw(e.target.value)}
              placeholder="minimal, warm-light, swiss-grid, serif-headings"
              className="w-full px-3 py-2 text-sm border border-[#E3E0D8] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5">
              Заметка о вкусе дизайнера (что тут особенно хорошо?)
            </label>
            <textarea
              rows={3}
              value={designerNotes}
              onChange={(e) => setDesignerNotes(e.target.value)}
              placeholder="Например: отличная работа с воздухом, тонкие 1px разделители, крутая карточка врача и сдержанные акценты"
              className="w-full px-3 py-2 text-sm border border-[#E3E0D8] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] focus:outline-none resize-none"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs cursor-pointer select-none">
            <input
              type="checkbox"
              checked={isGold}
              onChange={(e) => setIsGold(e.target.checked)}
              className="accent-[#141413]"
            />
            <span>Отметить как эталонный проект (Gold Standard — приоритет при подборе Якоря)</span>
          </label>

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium border border-[#E3E0D8] hover:bg-[#F6F5F1] cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="submit"
              disabled={submitting || !name.trim()}
              className="px-4 py-2 text-xs font-medium bg-[#141413] text-white hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? 'Создание...' : 'Создать и загрузить макеты'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
