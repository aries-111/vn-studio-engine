import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Clapperboard,
  FileText,
  FlipHorizontal2,
  GitFork,
  GripVertical,
  Image,
  ImagePlus,
  Info,
  Maximize2,
  MessageSquarePlus,
  Mic,
  MousePointerClick,
  Music,
  Play,
  Plus,
  ScrollText,
  SlidersHorizontal,
  Sparkles,
  Square,
  Trash2,
  Upload,
  User,
  UserMinus,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  Wand2,
} from 'lucide-react';
import { reconstructStageState, VnAudioManager } from '@vn-engine/runtime';
import type { AudioCategory, StageSlot, TransitionEffect } from '@vn-engine/schema';
import { importLocalAudio, importLocalImage } from '../services/projectIo';
import { useEditorStore } from '../store/editorStore';
import { ScriptImportModal } from './ScriptImportModal';
import { StageCanvas } from './StageCanvas';

const SLOTS: { key: StageSlot; label: string }[] = [
  { key: 'far-left', label: '極左' },
  { key: 'left', label: '左' },
  { key: 'center', label: '中' },
  { key: 'right', label: '右' },
  { key: 'far-right', label: '極右' },
];

const TRANSITION_OPTIONS: { value: TransitionEffect; label: string }[] = [
  { value: 'fade_black', label: '黑幕淡入淡出' },
  { value: 'fade_white', label: '白幕淡入淡出' },
  { value: 'flash_white', label: '白光閃爍' },
  { value: 'wipe_left', label: '向左擦除' },
  { value: 'wipe_right', label: '向右擦除' },
  { value: 'zoom_in', label: '鏡頭拉近' },
  { value: 'shake', label: '畫面震動' },
];

export const ScriptWorkspace: React.FC = () => {
  const [showImportModal, setShowImportModal] = useState(false);
  const [draggingBlockId, setDraggingBlockId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{
    blockId: string;
    position: 'before' | 'after';
  } | null>(null);
  const listContainerRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  const dropTargetRef = useRef<{ blockId: string; position: 'before' | 'after' } | null>(null);
  const suppressClickRef = useRef(false);
  const previewAudioRef = useRef<VnAudioManager | null>(null);

  useEffect(() => {
    const mgr = new VnAudioManager();
    previewAudioRef.current = mgr;
    return () => {
      mgr.destroy();
      previewAudioRef.current = null;
    };
  }, []);

  const {
    bundle,
    projectDir,
    activeSceneId,
    selectedBlockId,
    selectedCharacterId,
    setActiveScene,
    addScene,
    selectBlock,
    selectCharacter,
    updateBlock,
    addDialogueAfter,
    addChoiceBlock,
    addCharacterBlock,
    addCharacterExitBlock,
    addBackgroundBlock,
    addBgmBlock,
    addTransitionBlock,
    deleteBlock,
    moveBlock,
    updateCharacterPositionOnStage,
    addImportedBackground,
    deleteBackground,
    addImportedAudio,
    deleteAudioAsset,
    addCharacterWithPose,
    deleteCharacter,
    addPoseToCharacter,
    setStatusMessage,
  } = useEditorStore();

  const startCardPointerDrag = (e: React.PointerEvent, blockId: string) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('input, select, textarea, button')) return;

    const startY = e.clientY;
    let started = false;

    const computeDropTarget = (
      clientY: number
    ): { blockId: string; position: 'before' | 'after' } | null => {
      const blocks = useEditorStore.getState().bundle.scenes[activeSceneId]?.blocks ?? [];
      let closest: { blockId: string; position: 'before' | 'after'; dist: number } | null = null;

      for (const b of blocks) {
        const el = cardRefs.current.get(b.id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        const dist = Math.abs(clientY - midY);
        if (clientY >= rect.top && clientY <= rect.bottom) {
          if (b.id === blockId) return null;
          return { blockId: b.id, position: clientY < midY ? 'before' : 'after' };
        }
        if (!closest || dist < closest.dist) {
          closest = {
            blockId: b.id,
            position: clientY < midY ? 'before' : 'after',
            dist,
          };
        }
      }
      if (!closest || closest.blockId === blockId) return null;
      return { blockId: closest.blockId, position: closest.position };
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (!started) {
        if (Math.abs(moveEvent.clientY - startY) < 5) return;
        started = true;
        setDraggingBlockId(blockId);
        document.body.style.userSelect = 'none';
        document.body.style.cursor = 'grabbing';
      }

      // Auto-scroll when dragging near top/bottom edge of card list
      const container = listContainerRef.current;
      if (container) {
        const cRect = container.getBoundingClientRect();
        if (moveEvent.clientY < cRect.top + 36) {
          container.scrollTop -= 12;
        } else if (moveEvent.clientY > cRect.bottom - 36) {
          container.scrollTop += 12;
        }
      }

      const nextTarget = computeDropTarget(moveEvent.clientY);
      dropTargetRef.current = nextTarget;
      setDropTarget((prev) =>
        prev?.blockId === nextTarget?.blockId && prev?.position === nextTarget?.position
          ? prev
          : nextTarget
      );
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      document.body.style.userSelect = '';
      document.body.style.cursor = '';
      setDraggingBlockId(null);
      setDropTarget(null);
      dropTargetRef.current = null;
    };

    const onPointerUp = () => {
      if (started) {
        const finalTarget = dropTargetRef.current;
        if (finalTarget && finalTarget.blockId !== blockId) {
          moveBlock(blockId, finalTarget.blockId, finalTarget.position);
        }
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 0);
      }
      cleanup();
    };

    const onPointerCancel = () => {
      cleanup();
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
  };

  const handleImportAudio = async (category: AudioCategory) => {
    try {
      const aud = await importLocalAudio(category, projectDir);
      if (aud) {
        addImportedAudio(category, aud.label, aud.assetUrl);
        if (category === 'bgm') {
          addBgmBlock(aud.assetUrl);
        }
      }
    } catch (err) {
      setStatusMessage(`匯入音訊失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleAuditionAudio = (category: AudioCategory, asset: string) => {
    if (category === 'bgm') previewAudioRef.current?.playBgm(asset, 0.7, 200);
    else if (category === 'voice') previewAudioRef.current?.playVoice(asset);
    else previewAudioRef.current?.playSe(asset);
  };

  const handleImportBg = async () => {
    try {
      const img = await importLocalImage('bg', projectDir);
      if (img) {
        addImportedBackground(img.label, img.assetUrl);
        addBackgroundBlock(img.assetUrl);
      }
    } catch (err) {
      setStatusMessage(`匯入背景失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleImportNewCharacter = async () => {
    try {
      const img = await importLocalImage('char', projectDir);
      if (img) {
        addCharacterWithPose(img.label, '預設', img.assetUrl);
      }
    } catch (err) {
      setStatusMessage(`匯入角色立繪失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleImportPose = async (characterId: string) => {
    try {
      const img = await importLocalImage('char', projectDir);
      if (img) {
        addPoseToCharacter(characterId, img.label, img.assetUrl);
      }
    } catch (err) {
      setStatusMessage(`匯入立繪差分失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const scene = bundle.scenes[activeSceneId];

  const snapshot = useMemo(
    () =>
      scene
        ? reconstructStageState(
            scene,
            selectedBlockId,
            bundle.characters,
            bundle.project.resolution,
            bundle.project.autoFocusSpeaker
          )
        : { backgroundAsset: null, bgmAsset: null, characters: [], dialogue: null, choices: null },
    [scene, selectedBlockId, bundle.characters, bundle.project.resolution, bundle.project.autoFocusSpeaker]
  );

  const selectedBlock = scene?.blocks.find((b) => b.id === selectedBlockId) ?? null;
  const activeStageChar = snapshot.characters.find((c) => c.characterId === selectedCharacterId) ?? null;

  const activeScreen =
    snapshot.choices && snapshot.choices.length > 0
      ? bundle.uiScreens.choice
      : bundle.uiScreens.dialogue;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden">
      {/* Left Sidebar: Scenes & Assets */}
      <aside className="w-60 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0 overflow-y-auto">
        <div className="p-3 border-b border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Clapperboard className="w-3.5 h-3.5 text-rose-400" />
              場景
            </span>
            <button
              type="button"
              onClick={() => addScene()}
              title="新增場景"
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-rose-300 transition"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1">
            {Object.values(bundle.scenes).map((sc) => (
              <div
                key={sc.sceneId}
                onClick={() => setActiveScene(sc.sceneId)}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded text-xs cursor-pointer transition ${
                  sc.sceneId === activeSceneId
                    ? 'bg-rose-500/15 text-rose-300 font-medium'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span className="truncate">{sc.title}</span>
                {bundle.project.startSceneId === sc.sceneId && (
                  <span className="text-[10px] text-amber-400 shrink-0 ml-1" title="起始場景">
                    ★
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>

        <div className="p-3 border-b border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Users className="w-3.5 h-3.5 text-sky-400" />
              角色
            </span>
            <button
              type="button"
              onClick={handleImportNewCharacter}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300 transition"
              title="匯入新角色立繪"
            >
              <Upload className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1.5">
            {bundle.characters.map((ch) => (
              <div
                key={ch.id}
                className="group flex items-center gap-1 rounded bg-slate-800/70 hover:bg-slate-800 pr-1 transition"
              >
                <button
                  type="button"
                  onClick={() => addCharacterBlock(ch.id, Object.keys(ch.poses)[0] ?? 'normal')}
                  className="flex-1 flex items-center justify-between px-2.5 py-1.5 text-xs text-slate-200 min-w-0"
                  title="點擊插入角色進場"
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: ch.nameColor }}
                    />
                    <span className="truncate">{ch.name}</span>
                  </span>
                  <UserPlus className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
                <button
                  type="button"
                  onClick={() => addCharacterExitBlock(ch.id)}
                  className="p-1 rounded bg-slate-900/80 hover:bg-slate-700 text-slate-400 hover:text-amber-300 shrink-0 transition"
                  title="插入此角色離場"
                >
                  <UserMinus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => handleImportPose(ch.id)}
                  className="p-1 rounded bg-slate-900/80 hover:bg-slate-700 text-slate-300 hover:text-sky-300 shrink-0 transition"
                  title="匯入此角色的新表情／姿勢差分圖"
                >
                  <Sparkles className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => deleteCharacter(ch.id)}
                  className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-900/80 shrink-0 transition"
                  title="刪除此角色"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Image className="w-3.5 h-3.5 text-amber-400" />
              背景
            </span>
            <button
              type="button"
              onClick={handleImportBg}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 transition"
              title="匯入背景圖 (PNG / WebP / JPG)"
            >
              <ImagePlus className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="space-y-1.5">
            {bundle.backgrounds.map((bg) => (
              <div
                key={bg.id}
                className="group flex items-center gap-1 rounded bg-slate-800/70 hover:bg-slate-800 pr-1 transition"
              >
                <button
                  type="button"
                  onClick={() => addBackgroundBlock(bg.asset)}
                  className="flex-1 flex items-center gap-2 px-2 py-1.5 text-xs text-slate-200 min-w-0"
                  title="點擊切換舞台背景"
                >
                  {bg.asset ? (
                    <img
                      src={bg.asset}
                      alt={bg.label}
                      className="w-7 h-4 rounded object-cover border border-slate-700 shrink-0 bg-slate-950"
                    />
                  ) : (
                    <Image className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  )}
                  <span className="truncate">{bg.label}</span>
                </button>
                <button
                  type="button"
                  onClick={() => deleteBackground(bg.id)}
                  className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-slate-900/80 shrink-0 transition"
                  title="刪除此背景"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Audio Asset Library */}
        <div className="p-3 border-t border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Music className="w-3.5 h-3.5 text-emerald-400" />
              音訊
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => addBgmBlock(null)}
                title="插入「停止 BGM」指令"
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-amber-300 transition"
              >
                <VolumeX className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => previewAudioRef.current?.destroy()}
                title="停止試聽"
                className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-rose-300 transition"
              >
                <Square className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 mb-2">
            <button
              type="button"
              onClick={() => handleImportAudio('bgm')}
              title="匯入背景音樂 (BGM)"
              className="flex items-center justify-center gap-1 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-emerald-300 transition"
            >
              <Music className="w-3 h-3" />
              <span>BGM</span>
            </button>
            <button
              type="button"
              onClick={() => handleImportAudio('voice')}
              title="匯入角色語音 (Voice)"
              className="flex items-center justify-center gap-1 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-sky-300 transition"
            >
              <Mic className="w-3 h-3" />
              <span>語音</span>
            </button>
            <button
              type="button"
              onClick={() => handleImportAudio('se')}
              title="匯入互動音效 (SE)"
              className="flex items-center justify-center gap-1 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-amber-300 transition"
            >
              <Volume2 className="w-3 h-3" />
              <span>音效</span>
            </button>
          </div>

          {bundle.audioAssets.length === 0 ? (
            <div className="text-[11px] text-slate-600 text-center py-1">無音訊</div>
          ) : (
            <div className="space-y-1">
              {bundle.audioAssets.map((aud) => (
                <div
                  key={aud.id}
                  className="flex items-center gap-1 rounded bg-slate-800/70 px-2 py-1.5 text-xs text-slate-200"
                >
                  <button
                    type="button"
                    onClick={() => handleAuditionAudio(aud.category, aud.asset)}
                    title="試聽"
                    className="p-0.5 text-emerald-400 hover:text-emerald-300 shrink-0"
                  >
                    <Play className="w-3 h-3 fill-current" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (aud.category === 'bgm') addBgmBlock(aud.asset);
                    }}
                    title={aud.category === 'bgm' ? '點擊插入 BGM 播放指令' : '可在右側面板綁定到對白'}
                    className="flex-1 flex items-center gap-1.5 min-w-0 text-left"
                  >
                    {aud.category === 'bgm' ? (
                      <Music className="w-3 h-3 text-emerald-300 shrink-0" />
                    ) : aud.category === 'voice' ? (
                      <Mic className="w-3 h-3 text-sky-300 shrink-0" />
                    ) : (
                      <Volume2 className="w-3 h-3 text-amber-300 shrink-0" />
                    )}
                    <span className="truncate">{aud.label}</span>
                  </button>
                  {aud.category === 'bgm' && (
                    <button
                      type="button"
                      onClick={() => addBgmBlock(aud.asset)}
                      title="插入此 BGM 至劇本"
                      className="p-0.5 rounded bg-slate-900/80 hover:bg-slate-700 text-emerald-300 shrink-0 transition"
                    >
                      <Plus className="w-3 h-3" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => deleteAudioAsset(aud.id)}
                    title="刪除此音訊"
                    className="p-0.5 rounded text-slate-500 hover:text-rose-400 shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </aside>

      {/* Center: Stage Preview (top) + Card-Flow Script Editor (bottom) */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="h-[54%] min-h-[260px] border-b border-slate-800">
          <StageCanvas
            snapshot={snapshot}
            uiScreen={activeScreen}
            uiTheme={bundle.uiTheme}
            designWidth={bundle.project.resolution.width}
            designHeight={bundle.project.resolution.height}
            interactionMode="sprite"
            selectedCharacterId={selectedCharacterId}
            onSelectCharacter={selectCharacter}
            onDragCharacter={(charId, dx, dy) => {
              const target = snapshot.characters.find((c) => c.characterId === charId);
              if (!target) return;
              updateCharacterPositionOnStage(
                charId,
                {
                  offsetX: target.transform.offsetX + dx,
                  offsetY: target.transform.offsetY + dy,
                },
                false
              );
            }}
          />
        </div>

        {/* Script Card Flow */}
        <div className="flex-1 flex flex-col min-h-0 bg-slate-950">
          <div className="px-3 py-1.5 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <ScrollText className="w-3.5 h-3.5 text-rose-400" />
              <span className="font-medium">劇本</span>
              <span
                title="點擊卡片還原舞台 · 拖曳調整順序 · 按 Enter 快速新增下一句"
                className="text-slate-500 hover:text-slate-300 cursor-help"
              >
                <Info className="w-3.5 h-3.5" />
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                title="批次匯入劇本文字"
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-rose-300 transition"
              >
                <FileText className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const firstBgm = bundle.audioAssets.find((a) => a.category === 'bgm');
                  addBgmBlock(firstBgm ? firstBgm.asset : null);
                }}
                title="新增 BGM 音樂卡片"
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 transition"
              >
                <Music className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const defaultCharId =
                    selectedCharacterId ??
                    snapshot.characters[0]?.characterId ??
                    bundle.characters[0]?.id;
                  if (defaultCharId) addCharacterExitBlock(defaultCharId);
                }}
                disabled={bundle.characters.length === 0}
                title="新增人物離場"
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 disabled:opacity-30 transition"
              >
                <UserMinus className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => addTransitionBlock()}
                title="新增轉場動畫"
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-violet-300 transition"
              >
                <Wand2 className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={addChoiceBlock}
                title="新增分支選項"
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 transition"
              >
                <GitFork className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => addDialogueAfter(selectedBlockId)}
                title="新增對白"
                className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 transition"
              >
                <MessageSquarePlus className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <ScriptImportModal open={showImportModal} onClose={() => setShowImportModal(false)} />

          <div
            ref={listContainerRef}
            className="flex-1 overflow-y-auto p-3 space-y-2"
          >
            {scene?.blocks.map((block, index) => {
              const isSelected = block.id === selectedBlockId;
              const isDragging = draggingBlockId === block.id;
              const isDropBefore =
                dropTarget?.blockId === block.id && dropTarget.position === 'before';
              const isDropAfter =
                dropTarget?.blockId === block.id && dropTarget.position === 'after';
              return (
                <div
                  key={block.id}
                  ref={(el) => {
                    if (el) cardRefs.current.set(block.id, el);
                    else cardRefs.current.delete(block.id);
                  }}
                  onPointerDown={(e) => startCardPointerDrag(e, block.id)}
                  onClick={() => {
                    if (suppressClickRef.current) return;
                    selectBlock(block.id);
                  }}
                  className={`relative group rounded-lg border px-3 py-2.5 transition cursor-pointer ${
                    isDragging
                      ? 'opacity-40 border-dashed border-sky-400/70 bg-slate-900/40'
                      : isSelected
                        ? 'bg-slate-900 border-rose-400/70 ring-1 ring-rose-400/30'
                        : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  {isDropBefore && (
                    <div className="pointer-events-none absolute -top-1.5 left-2 right-2 h-0.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
                  )}
                  {isDropAfter && (
                    <div className="pointer-events-none absolute -bottom-1.5 left-2 right-2 h-0.5 rounded-full bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
                  )}
                  <div className="flex items-start gap-2.5">
                    <span
                      title="按住拖曳調整順序"
                      className="pt-0.5 text-slate-600 group-hover:text-slate-400 cursor-grab active:cursor-grabbing shrink-0"
                    >
                      <GripVertical className="w-3.5 h-3.5" />
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 pt-1 w-6 shrink-0">
                      {String(index + 1).padStart(2, '0')}
                    </span>

                    <div className="flex-1 min-w-0">
                      {block.type === 'dialogue' && (
                        <div className="space-y-1.5">
                          <div className="flex items-center gap-2">
                            <select
                              value={block.speakerId ?? ''}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => {
                                  if (b.type === 'dialogue') {
                                    b.speakerId = e.target.value || null;
                                  }
                                })
                              }
                              className="bg-slate-800 border border-slate-700 rounded px-2 py-0.5 text-xs text-slate-200"
                            >
                              <option value="">（旁白）</option>
                              {bundle.characters.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>

                            {block.speakerId && (
                              <select
                                value={block.pose ?? ''}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => {
                                    if (b.type === 'dialogue') {
                                      b.pose = e.target.value || undefined;
                                    }
                                  })
                                }
                                className="bg-slate-800 border border-slate-700 rounded px-2 py-0.5 text-xs text-slate-300"
                              >
                                <option value="">（沿用表情）</option>
                                {Object.entries(
                                  bundle.characters.find((c) => c.id === block.speakerId)?.poses ?? {}
                                ).map(([poseKey, poseVal]) => (
                                  <option key={poseKey} value={poseKey}>
                                    表情：{poseVal.label}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                          <input
                            type="text"
                            value={block.text}
                            placeholder="輸入對白內容，按 Enter 新增下一句…"
                            onChange={(e) =>
                              updateBlock(
                                block.id,
                                (b) => {
                                  if (b.type === 'dialogue') b.text = e.target.value;
                                },
                                false
                              )
                            }
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                addDialogueAfter(block.id);
                              }
                            }}
                            className="w-full bg-transparent text-sm text-slate-100 focus:outline-none placeholder:text-slate-600"
                          />
                        </div>
                      )}

                      {block.type === 'scene_setup' && (
                        <div className="space-y-1.5">
                          {block.bg && (
                            <div className="text-xs text-amber-300 flex items-center gap-2">
                              <span
                                title="場景背景"
                                className="p-1 rounded bg-amber-500/15 text-amber-300 shrink-0"
                              >
                                <Image className="w-3.5 h-3.5" />
                              </span>
                              <span className="text-slate-200 truncate">
                                {bundle.backgrounds.find((bg) => bg.asset === block.bg?.asset)?.label ??
                                  '場景背景'}
                              </span>
                              <span className="text-[11px] text-slate-400 shrink-0">
                                {block.bg.transition}
                              </span>
                            </div>
                          )}
                          {block.bgm !== undefined && (
                            <div className="text-xs text-emerald-300 flex items-center gap-2">
                              <span
                                title={block.bgm.asset ? '播放 BGM' : '停止 BGM'}
                                className={`p-1 rounded shrink-0 ${
                                  block.bgm.asset
                                    ? 'bg-emerald-500/15 text-emerald-300'
                                    : 'bg-slate-800 text-slate-400'
                                }`}
                              >
                                {block.bgm.asset ? (
                                  <Music className="w-3.5 h-3.5" />
                                ) : (
                                  <VolumeX className="w-3.5 h-3.5" />
                                )}
                              </span>
                              <select
                                value={block.bgm.asset ?? ''}
                                onClick={(e) => e.stopPropagation()}
                                onChange={(e) =>
                                  updateBlock(block.id, (b) => {
                                    if (b.type === 'scene_setup' && b.bgm !== undefined) {
                                      b.bgm.asset = e.target.value || null;
                                    }
                                  })
                                }
                                className="bg-slate-800 border border-slate-700 rounded px-2 py-0.5 text-xs text-emerald-200 max-w-52 truncate"
                              >
                                <option value="">（停止 BGM）</option>
                                {bundle.audioAssets
                                  .filter((a) => a.category === 'bgm')
                                  .map((a) => (
                                    <option key={a.id} value={a.asset}>
                                      {a.label}
                                    </option>
                                  ))}
                              </select>
                            </div>
                          )}
                        </div>
                      )}

                      {block.type === 'character' &&
                        (block.action === 'exit' ? (
                          <div className="text-xs text-amber-300 flex items-center gap-2">
                            <span
                              title="人物離場"
                              className="p-1 rounded bg-amber-500/15 text-amber-300 shrink-0"
                            >
                              <UserMinus className="w-3.5 h-3.5" />
                            </span>
                            <select
                              value={block.characterId}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => {
                                  if (b.type === 'character') {
                                    b.characterId = e.target.value;
                                  }
                                })
                              }
                              className="bg-slate-800 border border-slate-700 rounded px-2 py-0.5 text-xs text-amber-200"
                            >
                              {bundle.characters.map((c) => (
                                <option key={c.id} value={c.id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                            <span className="text-[11px] text-slate-400">離場</span>
                          </div>
                        ) : (
                          <div className="text-xs text-sky-300 flex items-center gap-2">
                            <span
                              title={`立繪 ${block.action}`}
                              className="p-1 rounded bg-sky-500/15 text-sky-300 shrink-0"
                            >
                              <User className="w-3.5 h-3.5" />
                            </span>
                            <span className="text-slate-200 font-medium">
                              {bundle.characters.find((c) => c.id === block.characterId)?.name ??
                                block.characterId}
                            </span>
                            <span className="text-[11px] text-slate-400">
                              {block.action} · {block.position?.slot ?? 'center'}
                            </span>
                          </div>
                        ))}

                      {block.type === 'choice' && (
                        <div className="text-xs text-emerald-300 flex items-center gap-2">
                          <span
                            title="分支選項"
                            className="p-1 rounded bg-emerald-500/15 text-emerald-300 shrink-0"
                          >
                            <GitFork className="w-3.5 h-3.5" />
                          </span>
                          <span className="truncate">
                            {block.options.map((o) => o.text).join(' / ')}
                          </span>
                        </div>
                      )}

                      {block.type === 'transition' && (
                        <div className="text-xs text-violet-300 flex items-center gap-2 flex-wrap">
                          <span
                            title="轉場動畫"
                            className="p-1 rounded bg-violet-500/15 text-violet-300 shrink-0"
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                          </span>
                          <select
                            value={block.effect}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) =>
                              updateBlock(block.id, (b) => {
                                if (b.type === 'transition') {
                                  b.effect = e.target.value as TransitionEffect;
                                }
                              })
                            }
                            className="bg-slate-800 border border-slate-700 rounded px-2 py-0.5 text-xs text-violet-200"
                          >
                            {TRANSITION_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                          <div className="flex items-center gap-1 text-slate-400">
                            <input
                              type="number"
                              min={100}
                              max={5000}
                              step={100}
                              value={block.durationMs}
                              onClick={(e) => e.stopPropagation()}
                              onChange={(e) =>
                                updateBlock(block.id, (b) => {
                                  if (b.type === 'transition') {
                                    b.durationMs = Math.max(
                                      100,
                                      Math.min(5000, Number(e.target.value) || 700)
                                    );
                                  }
                                })
                              }
                              className="w-16 bg-slate-950 border border-slate-700 rounded px-1.5 py-0.5 text-xs text-slate-200 font-mono"
                            />
                            <span className="text-[11px]">ms</span>
                          </div>
                        </div>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteBlock(block.id);
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-slate-800 text-slate-500 hover:text-rose-400 transition"
                      title="刪除此區塊"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </main>

      {/* Right Sidebar: Sprite & Block Inspector */}
      <aside className="w-68 bg-slate-900 border-l border-slate-800 p-3.5 overflow-y-auto shrink-0">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
          <SlidersHorizontal className="w-3.5 h-3.5 text-slate-400" />
          屬性
        </div>

        {activeStageChar ? (
          <div className="space-y-4">
            <div className="pb-2 border-b border-slate-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-sm font-semibold text-sky-300 truncate">
                <User className="w-4 h-4 shrink-0" />
                <span className="truncate">{activeStageChar.name}</span>
              </div>
              <button
                type="button"
                onClick={() =>
                  updateCharacterPositionOnStage(activeStageChar.characterId, {
                    flipX: !activeStageChar.transform.flipX,
                  })
                }
                title="水平翻轉立繪"
                className={`p-1.5 rounded border transition ${
                  activeStageChar.transform.flipX
                    ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                    : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                }`}
              >
                <FlipHorizontal2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {selectedBlock?.type === 'character' &&
              selectedBlock.action !== 'exit' &&
              selectedBlock.characterId === activeStageChar.characterId && (
                <label className="block text-xs text-slate-400">
                  表情／差分
                  <select
                    value={selectedBlock.pose ?? activeStageChar.pose}
                    onChange={(e) =>
                      updateBlock(selectedBlock.id, (b) => {
                        if (b.type === 'character') b.pose = e.target.value;
                      })
                    }
                    className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100"
                  >
                    {Object.entries(
                      bundle.characters.find((c) => c.id === activeStageChar.characterId)?.poses ??
                        {}
                    ).map(([poseKey, poseVal]) => (
                      <option key={poseKey} value={poseKey}>
                        {poseVal.label}
                      </option>
                    ))}
                  </select>
                </label>
              )}

            <div>
              <div className="grid grid-cols-5 gap-1">
                {SLOTS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
                    title={`站位：${s.label}`}
                    onClick={() =>
                      updateCharacterPositionOnStage(activeStageChar.characterId, {
                        slot: s.key,
                        offsetX: 0,
                      })
                    }
                    className={`py-1 rounded text-[11px] border transition ${
                      activeStageChar.transform.slot === s.key
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs text-slate-400">
                X
                <input
                  type="number"
                  value={activeStageChar.transform.offsetX}
                  onChange={(e) =>
                    updateCharacterPositionOnStage(activeStageChar.characterId, {
                      offsetX: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
              </label>
              <label className="text-xs text-slate-400">
                Y
                <input
                  type="number"
                  value={activeStageChar.transform.offsetY}
                  onChange={(e) =>
                    updateCharacterPositionOnStage(activeStageChar.characterId, {
                      offsetY: Number(e.target.value) || 0,
                    })
                  }
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
              </label>
            </div>

            <label className="block text-xs text-slate-400">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1" title="縮放比例">
                  <Maximize2 className="w-3 h-3" />
                  縮放
                </span>
                <span className="font-mono text-slate-300">
                  {activeStageChar.transform.scale.toFixed(2)}x
                </span>
              </div>
              <input
                type="range"
                min="0.4"
                max="1.8"
                step="0.02"
                value={activeStageChar.transform.scale}
                onChange={(e) =>
                  updateCharacterPositionOnStage(
                    activeStageChar.characterId,
                    { scale: Number(e.target.value) },
                    false
                  )
                }
                className="mt-1.5 w-full accent-sky-400"
              />
            </label>
          </div>
        ) : (
          <div className="py-6 flex flex-col items-center gap-2 text-xs text-slate-600">
            <MousePointerClick className="w-5 h-5" />
            <span>選取舞台立繪或劇本卡片</span>
          </div>
        )}

        {selectedBlock?.type === 'scene_setup' && selectedBlock.bgm !== undefined && (
          <div className="mt-5 pt-4 border-t border-slate-800 space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              <Music className="w-3.5 h-3.5" />
              BGM 設定
            </div>
            <label className="block text-xs text-slate-400">
              <div className="flex items-center justify-between">
                <span>音量</span>
                <span className="font-mono text-slate-300">
                  {Math.round(selectedBlock.bgm.volume * 100)}%
                </span>
              </div>
              <input
                type="range"
                min="0"
                max="100"
                value={Math.round(selectedBlock.bgm.volume * 100)}
                onChange={(e) =>
                  updateBlock(
                    selectedBlock.id,
                    (b) => {
                      if (b.type === 'scene_setup' && b.bgm !== undefined) {
                        b.bgm.volume = Number(e.target.value) / 100;
                      }
                    },
                    false
                  )
                }
                className="mt-1 w-full accent-emerald-400"
              />
            </label>
            <label className="block text-xs text-slate-400">
              淡入時間 (ms)
              <input
                type="number"
                min={0}
                max={5000}
                step={100}
                value={selectedBlock.bgm.fadeInMs}
                onChange={(e) =>
                  updateBlock(selectedBlock.id, (b) => {
                    if (b.type === 'scene_setup' && b.bgm !== undefined) {
                      b.bgm.fadeInMs = Math.max(0, Number(e.target.value) || 0);
                    }
                  })
                }
                className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
              />
            </label>
          </div>
        )}

        {selectedBlock?.type === 'dialogue' && (
          <div className="mt-5 pt-4 border-t border-slate-800 space-y-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              <Volume2 className="w-3.5 h-3.5" />
              音訊
            </div>

            <label className="block text-xs text-slate-400">
              <span className="flex items-center gap-1">
                <Mic className="w-3 h-3 text-sky-400" />
                Voice
              </span>
              <select
                value={selectedBlock.voice ?? ''}
                onChange={(e) =>
                  updateBlock(selectedBlock.id, (b) => {
                    if (b.type === 'dialogue') b.voice = e.target.value || null;
                  })
                }
                className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100"
              >
                <option value="">（無）</option>
                {bundle.audioAssets
                  .filter((a) => a.category === 'voice')
                  .map((a) => (
                    <option key={a.id} value={a.asset}>
                      {a.label}
                    </option>
                  ))}
              </select>
            </label>

            <label className="block text-xs text-slate-400">
              <span className="flex items-center gap-1">
                <Volume2 className="w-3 h-3 text-amber-400" />
                SE
              </span>
              <select
                value={selectedBlock.se ?? ''}
                onChange={(e) =>
                  updateBlock(selectedBlock.id, (b) => {
                    if (b.type === 'dialogue') b.se = e.target.value || null;
                  })
                }
                className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100"
              >
                <option value="">（無）</option>
                {bundle.audioAssets
                  .filter((a) => a.category === 'se')
                  .map((a) => (
                    <option key={a.id} value={a.asset}>
                      {a.label}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}

        {selectedBlock?.type === 'choice' && (
          <div className="mt-5 pt-4 border-t border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                分支選項編輯器
              </span>
              <button
                type="button"
                onClick={() =>
                  updateBlock(selectedBlock.id, (b) => {
                    if (b.type === 'choice') {
                      b.options.push({
                        id: `opt_${Date.now().toString(36)}`,
                        text: `選項 ${b.options.length + 1}`,
                        jumpToSceneId: activeSceneId,
                      });
                    }
                  })
                }
                className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-emerald-300"
              >
                + 新增選項
              </button>
            </div>

            <div className="space-y-2.5">
              {selectedBlock.options.map((opt, idx) => (
                <div
                  key={opt.id}
                  className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] text-slate-500">選項 {idx + 1}</span>
                    {selectedBlock.options.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          updateBlock(selectedBlock.id, (b) => {
                            if (b.type === 'choice') {
                              b.options = b.options.filter((o) => o.id !== opt.id);
                            }
                          })
                        }
                        className="text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                  <input
                    type="text"
                    value={opt.text}
                    onChange={(e) =>
                      updateBlock(
                        selectedBlock.id,
                        (b) => {
                          if (b.type === 'choice') {
                            const target = b.options.find((o) => o.id === opt.id);
                            if (target) target.text = e.target.value;
                          }
                        },
                        false
                      )
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                  />
                  <label className="block text-[11px] text-slate-400">
                    跳轉目標場景
                    <select
                      value={opt.jumpToSceneId}
                      onChange={(e) =>
                        updateBlock(selectedBlock.id, (b) => {
                          if (b.type === 'choice') {
                            const target = b.options.find((o) => o.id === opt.id);
                            if (target) target.jumpToSceneId = e.target.value;
                          }
                        })
                      }
                      className="mt-1 w-full bg-slate-900 border border-slate-700 rounded px-2 py-1 text-xs text-slate-200"
                    >
                      {Object.values(bundle.scenes).map((sc) => (
                        <option key={sc.sceneId} value={sc.sceneId}>
                          {sc.title} ({sc.sceneId})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
};
