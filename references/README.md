# Папка с макетами вашего дизайнера

Просто положите сюда папки ваших проектов (по одной папке на проект — от лендинга до 30+ экранов и модалок):

```text
references/
├── 01-minimal-studio/
│   ├── 01-home.webp
│   ├── 02-about.webp
│   ├── 03-modal.webp
│   └── notes.txt          # опционально: 1-2 строки о стиле, шрифтах или что здесь особенно хорошо
├── 02-dark-editorial/
│   ├── landing.png
│   └── catalog.png
└── ...
```

Поддерживаются `.webp`, `.png`, `.jpg`, `.jpeg`, `.avif`.

После добавления новых папок выполните:
```bash
npm run sync
git add references/
git commit -m "references: add new designer mockups"
git push
```
