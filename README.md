# Design Vault

Минималистичная Git-база макетов вашего дизайнера + универсальный скилл для **Antigravity, Claude Code и OpenAI Codex**.

**Ноль зависимостей (`0` npm-пакетов), ноль Docker, ноль серверов, ноль настройки MCP.**

---

## 1. Как добавлять макеты (владельцу базы)

Просто копируйте папки проектов с картинками (`.webp`, `.png`, `.jpg`) прямо в `references/`:

```text
references/
├── 01-editorial-minimal/
│   ├── 01-home.webp
│   ├── 02-services.webp
│   ├── 03-modal.webp
│   └── notes.txt            # опционально: 1-2 строки о вкусе/шрифтах
├── 02-dark-architecture/
│   └── landing.webp
└── ...
```

Обновите индекс и запушьте в Git:
```bash
npm run sync
git add references/
git commit -m "references: add designer mockups"
git push
```

---

## 2. Как подключить скилл в любой новый проект (вам и команде)

В корне любого нового заказа (стоматология, строители, SaaS — что угодно) выполните **1 команду**:

```bash
# Из GitHub-репозитория:
npx --yes github:AndreyLomako/design-vault install --source "https://github.com/AndreyLomako/design-vault.git"

# Или локально с этого ПК:
node "<путь-к-design>/bin/cli.mjs" install
```

- Репозиторий с макетами клонируется **один раз глобально** в `~/.design-vault` (клиентский проект не захламляется картинками).
- Скилл автоматически ставится сразу для **Antigravity** (`.agents/skills/design-vault`), **Claude Code** (`.claude/skills/design-vault`) и **Codex** (`.agents/skills/design-vault`).

---

## 3. Как работать с агентом

Просто напишите в чате вашего проекта:
> *«Сделай сайт для стоматологии»* или *«Сделай сайт для строительной компании»*

Агент сам:
1. Посмотрит базу макетов в `references/` (**не привязываясь к тематике** — выберет лучший по вкусу и духу Якорь);
2. Визуально изучит картинки выбранного макета;
3. Составит **дизайн-систему и план секций (`DESIGN.md`)**, добавляя нужные блоки под нишу в том же стиле;
4. Сверстает сайт без нейростиля и проверит его автотестом `audit`.

### Полезные команды в чате агента
- `/design-vault doctor` *(в Codex: `$design-vault doctor`)* — тест, что агент видит базу и реально открывает картинки макетов.
- `/design-vault init` — выбрать Якорь и сначала составить только `DESIGN.md` + план (до кода).
- `/design-vault audit` — детерминированный автотест кода на нейростиль и соответствие `DESIGN.md`.
- `/design-vault critique` — визуальная сверка готового сайта с макетом дизайнера.
- `/design-vault update` — подтянуть новые макеты команды из Git (`git pull`).
