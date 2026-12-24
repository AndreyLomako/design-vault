import { useEffect, useState } from 'react';
import { Copy, Check, Download, Terminal, Plug } from 'lucide-react';
import { api } from '../api';
import type { ConnectConfig } from '../types';

type AgentKind = 'antigravity' | 'claude' | 'codex';

export function ConnectAgent() {
  const [cfg, setCfg] = useState<ConnectConfig | null>(null);
  const [agent, setAgent] = useState<AgentKind>('antigravity');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    api.getConnectConfig().then(setCfg);
  }, []);

  function copy(key: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  }

  if (!cfg) {
    return <div className="p-10 text-sm text-[#6B6963]">Загрузка конфигурации подключения...</div>;
  }

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="pb-6 border-b border-[#E3E0D8]">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#C84B31] mb-1">
          <Plug className="w-3.5 h-3.5" />
          Remote HTTP MCP + Universal Skill
        </div>
        <h2 className="text-2xl font-semibold tracking-tight">Подключить агента к Design Vault</h2>
        <p className="text-sm text-[#6B6963] mt-1">
          Единая живая база для всей команды. Добавили новый макет здесь — Antigravity, Claude Code и
          Codex сразу видят его в любом рабочем проекте.
        </p>
      </div>

      {/* Live Endpoint + Token */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-6">
        <div className="bg-white border border-[#E3E0D8] p-4">
          <div className="text-[11px] font-mono uppercase text-[#6B6963]">MCP Endpoint</div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <code className="text-xs truncate">{cfg.mcpUrl}</code>
            <button
              onClick={() => copy('url', cfg.mcpUrl)}
              className="p-1.5 border border-[#E3E0D8] hover:border-[#141413] cursor-pointer"
            >
              {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-[#1F7A52]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>

        <div className="bg-white border border-[#E3E0D8] p-4">
          <div className="text-[11px] font-mono uppercase text-[#6B6963]">Bearer Token</div>
          <div className="mt-1.5 flex items-center justify-between gap-2">
            <code className="text-xs truncate">{cfg.token}</code>
            <button
              onClick={() => copy('token', cfg.token)}
              className="p-1.5 border border-[#E3E0D8] hover:border-[#141413] cursor-pointer"
            >
              {copiedKey === 'token' ? <Check className="w-3.5 h-3.5 text-[#1F7A52]" /> : <Copy className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {/* Agent Switcher */}
      <div className="flex items-center gap-2 mt-8">
        {(['antigravity', 'claude', 'codex'] as AgentKind[]).map((kind) => (
          <button
            key={kind}
            onClick={() => setAgent(kind)}
            className={`px-4 py-2 text-xs font-medium border transition-colors cursor-pointer ${
              agent === kind
                ? 'bg-[#141413] text-white border-[#141413]'
                : 'bg-white text-[#6B6963] border-[#E3E0D8] hover:text-[#141413]'
            }`}
          >
            {cfg.clients[kind].title}
          </button>
        ))}
      </div>

      {/* Instructions Card */}
      <div className="mt-4 bg-white border border-[#E3E0D8] p-6 space-y-6">
        {agent === 'antigravity' && (
          <>
            <div>
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide">
                  Шаг 1. Подключить MCP ({cfg.clients.antigravity.mcpConfigPath})
                </h3>
                <button
                  onClick={() => copy('agy-mcp', cfg.clients.antigravity.mcpConfigJson)}
                  className="inline-flex items-center gap-1 text-xs text-[#6B6963] hover:text-[#141413] cursor-pointer"
                >
                  {copiedKey === 'agy-mcp' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  Копировать
                </button>
              </div>
              <pre className="p-4 bg-[#141413] text-[#F6F5F1] text-xs font-mono overflow-x-auto">
                {cfg.clients.antigravity.mcpConfigJson}
              </pre>
            </div>

            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide mb-2">
                Шаг 2. Установить скилл в любой рабочий проект ({cfg.clients.antigravity.skillPath})
              </h3>
              <p className="text-xs text-[#6B6963] mb-2">
                Откройте терминал в папке вашего нового сайта и выполните скрипт установки (или
                скопируйте папку <code>skill/design-vault</code> в <code>.agents/skills/</code>):
              </p>
              <CodeBox
                id="agy-ps1"
                copiedKey={copiedKey}
                onCopy={copy}
                label="Windows PowerShell"
                code={`powershell -ExecutionPolicy Bypass -File "<путь-к-design>/skill/install.ps1" -Target antigravity -Url "${cfg.baseUrl}" -Token "${cfg.token}"`}
              />
            </div>
          </>
        )}

        {agent === 'claude' && (
          <>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide mb-2">
                Шаг 1. Подключить Remote MCP в Claude Code
              </h3>
              <CodeBox
                id="claude-mcp"
                copiedKey={copiedKey}
                onCopy={copy}
                label="Terminal"
                code={cfg.clients.claude.mcpCommand}
              />
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide mb-2">
                Шаг 2. Установить универсальный скилл ({cfg.clients.claude.skillPath})
              </h3>
              <CodeBox
                id="claude-skill"
                copiedKey={copiedKey}
                onCopy={copy}
                label="macOS / Linux / Git Bash"
                code={cfg.clients.claude.installSh}
              />
            </div>
          </>
        )}

        {agent === 'codex' && (
          <>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide mb-2">
                Шаг 1. Добавить MCP в ~/.codex/config.toml
              </h3>
              <CodeBox
                id="codex-toml"
                copiedKey={copiedKey}
                onCopy={copy}
                label="~/.codex/config.toml"
                code={cfg.clients.codex.configToml}
              />
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide mb-2">
                Шаг 2. Установить универсальный скилл ({cfg.clients.codex.skillPath})
              </h3>
              <CodeBox
                id="codex-skill"
                copiedKey={copiedKey}
                onCopy={copy}
                label="macOS / Linux / Git Bash"
                code={cfg.clients.codex.installSh}
              />
            </div>
          </>
        )}

        {/* Direct downloads & Example prompts */}
        <div className="pt-4 border-t border-[#E3E0D8] flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-[#6B6963]">
            Или скачайте файлы скилла напрямую:
          </div>
          <div className="flex items-center gap-2">
            <a
              href="/api/connect/skill/SKILL.md"
              download="SKILL.md"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E3E0D8] hover:border-[#141413]"
            >
              <Download className="w-3.5 h-3.5" />
              SKILL.md
            </a>
            <a
              href="/api/connect/install.ps1"
              download="install.ps1"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E3E0D8] hover:border-[#141413]"
            >
              <Terminal className="w-3.5 h-3.5" />
              install.ps1
            </a>
            <a
              href="/api/connect/install.sh"
              download="install.sh"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border border-[#E3E0D8] hover:border-[#141413]"
            >
              <Terminal className="w-3.5 h-3.5" />
              install.sh
            </a>
          </div>
        </div>
      </div>

      {/* Usage quick cheatsheet */}
      <div className="mt-6 bg-[#FAF9F6] border border-[#E3E0D8] p-5">
        <div className="text-xs font-semibold mb-2">Как работать после подключения</div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-[#2C2C2A]">
          <div className="bg-white border border-[#E3E0D8] p-3.5">
            <div className="font-mono text-[10px] uppercase text-[#C84B31] mb-1">1. Индексация новых макетов</div>
            <p>«Проиндексируй все новые макеты в Design Vault» — агент сам посмотрит срезы и заполнит Design DNA.</p>
          </div>
          <div className="bg-white border border-[#E3E0D8] p-3.5">
            <div className="font-mono text-[10px] uppercase text-[#1F7A52] mb-1">2. Создание сайта без нейростиля</div>
            <p>«Используй design-vault и разработай сайт для стоматологии» — агент выберет Якорь и соберёт сайт на одной волне.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function CodeBox({
  id,
  label,
  code,
  copiedKey,
  onCopy,
}: {
  id: string;
  label: string;
  code: string;
  copiedKey: string | null;
  onCopy: (key: string, text: string) => void;
}) {
  return (
    <div className="border border-[#E3E0D8]">
      <div className="px-3 py-1.5 bg-[#FAF9F6] border-b border-[#E3E0D8] flex items-center justify-between">
        <span className="text-[10px] font-mono text-[#6B6963]">{label}</span>
        <button
          onClick={() => onCopy(id, code)}
          className="inline-flex items-center gap-1 text-[11px] text-[#6B6963] hover:text-[#141413] cursor-pointer"
        >
          {copiedKey === id ? <Check className="w-3 h-3 text-[#1F7A52]" /> : <Copy className="w-3 h-3" />}
          {copiedKey === id ? 'Скопировано' : 'Копировать'}
        </button>
      </div>
      <pre className="p-3.5 bg-[#141413] text-[#F6F5F1] text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all">
        {code}
      </pre>
    </div>
  );
}
