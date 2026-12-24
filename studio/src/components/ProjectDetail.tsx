import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  ArrowLeft,
  Upload,
  Star,
  Trash2,
  CheckCircle2,
  Clock,
  Copy,
  Check,
  Scissors,
  Sparkles,
  FileCode2,
} from 'lucide-react';
import { api, mediaUrl } from '../api';
import type { Project, Screen, Slice } from '../types';

interface ProjectDetailProps {
  projectId: string;
  onBack: () => void;
  onChanged: () => void;
}

const PAGE_TYPES = [
  { value: 'auto', label: 'Авто по имени файла' },
  { value: 'home', label: 'Главная / Лендинг' },
  { value: 'inner-page', label: 'Внутренняя страница' },
  { value: 'catalog', label: 'Каталог / Списки' },
  { value: 'product', label: 'Карточка / Услуга' },
  { value: 'modal', label: 'Модалка / Попап' },
  { value: 'ui-kit', label: 'UI-kit / Компоненты' },
  { value: 'mobile', label: 'Мобильная версия' },
];

const SECTION_TYPES = [
  'hero',
  'header',
  'services',
  'features',
  'catalog',
  'case-study',
  'pricing',
  'testimonials',
  'team',
  'faq',
  'cta',
  'form',
  'modal',
  'footer',
  'navigation',
  'ui-kit',
  'section',
];

export function ProjectDetail({ projectId, onBack, onChanged }: ProjectDetailProps) {
  const [project, setProject] = useState<Project | null>(null);
  const [screens, setScreens] = useState<Screen[]>([]);
  const [selectedScreenId, setSelectedScreenId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'screens' | 'dna'>('screens');
  const [defaultPageType, setDefaultPageType] = useState('auto');
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [savingMeta, setSavingMeta] = useState(false);
  const [dnaJsonText, setDnaJsonText] = useState('');
  const [editingDnaJson, setEditingDnaJson] = useState(false);

  const [niche, setNiche] = useState('');
  const [mood, setMood] = useState('');
  const [tagsRaw, setTagsRaw] = useState('');
  const [notes, setNotes] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);

  async function load() {
    const data = await api.getProject(projectId);
    setProject(data.project);
    setScreens(data.screens);
    setNiche(data.project.niche || '');
    setMood(data.project.mood || '');
    setTagsRaw((data.project.style_tags || []).join(', '));
    setNotes(data.project.designer_notes || '');
    setDnaJsonText(JSON.stringify(data.project.design_dna ?? {}, null, 2));
    if (data.screens.length > 0 && !data.screens.some((s) => s.id === selectedScreenId)) {
      setSelectedScreenId(data.screens[0].id);
    }
  }

  useEffect(() => {
    load();
  }, [projectId]);

  async function handleFiles(files: FileList | File[]) {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) return;
    setUploading(true);
    try {
      await api.uploadScreens(projectId, list, defaultPageType);
      await load();
      onChanged();
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setUploading(false);
    }
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) {
      handleFiles(e.dataTransfer.files);
    }
  }

  async function toggleGold() {
    if (!project) return;
    await api.updateProject(project.id, { is_gold_standard: !project.is_gold_standard });
    await load();
    onChanged();
  }

  async function saveMetadata() {
    if (!project) return;
    setSavingMeta(true);
    try {
      await api.updateProject(project.id, {
        niche,
        mood,
        style_tags: tagsRaw
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        designer_notes: notes,
      });
      await load();
      onChanged();
    } finally {
      setSavingMeta(false);
    }
  }

  async function saveDnaJson() {
    if (!project) return;
    try {
      const parsed = JSON.parse(dnaJsonText);
      await api.updateProject(project.id, {
        design_dna: parsed,
        dna_status: 'indexed',
      });
      setEditingDnaJson(false);
      await load();
      onChanged();
    } catch (err) {
      alert('Невалидный JSON: ' + (err instanceof Error ? err.message : ''));
    }
  }

  async function handleDeleteProject() {
    if (!project) return;
    if (!confirm(`Удалить проект «${project.name}» и все его макеты?`)) return;
    await api.deleteProject(project.id);
    onChanged();
    onBack();
  }

  async function handleDeleteScreen(screenId: string) {
    if (!confirm('Удалить этот экран и его AI-срезы?')) return;
    await api.deleteScreen(screenId);
    await load();
    onChanged();
  }

  async function handleUpdateSlice(slice: Slice, patch: { section_type?: string; caption?: string }) {
    await api.updateSlice(slice.id, patch);
    await load();
  }

  function copyIndexPrompt() {
    if (!project) return;
    const text = `Проиндексируй проект "${project.name}" (slug: ${project.slug}) в Design Vault через MCP: посмотри его срезы через get_screen_visuals, извлеки полный Design DNA (палитра, типографика, сетка, ритм, фирменные приёмы дизайнера, теги секций) и сохрани через save_project_dna.`;
    navigator.clipboard.writeText(text);
    setCopiedPrompt(true);
    setTimeout(() => setCopiedPrompt(false), 2200);
  }

  if (!project) {
    return <div className="p-10 text-sm text-[#6B6963]">Загрузка проекта...</div>;
  }

  const selectedScreen = screens.find((s) => s.id === selectedScreenId) ?? screens[0] ?? null;

  return (
    <div className="p-8 max-w-[1440px] mx-auto">
      {/* Top header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-6 border-b border-[#E3E0D8]">
        <div>
          <button
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs text-[#6B6963] hover:text-[#141413] mb-2 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Назад к библиотеке
          </button>
          <div className="flex items-center gap-3 flex-wrap">
            <h2 className="text-2xl font-semibold tracking-tight">{project.name}</h2>
            <span className="font-mono text-xs text-[#6B6963] bg-[#EFEDE7] px-2 py-0.5">
              {project.slug}
            </span>
            {project.dna_status === 'indexed' ? (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-[#1F7A52] text-white">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Design DNA проиндексирован
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 text-xs font-medium bg-[#141413] text-white">
                <Clock className="w-3.5 h-3.5" />
                Ожидает индексации агентом
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={copyIndexPrompt}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[#C84B31] text-white hover:bg-[#AE3F28] cursor-pointer"
            title="Скопируйте и вставьте в Antigravity, Claude Code или Codex"
          >
            {copiedPrompt ? <Check className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
            {copiedPrompt ? 'Промпт скопирован!' : 'Промпт индексации для агента'}
          </button>

          <button
            onClick={toggleGold}
            className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border cursor-pointer ${
              project.is_gold_standard
                ? 'bg-[#141413] text-white border-[#141413]'
                : 'bg-white text-[#141413] border-[#E3E0D8] hover:border-[#141413]'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${project.is_gold_standard ? 'fill-current' : ''}`} />
            Эталон
          </button>

          <button
            onClick={handleDeleteProject}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-[#E3E0D8] bg-white text-[#6B6963] hover:text-red-700 hover:border-red-300 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Palette + Metadata row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mt-6">
        <div className="lg:col-span-2 bg-white border border-[#E3E0D8] p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-medium text-[#6B6963] mb-1">Ниша</label>
              <input
                value={niche}
                onChange={(e) => setNiche(e.target.value)}
                placeholder="стоматология, финтех..."
                className="w-full px-2.5 py-1.5 text-xs border border-[#E3E0D8] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#6B6963] mb-1">Настроение</label>
              <input
                value={mood}
                onChange={(e) => setMood(e.target.value)}
                placeholder="тёплый минимализм..."
                className="w-full px-2.5 py-1.5 text-xs border border-[#E3E0D8] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-[#6B6963] mb-1">Теги стиля</label>
              <input
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="editorial, swiss, light"
                className="w-full px-2.5 py-1.5 text-xs border border-[#E3E0D8] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] focus:outline-none"
              />
            </div>
          </div>
          <div className="mt-3 flex items-end gap-3">
            <div className="flex-1">
              <label className="block text-[11px] font-medium text-[#6B6963] mb-1">
                Заметки о вкусе дизайнера
              </label>
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Что обязательно перенимать из этого проекта..."
                className="w-full px-2.5 py-1.5 text-xs border border-[#E3E0D8] bg-[#FAF9F6] focus:bg-white focus:border-[#141413] focus:outline-none"
              />
            </div>
            <button
              onClick={saveMetadata}
              disabled={savingMeta}
              className="px-3.5 py-1.5 text-xs font-medium bg-[#141413] text-white hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer"
            >
              {savingMeta ? 'Сохранение...' : 'Сохранить'}
            </button>
          </div>
        </div>

        {/* Auto-extracted Palette */}
        <div className="bg-white border border-[#E3E0D8] p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-semibold">Извлечённая палитра</span>
            <span className="text-[11px] font-mono uppercase text-[#6B6963]">{project.polarity}</span>
          </div>
          {project.extracted_palette && project.extracted_palette.length > 0 ? (
            <div className="grid grid-cols-3 gap-2">
              {project.extracted_palette.slice(0, 6).map((sw, idx) => (
                <div key={idx} className="border border-[#E3E0D8] p-1.5 flex items-center gap-2">
                  <div
                    className="w-5 h-5 border border-black/10 shrink-0"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <div className="min-w-0">
                    <div className="font-mono text-[10px] font-medium truncate">{sw.hex}</div>
                    <div className="text-[9px] text-[#6B6963] truncate">
                      {sw.role} · {sw.ratio}%
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-[#6B6963]">Появится автоматически после загрузки первого макета.</p>
          )}
        </div>
      </div>

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={handleDrop}
        className={`mt-6 border-2 border-dashed p-6 transition-colors ${
          dragActive ? 'border-[#C84B31] bg-[#FDF6F4]' : 'border-[#D5D1C8] bg-white'
        }`}
      >
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-10 h-10 bg-[#F6F5F1] border border-[#E3E0D8] flex items-center justify-center shrink-0">
              <Upload className="w-4 h-4 text-[#141413]" />
            </div>
            <div>
              <div className="text-sm font-medium">
                {uploading
                  ? 'Обработка: конвертация WebP, умная нарезка на секции, палитра...'
                  : 'Перетащите сюда макеты (до 60 картинок PNG/JPG/WebP за раз)'}
              </div>
              <div className="text-xs text-[#6B6963] mt-0.5">
                Длинные лендинги автоматически нарезаются на чёткие 1440px экраны по границам секций — AI
                увидит реальную типографику и отступы.
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <select
              value={defaultPageType}
              onChange={(e) => setDefaultPageType(e.target.value)}
              className="px-2.5 py-2 text-xs border border-[#E3E0D8] bg-[#FAF9F6] focus:outline-none"
            >
              {PAGE_TYPES.map((pt) => (
                <option key={pt.value} value={pt.value}>
                  {pt.label}
                </option>
              ))}
            </select>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={(e) => e.target.files && handleFiles(e.target.files)}
            />
            <button
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="px-4 py-2 text-xs font-medium bg-[#141413] text-white hover:bg-[#2C2C2A] disabled:opacity-50 cursor-pointer"
            >
              {uploading ? 'Загрузка...' : 'Выбрать файлы'}
            </button>
          </div>
        </div>
      </div>

      {/* Tabs: Screens & Slices vs Design DNA */}
      <div className="flex items-center gap-6 border-b border-[#E3E0D8] mt-8">
        <button
          onClick={() => setActiveTab('screens')}
          className={`pb-3 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'screens'
              ? 'border-[#141413] text-[#141413]'
              : 'border-transparent text-[#6B6963] hover:text-[#141413]'
          }`}
        >
          Экраны и AI-срезы ({screens.length})
        </button>
        <button
          onClick={() => setActiveTab('dna')}
          className={`pb-3 text-xs font-medium border-b-2 transition-colors cursor-pointer ${
            activeTab === 'dna'
              ? 'border-[#141413] text-[#141413]'
              : 'border-transparent text-[#6B6963] hover:text-[#141413]'
          }`}
        >
          Design DNA (ДНК стиля)
        </button>
      </div>

      {activeTab === 'screens' ? (
        screens.length === 0 ? (
          <div className="py-16 text-center text-xs text-[#6B6963]">
            Загрузите скриншоты макетов выше, чтобы увидеть их экраны и нарезанные секции.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
            {/* Screens list */}
            <div className="lg:col-span-4 space-y-2.5">
              {screens.map((sc) => {
                const isSelected = selectedScreen?.id === sc.id;
                return (
                  <div
                    key={sc.id}
                    onClick={() => setSelectedScreenId(sc.id)}
                    className={`p-3 bg-white border flex items-center gap-3 cursor-pointer transition-colors ${
                      isSelected ? 'border-[#141413]' : 'border-[#E3E0D8] hover:border-[#9E9A90]'
                    }`}
                  >
                    <img
                      src={mediaUrl(sc.thumb_path)}
                      alt={sc.title}
                      className="w-16 h-12 object-cover object-top bg-[#EFEDE7] border border-[#E3E0D8] shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium truncate">{sc.title}</div>
                      <div className="text-[11px] font-mono text-[#6B6963] mt-0.5">
                        {sc.page_type} · {sc.width}×{sc.height}
                      </div>
                      <div className="text-[10px] text-[#1F7A52] font-mono mt-0.5 flex items-center gap-1">
                        <Scissors className="w-3 h-3" />
                        {sc.slices?.length ?? 0} AI-срезов
                      </div>
                    </div>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteScreen(sc.id);
                      }}
                      className="p-1.5 text-[#8C8980] hover:text-red-700 cursor-pointer"
                      title="Удалить экран"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Selected screen slice inspector */}
            <div className="lg:col-span-8">
              {selectedScreen && (
                <div className="bg-white border border-[#E3E0D8] p-5">
                  <div className="flex items-center justify-between pb-4 border-b border-[#E3E0D8]">
                    <div>
                      <h3 className="text-sm font-semibold">{selectedScreen.title}</h3>
                      <p className="text-xs font-mono text-[#6B6963] mt-0.5">
                        {selectedScreen.original_filename} · {selectedScreen.width}×{selectedScreen.height}px ·{' '}
                        {selectedScreen.slices?.length ?? 0} секций для Vision AI
                      </p>
                    </div>
                    <a
                      href={mediaUrl(selectedScreen.file_path)}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs underline text-[#6B6963] hover:text-[#141413]"
                    >
                      Открыть оригинал WebP
                    </a>
                  </div>

                  <div className="space-y-5 mt-5">
                    {(selectedScreen.slices ?? []).map((sl) => (
                      <div key={sl.id} className="border border-[#E3E0D8] bg-[#FAF9F6]">
                        <div className="px-4 py-2.5 border-b border-[#E3E0D8] bg-white flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-[11px] font-semibold bg-[#141413] text-white px-2 py-0.5">
                              #{sl.slice_index + 1}
                            </span>
                            <select
                              value={sl.section_type}
                              onChange={(e) => handleUpdateSlice(sl, { section_type: e.target.value })}
                              className="text-xs font-mono border border-[#E3E0D8] bg-[#FAF9F6] px-2 py-1 focus:outline-none"
                            >
                              {SECTION_TYPES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                            <span className="font-mono text-[11px] text-[#6B6963]">
                              {sl.width}×{sl.height} (y: {sl.y_start}..{sl.y_end})
                            </span>
                          </div>
                          {sl.components && sl.components.length > 0 && (
                            <div className="flex flex-wrap gap-1">
                              {sl.components.map((c) => (
                                <span
                                  key={c}
                                  className="text-[10px] font-mono px-1.5 py-0.5 bg-[#EFEDE7] text-[#141413]"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="p-3">
                          <img
                            src={mediaUrl(sl.file_path)}
                            alt={`Slice ${sl.slice_index + 1}`}
                            className="w-full h-auto border border-[#E3E0D8] bg-white"
                            loading="lazy"
                          />
                          {sl.caption && (
                            <p className="text-xs text-[#6B6963] mt-2.5 px-1">{sl.caption}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )
      ) : (
        /* Design DNA View / JSON Editor */
        <div className="mt-6 bg-white border border-[#E3E0D8] p-6">
          <div className="flex items-center justify-between pb-4 border-b border-[#E3E0D8]">
            <div>
              <h3 className="text-sm font-semibold">Design DNA проекта</h3>
              <p className="text-xs text-[#6B6963] mt-0.5">
                Заполняется автоматически вашим агентом (Antigravity / Claude / Codex) по команде
                индексации или вручную через JSON.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={copyIndexPrompt}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E3E0D8] hover:border-[#141413] cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Промпт для агента
              </button>
              <button
                onClick={() => setEditingDnaJson((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#141413] text-white cursor-pointer"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                {editingDnaJson ? 'Просмотр' : 'Редактировать JSON'}
              </button>
            </div>
          </div>

          {editingDnaJson ? (
            <div className="mt-4">
              <textarea
                rows={18}
                value={dnaJsonText}
                onChange={(e) => setDnaJsonText(e.target.value)}
                className="w-full p-3 font-mono text-xs border border-[#E3E0D8] bg-[#FAF9F6] focus:outline-none focus:border-[#141413]"
              />
              <div className="mt-3 flex justify-end">
                <button
                  onClick={saveDnaJson}
                  className="px-4 py-2 text-xs font-medium bg-[#141413] text-white cursor-pointer"
                >
                  Сохранить Design DNA
                </button>
              </div>
            </div>
          ) : Object.keys(project.design_dna ?? {}).length === 0 ? (
            <div className="py-12 text-center">
              <p className="text-sm font-medium">Design DNA ещё не извлечён</p>
              <p className="text-xs text-[#6B6963] mt-1 max-w-md mx-auto">
                Нажмите «Промпт индексации для агента» сверху и вставьте в Antigravity, Claude Code или
                Codex — агент посмотрит нарезанные секции и сам заполнит полную карту стиля.
              </p>
            </div>
          ) : (
            <div className="mt-5 space-y-5 text-xs">
              {project.design_dna.aesthetic_archetype && (
                <div>
                  <div className="text-[11px] font-mono uppercase text-[#6B6963]">Архетип стиля</div>
                  <div className="text-base font-semibold mt-0.5">
                    {project.design_dna.aesthetic_archetype}
                  </div>
                </div>
              )}
              {project.design_dna.summary && (
                <p className="text-sm leading-relaxed text-[#2C2C2A] bg-[#FAF9F6] border border-[#E3E0D8] p-4">
                  {project.design_dna.summary}
                </p>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {project.design_dna.signature_moves && project.design_dna.signature_moves.length > 0 && (
                  <div className="border border-[#E3E0D8] p-4">
                    <div className="font-semibold mb-2 text-[#1F7A52]">Фирменные приёмы дизайнера</div>
                    <ul className="space-y-1.5 list-disc pl-4 text-[#2C2C2A]">
                      {project.design_dna.signature_moves.map((m, i) => (
                        <li key={i}>{m}</li>
                      ))}
                    </ul>
                  </div>
                )}

                {project.design_dna.anti_patterns && project.design_dna.anti_patterns.length > 0 && (
                  <div className="border border-[#E3E0D8] p-4">
                    <div className="font-semibold mb-2 text-[#C84B31]">Что сломает этот стиль</div>
                    <ul className="space-y-1.5 list-disc pl-4 text-[#2C2C2A]">
                      {project.design_dna.anti_patterns.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <pre className="p-4 bg-[#FAF9F6] border border-[#E3E0D8] font-mono text-[11px] overflow-x-auto leading-relaxed">
                {JSON.stringify(project.design_dna, null, 2)}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
