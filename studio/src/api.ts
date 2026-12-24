import type { ConnectConfig, Project, Screen, Slice, VaultStats } from './types';

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    const text = await res.text().catch(() => res.statusText);
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const api = {
  getStats: () => request<VaultStats>('/api/stats'),

  listProjects: (params?: { status?: string; goldOnly?: boolean; q?: string }) => {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.goldOnly) qs.set('goldOnly', 'true');
    if (params?.q) qs.set('q', params.q);
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return request<{ projects: Project[] }>(`/api/projects${suffix}`);
  },

  createProject: (payload: {
    name: string;
    niche?: string;
    mood?: string;
    description?: string;
    style_tags?: string[];
    designer_notes?: string;
    is_gold_standard?: boolean;
  }) =>
    request<{ project: Project }>('/api/projects', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getProject: (id: string) =>
    request<{ project: Project; screens: Screen[] }>(`/api/projects/${id}`),

  updateProject: (id: string, payload: Partial<Project>) =>
    request<{ project: Project }>(`/api/projects/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteProject: (id: string) =>
    request<{ deleted: boolean }>(`/api/projects/${id}`, { method: 'DELETE' }),

  uploadScreens: async (projectId: string, files: File[], defaultPageType: string) => {
    const form = new FormData();
    if (defaultPageType && defaultPageType !== 'auto') {
      form.append('page_type', defaultPageType);
    }
    for (const f of files) {
      form.append('files', f, f.name);
    }
    return request<{ screens: Screen[] }>(`/api/projects/${projectId}/screens`, {
      method: 'POST',
      body: form,
    });
  },

  updateScreen: (screenId: string, payload: { title?: string; page_type?: string; notes?: string }) =>
    request<{ screen: Screen }>(`/api/screens/${screenId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  deleteScreen: (screenId: string) =>
    request<{ deleted: boolean }>(`/api/screens/${screenId}`, { method: 'DELETE' }),

  updateSlice: (
    sliceId: string,
    payload: { section_type?: string; components?: string[]; caption?: string }
  ) =>
    request<{ slice: Slice }>(`/api/slices/${sliceId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }),

  getConnectConfig: () => request<ConnectConfig>('/api/connect/config'),
};

export function mediaUrl(relPath?: string | null): string {
  if (!relPath) return '';
  return `/media/${relPath.replace(/^\/+/, '')}`;
}
