import { Layers, Sparkles, Star, Plug, Plus, Clock } from 'lucide-react';
import type { VaultStats } from '../types';

export type NavTab = 'all' | 'pending' | 'gold' | 'connect';

interface SidebarProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  onNewProject: () => void;
  stats: VaultStats | null;
}

export function Sidebar({ activeTab, onSelectTab, onNewProject, stats }: SidebarProps) {
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: typeof Layers;
    badge?: number;
  }> = [
    { id: 'all', label: 'Все проекты', icon: Layers, badge: stats?.total_projects },
    { id: 'pending', label: 'Ждут Design DNA', icon: Clock, badge: stats?.pending_projects },
    { id: 'gold', label: 'Эталоны (Gold)', icon: Star, badge: stats?.gold_projects },
    { id: 'connect', label: 'Подключить агента', icon: Plug },
  ];

  return (
    <aside className="w-64 shrink-0 border-r border-[#E3E0D8] bg-[#FFFFFF] flex flex-col justify-between min-h-screen sticky top-0 h-screen">
      <div>
        <div className="px-6 py-6 border-b border-[#E3E0D8]">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-[#141413] text-[#F6F5F1] flex items-center justify-center text-xs font-mono font-medium">
              DV
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight leading-none">Design Vault</h1>
              <p className="text-[11px] text-[#6B6963] mt-1">База вкуса для AI</p>
            </div>
          </div>

          <button
            onClick={onNewProject}
            className="mt-5 w-full flex items-center justify-center gap-2 px-3.5 py-2.5 bg-[#141413] text-[#F6F5F1] text-xs font-medium hover:bg-[#2C2C2A] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Новый проект
          </button>
        </div>

        <nav className="p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#EFEDE7] text-[#141413]'
                    : 'text-[#6B6963] hover:text-[#141413] hover:bg-[#F6F5F1]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </span>
                {item.badge !== undefined && (
                  <span className="font-mono text-[11px] text-[#6B6963]">{item.badge}</span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-5 border-t border-[#E3E0D8] bg-[#FAF9F6]">
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#141413] mb-3">
          <Sparkles className="w-3.5 h-3.5 text-[#C84B31]" />
          Состояние базы
        </div>
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="border border-[#E3E0D8] bg-white p-2.5">
            <div className="font-mono text-base font-medium text-[#141413]">
              {stats?.total_screens ?? 0}
            </div>
            <div className="text-[#6B6963] mt-0.5">Экранов</div>
          </div>
          <div className="border border-[#E3E0D8] bg-white p-2.5">
            <div className="font-mono text-base font-medium text-[#141413]">
              {stats?.total_slices ?? 0}
            </div>
            <div className="text-[#6B6963] mt-0.5">AI-срезов</div>
          </div>
        </div>
        <div className="mt-3 text-[11px] text-[#6B6963] flex items-center justify-between">
          <span>DNA проиндексировано</span>
          <span className="font-mono text-[#1F7A52] font-medium">
            {stats?.indexed_projects ?? 0}/{stats?.total_projects ?? 0}
          </span>
        </div>
      </div>
    </aside>
  );
}
