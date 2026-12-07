import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChoiceOption, VnProjectBundle } from '@vn-engine/schema';
import { VnAudioManager } from './audio.js';
import { PixiStageRenderer } from './stage.js';
import { reconstructStageState, type StageSnapshot } from './state.js';
import { UiLayerRenderer } from './ui-renderer.js';

export interface VnPlayerProps {
  bundle: VnProjectBundle;
  initialSceneId?: string;
  initialBlockId?: string | null;
  onExit?: () => void;
}

interface BacklogEntry {
  sceneId: string;
  blockId: string;
  speakerName: string;
  speakerColor: string;
  text: string;
}

interface SaveSlotData {
  sceneId: string;
  blockId: string;
  vars: Record<string, string | number | boolean>;
  savedAt: string;
}

function findNextStopBlockId(
  bundle: VnProjectBundle,
  sceneId: string,
  startIndex: number
): { sceneId: string; blockId: string } | null {
  let curSceneId = sceneId;
  let idx = startIndex;
  let safety = 0;

  while (safety < 64) {
    safety++;
    const scene = bundle.scenes[curSceneId];
    if (!scene) return null;

    for (let i = idx; i < scene.blocks.length; i++) {
      const b = scene.blocks[i];
      if (b.type === 'dialogue' || b.type === 'choice') {
        return { sceneId: curSceneId, blockId: b.id };
      }
      if (b.type === 'jump') {
        curSceneId = b.targetSceneId;
        idx = 0;
        break;
      }
      if (i === scene.blocks.length - 1) {
        return null;
      }
    }
    if (idx >= scene.blocks.length) return null;
  }
  return null;
}

function applyVarMutations(
  vars: Record<string, string | number | boolean>,
  mutations?: Record<string, string | number | boolean>
): Record<string, string | number | boolean> {
  if (!mutations) return vars;
  const next = { ...vars };
  for (const [k, raw] of Object.entries(mutations)) {
    if (typeof raw === 'string' && /^[+-]\d+(\.\d+)?$/.test(raw)) {
      const delta = Number(raw);
      const current = typeof next[k] === 'number' ? (next[k] as number) : 0;
      next[k] = current + delta;
    } else {
      next[k] = raw;
    }
  }
  return next;
}

export const VnPlayer: React.FC<VnPlayerProps> = ({
  bundle,
  initialSceneId,
  initialBlockId,
  onExit,
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const pixiHostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<PixiStageRenderer | null>(null);
  const [scale, setScale] = useState(0.5);

  const designW = bundle.project.resolution.width;
  const designH = bundle.project.resolution.height;

  // Resolve initial playback stop
  const initialStop = useMemo(() => {
    const startSceneId = initialSceneId ?? bundle.project.startSceneId;
    const scene = bundle.scenes[startSceneId];
    if (!scene) return null;
    const startIdx = initialBlockId
      ? Math.max(0, scene.blocks.findIndex((b) => b.id === initialBlockId))
      : 0;
    return findNextStopBlockId(bundle, startSceneId, startIdx);
  }, [bundle, initialSceneId, initialBlockId]);

  const [cursor, setCursor] = useState<{ sceneId: string; blockId: string } | null>(initialStop);
  const [history, setHistory] = useState<{ sceneId: string; blockId: string }[]>(
    initialStop ? [initialStop] : []
  );
  const [vars, setVars] = useState<Record<string, string | number | boolean>>(() =>
    Object.fromEntries(bundle.project.variables.map((v) => [v.id, v.defaultValue]))
  );

  const [typedCount, setTypedCount] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showBacklog, setShowBacklog] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [finished, setFinished] = useState(initialStop === null);
  const audioRef = useRef<VnAudioManager | null>(null);

  useEffect(() => {
    const manager = new VnAudioManager();
    audioRef.current = manager;
    return () => {
      manager.destroy();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 1800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Compute full stage snapshot at current cursor
  const rawSnapshot: StageSnapshot = useMemo(() => {
    if (!cursor) {
      return { backgroundAsset: null, bgmAsset: null, characters: [], dialogue: null, choices: null };
    }
    const scene = bundle.scenes[cursor.sceneId];
    if (!scene) {
      return { backgroundAsset: null, bgmAsset: null, characters: [], dialogue: null, choices: null };
    }
    return reconstructStageState(
      scene,
      cursor.blockId,
      bundle.characters,
      bundle.project.resolution,
      bundle.project.autoFocusSpeaker
    );
  }, [bundle, cursor]);

  const fullText = rawSnapshot.dialogue?.text ?? '';
  const isTyping = rawSnapshot.dialogue !== null && typedCount < fullText.length;

  // Reset typewriter and trigger Voice/SE when cursor changes
  useEffect(() => {
    setTypedCount(0);
    audioRef.current?.playVoice(rawSnapshot.dialogue?.voice);
    audioRef.current?.playSe(rawSnapshot.dialogue?.se);
  }, [cursor?.sceneId, cursor?.blockId]);

  // Sync BGM channel with stage snapshot
  useEffect(() => {
    audioRef.current?.playBgm(
      rawSnapshot.bgmAsset,
      rawSnapshot.bgmVolume ?? 0.7,
      rawSnapshot.bgmFadeMs ?? 600
    );
  }, [rawSnapshot.bgmAsset, rawSnapshot.bgmVolume, rawSnapshot.bgmFadeMs]);

  // Typewriter ticker
  useEffect(() => {
    if (!isTyping) return;
    const timer = window.setTimeout(() => {
      setTypedCount((c) => Math.min(fullText.length, c + 1));
    }, 28);
    return () => window.clearTimeout(timer);
  }, [isTyping, typedCount, fullText.length]);

  const displaySnapshot: StageSnapshot = useMemo(() => {
    if (!rawSnapshot.dialogue) return rawSnapshot;
    return {
      ...rawSnapshot,
      dialogue: {
        ...rawSnapshot.dialogue,
        text: fullText.slice(0, typedCount),
      },
    };
  }, [rawSnapshot, fullText, typedCount]);

  // Backlog entries derived from visited history
  const backlogEntries: BacklogEntry[] = useMemo(() => {
    const list: BacklogEntry[] = [];
    for (const step of history) {
      const sc = bundle.scenes[step.sceneId];
      const block = sc?.blocks.find((b) => b.id === step.blockId);
      if (block?.type === 'dialogue') {
        const ch = block.speakerId
          ? bundle.characters.find((c) => c.id === block.speakerId)
          : undefined;
        list.push({
          sceneId: step.sceneId,
          blockId: step.blockId,
          speakerName: block.speakerOverride ?? ch?.name ?? '旁白',
          speakerColor: ch?.nameColor ?? '#94A3B8',
          text: block.text,
        });
      }
    }
    return list;
  }, [history, bundle]);

  // Responsive 16:9 fit scale
  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      setScale(Math.max(0.1, Math.min(rect.width / designW, rect.height / designH)));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [designW, designH]);

  // Mount PixiJS renderer
  useEffect(() => {
    const host = pixiHostRef.current;
    if (!host) return;
    const renderer = new PixiStageRenderer(designW, designH);
    rendererRef.current = renderer;
    let mounted = true;
    renderer.mount(host).then(() => {
      if (mounted) renderer.renderSnapshot(displaySnapshot);
    });
    return () => {
      mounted = false;
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [designW, designH]);

  useEffect(() => {
    rendererRef.current?.renderSnapshot(displaySnapshot);
  }, [displaySnapshot]);

  const advance = useCallback(() => {
    if (showBacklog || finished || !cursor) return;
    if (rawSnapshot.choices && rawSnapshot.choices.length > 0) return;

    if (isTyping) {
      setTypedCount(fullText.length);
      return;
    }

    const scene = bundle.scenes[cursor.sceneId];
    if (!scene) return;
    const curIdx = scene.blocks.findIndex((b) => b.id === cursor.blockId);
    const nextStop = findNextStopBlockId(bundle, cursor.sceneId, curIdx + 1);

    if (!nextStop) {
      setFinished(true);
      setAutoPlay(false);
      return;
    }

    setCursor(nextStop);
    setHistory((prev) => [...prev, nextStop]);
  }, [showBacklog, finished, cursor, rawSnapshot.choices, isTyping, fullText.length, bundle]);

  const rollback = useCallback(() => {
    if (history.length <= 1) return;
    setAutoPlay(false);
    setFinished(false);
    const nextHist = history.slice(0, -1);
    setHistory(nextHist);
    setCursor(nextHist[nextHist.length - 1]);
  }, [history]);

  // Auto-play timer
  useEffect(() => {
    if (!autoPlay || isTyping || finished || showBacklog) return;
    if (rawSnapshot.choices && rawSnapshot.choices.length > 0) return;
    const t = window.setTimeout(() => advance(), 1600);
    return () => window.clearTimeout(t);
  }, [autoPlay, isTyping, finished, showBacklog, rawSnapshot.choices, advance]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showBacklog) setShowBacklog(false);
        else onExit?.();
      } else if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        advance();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        rollback();
      } else if (e.key.toLowerCase() === 'l') {
        setShowBacklog((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [advance, rollback, showBacklog, onExit]);

  const saveKey = `vn_quicksave_${bundle.project.id}`;

  const handleQuickSave = () => {
    if (!cursor) return;
    const payload: SaveSlotData = {
      sceneId: cursor.sceneId,
      blockId: cursor.blockId,
      vars,
      savedAt: new Date().toLocaleTimeString(),
    };
    localStorage.setItem(saveKey, JSON.stringify(payload));
    showToast(`已快速存檔 (${payload.savedAt})`);
  };

  const handleQuickLoad = () => {
    const raw = localStorage.getItem(saveKey);
    if (!raw) {
      showToast('尚無快速存檔紀錄');
      return;
    }
    try {
      const parsed = JSON.parse(raw) as SaveSlotData;
      setVars(parsed.vars ?? {});
      setFinished(false);
      setCursor({ sceneId: parsed.sceneId, blockId: parsed.blockId });
      setHistory([{ sceneId: parsed.sceneId, blockId: parsed.blockId }]);
      showToast(`已讀取存檔 (${parsed.savedAt})`);
    } catch {
      showToast('存檔格式損毀');
    }
  };

  const handleSelectChoice = (opt: ChoiceOption) => {
    setVars((prev) => applyVarMutations(prev, opt.setVars));
    const nextStop = findNextStopBlockId(bundle, opt.jumpToSceneId, 0);
    if (!nextStop) {
      setFinished(true);
      return;
    }
    setFinished(false);
    setCursor(nextStop);
    setHistory((prev) => [...prev, nextStop]);
  };

  const handleUiAction = (actionType: string, target?: string) => {
    if (actionType === 'next_line') advance();
    else if (actionType === 'toggle_auto_play') {
      setAutoPlay((v) => {
        showToast(!v ? '已開啟自動播放 (AUTO)' : '已關閉自動播放');
        return !v;
      });
    } else if (actionType === 'quick_save') handleQuickSave();
    else if (actionType === 'quick_load') handleQuickLoad();
    else if (actionType === 'open_screen' && target === 'backlog') setShowBacklog(true);
    else if (actionType === 'select_choice' && rawSnapshot.choices) {
      const chosen =
        rawSnapshot.choices.find((c) => c.jumpToSceneId === target) ?? rawSnapshot.choices[0];
      if (chosen) handleSelectChoice(chosen);
    } else if (actionType === 'quit_game') {
      onExit?.();
    }
  };

  const activeScreen =
    rawSnapshot.choices && rawSnapshot.choices.length > 0
      ? bundle.uiScreens.choice
      : bundle.uiScreens.dialogue;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        backgroundColor: '#020617',
        display: 'flex',
        flexDirection: 'column',
      }}
    >
      {/* Slim Player Control Bar */}
      <div
        style={{
          height: 44,
          backgroundColor: '#0f172a',
          borderBottom: '1px solid #1e293b',
          padding: '0 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          color: '#e2e8f0',
          fontSize: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <strong style={{ color: '#34d399' }}>▶ 即時試玩模式</strong>
          <span style={{ color: '#94a3b8' }}>
            點擊畫面／Space 推進 · 滾輪上滑／↑ 回滾 · Esc 退出
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              backgroundColor: muted ? '#b91c1c' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            {muted ? '🔇 已靜音' : '🔊 音效開'}
          </button>
          <button
            type="button"
            onClick={rollback}
            disabled={history.length <= 1}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              backgroundColor: '#1e293b',
              color: history.length <= 1 ? '#475569' : '#e2e8f0',
              border: 'none',
              cursor: history.length <= 1 ? 'not-allowed' : 'pointer',
            }}
          >
            回滾上句
          </button>
          <button
            type="button"
            onClick={() => setShowBacklog((v) => !v)}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              backgroundColor: showBacklog ? '#0284c7' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            對話紀錄 (L)
          </button>
          <button
            type="button"
            onClick={() => setAutoPlay((v) => !v)}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              backgroundColor: autoPlay ? '#059669' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            AUTO {autoPlay ? 'ON' : 'OFF'}
          </button>
          <button
            type="button"
            onClick={handleQuickSave}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              backgroundColor: '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            快存
          </button>
          <button
            type="button"
            onClick={handleQuickLoad}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              backgroundColor: '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            快讀
          </button>
          {onExit && (
            <button
              type="button"
              onClick={onExit}
              style={{
                padding: '4px 12px',
                borderRadius: 6,
                backgroundColor: '#f43f5e',
                color: '#0f172a',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                marginLeft: 6,
              }}
            >
              返回編輯器
            </button>
          )}
        </div>
      </div>

      {/* Main 16:9 Stage Viewport */}
      <div
        ref={outerRef}
        onClick={advance}
        onWheel={(e) => {
          if (e.deltaY < -20) rollback();
        }}
        style={{
          flex: 1,
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          overflow: 'hidden',
          padding: 16,
          cursor: 'pointer',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: designW * scale,
            height: designH * scale,
            backgroundColor: '#000',
            overflow: 'hidden',
            boxShadow: '0 25px 60px rgba(0,0,0,0.75)',
          }}
        >
          <div
            style={{
              width: designW,
              height: designH,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              position: 'relative',
            }}
          >
            <div ref={pixiHostRef} style={{ position: 'absolute', inset: 0 }} />
            <div style={{ position: 'absolute', inset: 0, zIndex: 20 }}>
              <UiLayerRenderer
                screen={activeScreen}
                theme={bundle.uiTheme}
                snapshot={displaySnapshot}
                designWidth={designW}
                designHeight={designH}
                onAction={handleUiAction}
              />
            </div>

            {finished && (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: 'absolute',
                  inset: 0,
                  zIndex: 50,
                  backgroundColor: 'rgba(2, 6, 23, 0.78)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 28,
                }}
              >
                <div style={{ fontSize: 56, fontWeight: 800, color: '#f8fafc' }}>
                  — 本場景試玩結束 —
                </div>
                <div style={{ display: 'flex', gap: 20 }}>
                  <button
                    type="button"
                    onClick={() => {
                      setFinished(false);
                      setCursor(initialStop);
                      setHistory(initialStop ? [initialStop] : []);
                    }}
                    style={{
                      padding: '16px 36px',
                      fontSize: 28,
                      borderRadius: 12,
                      backgroundColor: '#38bdf8',
                      color: '#0f172a',
                      fontWeight: 700,
                      border: 'none',
                      cursor: 'pointer',
                    }}
                  >
                    重新試玩
                  </button>
                  {onExit && (
                    <button
                      type="button"
                      onClick={onExit}
                      style={{
                        padding: '16px 36px',
                        fontSize: 28,
                        borderRadius: 12,
                        backgroundColor: '#334155',
                        color: '#f8fafc',
                        fontWeight: 700,
                        border: 'none',
                        cursor: 'pointer',
                      }}
                    >
                      返回編輯器
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Toast Notification */}
        {toast && (
          <div
            style={{
              position: 'absolute',
              top: 24,
              left: '50%',
              transform: 'translateX(-50%)',
              backgroundColor: 'rgba(15, 23, 42, 0.92)',
              border: '1px solid #38bdf8',
              color: '#e0f2fe',
              padding: '8px 18px',
              borderRadius: 999,
              fontSize: 13,
              zIndex: 60,
            }}
          >
            {toast}
          </div>
        )}

        {/* Backlog Modal */}
        {showBacklog && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              inset: 24,
              backgroundColor: 'rgba(15, 23, 42, 0.95)',
              border: '1px solid #334155',
              borderRadius: 16,
              padding: 24,
              zIndex: 70,
              display: 'flex',
              flexDirection: 'column',
              color: '#f8fafc',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 16,
              }}
            >
              <strong style={{ fontSize: 18 }}>對話歷史紀錄 (Backlog)</strong>
              <button
                type="button"
                onClick={() => setShowBacklog(false)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 8,
                  backgroundColor: '#334155',
                  color: '#f8fafc',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                關閉
              </button>
            </div>
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
              {backlogEntries.map((item, i) => (
                <div
                  key={`${item.blockId}_${i}`}
                  style={{
                    paddingBottom: 12,
                    borderBottom: '1px solid #1e293b',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: item.speakerColor, marginBottom: 4 }}>
                    {item.speakerName}
                  </div>
                  <div style={{ fontSize: 15, color: '#e2e8f0', lineHeight: 1.6 }}>{item.text}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
