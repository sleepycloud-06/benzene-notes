# Benzene v0.3: chemistry notebook (web prototype)

A standalone chemistry notebook where molecules are data (as in ChemDraw) and annotations (colored bonds, lone pairs, curved electron arrows, δ symbols, text boxes) stay attached to the atoms, bonds and words they mark. Text is Markdown, on grid paper.

## 快速开始

1. 双击打开 `Benzene.html`（Chrome、Edge、Safari 或 Firefox 都可以）。不需要安装，也不需要联网。
2. 启动页可以新建笔记本、从示例新建、打开 `.benzene` 文件、**导入 HTML / Markdown 笔记**、打开**试剂索引**，或搜索所有笔记（文字或结构）。
3. 点一个图（figure），工具栏就会出现。画一个反应箭头后直接打字写试剂，试剂会自动放在箭头上方，箭头会自动变长；Shift+Enter 换行写下一步（1. … 2. …）。选中一个结构后点 **Add step →** 继续画下一步。
4. 侧边栏的 **Reagent index（试剂索引）** 会把所有箭头上的试剂（以及带 Reagents 列的表格）整理成"按试剂找反应"的总表，点一条就跳到那张图。
5. 笔记自动保存在这个浏览器里。想备份或换电脑，在笔记本卡片的 ⋯ 菜单或侧边栏里下载 `.benzene` 文件。

## Quick start

Open `Benzene.html` by double-clicking it. Everything (including the RDKit chemistry engine) is inside that one file, so it works offline. The start page lists your notebooks; notes autosave in your browser, and **Download notebook** keeps a `.benzene` file.

> Clearing your browser's site data deletes the notes stored there. Download notebook files for anything important.

## What's new in v0.3

**Reaction schemes**
- Reaction arrows carry their own text: reagents above, conditions below (right and left of a vertical arrow). Formulas (`$\ce{…}$`), **bold** and one step per line all work
- Draw an arrow and type straight away; double-click any arrow (or its text) to edit. Enter saves, Shift+Enter starts the next step, Esc cancels
- Arrows grow to fit their reagents and push the rest of the row along, so nothing overlaps
- **Add step →** on a selected structure draws the next arrow right after it (on a new row near the page edge) and puts you in its Reagents field
- **Line up scheme** (several items selected) or **Line up row** (an arrow selected) centers the structures on one axis, spaces everything evenly and sizes the arrows; captions and old reagent text boxes travel with what they belong to

**Reagent index**
- Every reagent, solvent and condition written on a reaction arrow, plus rows of any table with a Reagents column (a review sheet's "what to use for each transformation"), gathered into one page
- Each entry says what the reagent does (a built-in list of 74 course reagents, solvents and conditions; anything else that looks chemical is kept as written) and shows every reaction that uses it as a small reactant → product picture; click one to jump to that figure
- Open it from the start page (all notebooks) or the sidebar (this notebook, or all); filter by name, by what it does, or by page; **Save as a page** adds the index to the notebook as a table
- Understands numbered steps (1. … 2. …), "then", "/", amounts ("3 NaNH₂"), ASCII or subscript spellings, temperatures, and skips mechanism notes such as "fast", "− H⁺", "2° → 3°" or "K ≈ 10¹³"

**Import notes**
- **Import notes (HTML, Markdown)…** on the start page turns a page of notes into a notebook: headings, paragraphs, lists, tables, links and formulas (`H<sub>2</sub>O` becomes `$\ce{H2O}$`)
- Review pages built from cards get one page per section, Worked example / Trap / Write this down callouts, and practice questions with folded answers
- Structure drawings exported by RDKit come back as editable molecules: atoms, bonds, wedges and hashes, charges, lone pairs, curved electron arrows, reaction arrows with their reagents, "+" signs, transition-state brackets and captions. Other drawings (plots, spectra, Newman projections) are kept as pictures you can annotate
- A new **Worked example** callout, pictures in figures (resize from the corner), carbon labels and hydrogen counts kept exactly as drawn

## Also in the app

- Start page: notebook cards with thumbnails, Continue, rename / duplicate / download / delete, search by text or by structure (SMILES, SMARTS or a name; RDKit substructure search)
- Tool palette (ChemDraw style): floats or docks beside the page; tool families behind a corner triangle; bonds (single to triple, wedge, hash, dashed, wavy, bold), rings (3- to 8-membered, benzene, cyclopentadiene, chairs), chains, elements, charges, δ symbols, radicals, lone pairs, electron arrows, reaction arrows and plus, brackets, role colors; box selection, copy and paste (also MOL and SMILES), E/Z and R/S labels
- Practice mode: hide a figure's electron arrows, draw them yourself and check
- Live Markdown writing with formulas (KaTeX + mhchem) and callouts; grid, dot, lined or blank paper; ⌘E shows the Markdown
- Molecules by name or SMILES (⌘M), formula, MW, SMILES, clean-up layout (RDKit.js)
- Notebook files (`.benzene` = zip of `notebook.json`, `pages/*.md`, `pages/*.figures.json`), Markdown export, print or PDF

## Not yet (see the blueprint)

- Newman and Fischer projections as editable drawings, templates for amino acids and sugars, .cdxml import
- Flashcards and spaced review
- Markdown-folder export with editable SVG figures (opens in Obsidian), Notion import/export
- Cloud sync, sharing, desktop app

## Develop

```bash
npm install
npm run dev        # local dev server
npm run build      # type-check, then build dist/index.html (one self-contained file)
npm test           # chemistry, drawing, Markdown, scheme and import tests, build, then four browser test runs (jsdom)
```

Stack: React 18 + TypeScript + Vite, TipTap 3 (ProseMirror) for the writing layer, RDKit.js (WebAssembly) for chemistry, KaTeX + mhchem for formulas, marked for Markdown parsing, zustand for state, idb-keyval for storage, fflate for notebook files, lucide icons. All open source (MIT, BSD, Apache-2.0 or ISC licenses).

Code map:
- `src/home/` start page (notebook cards, search, import); `src/nav.ts` moving between the start page, notebooks and the reagent index
- `src/chem/` molecule model, MOL read/write, RDKit loader and search helpers, name lookup, SVG renderer; `reagents.ts` reading reagents off arrows (dictionary and parser)
- `src/figure/` figure canvas, tool palette (`FigureToolbar.tsx`, `toolStore.ts`, `icons.tsx`), drawing operations (`edit.ts`), reaction schemes (`scheme.ts`: label placement, fitting, Add step, Line up, reading reactions), shapes, text boxes, anchor geometry
- `src/reagents/` the reagent index (`buildIndex.ts`, `ReagentIndex.tsx`, `ReactionPreview.tsx`)
- `src/import/` HTML and Markdown import (`htmlNotes.ts`), reading RDKit SVG drawings back into molecules (`svgChem.ts`, glyph outlines in `glyphs.ts`)
- `src/editor/` editor schema, custom nodes (formulas, callouts, figures), toolbar
- `src/markdown/` Markdown → editor and editor → Markdown
- `src/persist.ts` notebook library, autosave and notebook files; `src/sample.ts` the starter notebook
- `tests/` Node tests (`*.test.ts`), browser tests in jsdom (`browser/`), and a small generated review page for the import tests (`fixtures/`)
