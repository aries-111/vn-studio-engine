import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FileText,
  Image,
  ImagePlus,
  Music,
  Play,
  Plus,
  Square,
  Trash2,
  Upload,
  UserPlus,
  Volume2,
} from 'lucide-react';
import { reconstructStageState, VnAudioManager } from '@vn-engine/runtime';
import type { AudioCategory, StageSlot } from '@vn-engine/schema';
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

export const ScriptWorkspace: React.FC = () => {
  const [showImportModal, setShowImportModal] = useState(false);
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
    addBackgroundBlock,
    addBgmBlock,
    deleteBlock,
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

  const handleImportAudio = async (category: AudioCategory) => {
    try {
      const aud = await importLocalAudio(category, projectDir);
      if (aud) {
        addImportedAudio(category, aud.label, aud.assetUrl);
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
      <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0 overflow-y-auto">
        <div className="p-3 border-b border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              場景列表
            </span>
            <button
              type="button"
              onClick={() => addScene()}
              className="flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-rose-300 transition"
            >
              <Plus className="w-3 h-3" />
              新增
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
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              角色立繪庫
            </span>
            <button
              type="button"
              onClick={handleImportNewCharacter}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-sky-300 transition"
              title="從本機匯入立繪建立新角色"
            >
              <Upload className="w-3 h-3" />
              匯入角色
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
                  className="flex-1 flex items-center justify-between px-2.5 py-2 text-xs text-slate-200 min-w-0"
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
                  onClick={() => handleImportPose(ch.id)}
                  className="px-1.5 py-1 rounded bg-slate-900/80 hover:bg-slate-700 text-[10px] text-slate-300 shrink-0"
                  title="匯入此角色的新表情／姿勢差分圖"
                >
                  +差分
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
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              背景資源
            </span>
            <button
              type="button"
              onClick={handleImportBg}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-amber-300 transition"
              title="從本機匯入 PNG / WebP / JPG 背景圖"
            >
              <ImagePlus className="w-3 h-3" />
              匯入背景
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
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              音訊資源庫
            </span>
            <button
              type="button"
              onClick={() => previewAudioRef.current?.destroy()}
              title="停止試聽"
              className="p-0.5 rounded hover:bg-slate-800 text-slate-400 hover:text-rose-300"
            >
              <Square className="w-3 h-3" />
            </button>
          </div>

          <div className="grid grid-cols-3 gap-1 mb-2">
            {(
              [
                { cat: 'bgm', label: '+BGM' },
                { cat: 'voice', label: '+語音' },
                { cat: 'se', label: '+音效' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.cat}
                type="button"
                onClick={() => handleImportAudio(btn.cat)}
                className="py-1 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-emerald-300 transition"
              >
                {btn.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => addBgmBlock(null)}
            className="w-full mb-2 py-1 rounded bg-slate-950 hover:bg-slate-800 border border-slate-800 text-[11px] text-slate-400 hover:text-slate-200 transition"
          >
            插入「停止 BGM」指令
          </button>

          {bundle.audioAssets.length === 0 ? (
            <div className="text-[11px] text-slate-500">尚未匯入音訊檔（支援 MP3/OGG/WAV）</div>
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
                    ) : (
                      <Volume2 className="w-3 h-3 text-sky-300 shrink-0" />
                    )}
                    <span className="truncate">{aud.label}</span>
                  </button>
                  <span className="text-[10px] uppercase text-slate-500 shrink-0">
                    {aud.category}
                  </span>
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
          <div className="px-4 py-2 border-b border-slate-800 flex items-center justify-between bg-slate-900/50">
            <span className="text-xs font-medium text-slate-300">
              劇本卡片流（點擊任一句即時還原舞台，按 Enter 快速新增下一句）
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowImportModal(true)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-rose-300"
              >
                <FileText className="w-3.5 h-3.5" />
                批次匯入文字
              </button>
              <button
                type="button"
                onClick={addChoiceBlock}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-emerald-300"
              >
                <Plus className="w-3.5 h-3.5" />
                分支選項
              </button>
              <button
                type="button"
                onClick={() => addDialogueAfter(selectedBlockId)}
                className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-200"
              >
                <Plus className="w-3.5 h-3.5" />
                新增對白
              </button>
            </div>
          </div>

          <ScriptImportModal open={showImportModal} onClose={() => setShowImportModal(false)} />

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {scene?.blocks.map((block, index) => {
              const isSelected = block.id === selectedBlockId;
              return (
                <div
                  key={block.id}
                  onClick={() => selectBlock(block.id)}
                  className={`group rounded-lg border px-3 py-2.5 transition cursor-pointer ${
                    isSelected
                      ? 'bg-slate-900 border-rose-400/70 ring-1 ring-rose-400/30'
                      : 'bg-slate-900/50 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start gap-3">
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
                        <div className="text-xs text-amber-300 flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-amber-500/15 font-medium">
                            場景背景
                          </span>
                          <span className="text-slate-300">
                            切換背景（轉場：{block.bg?.transition ?? 'fade'}）
                          </span>
                        </div>
                      )}

                      {block.type === 'character' && (
                        <div className="text-xs text-sky-300 flex items-center gap-2">
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/15 font-medium">
                            立繪 {block.action}
                          </span>
                          <span className="text-slate-200">
                            {bundle.characters.find((c) => c.id === block.characterId)?.name ??
                              block.characterId}
                          </span>
                          <span className="text-slate-400">
                            站位：{block.position?.slot ?? 'center'} (dx:
                            {block.position?.offsetX ?? 0}, dy:{block.position?.offsetY ?? 0})
                          </span>
                        </div>
                      )}

                      {block.type === 'choice' && (
                        <div className="text-xs text-emerald-300">
                          <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 font-medium mr-2">
                            分支選項
                          </span>
                          {block.options.map((o) => o.text).join(' / ')}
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
      <aside className="w-72 bg-slate-900 border-l border-slate-800 p-4 overflow-y-auto shrink-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
          屬性檢查器
        </div>

        {activeStageChar ? (
          <div className="space-y-4">
            <div className="pb-2 border-b border-slate-800">
              <div className="text-sm font-semibold text-sky-300">
                在場立繪：{activeStageChar.name}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                可直接在舞台上拖曳位置
              </div>
            </div>

            <div>
              <div className="text-xs text-slate-400 mb-1.5">快速站位槽位</div>
              <div className="grid grid-cols-5 gap-1">
                {SLOTS.map((s) => (
                  <button
                    key={s.key}
                    type="button"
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
                X 偏移 (px)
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
                Y 偏移 (px)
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
              縮放比例 ({activeStageChar.transform.scale.toFixed(2)}x)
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

            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={activeStageChar.transform.flipX}
                onChange={(e) =>
                  updateCharacterPositionOnStage(activeStageChar.characterId, {
                    flipX: e.target.checked,
                  })
                }
                className="accent-sky-400"
              />
              水平翻轉立繪
            </label>
          </div>
        ) : (
          <div className="text-xs text-slate-500 leading-relaxed">
            點擊舞台上的角色立繪即可快速調整 5 槽位站位、縮放與翻轉；點擊下方劇本卡片可即時還原當下演出狀態。
          </div>
        )}

        {selectedBlock?.type === 'dialogue' && (
          <div className="mt-5 pt-4 border-t border-slate-800 space-y-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
              本句對白音訊綁定
            </div>

            <label className="block text-xs text-slate-400">
              角色語音 (Voice)
              <select
                value={selectedBlock.voice ?? ''}
                onChange={(e) =>
                  updateBlock(selectedBlock.id, (b) => {
                    if (b.type === 'dialogue') b.voice = e.target.value || null;
                  })
                }
                className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100"
              >
                <option value="">（無語音）</option>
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
              觸發音效 (SE)
              <select
                value={selectedBlock.se ?? ''}
                onChange={(e) =>
                  updateBlock(selectedBlock.id, (b) => {
                    if (b.type === 'dialogue') b.se = e.target.value || null;
                  })
                }
                className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100"
              >
                <option value="">（無音效）</option>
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
