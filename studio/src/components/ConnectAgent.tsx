import { useEffect, useState } from 'react';
import { Copy, Check, GitBranch, Terminal, ShieldCheck } from 'lucide-react';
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
    return <div className="p-10 text-sm text-[#6B6963]">Загрузка инструкций подключения...</div>;
  }

  const current = cfg.clients[agent];

  return (
    <div className="p-8 max-w-4xl mx-auto">
      <div className="pb-6 border-b border-[#E3E0D8]">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-mono uppercase text-[#C84B31] mb-1">
          <GitBranch className="w-3.5 h-3.5" />
          Git-First Universal Skill (в стиле impeccable)
        </div>
        <h2 className="text-2xl font-semibold tracking-tight">Подключение скилла для команды</h2>
        <p className="text-sm text-[#6B6963] mt-1">
          Без серверов, без Docker и без ручной настройки MCP. Вся база (JSON + сжатые WebP-срезы)
          живёт в вашем приватном Git-репозитории и ставится сотрудникам одной командой.
        </p>
      </div>

      {/* Vault Git Publish Status */}
      <div className="mt-6 bg-white border border-[#E3E0D8] p-5">
        <div className="flex items-center justify-between gap-4 flex-wrap mb-3">
          <div>
            <div className="text-xs font-semibold">Публикация новых макетов команде (Git)</div>
            <div className="text-xs text-[#6B6963] mt-0.5">
              {cfg.dirtyVaultFiles > 0
                ? `В папке vault/ есть ${cfg.dirtyVaultFiles} новых/изменённых файлов — пора запушить.`
                : 'Папка vault/ синхронизирована с Git.'}
            </div>
          </div>
          <span
            className={`font-mono text-[11px] px-2.5 py-1 border ${
              cfg.dirtyVaultFiles > 0
                ? 'bg-[#FDF6F4] border-[#C84B31]/40 text-[#C84B31]'
                : 'bg-[#F3FAF6] border-[#1F7A52]/30 text-[#1F7A52]'
            }`}
          >
            {cfg.dirtyVaultFiles > 0 ? `${cfg.dirtyVaultFiles} pending push` : 'git clean'}
          </span>
        </div>
        <CodeBox
          id="git-push"
          label="В папке репозитория Design Vault"
          code={cfg.publishCommands}
          copiedKey={copiedKey}
          onCopy={copy}
        />
      </div>

      {/* Agent Tabs */}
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

      {/* Install + Commands */}
      <div className="mt-4 bg-white border border-[#E3E0D8] p-6 space-y-6">
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide mb-2">
            Шаг 1. Установка скилла в любой проект ({current.skillPath})
          </h3>
          <p className="text-xs text-[#6B6963] mb-3">
            Выполните в корне рабочего проекта. Картинки базы не копируются в проект — они
            синхронизируются один раз глобально в <code>~/.design-vault</code>.
          </p>
          <div className="space-y-3">
            <CodeBox
              id={`install-local-${agent}`}
              label={`Локально с этого ПК (${current.title})`}
              code={current.installCmd}
              copiedKey={copiedKey}
              onCopy={copy}
            />
            <CodeBox
              id={`install-git-${agent}`}
              label="Для коллег из приватного Git-репозитория"
              code={cfg.installFromGit}
              copiedKey={copiedKey}
              onCopy={copy}
            />
          </div>
        </div>

        <div className="pt-4 border-t border-[#E3E0D8]">
          <div className="flex items-center gap-2 mb-3">
            <Terminal className="w-4 h-4 text-[#C84B31]" />
            <h3 className="text-xs font-semibold uppercase tracking-wide">
              Шаг 2. Команды внутри чата {current.title}
            </h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <CommandCard
              cmd={current.doctorCmd}
              badge="Тест"
              desc="Проверяет, что агент видит базу и реально открывает WebP-срезы макетов."
              onCopy={() => copy('cmd-doctor', current.doctorCmd)}
              copied={copiedKey === 'cmd-doctor'}
            />
            <CommandCard
              cmd={current.initCmd}
              badge="Старт проекта"
              desc="Подбирает 1 Якорь дизайнера, изучает его срезы и создаёт залоченный DESIGN.md."
              onCopy={() => copy('cmd-init', current.initCmd)}
              copied={copiedKey === 'cmd-init'}
            />
            <CommandCard
              cmd={current.auditCmd}
              badge="Автотест"
              desc="Прогоняет детерминированный детектор нейростиля и сверку токенов с DESIGN.md."
              onCopy={() => copy('cmd-audit', current.auditCmd)}
              copied={copiedKey === 'cmd-audit'}
            />
            <CommandCard
              cmd={current.critiqueCmd}
              badge="Ревью"
              desc="Сравнивает скриншот готового сайта рядом со срезами эталонного макета."
              onCopy={() => copy('cmd-critique', current.critiqueCmd)}
              copied={copiedKey === 'cmd-critique'}
            />
          </div>
        </div>

        <div className="p-4 bg-[#FAF9F6] border border-[#E3E0D8] flex items-start gap-3">
          <ShieldCheck className="w-4 h-4 text-[#1F7A52] shrink-0 mt-0.5" />
          <div className="text-xs text-[#2C2C2A] leading-relaxed">
            <strong>Обновление базы у команды:</strong> когда вы пушите новые макеты в Git, коллеги
            просто пишут в чате <code>{current.updateCmd}</code> (или запускают{' '}
            <code>design-vault update</code>) — свежие макеты подтягиваются за 2 секунды.
          </div>
        </div>
      </div>
    </div>
  );
}

function CommandCard({
  cmd,
  badge,
  desc,
  onCopy,
  copied,
}: {
  cmd: string;
  badge: string;
  desc: string;
  onCopy: () => void;
  copied: boolean;
}) {
  return (
    <div className="border border-[#E3E0D8] p-3.5 bg-[#FAF9F6] flex flex-col justify-between gap-2">
      <div className="flex items-center justify-between gap-2">
        <code className="text-xs font-semibold text-[#141413]">{cmd}</code>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-mono px-1.5 py-0.5 bg-white border border-[#E3E0D8] text-[#6B6963]">
            {badge}
          </span>
          <button
            onClick={onCopy}
            className="p-1 border border-[#E3E0D8] bg-white hover:border-[#141413] cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-[#1F7A52]" /> : <Copy className="w-3 h-3" />}
          </button>
        </div>
      </div>
      <p className="text-[11px] text-[#6B6963] leading-relaxed">{desc}</p>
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
