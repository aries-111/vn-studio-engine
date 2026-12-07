import React, { useEffect } from 'react';
import { useLoadProjectFonts, VnPlayer } from '@vn-engine/runtime';
import { TopBar } from './components/TopBar';
import { ScriptWorkspace } from './components/ScriptWorkspace';
import { StoryGraphWorkspace } from './components/StoryGraphWorkspace';
import { UiWorkspace } from './components/UiWorkspace';
import { saveProjectToDisk } from './services/projectIo';
import { useEditorStore } from './store/editorStore';

export const App: React.FC = () => {
  const bundle = useEditorStore((s) => s.bundle);
  const mode = useEditorStore((s) => s.mode);
  const playSession = useEditorStore((s) => s.playSession);
  const stopPlay = useEditorStore((s) => s.stopPlay);
  const undo = useEditorStore((s) => s.undo);
  const redo = useEditorStore((s) => s.redo);

  useLoadProjectFonts(bundle.fonts);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (useEditorStore.getState().playSession) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        const { bundle: curBundle, projectDir, markSaved, setStatusMessage } =
          useEditorStore.getState();
        saveProjectToDisk(curBundle, projectDir)
          .then((res) => {
            if (res) markSaved(res.projectDir, res.savedLabel);
          })
          .catch((err) => {
            setStatusMessage(`儲存失敗：${err instanceof Error ? err.message : String(err)}`);
          });
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        if (e.shiftKey) {
          e.preventDefault();
          redo();
        } else {
          e.preventDefault();
          undo();
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        redo();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [undo, redo]);

  return (
    <div className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden">
      <TopBar />
      {mode === 'story' ? (
        <ScriptWorkspace />
      ) : mode === 'graph' ? (
        <StoryGraphWorkspace />
      ) : (
        <UiWorkspace />
      )}
      {playSession && (
        <VnPlayer
          bundle={bundle}
          initialSceneId={playSession.sceneId}
          initialBlockId={playSession.blockId}
          startAtTitle={playSession.startAtTitle}
          onExit={stopPlay}
        />
      )}
    </div>
  );
};
