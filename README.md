# Benzene v0.2: chemistry notebook (web prototype)

A standalone chemistry notebook where molecules are data (as in ChemDraw) and annotations (colored bonds, lone pairs, curved electron arrows, δ symbols, text boxes) stay attached to the atoms, bonds and words they mark. Text is Markdown, on grid paper.

## 快速开始

1. 双击打开 `Benzene.html`（Chrome、Edge、Safari 或 Firefox 都可以）。不需要安装，也不需要联网。
2. 打开后先看到启动页：可以新建笔记本、从示例新建、打开 `.benzene` 文件，或搜索所有笔记（文字或结构）。
3. 点一个图（figure），工具栏就会出现。拖动左上角的把手可以移动它；拖到页面两侧会贴边变成竖排。右下角有小三角的按钮是一组工具：先点一下选中，再点一下展开。
4. 笔记自动保存在这个浏览器里。想备份或换电脑，在笔记本卡片的 ⋯ 菜单或侧边栏里下载 `.benzene` 文件。v0.1 里的笔记会自动搬过来。

## Quick start

Open `Benzene.html` by double-clicking it. Everything (including the RDKit chemistry engine) is inside that one file, so it works offline. The start page lists your notebooks; notes autosave in your browser, and **Download notebook** keeps a `.benzene` file.

> Clearing your browser's site data deletes the notes stored there. Download notebook files for anything important.

## What's new in v0.2

**Start page**
- All notebooks as cards (molecule thumbnail, pages, figures, last edit, snippet), plus a Continue card for the last one you opened
- New notebook, New from example, Open `.benzene` file; rename, duplicate, download or delete from each card's ⋯ menu
- Search every notebook by text, or by structure: type a SMILES, a SMARTS pattern or a common name (benzene, C=O, CBr) and it finds every drawn molecule that contains it (RDKit substructure search). Click a result to jump to that figure
- The address bar keeps `#nb=…`, so Back returns to the start page and reload reopens the notebook. Notes from v0.1 move over automatically

**Tool palette (ChemDraw style)**
- Floats over the page; drag it by its grip. Drop it beside the page and it docks there in two columns (vertical); drop it on the page and it floats as a row. Its place is remembered
- Buttons with a corner triangle hold a family: click once to choose, click again (or press and hold, or right-click) to open it
- Bonds: single, double, triple, wedge, hashed wedge, dashed (partial), wavy, bold. Click empty space for a bond, click an atom to add one, drag from an atom to aim it (15° steps), click a bond to change it (the same kind again steps single → double → triple; wedges flip)
- Rings: cyclopropane to cyclooctane, benzene, cyclopentadiene, two cyclohexane chairs. Click empty space to place, click an atom to attach, click a bond to fuse (benzene on benzene gives a proper Kekulé naphthalene)
- Chain tool (drag a zigzag; the count shows as you drag), elements (C H N O S P F Cl Br I B Si or any symbol), charges, δ+ and δ−, radical dots, lone pairs, electron arrows (full or fishhook), reaction arrows (→ ⇌ ↔ ⇒) and plus, brackets (square, round, transition state ‡), color by role
- Faint previews show where a ring or bond will go before you click
- Select tool: box selection, Shift-click, arrow-key nudge, ⌘C ⌘X ⌘V ⌘D ⌘A; copied marks and pointers come along
- Paste a MOL block (from ChemDraw and others) or a SMILES string straight into a figure; the insert dialog also opens `.mol`/`.sdf` files and keeps their layout; any molecule can be downloaded as `.mol`
- E/Z labels next to R/S

**Study**
- Practice mode (the cap button): hides a figure's electron arrows, you draw them, Check marks each one right (green) or wrong (red) and shows what's missing; Show answer overlays the real arrows. Attempts are never saved into your notes

## Also in the app (from v0.1)

- Live Markdown writing: headings, bold, italic, highlight, lists, check lists, quotes, tables, code; `$\ce{H2SO4}$` formulas (KaTeX + mhchem); callouts (Key idea, Write this down, Trap, foldable Question); ⌘E shows the Markdown source
- Grid, dot, lined or blank paper on a 24 px baseline grid, with careful line wrapping (also for Chinese)
- Molecules by name or SMILES (⌘M): about 65 common names offline, other names via PubChem/OPSIN when online. Formula, MW, canonical SMILES, R/S labels, clean-up layout (RDKit.js)
- Role colors with a legend that builds itself, lone pairs from valence rules, text boxes that wrap and point at atoms, bonds or arrows; a Marks toggle hides colors and arrows
- Notebook files (`.benzene` = zip of `notebook.json`, `pages/*.md`, `pages/*.figures.json`), Markdown export, print or PDF

## Not yet (see the blueprint)

- Newman and Fischer projections, templates for amino acids and sugars, .cdxml import
- Reaction schemes that align reagents automatically; flashcards and spaced review
- Markdown-folder export with editable SVG figures (opens in Obsidian), Notion import/export
- Cloud sync, sharing, desktop app

## Develop

```bash
npm install
npm run dev        # local dev server
npm run build      # type-check, then build dist/index.html (one self-contained file)
npm test           # chemistry, drawing-tool and Markdown tests, build, then three browser test runs (jsdom)
```

Stack: React 18 + TypeScript + Vite, TipTap 3 (ProseMirror) for the writing layer, RDKit.js (WebAssembly) for chemistry, KaTeX + mhchem for formulas, marked for Markdown parsing, zustand for state, idb-keyval for storage, fflate for notebook files, lucide icons. All open source (MIT, BSD, Apache-2.0 or ISC licenses).

Code map:
- `src/home/` start page (notebook cards, search); `src/nav.ts` moving between the start page and notebooks
- `src/chem/` molecule model, MOL read/write, RDKit loader and search helpers, name lookup, SVG renderer
- `src/figure/` figure canvas, tool palette (`FigureToolbar.tsx`, `toolStore.ts`, `icons.tsx`), drawing operations (`edit.ts`: bonds, rings, chains, charges, copy/paste, practice checking), shapes, text boxes, anchor geometry (how marks stay attached)
- `src/editor/` editor schema, custom nodes (formulas, callouts, figures), toolbar
- `src/markdown/` Markdown → editor and editor → Markdown
- `src/persist.ts` notebook library, autosave and notebook files; `src/sample.ts` the starter notebook
