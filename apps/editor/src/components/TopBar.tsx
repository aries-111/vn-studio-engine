import React from 'react';
import {
  BookOpen,
  FolderOpen,
  GitBranch,
  Layout,
  Play,
  Redo2,
  Save,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { openProjectFromDisk, saveProjectToDisk } from '../services/projectIo';
import { useEditorStore } from '../store/editorStore';

export const TopBar: React.FC = () => {
  const {
    bundle,
    projectDir,
    isDirty,
    statusMessage,
    mode,
    activeSceneId,
    selectedBlockId,
    setMode,
    past,
    future,
    undo,
    redo,
    toggleAutoFocusSpeaker,
    loadProjectBundle,
    markSaved,
    setStatusMessage,
    startPlay,
  } = useEditorStore();

  const handleOpenProject = async () => {
    try {
      const result = await openProjectFromDisk();
      if (result) {
        loadProjectBundle(result.bundle, result.projectDir);
      }
    } catch (err) {
      setStatusMessage(`開啟失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleSaveProject = async () => {
    try {
      const result = await saveProjectToDisk(bundle, projectDir);
      if (result) {
        markSaved(result.projectDir, result.savedLabel);
      }
    } catch (err) {
      setStatusMessage(`儲存失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  return (
    <header className="h-12 bg-slate-900 border-b border-slate-800 px-4 flex items-center justify-between shrink-0 gap-3">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-1.5 font-bold text-sm tracking-wide text-rose-300 shrink-0">
          <Sparkles className="w-4 h-4" />
          <span>VN Studio</span>
        </div>
        <span className="text-xs text-slate-600">|</span>
        <span
          className="text-xs text-slate-200 truncate max-w-44"
          title={projectDir ?? '尚未綁定本地資料夾'}
        >
          {bundle.project.title}
        </span>
        {isDirty && (
          <span className="text-[11px] text-amber-400 shrink-0">● 未儲存</span>
        )}
        {statusMessage && (
          <span className="hidden xl:inline text-[11px] text-slate-400 truncate max-w-56 ml-1">
            {statusMessage}
          </span>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center bg-slate-950 p-1 rounded-lg border border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setMode('story')}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition ${
            mode === 'story'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          劇本與立繪
        </button>
        <button
          type="button"
          onClick={() => setMode('graph')}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition ${
            mode === 'graph'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          分支節點圖
        </button>
        <button
          type="button"
          onClick={() => setMode('ui')}
          className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition ${
            mode === 'ui'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layout className="w-3.5 h-3.5" />
          UI 編輯器
        </button>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1.5 shrink-0">
        <label className="hidden xl:flex items-center gap-1.5 text-xs text-slate-300 mr-1 cursor-pointer">
          <input
            type="checkbox"
            checked={bundle.project.autoFocusSpeaker}
            onChange={toggleAutoFocusSpeaker}
            className="accent-rose-400"
          />
          自動聚焦說話者
        </label>

        <button
          type="button"
          onClick={undo}
          disabled={past.length === 0}
          title="復原 (Ctrl+Z)"
          className="p-1.5 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-30"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={future.length === 0}
          title="重做 (Ctrl+Y)"
          className="p-1.5 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-30"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => startPlay(bundle.project.startSceneId, null, true)}
          title="從標題主選單開始完整試玩"
          className="ml-1 flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-violet-500 hover:bg-violet-400 text-slate-950 font-semibold text-xs transition"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          從標題試玩
        </button>

        <button
          type="button"
          onClick={() => startPlay(activeSceneId, selectedBlockId, false)}
          title="從當前選中句即時試玩"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-semibold text-xs transition"
        >
          <Play className="w-3.5 h-3.5 fill-current" />
          從此句試玩
        </button>

        <button
          type="button"
          onClick={handleOpenProject}
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs transition"
        >
          <FolderOpen className="w-3.5 h-3.5" />
          開啟
        </button>

        <button
          type="button"
          onClick={handleSaveProject}
          title="儲存專案 (Ctrl+S)"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-rose-500 hover:bg-rose-400 text-slate-950 font-semibold text-xs transition"
        >
          <Save className="w-3.5 h-3.5" />
          儲存
        </button>
      </div>
    </header>
  );
};
