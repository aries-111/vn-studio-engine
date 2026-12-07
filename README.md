# VN Studio — 現代視覺小說開發引擎

專為 **Windows** 設計的現代化視覺小說開發引擎與視覺化編輯器，採用 **Tauri 2 + TypeScript + React 19 + PixiJS v8**（核心依賴全為 MIT / Apache-2.0 授權）。

## 架構概覽（pnpm Monorepo）

```text
vn-engine/
├── packages/
│   ├── schema/      # 唯一真相來源：Project / Character / Story / UI 的 Zod Schema 與型別
│   └── runtime/     # 獨立遊戲核心：毫秒級狀態推導器 + PixiJS v8 舞台 + 受控 HTML/CSS UI 層
└── apps/
    └── editor/      # 視覺化編輯器（React + Zustand/Immer + Tauri 2 Rust 桌面外殼）
```

## 快速啟動

```bash
# 1. 安裝依賴
pnpm install

# 2. 編譯共用套件（schema / runtime）
pnpm build

# 3. 啟動前端開發伺服器（純瀏覽器快速預覽）
pnpm dev

# 4. 在 Windows 啟動 Tauri 2 原生桌面版（需安裝 Rust 工具鏈）
pnpm tauri:dev

# 5. 打包 Windows 安裝檔（NSIS / MSI）
pnpm tauri:build
```

## MVP 已實現核心功能

- **雙層所見即所得渲染**：底層 PixiJS v8 渲染背景與立繪，頂層受控 HTML/CSS 渲染 `1920×1080` 等比縮放橫排 UI。
- **劇本與立繪工作區**：卡片流劇本編輯（按 `Enter` 新增下一句）、點任一句毫秒級還原舞台狀態、舞台直接拖曳立繪位置、5 槽位快速站位、自動聚焦說話者。
- **UI 編輯器工作區**：標準畫面切換（對話、選項、標題等）、圖層樹（隱藏／鎖定）、模擬預覽測試條（長文爆字、無名字旁白、選項預覽）、畫布直接拖曳元件與 9 錨點屬性檢查器。
- **全域復原／重做**：支援 `Ctrl+Z` / `Ctrl+Y`。
