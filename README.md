# Design Vault

Git-first база знаний макетов вашего дизайнера + локальная Web-студия загрузки + детерминированный автотест на нейростиль + **универсальный AI-скилл в стиле `impeccable`** для **Antigravity, Claude Code и OpenAI Codex**.

**Ноль Docker, ноль PostgreSQL, ноль серверов и ноль настройки MCP.** Вся база (лёгкие JSON + оптимизированные WebP-срезы `1280px`) живёт прямо в вашем приватном Git-репозитории и подключается сотрудникам одной командой.

---

## Как работает вся система

```text
vault/
├── catalog.json                  # Компактный индекс всех 40+ проектов (~15 КБ)
└── projects/
    └── clinic-aura/
        ├── project.json          # Метаданные + hex-палитра + Design DNA + карта секций
        ├── screens/              # Лёгкие превью (560px WebP)
        └── slices/               # Чёткие AI-срезы (1280px WebP, ~50–90 КБ каждый)
```

---

## 1. Для владельца базы: как загружать 40+ проектов дизайнера

Один раз установите зависимости для локальной веб-студии:
```bash
npm run setup:studio
```

Запустите студию (работает локально на Node, без Docker):
```bash
npm run studio
```

Откройте `http://localhost:4310`:
1. Нажмите **Новый проект** и перетащите туда 1–30+ картинок макетов (страницы, модалки, UI-kit, мобилку).
2. Студия сама сожмёт картинки в `1280px` WebP, **умно нарежет длинные лендинги по границам секций**, вытащит hex-палитру и сохранит всё в `vault/projects/<slug>/` + обновит `vault/catalog.json`.
3. Скажите вашему агенту (Antigravity / Claude Code / Codex):
   > **`/design-vault index`** *(или «Проиндексируй новые макеты в Design Vault»)*
   Агент сам посмотрит WebP-срезы и заполнит полный **Design DNA** в `project.json` (за \$0 доп. API-расходов).
4. Отправьте обновления команде в Git:
   ```bash
   git add vault/
   git commit -m "vault: add new designer mockups"
   git push
   ```

---

## 2. Для всей команды (Antigravity / Claude Code / Codex)

### Установка в любой новый проект (1 команда)
```bash
# Из вашего приватного Git-репозитория:
npx --yes github:<ваш-org>/<ваш-repo> install --source "https://github.com/<ваш-org>/<ваш-repo>.git"

# Или локально с этого ПК:
node "<путь-к-design>/bin/design-vault.mjs" install --providers all
```

- База клонируется **один раз глобально** в `~/.design-vault` (не захламляет клиентские проекты картинками).
- Скилл устанавливается в `.agents/skills/design-vault/` (Antigravity / Codex) и `.claude/skills/design-vault/` (Claude Code).

### Команды внутри чата агента (как в `impeccable`)

| Команда (Antigravity / Claude) | Команда (Codex) | Что делает |
| :--- | :--- | :--- |
| **`/design-vault doctor`** | `$design-vault doctor` | **Самотест:** проверяет базу, целостность WebP-срезов и открывает 1 срез, доказывая, что агент реально видит ваши макеты. |
| **`/design-vault init`** | `$design-vault init` | **Старт сайта:** подбирает 1 проект-Якорь из базы, визуально изучает 3–5 его срезов и фиксирует **`DESIGN.md`** в проекте. |
| **`/design-vault build`** | `$design-vault build` | Собирает страницы/модалки строго «на одной волне» с `DESIGN.md` (правило 80/20). |
| **`/design-vault audit`** | `$design-vault audit` | **Автотест кода:** детерминированный скрипт проверяет HTML/CSS/TSX на нейростиль (градиенты, глоу, хаос радиусов, заглушки) и наличие токенов из `DESIGN.md`. |
| **`/design-vault critique`** | `$design-vault critique` | **Визуальное ревью:** сравнивает скриншот готового сайта рядом со срезами Якоря дизайнера. |
| **`/design-vault update`** | `$design-vault update` | Делает `git pull` в `~/.design-vault` — подтягивает новые макеты за 2 секунды. |

---

## Автотест всей системы

```bash
npm run test:e2e
```
Проверяет установку скилла, работу Web Studio + умную нарезку в `vault/`, CLI-команды `doctor / list / slices / save-dna / search / components` и детерминированный `audit` (ловит нейростиль на плохом сайте и пропускает чистый сайт по `DESIGN.md`).
