import { Search, Star, Image as ImageIcon, CheckCircle2, Clock, Plus } from 'lucide-react';
import { mediaUrl } from '../api';
import type { Project } from '../types';

interface ProjectGridProps {
  projects: Project[];
  loading: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSelectProject: (id: string) => void;
  onNewProject: () => void;
  title: string;
  subtitle: string;
}

export function ProjectGrid({
  projects,
  loading,
  searchQuery,
  onSearchChange,
  onSelectProject,
  onNewProject,
  title,
  subtitle,
}: ProjectGridProps) {
  return (
    <div className="p-8 max-w-[1440px] mx-auto">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E3E0D8]">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight">{title}</h2>
          <p className="text-sm text-[#6B6963] mt-1">{subtitle}</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative w-72">
            <Search className="w-4 h-4 text-[#6B6963] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Поиск по нише, стилю, тегам..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#E3E0D8] focus:border-[#141413] focus:outline-none"
            />
          </div>
          <button
            onClick={onNewProject}
            className="flex items-center gap-1.5 px-3.5 py-2 bg-[#141413] text-white text-xs font-medium hover:bg-[#2C2C2A] cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Добавить проект
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-20 text-center text-sm text-[#6B6963]">Загрузка базы макетов...</div>
      ) : projects.length === 0 ? (
        <div className="mt-12 border border-dashed border-[#CFCBC2] bg-white p-14 text-center max-w-xl mx-auto">
          <ImageIcon className="w-8 h-8 text-[#6B6963] mx-auto mb-3 stroke-[1.5]" />
          <h3 className="text-base font-medium">Пока нет проектов</h3>
          <p className="text-xs text-[#6B6963] mt-1.5 leading-relaxed">
            Создайте первый проект и перетащите туда скриншоты макетов из Figma. Сервер сам нарежет
            длинные лендинги на чёткие AI-срезы и извлечёт цветовую палитру.
          </p>
          <button
            onClick={onNewProject}
            className="mt-5 px-4 py-2 bg-[#141413] text-white text-xs font-medium hover:bg-[#2C2C2A] cursor-pointer"
          >
            Создать первый проект
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-8">
          {projects.map((p) => (
            <div
              key={p.id}
              onClick={() => onSelectProject(p.id)}
              className="group bg-white border border-[#E3E0D8] hover:border-[#141413] transition-colors cursor-pointer flex flex-col"
            >
              <div className="relative aspect-[16/10] bg-[#EFEDE7] overflow-hidden border-b border-[#E3E0D8]">
                {p.cover_thumb ? (
                  <img
                    src={mediaUrl(p.cover_thumb)}
                    alt={p.name}
                    className="w-full h-full object-cover object-top group-hover:scale-[1.02] transition-transform duration-300"
                    loading="lazy"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-[#8C8980] text-xs gap-1.5">
                    <ImageIcon className="w-5 h-5 stroke-[1.5]" />
                    <span>Нет загруженных макетов</span>
                  </div>
                )}

                <div className="absolute top-3 left-3 flex items-center gap-1.5">
                  {p.dna_status === 'indexed' ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-[#1F7A52] text-white">
                      <CheckCircle2 className="w-3 h-3" />
                      DNA готов
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-[#141413]/80 text-white">
                      <Clock className="w-3 h-3" />
                      Ждёт DNA
                    </span>
                  )}
                </div>

                {p.is_gold_standard && (
                  <span className="absolute top-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-medium bg-[#C84B31] text-white">
                    <Star className="w-3 h-3 fill-current" />
                    Gold
                  </span>
                )}
              </div>

              {/* Extracted hex color strip */}
              {p.extracted_palette && p.extracted_palette.length > 0 && (
                <div className="h-1.5 flex w-full">
                  {p.extracted_palette.slice(0, 6).map((sw, i) => (
                    <div
                      key={i}
                      style={{
                        backgroundColor: sw.hex,
                        flexGrow: Math.max(sw.ratio, 8),
                      }}
                      title={`${sw.hex} (${sw.role}, ${sw.ratio}%)`}
                    />
                  ))}
                </div>
              )}

              <div className="p-4 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold leading-snug group-hover:text-[#C84B31] transition-colors">
                      {p.name}
                    </h3>
                    <span className="text-[10px] font-mono uppercase px-1.5 py-0.5 border border-[#E3E0D8] text-[#6B6963] shrink-0">
                      {p.polarity}
                    </span>
                  </div>

                  <p className="text-xs text-[#6B6963] mt-1 line-clamp-2">
                    {p.design_dna?.aesthetic_archetype || p.mood || p.niche || 'Ниша не указана'}
                  </p>

                  {p.style_tags && p.style_tags.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-3">
                      {p.style_tags.slice(0, 4).map((tag) => (
                        <span
                          key={tag}
                          className="text-[10px] px-1.5 py-0.5 bg-[#F6F5F1] text-[#6B6963] border border-[#E3E0D8]"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-[#EFEDE7] flex items-center justify-between text-[11px] font-mono text-[#6B6963]">
                  <span>{p.screen_count ?? 0} экр.</span>
                  <span>{p.slice_count ?? 0} AI-срезов</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
