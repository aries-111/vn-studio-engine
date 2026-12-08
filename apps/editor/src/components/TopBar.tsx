import React from 'react';
import {
  BookOpen,
  Focus,
  FolderOpen,
  GitBranch,
  Layout,
  MonitorPlay,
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
    <header className="h-11 bg-slate-900 border-b border-slate-800 px-3 flex items-center justify-between shrink-0 gap-3">
      <div className="flex items-center gap-2 min-w-0">
        <div
          className="flex items-center gap-1.5 font-bold text-sm tracking-wide text-rose-300 shrink-0"
          title="VN Studio"
        >
          <Sparkles className="w-4 h-4" />
          <span className="hidden sm:inline">VN Studio</span>
        </div>
        <span className="text-xs text-slate-700">/</span>
        <span
          className="text-xs text-slate-200 truncate max-w-44"
          title={projectDir ?? '尚未綁定本地資料夾'}
        >
          {bundle.project.title}
        </span>
        {isDirty && (
          <span
            className="w-2 h-2 rounded-full bg-amber-400 shrink-0"
            title="有未儲存變更"
          />
        )}
        {statusMessage && (
          <span className="hidden xl:inline text-[11px] text-slate-500 truncate max-w-52 ml-1">
            {statusMessage}
          </span>
        )}
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center bg-slate-950 p-0.5 rounded-lg border border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setMode('story')}
          title="劇本與立繪"
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition ${
            mode === 'story'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span>劇本</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('graph')}
          title="分支節點圖"
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition ${
            mode === 'graph'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          <span>節點</span>
        </button>
        <button
          type="button"
          onClick={() => setMode('ui')}
          title="UI 編輯器"
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition ${
            mode === 'ui'
              ? 'bg-slate-800 text-white shadow'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Layout className="w-3.5 h-3.5" />
          <span>UI</span>
        </button>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={toggleAutoFocusSpeaker}
          title={
            bundle.project.autoFocusSpeaker
              ? '自動聚焦說話者：開啟'
              : '自動聚焦說話者：關閉'
          }
          className={`p-1.5 rounded transition ${
            bundle.project.autoFocusSpeaker
              ? 'bg-rose-500/20 text-rose-300'
              : 'text-slate-500 hover:bg-slate-800 hover:text-slate-300'
          }`}
        >
          <Focus className="w-4 h-4" />
        </button>

        <div className="w-px h-4 bg-slate-800 mx-0.5" />

        <button
          type="button"
          onClick={undo}
          disabled={past.length === 0}
          title="復原 (Ctrl+Z)"
          className="p-1.5 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-30 transition"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={redo}
          disabled={future.length === 0}
          title="重做 (Ctrl+Y)"
          className="p-1.5 rounded hover:bg-slate-800 text-slate-300 disabled:opacity-30 transition"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <div className="w-px h-4 bg-slate-800 mx-0.5" />

        <button
          type="button"
          onClick={() => startPlay(bundle.project.startSceneId, null, true)}
          title="從標題主選單開始試玩"
          className="p-1.5 rounded-md bg-violet-500 hover:bg-violet-400 text-slate-950 transition"
        >
          <MonitorPlay className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => startPlay(activeSceneId, selectedBlockId, false)}
          title="從此句即時試玩"
          className="p-1.5 rounded-md bg-emerald-500 hover:bg-emerald-400 text-slate-950 transition"
        >
          <Play className="w-4 h-4 fill-current" />
        </button>

        <div className="w-px h-4 bg-slate-800 mx-0.5" />

        <button
          type="button"
          onClick={handleOpenProject}
          title="開啟專案"
          className="p-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
        >
          <FolderOpen className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleSaveProject}
          title="儲存專案 (Ctrl+S)"
          className="p-1.5 rounded-md bg-rose-500 hover:bg-rose-400 text-slate-950 transition"
        >
          <Save className="w-4 h-4" />
        </button>
      </div>
    </header>
  );
};
