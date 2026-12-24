import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { Project, VaultStats } from './types';
import { Sidebar, type NavTab } from './components/Sidebar';
import { ProjectGrid } from './components/ProjectGrid';
import { ProjectDetail } from './components/ProjectDetail';
import { ConnectAgent } from './components/ConnectAgent';
import { CreateProjectModal } from './components/CreateProjectModal';

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('all');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [stats, setStats] = useState<VaultStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateModal, setShowCreateModal] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [statsRes, projRes] = await Promise.all([
        api.getStats(),
        api.listProjects({
          status: activeTab === 'pending' ? 'pending' : undefined,
          goldOnly: activeTab === 'gold',
          q: searchQuery.trim() || undefined,
        }),
      ]);
      setStats(statsRes);
      setProjects(projRes.projects);
    } catch (err) {
      console.error('Failed to load vault:', err);
    } finally {
      setLoading(false);
    }
  }, [activeTab, searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 150);
    return () => clearTimeout(timer);
  }, [loadData]);

  function handleSelectTab(tab: NavTab) {
    setActiveTab(tab);
    setSelectedProjectId(null);
  }

  const headerMeta: Record<Exclude<NavTab, 'connect'>, { title: string; subtitle: string }> = {
    all: {
      title: 'Библиотека макетов дизайнера',
      subtitle: 'Проекты-источники вкуса, сетки и типографики для генерации сайтов без нейростиля',
    },
    pending: {
      title: 'Ожидают Design DNA',
      subtitle: 'Проекты с загруженными макетами, которые ещё не проиндексированы AI-агентом',
    },
    gold: {
      title: 'Эталонные проекты (Gold Standard)',
      subtitle: 'Приоритетные якоря, на которые агент опирается в первую очередь',
    },
  };

  return (
    <div className="min-h-screen flex bg-[#F6F5F1] text-[#141413]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        onNewProject={() => setShowCreateModal(true)}
        stats={stats}
      />

      <main className="flex-1 min-w-0">
        {activeTab === 'connect' && !selectedProjectId ? (
          <ConnectAgent />
        ) : selectedProjectId ? (
          <ProjectDetail
            projectId={selectedProjectId}
            onBack={() => setSelectedProjectId(null)}
            onChanged={loadData}
          />
        ) : (
          <ProjectGrid
            projects={projects}
            loading={loading}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            onSelectProject={setSelectedProjectId}
            onNewProject={() => setShowCreateModal(true)}
            title={headerMeta[activeTab === 'connect' ? 'all' : activeTab].title}
            subtitle={headerMeta[activeTab === 'connect' ? 'all' : activeTab].subtitle}
          />
        )}
      </main>

      {showCreateModal && (
        <CreateProjectModal
          onClose={() => setShowCreateModal(false)}
          onCreated={(p) => {
            setShowCreateModal(false);
            setActiveTab('all');
            setSelectedProjectId(p.id);
            loadData();
          }}
        />
      )}
    </div>
  );
}
