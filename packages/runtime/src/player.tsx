import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChoiceOption, TransitionEffect, VnProjectBundle } from '@vn-engine/schema';
import { VnAudioManager } from './audio.js';
import { useLoadProjectFonts } from './fonts.js';
import { PixiStageRenderer } from './stage.js';
import { reconstructStageState, type StageSnapshot } from './state.js';
import { StoryTreeModal } from './story-tree-modal.js';
import { UiLayerRenderer } from './ui-renderer.js';

export interface VnPlayerProps {
  bundle: VnProjectBundle;
  initialSceneId?: string;
  initialBlockId?: string | null;
  /** When true, launches into the Title Screen first instead of jumping straight into a scene */
  startAtTitle?: boolean;
  onExit?: () => void;
}

interface BacklogEntry {
  sceneId: string;
  blockId: string;
  speakerName: string;
  speakerColor: string;
  text: string;
}

const SAVE_SLOT_COUNT = 6;

interface SaveSlotData {
  slotId: number;
  sceneId: string;
  sceneTitle: string;
  blockId: string;
  speakerName: string;
  dialoguePreview: string;
  vars: Record<string, string | number | boolean>;
  thumbnail: string | null;
  savedAt: string;
}

interface PlayerSettings {
  bgmVolume: number;
  voiceVolume: number;
  seVolume: number;
  textSpeedMs: number;
  autoPlayDelayMs: number;
}

const DEFAULT_PLAYER_SETTINGS: PlayerSettings = {
  bgmVolume: 0.7,
  voiceVolume: 1.0,
  seVolume: 0.85,
  textSpeedMs: 28,
  autoPlayDelayMs: 1600,
};

interface ActiveTransition {
  effect: TransitionEffect;
  durationMs: number;
  key: number;
}

function findNextStopBlockId(
  bundle: VnProjectBundle,
  sceneId: string,
  startIndex: number
): {
  sceneId: string;
  blockId: string;
  transition?: { effect: TransitionEffect; durationMs: number };
} | null {
  let curSceneId = sceneId;
  let idx = startIndex;
  let safety = 0;
  let pendingTransition: { effect: TransitionEffect; durationMs: number } | undefined;

  while (safety < 64) {
    safety++;
    const scene = bundle.scenes[curSceneId];
    if (!scene) return null;

    for (let i = idx; i < scene.blocks.length; i++) {
      const b = scene.blocks[i];
      if (b.type === 'transition') {
        pendingTransition = { effect: b.effect, durationMs: b.durationMs };
      }
      if (b.type === 'dialogue' || b.type === 'choice') {
        return { sceneId: curSceneId, blockId: b.id, transition: pendingTransition };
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
  startAtTitle = false,
  onExit,
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const pixiHostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<PixiStageRenderer | null>(null);
  const [scale, setScale] = useState(0.5);

  const designW = bundle.project.resolution.width;
  const designH = bundle.project.resolution.height;

  useLoadProjectFonts(bundle.fonts);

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

  const [isOnTitle, setIsOnTitle] = useState(startAtTitle);
  const [cursor, setCursor] = useState<{ sceneId: string; blockId: string } | null>(initialStop);
  const [history, setHistory] = useState<{ sceneId: string; blockId: string }[]>(
    initialStop ? [initialStop] : []
  );
  const [vars, setVars] = useState<Record<string, string | number | boolean>>(() =>
    Object.fromEntries(bundle.project.variables.map((v) => [v.id, v.defaultValue]))
  );

  const [typedCount, setTypedCount] = useState(0);
  const [autoPlay, setAutoPlay] = useState(false);
  const [skipMode, setSkipMode] = useState(false);
  const [muted, setMuted] = useState(false);
  const [showBacklog, setShowBacklog] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showStoryTree, setShowStoryTree] = useState(false);
  const [saveModalMode, setSaveModalMode] = useState<'save' | 'load' | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [activeTransition, setActiveTransition] = useState<ActiveTransition | null>(() =>
    !startAtTitle && initialStop?.transition
      ? { ...initialStop.transition, key: 1 }
      : null
  );
  const [finished, setFinished] = useState(!startAtTitle && initialStop === null);
  const audioRef = useRef<VnAudioManager | null>(null);

  const triggerTransition = useCallback(
    (t?: { effect: TransitionEffect; durationMs: number }) => {
      if (!t) return;
      setActiveTransition({ ...t, key: Date.now() });
    },
    []
  );

  useEffect(() => {
    if (!activeTransition) return;
    const timer = window.setTimeout(() => {
      setActiveTransition((cur) => (cur?.key === activeTransition.key ? null : cur));
    }, activeTransition.durationMs + 40);
    return () => window.clearTimeout(timer);
  }, [activeTransition]);

  const progressStorageKey = `vn_progress_${bundle.project.id}`;
  const [unlockedSceneIds, setUnlockedSceneIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(progressStorageKey);
      const parsed = raw ? (JSON.parse(raw) as unknown) : [];
      return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    if (isOnTitle || !cursor?.sceneId) return;
    setUnlockedSceneIds((prev) => {
      if (prev.includes(cursor.sceneId)) return prev;
      const next = [...prev, cursor.sceneId];
      try {
        localStorage.setItem(progressStorageKey, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, [isOnTitle, cursor?.sceneId, progressStorageKey]);

  const settingsStorageKey = `vn_settings_${bundle.project.id}`;
  const [settings, setSettings] = useState<PlayerSettings>(() => {
    try {
      const raw = localStorage.getItem(settingsStorageKey);
      return raw
        ? { ...DEFAULT_PLAYER_SETTINGS, ...(JSON.parse(raw) as Partial<PlayerSettings>) }
        : DEFAULT_PLAYER_SETTINGS;
    } catch {
      return DEFAULT_PLAYER_SETTINGS;
    }
  });

  const updateSettings = useCallback(
    (patch: Partial<PlayerSettings>) => {
      setSettings((prev) => {
        const next = { ...prev, ...patch };
        try {
          localStorage.setItem(settingsStorageKey, JSON.stringify(next));
        } catch {
          // Ignore storage quota errors for settings
        }
        return next;
      });
    },
    [settingsStorageKey]
  );

  const slotsStorageKey = `vn_saves_${bundle.project.id}`;
  const [saveSlots, setSaveSlots] = useState<Record<number, SaveSlotData>>(() => {
    try {
      const raw = localStorage.getItem(slotsStorageKey);
      return raw ? (JSON.parse(raw) as Record<number, SaveSlotData>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    const manager = new VnAudioManager();
    manager.setChannelVolume('bgm', settings.bgmVolume);
    manager.setChannelVolume('voice', settings.voiceVolume);
    manager.setChannelVolume('se', settings.seVolume);
    audioRef.current = manager;
    return () => {
      manager.destroy();
      audioRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    audioRef.current?.setChannelVolume('bgm', settings.bgmVolume);
    audioRef.current?.setChannelVolume('voice', settings.voiceVolume);
    audioRef.current?.setChannelVolume('se', settings.seVolume);
  }, [settings.bgmVolume, settings.voiceVolume, settings.seVolume]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 1800);
    return () => window.clearTimeout(t);
  }, [toast]);

  // Compute full stage snapshot at current cursor (or clean Title backdrop when on Title Screen)
  const rawSnapshot: StageSnapshot = useMemo(() => {
    if (isOnTitle) {
      const startScene = bundle.scenes[bundle.project.startSceneId];
      const firstBgBlock = startScene?.blocks.find((b) => b.type === 'scene_setup' && b.bg?.asset);
      const titleBg =
        (firstBgBlock?.type === 'scene_setup' ? firstBgBlock.bg?.asset : null) ??
        bundle.backgrounds[0]?.asset ??
        null;
      return {
        backgroundAsset: titleBg,
        bgmAsset: null,
        characters: [],
        dialogue: null,
        choices: null,
      };
    }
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
  }, [bundle, cursor, isOnTitle]);

  const fullText = rawSnapshot.dialogue?.text ?? '';
  const isTyping = !isOnTitle && rawSnapshot.dialogue !== null && typedCount < fullText.length;

  // Reset typewriter and trigger Voice/SE when cursor changes
  useEffect(() => {
    if (isOnTitle) return;
    setTypedCount(0);
    audioRef.current?.playVoice(rawSnapshot.dialogue?.voice);
    audioRef.current?.playSe(rawSnapshot.dialogue?.se);
  }, [cursor?.sceneId, cursor?.blockId, isOnTitle]);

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
    if (settings.textSpeedMs <= 0) {
      setTypedCount(fullText.length);
      return;
    }
    const timer = window.setTimeout(() => {
      setTypedCount((c) => Math.min(fullText.length, c + 1));
    }, settings.textSpeedMs);
    return () => window.clearTimeout(timer);
  }, [isTyping, typedCount, fullText.length, settings.textSpeedMs]);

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
    if (isOnTitle || showBacklog || showSettings || showStoryTree || saveModalMode || finished || !cursor) return;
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
      setSkipMode(false);
      return;
    }

    setCursor({ sceneId: nextStop.sceneId, blockId: nextStop.blockId });
    setHistory((prev) => [...prev, { sceneId: nextStop.sceneId, blockId: nextStop.blockId }]);
    triggerTransition(nextStop.transition);
  }, [
    isOnTitle,
    showBacklog,
    showSettings,
    showStoryTree,
    saveModalMode,
    finished,
    cursor,
    rawSnapshot.choices,
    isTyping,
    fullText.length,
    bundle,
    triggerTransition,
  ]);

  const rollback = useCallback(() => {
    if (isOnTitle || history.length <= 1) return;
    setAutoPlay(false);
    setSkipMode(false);
    setFinished(false);
    const nextHist = history.slice(0, -1);
    setHistory(nextHist);
    setCursor(nextHist[nextHist.length - 1]);
  }, [isOnTitle, history]);

  // Auto-play timer
  useEffect(() => {
    if (!autoPlay || skipMode || isTyping || finished || showBacklog || showSettings || showStoryTree || saveModalMode) return;
    if (rawSnapshot.choices && rawSnapshot.choices.length > 0) return;
    const t = window.setTimeout(() => advance(), settings.autoPlayDelayMs);
    return () => window.clearTimeout(t);
  }, [
    autoPlay,
    skipMode,
    isTyping,
    finished,
    showBacklog,
    showSettings,
    showStoryTree,
    saveModalMode,
    rawSnapshot.choices,
    advance,
    settings.autoPlayDelayMs,
  ]);

  // Fast-forward (Skip) timer
  useEffect(() => {
    if (!skipMode || isOnTitle || finished || showBacklog || showSettings || showStoryTree || saveModalMode) return;
    if (rawSnapshot.choices && rawSnapshot.choices.length > 0) {
      setSkipMode(false);
      return;
    }
    if (isTyping) {
      setTypedCount(fullText.length);
      return;
    }
    const t = window.setTimeout(() => advance(), 85);
    return () => window.clearTimeout(t);
  }, [
    skipMode,
    isOnTitle,
    isTyping,
    finished,
    showBacklog,
    showSettings,
    showStoryTree,
    saveModalMode,
    rawSnapshot.choices,
    fullText.length,
    advance,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showStoryTree) setShowStoryTree(false);
        else if (showSettings) setShowSettings(false);
        else if (saveModalMode) setSaveModalMode(null);
        else if (showBacklog) setShowBacklog(false);
        else onExit?.();
      } else if (saveModalMode || showSettings || showStoryTree) {
        return;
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
  }, [advance, rollback, showBacklog, showSettings, showStoryTree, saveModalMode, onExit]);

  const buildSavePayload = (slotId: number): SaveSlotData | null => {
    if (!cursor) return null;
    const sceneTitle = bundle.scenes[cursor.sceneId]?.title ?? cursor.sceneId;
    const preview = (rawSnapshot.dialogue?.text ?? '（場景畫面）').slice(0, 36);
    const thumbnail = rendererRef.current?.captureThumbnail(320, 180) ?? null;
    return {
      slotId,
      sceneId: cursor.sceneId,
      sceneTitle,
      blockId: cursor.blockId,
      speakerName: rawSnapshot.dialogue?.speakerName ?? '',
      dialoguePreview: preview,
      vars,
      thumbnail,
      savedAt: new Date().toLocaleString(),
    };
  };

  const persistSlots = (next: Record<number, SaveSlotData>) => {
    setSaveSlots(next);
    try {
      localStorage.setItem(slotsStorageKey, JSON.stringify(next));
    } catch {
      showToast('瀏覽器儲存空間不足，請刪除舊存檔');
    }
  };

  const handleSaveToSlot = (slotId: number) => {
    if (isOnTitle) {
      showToast('標題畫面無法存檔');
      return;
    }
    const payload = buildSavePayload(slotId);
    if (!payload) return;
    persistSlots({ ...saveSlots, [slotId]: payload });
    showToast(`已存檔至欄位 ${String(slotId).padStart(2, '0')}`);
  };

  const handleStartNewGame = () => {
    const startStop = findNextStopBlockId(bundle, bundle.project.startSceneId, 0);
    setVars(Object.fromEntries(bundle.project.variables.map((v) => [v.id, v.defaultValue])));
    setAutoPlay(false);
    setShowBacklog(false);
    setShowSettings(false);
    setShowStoryTree(false);
    setSaveModalMode(null);
    setIsOnTitle(false);
    if (!startStop) {
      setCursor(null);
      setHistory([]);
      setFinished(true);
      return;
    }
    setFinished(false);
    setCursor({ sceneId: startStop.sceneId, blockId: startStop.blockId });
    setHistory([{ sceneId: startStop.sceneId, blockId: startStop.blockId }]);
    triggerTransition(startStop.transition);
  };

  const handleLoadFromSlot = (slotId: number) => {
    const data = saveSlots[slotId];
    if (!data) {
      showToast('此存檔欄位為空');
      return;
    }
    setVars(data.vars ?? {});
    setIsOnTitle(false);
    setFinished(false);
    setCursor({ sceneId: data.sceneId, blockId: data.blockId });
    setHistory([{ sceneId: data.sceneId, blockId: data.blockId }]);
    setSaveModalMode(null);
    showToast(`已讀取欄位 ${String(slotId).padStart(2, '0')}`);
  };

  const handleDeleteSlot = (slotId: number) => {
    const next = { ...saveSlots };
    delete next[slotId];
    persistSlots(next);
    showToast(`已刪除欄位 ${String(slotId).padStart(2, '0')}`);
  };

  const saveKey = `vn_quicksave_${bundle.project.id}`;

  const handleQuickSave = () => {
    if (isOnTitle) {
      showToast('標題畫面無法存檔');
      return;
    }
    const payload = buildSavePayload(0);
    if (!payload) return;
    localStorage.setItem(saveKey, JSON.stringify(payload));
    showToast(`已快速存檔 (${new Date().toLocaleTimeString()})`);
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
      setIsOnTitle(false);
      setFinished(false);
      setCursor({ sceneId: parsed.sceneId, blockId: parsed.blockId });
      setHistory([{ sceneId: parsed.sceneId, blockId: parsed.blockId }]);
      showToast(`已讀取快存 (${parsed.savedAt})`);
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
    setCursor({ sceneId: nextStop.sceneId, blockId: nextStop.blockId });
    setHistory((prev) => [...prev, { sceneId: nextStop.sceneId, blockId: nextStop.blockId }]);
    triggerTransition(nextStop.transition);
  };

  const handleUiAction = (actionType: string, target?: string) => {
    if (actionType === 'start_game') {
      setSkipMode(false);
      handleStartNewGame();
    } else if (actionType === 'next_line') {
      setSkipMode(false);
      advance();
    } else if (actionType === 'toggle_auto_play') {
      setSkipMode(false);
      setAutoPlay((v) => {
        showToast(!v ? '已開啟自動播放 (AUTO)' : '已關閉自動播放');
        return !v;
      });
    } else if (actionType === 'toggle_skip') {
      setAutoPlay(false);
      setSkipMode((v) => {
        showToast(!v ? '已開啟快進 (SKIP)' : '已關閉快進');
        return !v;
      });
    } else if (actionType === 'quick_save') handleQuickSave();
    else if (actionType === 'quick_load') handleQuickLoad();
    else if (actionType === 'open_save_load' || (actionType === 'open_screen' && target === 'save_load')) {
      setShowBacklog(false);
      setShowSettings(false);
      setShowStoryTree(false);
      setSaveModalMode(isOnTitle ? 'load' : 'save');
    } else if (actionType === 'open_settings' || (actionType === 'open_screen' && target === 'settings')) {
      setShowBacklog(false);
      setShowStoryTree(false);
      setSaveModalMode(null);
      setShowSettings(true);
    } else if (actionType === 'open_story_tree' || (actionType === 'open_screen' && target === 'story_tree')) {
      setShowBacklog(false);
      setShowSettings(false);
      setSaveModalMode(null);
      setShowStoryTree(true);
    } else if (actionType === 'open_screen' && target === 'backlog') {
      setShowSettings(false);
      setShowStoryTree(false);
      setSaveModalMode(null);
      setShowBacklog(true);
    } else if (actionType === 'open_screen' && target === 'title') {
      setAutoPlay(false);
      setSkipMode(false);
      setShowBacklog(false);
      setShowSettings(false);
      setShowStoryTree(false);
      setSaveModalMode(null);
      setIsOnTitle(true);
    } else if (actionType === 'close_screen') {
      setShowSettings(false);
      setShowStoryTree(false);
      setSaveModalMode(null);
      setShowBacklog(false);
    } else if (actionType === 'select_choice' && rawSnapshot.choices) {
      const chosen =
        rawSnapshot.choices.find((c) => c.jumpToSceneId === target) ?? rawSnapshot.choices[0];
      if (chosen) handleSelectChoice(chosen);
    } else if (actionType === 'quit_game') {
      onExit?.();
    }
  };

  const activeScreen = isOnTitle
    ? bundle.uiScreens.title
    : rawSnapshot.choices && rawSnapshot.choices.length > 0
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
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <strong style={{ color: '#34d399' }}>▶ 試玩</strong>
          <span
            title="點擊畫面／Space 推進 · 滾輪上滑／L 對話紀錄 · ↑ 回滾 · Esc 退出"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 18,
              height: 18,
              borderRadius: 999,
              border: '1px solid #334155',
              color: '#94a3b8',
              fontSize: 11,
              cursor: 'help',
            }}
          >
            ?
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            title="標題畫面"
            onClick={() => {
              setAutoPlay(false);
              setShowBacklog(false);
              setShowSettings(false);
              setShowStoryTree(false);
              setSaveModalMode(null);
              setIsOnTitle((v) => !v);
            }}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: isOnTitle ? '#7c3aed' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            🏠
          </button>
          <button
            type="button"
            title={muted ? '取消靜音' : '靜音'}
            onClick={() => setMuted((m) => !m)}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: muted ? '#b91c1c' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            {muted ? '🔇' : '🔊'}
          </button>
          <button
            type="button"
            title="回滾上一句 (↑)"
            onClick={rollback}
            disabled={history.length <= 1}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: '#1e293b',
              color: history.length <= 1 ? '#475569' : '#e2e8f0',
              border: 'none',
              cursor: history.length <= 1 ? 'not-allowed' : 'pointer',
            }}
          >
            ↩
          </button>
          <button
            type="button"
            title="對話紀錄 (L)"
            onClick={() => {
              setShowSettings(false);
              setShowStoryTree(false);
              setSaveModalMode(null);
              setShowBacklog((v) => !v);
            }}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: showBacklog ? '#0284c7' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            📜
          </button>
          <button
            type="button"
            title={autoPlay ? '關閉自動播放 (AUTO)' : '開啟自動播放 (AUTO)'}
            onClick={() => {
              setSkipMode(false);
              setAutoPlay((v) => !v);
            }}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: autoPlay ? '#059669' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            AUTO
          </button>
          <button
            type="button"
            title={skipMode ? '關閉快進 (SKIP)' : '開啟快進 (SKIP)'}
            onClick={() => {
              setAutoPlay(false);
              setSkipMode((v) => !v);
            }}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: skipMode ? '#d97706' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
              fontWeight: 700,
              fontSize: 11,
            }}
          >
            SKIP
          </button>
          <button
            type="button"
            title="存檔介面"
            onClick={() => {
              setShowBacklog(false);
              setShowSettings(false);
              setShowStoryTree(false);
              setSaveModalMode((m) => (m === 'save' ? null : 'save'));
            }}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: saveModalMode === 'save' ? '#e11d48' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            💾
          </button>
          <button
            type="button"
            title="讀檔介面"
            onClick={() => {
              setShowBacklog(false);
              setShowSettings(false);
              setShowStoryTree(false);
              setSaveModalMode((m) => (m === 'load' ? null : 'load'));
            }}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: saveModalMode === 'load' ? '#0284c7' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            📂
          </button>
          <button
            type="button"
            title="快速存檔 (Q.SAVE)"
            onClick={handleQuickSave}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            Q.S
          </button>
          <button
            type="button"
            title="快速讀檔 (Q.LOAD)"
            onClick={handleQuickLoad}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
              fontSize: 11,
              fontWeight: 600,
            }}
          >
            Q.L
          </button>
          <button
            type="button"
            title="劇情樹狀圖"
            onClick={() => {
              setShowBacklog(false);
              setShowSettings(false);
              setSaveModalMode(null);
              setShowStoryTree((v) => !v);
            }}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: showStoryTree ? '#0d9488' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            🌳
          </button>
          <button
            type="button"
            title="系統設定"
            onClick={() => {
              setShowBacklog(false);
              setShowStoryTree(false);
              setSaveModalMode(null);
              setShowSettings((v) => !v);
            }}
            style={{
              padding: '4px 8px',
              borderRadius: 6,
              backgroundColor: showSettings ? '#6366f1' : '#1e293b',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
            }}
          >
            ⚙️
          </button>
          {onExit && (
            <button
              type="button"
              title="返回編輯器 (Esc)"
              onClick={onExit}
              style={{
                padding: '4px 10px',
                borderRadius: 6,
                backgroundColor: '#f43f5e',
                color: '#0f172a',
                fontWeight: 700,
                border: 'none',
                cursor: 'pointer',
                marginLeft: 4,
              }}
            >
              ✕
            </button>
          )}
        </div>
      </div>

      {/* Main 16:9 Stage Viewport */}
      <div
        ref={outerRef}
        onClick={advance}
        onWheel={(e) => {
          if (
            e.deltaY < -20 &&
            !isOnTitle &&
            !showBacklog &&
            !saveModalMode &&
            !showSettings &&
            !showStoryTree
          ) {
            setShowBacklog(true);
          }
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
        <style>{`
          @keyframes vnTransFade {
            0% { opacity: 1; }
            100% { opacity: 0; }
          }
          @keyframes vnTransFlash {
            0% { opacity: 0; }
            25% { opacity: 1; }
            100% { opacity: 0; }
          }
          @keyframes vnTransWipeLeft {
            0% { transform: scaleX(1); }
            100% { transform: scaleX(0); }
          }
          @keyframes vnTransWipeRight {
            0% { transform: scaleX(1); }
            100% { transform: scaleX(0); }
          }
          @keyframes vnTransZoomIn {
            0% { transform: scale(1.12); }
            100% { transform: scale(1); }
          }
          @keyframes vnTransShake {
            0%, 100% { transform: translate(0, 0); }
            15% { transform: translate(-18px, 6px); }
            30% { transform: translate(16px, -8px); }
            45% { transform: translate(-12px, -6px); }
            60% { transform: translate(10px, 6px); }
            75% { transform: translate(-6px, 3px); }
          }
        `}</style>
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
            <div
              style={{
                position: 'absolute',
                inset: 0,
                animation:
                  activeTransition?.effect === 'zoom_in'
                    ? `vnTransZoomIn ${activeTransition.durationMs}ms ease-out forwards`
                    : activeTransition?.effect === 'shake'
                      ? `vnTransShake ${activeTransition.durationMs}ms ease-in-out forwards`
                      : undefined,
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
                  onButtonClickSe={() => audioRef.current?.playSe(bundle.uiTheme.buttonClickSe)}
                />
              </div>
            </div>

            {activeTransition &&
              activeTransition.effect !== 'zoom_in' &&
              activeTransition.effect !== 'shake' && (
                <div
                  key={`trans_overlay_${activeTransition.key}`}
                  style={{
                    position: 'absolute',
                    inset: 0,
                    zIndex: 45,
                    pointerEvents: 'none',
                    backgroundColor:
                      activeTransition.effect === 'fade_white' ||
                      activeTransition.effect === 'flash_white'
                        ? '#ffffff'
                        : '#000000',
                    transformOrigin:
                      activeTransition.effect === 'wipe_left'
                        ? 'left center'
                        : activeTransition.effect === 'wipe_right'
                          ? 'right center'
                          : 'center center',
                    animation:
                      activeTransition.effect === 'flash_white'
                        ? `vnTransFlash ${activeTransition.durationMs}ms ease-out forwards`
                        : activeTransition.effect === 'wipe_left'
                          ? `vnTransWipeLeft ${activeTransition.durationMs}ms ease-in-out forwards`
                          : activeTransition.effect === 'wipe_right'
                            ? `vnTransWipeRight ${activeTransition.durationMs}ms ease-in-out forwards`
                            : `vnTransFade ${activeTransition.durationMs}ms ease-out forwards`,
                  }}
                />
              )}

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

        {/* 6-Slot Thumbnail Save / Load Modal */}
        {saveModalMode && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              inset: 24,
              backgroundColor: 'rgba(15, 23, 42, 0.96)',
              border: '1px solid #334155',
              borderRadius: 16,
              padding: 24,
              zIndex: 75,
              display: 'flex',
              flexDirection: 'column',
              color: '#f8fafc',
              cursor: 'default',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 18,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => setSaveModalMode('save')}
                  style={{
                    padding: '6px 16px',
                    borderRadius: 8,
                    border: 'none',
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: 'pointer',
                    backgroundColor: saveModalMode === 'save' ? '#f43f5e' : '#1e293b',
                    color: saveModalMode === 'save' ? '#0f172a' : '#cbd5e1',
                  }}
                >
                  存檔 (SAVE)
                </button>
                <button
                  type="button"
                  onClick={() => setSaveModalMode('load')}
                  style={{
                    padding: '6px 16px',
                    borderRadius: 8,
                    border: 'none',
                    fontWeight: 700,
                    fontSize: 14,
                    cursor: 'pointer',
                    backgroundColor: saveModalMode === 'load' ? '#38bdf8' : '#1e293b',
                    color: saveModalMode === 'load' ? '#0f172a' : '#cbd5e1',
                  }}
                >
                  讀檔 (LOAD)
                </button>
                <span style={{ fontSize: 12, color: '#94a3b8', marginLeft: 8 }}>
                  {saveModalMode === 'save'
                    ? '點擊任一欄位即可擷取目前畫面縮圖並存檔'
                    : '點擊已有紀錄的欄位立即讀取'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSaveModalMode(null)}
                style={{
                  padding: '6px 14px',
                  borderRadius: 8,
                  backgroundColor: '#334155',
                  color: '#f8fafc',
                  border: 'none',
                  cursor: 'pointer',
                }}
              >
                關閉 (Esc)
              </button>
            </div>

            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                gap: 16,
                alignContent: 'start',
              }}
            >
              {Array.from({ length: SAVE_SLOT_COUNT }, (_, idx) => {
                const slotId = idx + 1;
                const data = saveSlots[slotId];
                const isClickable = saveModalMode === 'save' || Boolean(data);

                return (
                  <div
                    key={slotId}
                    onClick={() => {
                      if (saveModalMode === 'save') handleSaveToSlot(slotId);
                      else if (data) handleLoadFromSlot(slotId);
                    }}
                    style={{
                      borderRadius: 12,
                      border: data
                        ? '1px solid rgba(148, 163, 184, 0.35)'
                        : '1px dashed rgba(100, 116, 139, 0.5)',
                      backgroundColor: '#0f172a',
                      overflow: 'hidden',
                      cursor: isClickable ? 'pointer' : 'not-allowed',
                      opacity: saveModalMode === 'load' && !data ? 0.5 : 1,
                      display: 'flex',
                      flexDirection: 'column',
                    }}
                  >
                    {/* 16:9 Thumbnail Area */}
                    <div
                      style={{
                        position: 'relative',
                        width: '100%',
                        aspectRatio: '16 / 9',
                        backgroundColor: '#020617',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        overflow: 'hidden',
                      }}
                    >
                      {data?.thumbnail ? (
                        <img
                          src={data.thumbnail}
                          alt={`Slot ${slotId}`}
                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                        />
                      ) : (
                        <span style={{ fontSize: 12, color: '#475569' }}>
                          {data ? '無縮圖' : '空白存檔槽'}
                        </span>
                      )}
                      <span
                        style={{
                          position: 'absolute',
                          top: 8,
                          left: 8,
                          padding: '2px 8px',
                          borderRadius: 6,
                          backgroundColor: 'rgba(2, 6, 23, 0.8)',
                          color: '#38bdf8',
                          fontSize: 11,
                          fontWeight: 700,
                        }}
                      >
                        SLOT {String(slotId).padStart(2, '0')}
                      </span>
                      {data && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteSlot(slotId);
                          }}
                          style={{
                            position: 'absolute',
                            top: 8,
                            right: 8,
                            padding: '2px 8px',
                            borderRadius: 6,
                            backgroundColor: 'rgba(15, 23, 42, 0.85)',
                            color: '#fda4af',
                            fontSize: 11,
                            border: '1px solid rgba(244, 63, 94, 0.4)',
                            cursor: 'pointer',
                          }}
                        >
                          刪除
                        </button>
                      )}
                    </div>

                    {/* Slot Metadata */}
                    <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 600,
                          color: data ? '#f8fafc' : '#64748b',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {data ? data.sceneTitle : '— 尚無存檔資料 —'}
                      </div>
                      <div
                        style={{
                          fontSize: 12,
                          color: '#94a3b8',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {data
                          ? `${data.speakerName ? `${data.speakerName}：` : ''}${data.dialoguePreview}`
                          : '點擊此處建立新存檔'}
                      </div>
                      <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                        {data ? data.savedAt : ''}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* System Settings Modal */}
        {showSettings && (
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'absolute',
              inset: 24,
              backgroundColor: 'rgba(15, 23, 42, 0.96)',
              border: '1px solid #334155',
              borderRadius: 16,
              padding: 24,
              zIndex: 80,
              display: 'flex',
              flexDirection: 'column',
              color: '#f8fafc',
              cursor: 'default',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginBottom: 20,
                paddingBottom: 14,
                borderBottom: '1px solid #1e293b',
              }}
            >
              <strong style={{ fontSize: 18 }}>⚙️ 系統設定 (System Settings)</strong>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <button
                  type="button"
                  onClick={() => {
                    setMuted(false);
                    updateSettings(DEFAULT_PLAYER_SETTINGS);
                    showToast('已恢復預設系統設定');
                  }}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 8,
                    backgroundColor: '#1e293b',
                    color: '#cbd5e1',
                    border: '1px solid #334155',
                    cursor: 'pointer',
                    fontSize: 13,
                  }}
                >
                  恢復預設值
                </button>
                <button
                  type="button"
                  onClick={() => setShowSettings(false)}
                  style={{
                    padding: '6px 14px',
                    borderRadius: 8,
                    backgroundColor: '#334155',
                    color: '#f8fafc',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 13,
                  }}
                >
                  關閉 (Esc)
                </button>
              </div>
            </div>

            <div
              style={{
                flex: 1,
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: 24,
                alignContent: 'start',
                maxWidth: 920,
                width: '100%',
                margin: '0 auto',
              }}
            >
              {/* Audio Section */}
              <div
                style={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #1e293b',
                  borderRadius: 12,
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 15, color: '#38bdf8' }}>🔊 音訊設定</strong>
                  <button
                    type="button"
                    onClick={() => setMuted((m) => !m)}
                    style={{
                      padding: '4px 12px',
                      borderRadius: 6,
                      backgroundColor: muted ? '#b91c1c' : '#1e293b',
                      color: '#f8fafc',
                      border: '1px solid #334155',
                      cursor: 'pointer',
                      fontSize: 12,
                    }}
                  >
                    {muted ? '🔇 已靜音' : '🔊 正常播放'}
                  </button>
                </div>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#cbd5e1' }}>背景音樂 (BGM)</span>
                    <span style={{ color: '#94a3b8' }}>{Math.round(settings.bgmVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settings.bgmVolume * 100)}
                    onChange={(e) => updateSettings({ bgmVolume: Number(e.target.value) / 100 })}
                    style={{ width: '100%', accentColor: '#38bdf8' }}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#cbd5e1' }}>角色語音 (Voice)</span>
                    <span style={{ color: '#94a3b8' }}>{Math.round(settings.voiceVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settings.voiceVolume * 100)}
                    onChange={(e) => updateSettings({ voiceVolume: Number(e.target.value) / 100 })}
                    style={{ width: '100%', accentColor: '#38bdf8' }}
                  />
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#cbd5e1' }}>互動音效 (SE)</span>
                    <span style={{ color: '#94a3b8' }}>{Math.round(settings.seVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(settings.seVolume * 100)}
                    onChange={(e) => updateSettings({ seVolume: Number(e.target.value) / 100 })}
                    style={{ width: '100%', accentColor: '#38bdf8' }}
                  />
                </label>
              </div>

              {/* Text & Playback Section */}
              <div
                style={{
                  backgroundColor: '#0f172a',
                  border: '1px solid #1e293b',
                  borderRadius: 12,
                  padding: 18,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 16,
                }}
              >
                <strong style={{ fontSize: 15, color: '#f472b6' }}>💬 文字與播放設定</strong>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#cbd5e1' }}>文字顯示速度</span>
                    <span style={{ color: '#94a3b8' }}>
                      {settings.textSpeedMs === 0
                        ? '瞬間顯示'
                        : `${settings.textSpeedMs} ms / 字`}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={80}
                    step={4}
                    value={80 - settings.textSpeedMs}
                    onChange={(e) => updateSettings({ textSpeedMs: 80 - Number(e.target.value) })}
                    style={{ width: '100%', accentColor: '#f472b6' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748b' }}>
                    <span>慢</span>
                    <span>適中</span>
                    <span>瞬間</span>
                  </div>
                </label>

                <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: '#cbd5e1' }}>自動播放等待間隔 (AUTO)</span>
                    <span style={{ color: '#94a3b8' }}>
                      {(settings.autoPlayDelayMs / 1000).toFixed(1)} 秒
                    </span>
                  </div>
                  <input
                    type="range"
                    min={500}
                    max={4000}
                    step={100}
                    value={settings.autoPlayDelayMs}
                    onChange={(e) => updateSettings({ autoPlayDelayMs: Number(e.target.value) })}
                    style={{ width: '100%', accentColor: '#f472b6' }}
                  />
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#64748b' }}>
                    <span>0.5 秒</span>
                    <span>2.0 秒</span>
                    <span>4.0 秒</span>
                  </div>
                </label>
              </div>
            </div>
          </div>
        )}

        {/* Story Flowchart / Tree Progress Modal */}
        {showStoryTree && (
          <StoryTreeModal
            bundle={bundle}
            isOnTitle={isOnTitle}
            currentSceneId={cursor?.sceneId ?? null}
            currentBlockId={cursor?.blockId ?? null}
            history={history}
            unlockedSceneIds={unlockedSceneIds}
            onClose={() => setShowStoryTree(false)}
          />
        )}
      </div>
    </div>
  );
};
