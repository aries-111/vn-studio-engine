import { create } from 'zustand';
import { produce } from 'immer';
import {
  createSampleProject,
  type AudioCategory,
  type SpriteTransform,
  type StoryBlock,
  type TransitionEffect,
  type UiNode,
  type UiScreenId,
  type VnProjectBundle,
} from '@vn-engine/schema';
import {
  buildDialogueBlocksFromParsed,
  type ParsedScriptLine,
} from '../services/scriptImporter';

export type EditorMode = 'story' | 'graph' | 'ui';
export type UiMockPreset = 'live' | 'long_text' | 'narration' | 'choices';

interface ImportPlainTextPayload {
  lines: ParsedScriptLine[];
  unknownSpeakers: string[];
  insertMode: 'after' | 'append' | 'replace';
  afterBlockId: string | null;
  autoCreateCharacters: boolean;
}

interface EditorState {
  bundle: VnProjectBundle;
  past: VnProjectBundle[];
  future: VnProjectBundle[];

  projectDir: string | null;
  isDirty: boolean;
  statusMessage: string | null;

  mode: EditorMode;
  activeSceneId: string;
  selectedBlockId: string | null;
  selectedCharacterId: string | null;

  activeUiScreenId: UiScreenId;
  selectedUiNodeId: string | null;
  uiMockPreset: UiMockPreset;
  playSession: { sceneId: string; blockId: string | null; startAtTitle?: boolean } | null;

  setMode: (mode: EditorMode) => void;
  setActiveScene: (sceneId: string) => void;
  addScene: (title?: string) => void;
  renameScene: (sceneId: string, title: string) => void;
  deleteScene: (sceneId: string) => void;
  setStartScene: (sceneId: string) => void;
  updateSceneGraphPosition: (sceneId: string, x: number, y: number) => void;
  connectScenes: (sourceSceneId: string, targetSceneId: string) => void;

  selectBlock: (blockId: string | null) => void;
  selectCharacter: (characterId: string | null) => void;
  setActiveUiScreen: (screenId: UiScreenId) => void;
  selectUiNode: (nodeId: string | null) => void;
  setUiMockPreset: (preset: UiMockPreset) => void;
  setStatusMessage: (msg: string | null) => void;
  startPlay: (sceneId: string, blockId: string | null, startAtTitle?: boolean) => void;
  stopPlay: () => void;

  loadProjectBundle: (bundle: VnProjectBundle, projectDir: string | null) => void;
  markSaved: (projectDir: string | null, label: string) => void;

  undo: () => void;
  redo: () => void;
  toggleAutoFocusSpeaker: () => void;

  updateBlock: (blockId: string, updater: (block: StoryBlock) => void, recordHistory?: boolean) => void;
  addDialogueAfter: (afterBlockId: string | null) => void;
  addChoiceBlock: () => void;
  addCharacterBlock: (characterId: string, pose: string) => void;
  addCharacterExitBlock: (characterId: string) => void;
  addBackgroundBlock: (bgAsset: string) => void;
  addBgmBlock: (bgmAsset: string | null) => void;
  addTransitionBlock: (effect?: TransitionEffect) => void;
  deleteBlock: (blockId: string) => void;
  moveBlock: (fromBlockId: string, toBlockId: string, position: 'before' | 'after') => void;
  updateCharacterPositionOnStage: (characterId: string, patch: Partial<SpriteTransform>, recordHistory?: boolean) => void;
  importPlainTextLines: (payload: ImportPlainTextPayload) => void;

  addImportedBackground: (label: string, asset: string) => void;
  deleteBackground: (backgroundId: string) => void;
  addImportedAudio: (category: AudioCategory, label: string, asset: string) => void;
  deleteAudioAsset: (audioId: string) => void;
  addImportedFont: (label: string, asset: string) => void;
  deleteFontAsset: (fontId: string) => void;
  setPrimaryFont: (fontFamily: string) => void;
  setButtonClickSe: (asset: string | null) => void;
  addCharacterWithPose: (name: string, poseLabel: string, asset: string) => void;
  deleteCharacter: (characterId: string) => void;
  addPoseToCharacter: (characterId: string, poseLabel: string, asset: string) => void;

  updateUiNode: (nodeId: string, updater: (node: UiNode) => void, recordHistory?: boolean) => void;
  addUiNode: (type: UiNode['type']) => void;
  duplicateUiNode: (nodeId: string) => void;
  deleteUiNode: (nodeId: string) => void;
  moveUiNodeOrder: (nodeId: string, direction: 'up' | 'down') => void;
}

function findUiNode(nodes: UiNode[], id: string): UiNode | null {
  for (const node of nodes) {
    if (node.id === id) return node;
    const child = findUiNode(node.children, id);
    if (child) return child;
  }
  return null;
}

const initialBundle = createSampleProject();
const initialScene = initialBundle.scenes[initialBundle.project.startSceneId];

export const useEditorStore = create<EditorState>((set) => {
  const mutateBundle = (
    recipe: (draft: VnProjectBundle) => void,
    recordHistory = true
  ) =>
    set((state) => {
      const next = produce(state.bundle, recipe);
      if (next === state.bundle) return state;
      return {
        bundle: next,
        isDirty: true,
        past: recordHistory ? [...state.past.slice(-49), state.bundle] : state.past,
        future: recordHistory ? [] : state.future,
      };
    });

  return {
    bundle: initialBundle,
    past: [],
    future: [],

    projectDir: null,
    isDirty: false,
    statusMessage: null,

    mode: 'story',
    activeSceneId: initialBundle.project.startSceneId,
    selectedBlockId: initialScene?.blocks[2]?.id ?? initialScene?.blocks[0]?.id ?? null,
    selectedCharacterId: null,

    activeUiScreenId: 'dialogue',
    selectedUiNodeId: 'dialogue_panel',
    uiMockPreset: 'live',
    playSession: null,

    setMode: (mode) => set({ mode }),
    setActiveScene: (sceneId) =>
      set((state) => ({
        activeSceneId: sceneId,
        selectedBlockId: state.bundle.scenes[sceneId]?.blocks[0]?.id ?? null,
        selectedCharacterId: null,
      })),

    addScene: (customTitle) => {
      const count = Object.keys(useEditorStore.getState().bundle.scenes).length + 1;
      const newSceneId = `scene_${Date.now().toString(36)}`;
      const title = customTitle ?? `新場景 ${count}`;
      const firstBlockId = `b_${Date.now().toString(36)}_0`;

      mutateBundle((draft) => {
        draft.scenes[newSceneId] = {
          schemaVersion: 1,
          sceneId: newSceneId,
          title,
          blocks: [
            {
              id: firstBlockId,
              type: 'dialogue',
              speakerId: null,
              text: `（${title} 的開場旁白）`,
            },
          ],
        };
        draft.graphPositions = draft.graphPositions ?? {};
        draft.graphPositions[newSceneId] = {
          x: 120 + ((count - 1) % 3) * 320,
          y: 80 + Math.floor((count - 1) / 3) * 240,
        };
      });

      set({
        activeSceneId: newSceneId,
        selectedBlockId: firstBlockId,
        selectedCharacterId: null,
        statusMessage: `已新增場景：${title}`,
      });
    },

    renameScene: (sceneId, title) =>
      mutateBundle((draft) => {
        const sc = draft.scenes[sceneId];
        if (sc) sc.title = title;
      }),

    deleteScene: (sceneId) => {
      const state = useEditorStore.getState();
      const ids = Object.keys(state.bundle.scenes);
      if (ids.length <= 1) return;
      const fallbackId = ids.find((id) => id !== sceneId)!;

      mutateBundle((draft) => {
        delete draft.scenes[sceneId];
        if (draft.graphPositions) delete draft.graphPositions[sceneId];
        if (draft.project.startSceneId === sceneId) {
          draft.project.startSceneId = fallbackId;
        }
      });

      set((s) => ({
        activeSceneId: s.activeSceneId === sceneId ? fallbackId : s.activeSceneId,
        selectedBlockId:
          s.activeSceneId === sceneId
            ? s.bundle.scenes[fallbackId]?.blocks[0]?.id ?? null
            : s.selectedBlockId,
        statusMessage: `已刪除場景：${sceneId}`,
      }));
    },

    setStartScene: (sceneId) => {
      mutateBundle((draft) => {
        if (draft.scenes[sceneId]) {
          draft.project.startSceneId = sceneId;
        }
      });
      set({ statusMessage: `已設為起始場景：${sceneId}` });
    },

    updateSceneGraphPosition: (sceneId, x, y) =>
      mutateBundle((draft) => {
        draft.graphPositions = draft.graphPositions ?? {};
        draft.graphPositions[sceneId] = { x, y };
      }, false),

    connectScenes: (sourceSceneId, targetSceneId) => {
      mutateBundle((draft) => {
        const src = draft.scenes[sourceSceneId];
        if (!src || !draft.scenes[targetSceneId]) return;
        const existingJump = src.blocks.find((b) => b.type === 'jump');
        if (existingJump && existingJump.type === 'jump') {
          existingJump.targetSceneId = targetSceneId;
        } else {
          src.blocks.push({
            id: `b_jump_${Date.now().toString(36)}`,
            type: 'jump',
            targetSceneId,
          });
        }
      });
      set({ statusMessage: `已建立跳轉連線：${sourceSceneId} → ${targetSceneId}` });
    },
    selectBlock: (blockId) =>
      set((state) => {
        const scene = state.bundle.scenes[state.activeSceneId];
        const block = blockId ? scene?.blocks.find((b) => b.id === blockId) : undefined;
        if (block?.type === 'character') {
          return {
            selectedBlockId: blockId,
            selectedCharacterId: block.action === 'exit' ? null : block.characterId,
          };
        }
        return { selectedBlockId: blockId };
      }),
    selectCharacter: (characterId) => set({ selectedCharacterId: characterId }),
    setActiveUiScreen: (screenId) =>
      set((state) => ({
        activeUiScreenId: screenId,
        selectedUiNodeId: state.bundle.uiScreens[screenId]?.nodes[0]?.id ?? null,
      })),
    selectUiNode: (nodeId) => set({ selectedUiNodeId: nodeId }),
    setUiMockPreset: (preset) => set({ uiMockPreset: preset }),
    setStatusMessage: (msg) => set({ statusMessage: msg }),
    startPlay: (sceneId, blockId, startAtTitle = false) =>
      set({ playSession: { sceneId, blockId, startAtTitle } }),
    stopPlay: () => set({ playSession: null }),

    loadProjectBundle: (bundle, projectDir) => {
      const startId = bundle.project.startSceneId;
      const firstScene = bundle.scenes[startId] ?? Object.values(bundle.scenes)[0];
      set({
        bundle,
        projectDir,
        isDirty: false,
        past: [],
        future: [],
        activeSceneId: firstScene?.sceneId ?? startId,
        selectedBlockId: firstScene?.blocks[0]?.id ?? null,
        selectedCharacterId: null,
        selectedUiNodeId: bundle.uiScreens.dialogue?.nodes[0]?.id ?? null,
        statusMessage: projectDir ? `已開啟專案：${projectDir}` : `已載入專案：${bundle.project.title}`,
      });
    },

    markSaved: (projectDir, label) =>
      set({
        projectDir,
        isDirty: false,
        statusMessage: `已儲存：${label}`,
      }),

    undo: () =>
      set((state) => {
        if (state.past.length === 0) return state;
        const previous = state.past[state.past.length - 1];
        return {
          bundle: previous,
          isDirty: true,
          past: state.past.slice(0, -1),
          future: [state.bundle, ...state.future.slice(0, 49)],
        };
      }),

    redo: () =>
      set((state) => {
        if (state.future.length === 0) return state;
        const next = state.future[0];
        return {
          bundle: next,
          isDirty: true,
          past: [...state.past, state.bundle],
          future: state.future.slice(1),
        };
      }),

    toggleAutoFocusSpeaker: () =>
      mutateBundle((draft) => {
        draft.project.autoFocusSpeaker = !draft.project.autoFocusSpeaker;
      }),

    updateBlock: (blockId, updater, recordHistory = true) =>
      mutateBundle((draft) => {
        const scene = draft.scenes[useEditorStore.getState().activeSceneId];
        const target = scene?.blocks.find((b) => b.id === blockId);
        if (target) updater(target);
      }, recordHistory),

    addDialogueAfter: (afterBlockId) => {
      const newId = `b_${Date.now().toString(36)}`;
      const { activeSceneId } = useEditorStore.getState();
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const idx = afterBlockId
          ? scene.blocks.findIndex((b) => b.id === afterBlockId)
          : scene.blocks.length - 1;
        const prevBlock = idx >= 0 ? scene.blocks[idx] : undefined;
        const inheritedSpeaker =
          prevBlock?.type === 'dialogue'
            ? prevBlock.speakerId
            : draft.characters[0]?.id ?? null;

        const newBlock: StoryBlock = {
          id: newId,
          type: 'dialogue',
          speakerId: inheritedSpeaker,
          text: '',
        };
        scene.blocks.splice(idx + 1, 0, newBlock);
      });
      set({ selectedBlockId: newId });
    },

    addChoiceBlock: () => {
      const newId = `b_choice_${Date.now().toString(36)}`;
      const { activeSceneId, selectedBlockId } = useEditorStore.getState();
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const sceneIds = Object.keys(draft.scenes);
        const defaultTarget = sceneIds.find((id) => id !== activeSceneId) ?? activeSceneId;
        const idx = selectedBlockId
          ? scene.blocks.findIndex((b) => b.id === selectedBlockId)
          : scene.blocks.length - 1;
        scene.blocks.splice(idx + 1, 0, {
          id: newId,
          type: 'choice',
          prompt: '請選擇',
          options: [
            { id: `opt_${Date.now().toString(36)}_1`, text: '選項一', jumpToSceneId: defaultTarget },
            { id: `opt_${Date.now().toString(36)}_2`, text: '選項二', jumpToSceneId: defaultTarget },
          ],
        });
      });
      set({ selectedBlockId: newId, statusMessage: '已插入分支選項卡片' });
    },

    addCharacterBlock: (characterId, pose) => {
      const newId = `b_${Date.now().toString(36)}`;
      const { activeSceneId, selectedBlockId } = useEditorStore.getState();
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const idx = selectedBlockId
          ? scene.blocks.findIndex((b) => b.id === selectedBlockId)
          : scene.blocks.length - 1;
        scene.blocks.splice(idx + 1, 0, {
          id: newId,
          type: 'character',
          action: 'enter',
          characterId,
          pose,
          position: { slot: 'center', offsetX: 0, offsetY: 0, scale: 1.0, flipX: false },
          animation: { type: 'fade', durationMs: 300 },
        });
      });
      set({ selectedBlockId: newId, selectedCharacterId: characterId });
    },

    addCharacterExitBlock: (characterId) => {
      const newId = `b_exit_${Date.now().toString(36)}`;
      const { activeSceneId, selectedBlockId } = useEditorStore.getState();
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const idx = selectedBlockId
          ? scene.blocks.findIndex((b) => b.id === selectedBlockId)
          : scene.blocks.length - 1;
        scene.blocks.splice(idx + 1, 0, {
          id: newId,
          type: 'character',
          action: 'exit',
          characterId,
          animation: { type: 'fade', durationMs: 300 },
        });
      });
      set({
        selectedBlockId: newId,
        selectedCharacterId: null,
        statusMessage: '已插入人物離場卡片',
      });
    },

    addBackgroundBlock: (bgAsset) => {
      const newId = `b_${Date.now().toString(36)}`;
      const { activeSceneId, selectedBlockId } = useEditorStore.getState();
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const idx = selectedBlockId
          ? scene.blocks.findIndex((b) => b.id === selectedBlockId)
          : scene.blocks.length - 1;
        scene.blocks.splice(idx + 1, 0, {
          id: newId,
          type: 'scene_setup',
          bg: { asset: bgAsset, transition: 'fade', durationMs: 500 },
        });
      });
      set({ selectedBlockId: newId });
    },

    addBgmBlock: (bgmAsset) => {
      const newId = `b_${Date.now().toString(36)}`;
      const { activeSceneId, selectedBlockId } = useEditorStore.getState();
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const idx = selectedBlockId
          ? scene.blocks.findIndex((b) => b.id === selectedBlockId)
          : scene.blocks.length - 1;
        scene.blocks.splice(idx + 1, 0, {
          id: newId,
          type: 'scene_setup',
          bgm: { asset: bgmAsset, volume: 0.7, fadeInMs: 600 },
        });
      });
      set({
        selectedBlockId: newId,
        statusMessage: bgmAsset ? '已插入切換 BGM 指令' : '已插入停止 BGM 指令',
      });
    },

    addTransitionBlock: (effect = 'fade_black') => {
      const { activeSceneId, selectedBlockId } = useEditorStore.getState();
      const newId = `b_trans_${Date.now().toString(36)}`;
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const idx = selectedBlockId
          ? scene.blocks.findIndex((b) => b.id === selectedBlockId)
          : -1;
        scene.blocks.splice(idx >= 0 ? idx + 1 : scene.blocks.length, 0, {
          id: newId,
          type: 'transition',
          effect,
          durationMs: 700,
        });
      });
      set({
        selectedBlockId: newId,
        statusMessage: '已新增轉場動畫卡片',
      });
    },

    deleteBlock: (blockId) => {
      const { activeSceneId } = useEditorStore.getState();
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const idx = scene.blocks.findIndex((b) => b.id === blockId);
        if (idx >= 0) scene.blocks.splice(idx, 1);
      });
      set((state) => ({
        selectedBlockId:
          state.selectedBlockId === blockId
            ? state.bundle.scenes[activeSceneId]?.blocks[0]?.id ?? null
            : state.selectedBlockId,
      }));
    },

    moveBlock: (fromBlockId, toBlockId, position) => {
      if (fromBlockId === toBlockId) return;
      const { activeSceneId } = useEditorStore.getState();
      let moved = false;
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const fromIdx = scene.blocks.findIndex((b) => b.id === fromBlockId);
        const targetIdxBefore = scene.blocks.findIndex((b) => b.id === toBlockId);
        if (fromIdx < 0 || targetIdxBefore < 0) return;

        // No-op if the block is already in the exact requested slot
        const desiredIdx = position === 'after' ? targetIdxBefore + 1 : targetIdxBefore;
        if (fromIdx === desiredIdx || fromIdx + 1 === desiredIdx) return;

        const [item] = scene.blocks.splice(fromIdx, 1);
        const targetIdx = scene.blocks.findIndex((b) => b.id === toBlockId);
        if (targetIdx < 0) {
          scene.blocks.splice(fromIdx, 0, item);
          return;
        }
        const insertIdx = position === 'after' ? targetIdx + 1 : targetIdx;
        scene.blocks.splice(insertIdx, 0, item);
        moved = true;
      });
      if (moved) {
        set({ statusMessage: '已調整劇本卡片順序' });
      }
    },

    updateCharacterPositionOnStage: (characterId, patch, recordHistory = true) => {
      const { activeSceneId, selectedBlockId } = useEditorStore.getState();
      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;
        const targetIdx = selectedBlockId
          ? scene.blocks.findIndex((b) => b.id === selectedBlockId)
          : scene.blocks.length - 1;
        const endIdx = targetIdx >= 0 ? targetIdx : scene.blocks.length - 1;

        for (let i = endIdx; i >= 0; i--) {
          const b = scene.blocks[i];
          if (b.type === 'character' && b.characterId === characterId && b.action !== 'exit') {
            b.position = {
              ...(b.position ?? { slot: 'center', offsetX: 0, offsetY: 0, scale: 1.0, flipX: false }),
              ...patch,
            };
            return;
          }
        }
      }, recordHistory);
    },

    importPlainTextLines: ({
      lines,
      unknownSpeakers,
      insertMode,
      afterBlockId,
      autoCreateCharacters,
    }) => {
      const { activeSceneId } = useEditorStore.getState();
      const palette = ['#A78BFA', '#34D399', '#FBBF24', '#F472B6', '#38BDF8', '#FB923C'];
      let firstImportedId: string | null = null;

      mutateBundle((draft) => {
        const scene = draft.scenes[activeSceneId];
        if (!scene) return;

        const speakerNameToId = new Map<string, string>();
        if (autoCreateCharacters) {
          unknownSpeakers.forEach((name, idx) => {
            const newCharId = `char_${Date.now().toString(36)}_${idx}`;
            const color = palette[(draft.characters.length + idx) % palette.length];
            draft.characters.push({
              id: newCharId,
              name,
              nameColor: color,
              defaultAnchor: { x: 0.5, y: 1.0 },
              defaultScale: 0.9,
              defaultOffsetY: 20,
              poses: {},
            });
            speakerNameToId.set(name, newCharId);
          });
        }

        const newBlocks = buildDialogueBlocksFromParsed(lines, speakerNameToId);
        firstImportedId = newBlocks[0]?.id ?? null;

        if (insertMode === 'replace') {
          const nonDialoguePrefix = scene.blocks.filter((b) => b.type !== 'dialogue');
          scene.blocks = [...nonDialoguePrefix, ...newBlocks];
        } else if (insertMode === 'after' && afterBlockId) {
          const idx = scene.blocks.findIndex((b) => b.id === afterBlockId);
          scene.blocks.splice(idx >= 0 ? idx + 1 : scene.blocks.length, 0, ...newBlocks);
        } else {
          scene.blocks.push(...newBlocks);
        }
      });

      set({
        selectedBlockId: firstImportedId,
        statusMessage: `已批次匯入 ${lines.length} 句劇本對白`,
      });
    },

    addImportedBackground: (label, asset) => {
      const id = `bg_${Date.now().toString(36)}`;
      mutateBundle((draft) => {
        draft.backgrounds.push({ id, label, asset });
      });
      set({ statusMessage: `已匯入背景：${label}` });
    },

    deleteBackground: (backgroundId) => {
      mutateBundle((draft) => {
        const target = draft.backgrounds.find((b) => b.id === backgroundId);
        draft.backgrounds = draft.backgrounds.filter((b) => b.id !== backgroundId);
        if (target) {
          for (const scene of Object.values(draft.scenes)) {
            scene.blocks = scene.blocks.filter(
              (b) => !(b.type === 'scene_setup' && b.bg?.asset === target.asset && !b.bgm)
            );
          }
        }
      });
      set({ statusMessage: '已刪除背景資源' });
    },

    addImportedAudio: (category, label, asset) => {
      const id = `aud_${category}_${Date.now().toString(36)}`;
      mutateBundle((draft) => {
        draft.audioAssets.push({ id, label, category, asset });
      });
      const catLabel = category === 'bgm' ? 'BGM' : category === 'voice' ? '語音' : '音效';
      set({ statusMessage: `已匯入 ${catLabel}：${label}` });
    },

    deleteAudioAsset: (audioId) => {
      mutateBundle((draft) => {
        const target = draft.audioAssets.find((a) => a.id === audioId);
        draft.audioAssets = draft.audioAssets.filter((a) => a.id !== audioId);
        if (target && draft.uiTheme.buttonClickSe === target.asset) {
          draft.uiTheme.buttonClickSe = null;
        }
      });
      set({ statusMessage: '已刪除音訊資源' });
    },

    addImportedFont: (label, asset) => {
      const id = `font_${Date.now().toString(36)}`;
      const family = `VNFont_${id}`;
      mutateBundle((draft) => {
        draft.fonts = draft.fonts ?? [];
        draft.fonts.push({ id, label, family, asset });
        // Automatically apply newly imported font as the global primary font for instant feedback
        draft.uiTheme.primaryFont = `"${family}", "Noto Sans TC", "Microsoft JhengHei", sans-serif`;
      });
      set({ statusMessage: `已匯入並套用字型：${label}` });
    },

    deleteFontAsset: (fontId) => {
      mutateBundle((draft) => {
        const target = (draft.fonts ?? []).find((f) => f.id === fontId);
        draft.fonts = (draft.fonts ?? []).filter((f) => f.id !== fontId);
        if (target && draft.uiTheme.primaryFont.includes(target.family)) {
          draft.uiTheme.primaryFont = '"Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif';
        }
      });
      set({ statusMessage: '已刪除字型資源' });
    },

    setPrimaryFont: (fontFamily) => {
      mutateBundle((draft) => {
        draft.uiTheme.primaryFont = fontFamily;
      });
      set({ statusMessage: '已更新全域預設字型' });
    },

    setButtonClickSe: (asset) => {
      mutateBundle((draft) => {
        draft.uiTheme.buttonClickSe = asset;
      });
      set({ statusMessage: asset ? '已套用按鈕點擊音效' : '已取消按鈕點擊音效' });
    },

    addCharacterWithPose: (name, poseLabel, asset) => {
      const id = `char_${Date.now().toString(36)}`;
      mutateBundle((draft) => {
        draft.characters.push({
          id,
          name,
          nameColor: '#38BDF8',
          defaultAnchor: { x: 0.5, y: 1.0 },
          defaultScale: 0.9,
          defaultOffsetY: 20,
          poses: {
            default: { type: 'single', label: poseLabel, asset },
          },
        });
      });
      set({ statusMessage: `已新增角色：${name}` });
    },

    deleteCharacter: (characterId) => {
      mutateBundle((draft) => {
        draft.characters = draft.characters.filter((c) => c.id !== characterId);
        for (const scene of Object.values(draft.scenes)) {
          scene.blocks = scene.blocks.filter(
            (b) => !(b.type === 'character' && b.characterId === characterId)
          );
          for (const b of scene.blocks) {
            if (b.type === 'dialogue' && b.speakerId === characterId) {
              b.speakerId = null;
            }
          }
        }
      });
      set((s) => ({
        selectedCharacterId: s.selectedCharacterId === characterId ? null : s.selectedCharacterId,
        statusMessage: '已刪除角色資源',
      }));
    },

    addPoseToCharacter: (characterId, poseLabel, asset) => {
      const poseKey = `pose_${Date.now().toString(36)}`;
      mutateBundle((draft) => {
        const ch = draft.characters.find((c) => c.id === characterId);
        if (!ch) return;
        ch.poses[poseKey] = { type: 'single', label: poseLabel, asset };
      });
      set({ statusMessage: `已新增立繪差分：${poseLabel}` });
    },

    updateUiNode: (nodeId, updater, recordHistory = true) => {
      const { activeUiScreenId } = useEditorStore.getState();
      mutateBundle((draft) => {
        const screen = draft.uiScreens[activeUiScreenId];
        if (!screen) return;
        const node = findUiNode(screen.nodes, nodeId);
        if (node) updater(node);
      }, recordHistory);
    },

    addUiNode: (type) => {
      const id = `ui_${type.toLowerCase()}_${Date.now().toString(36)}`;
      const { activeUiScreenId } = useEditorStore.getState();
      const labelMap: Record<UiNode['type'], string> = {
        Panel: '新面板',
        Image: '新圖片',
        Text: '新文字',
        Button: '新按鈕',
        DialogueBox: '新對話框',
        ChoiceList: '新選項列表',
      };
      const defaultNode: UiNode = {
        id,
        type,
        name: labelMap[type],
        locked: false,
        hidden: false,
        layout: {
          anchor: 'center',
          x: 0,
          y: 0,
          width: type === 'DialogueBox' ? 1400 : type === 'ChoiceList' ? 800 : type === 'Button' ? 240 : 400,
          height: type === 'DialogueBox' ? 220 : type === 'ChoiceList' ? 280 : type === 'Button' ? 60 : 120,
          zIndex: 35,
        },
        visibleWhen: type === 'ChoiceList' ? 'hasChoices' : 'always',
        text: type === 'Text' ? '範例文字' : type === 'Button' ? '按鈕文字' : undefined,
        action: type === 'Button' ? { type: 'none' } : undefined,
        style: {
          background:
            type === 'Text'
              ? { type: 'none' }
              : {
                  type: 'solid',
                  color: type === 'Button' ? 'rgba(51, 65, 85, 0.88)' : 'rgba(15, 23, 42, 0.82)',
                },
          opacity: 1,
          borderRadius: type === 'Button' ? 10 : 12,
          borderColor: 'rgba(148, 163, 184, 0.4)',
          borderWidth: type === 'Text' ? 0 : 1,
          backdropBlur: type === 'Panel' || type === 'DialogueBox' ? 8 : 0,
          padding: [16, 24, 16, 24],
          fontSize: type === 'Button' ? 24 : 28,
          color: '#F8FAFC',
          textAlign: type === 'Button' ? 'center' : 'left',
        },
        children: [],
      };

      mutateBundle((draft) => {
        draft.uiScreens[activeUiScreenId]?.nodes.push(defaultNode);
      });
      set({ selectedUiNodeId: id, statusMessage: `已新增 UI 元件：${labelMap[type]}` });
    },

    duplicateUiNode: (nodeId) => {
      const { activeUiScreenId } = useEditorStore.getState();
      let clonedId: string | null = null;
      mutateBundle((draft) => {
        const screen = draft.uiScreens[activeUiScreenId];
        if (!screen) return;
        const original = findUiNode(screen.nodes, nodeId);
        if (!original) return;
        const cloneTree = (n: UiNode, isRoot: boolean): UiNode => {
          const nextId = `${n.id}_copy_${Math.random().toString(36).slice(2, 6)}`;
          if (isRoot) clonedId = nextId;
          return {
            ...JSON.parse(JSON.stringify(n)),
            id: nextId,
            name: isRoot ? `${n.name} 複本` : n.name,
            layout: isRoot
              ? { ...n.layout, x: n.layout.x + 24, y: n.layout.y + 24 }
              : { ...n.layout },
            children: n.children.map((c) => cloneTree(c, false)),
          };
        };
        screen.nodes.push(cloneTree(original, true));
      });
      if (clonedId) set({ selectedUiNodeId: clonedId, statusMessage: '已複製 UI 元件' });
    },

    deleteUiNode: (nodeId) => {
      const { activeUiScreenId } = useEditorStore.getState();
      const removeRecursive = (nodes: UiNode[]): UiNode[] =>
        nodes
          .filter((n) => n.id !== nodeId)
          .map((n) => ({ ...n, children: removeRecursive(n.children) }));

      mutateBundle((draft) => {
        const screen = draft.uiScreens[activeUiScreenId];
        if (!screen) return;
        screen.nodes = removeRecursive(screen.nodes);
      });
      set((state) => ({
        selectedUiNodeId: state.selectedUiNodeId === nodeId ? null : state.selectedUiNodeId,
        statusMessage: '已刪除 UI 元件',
      }));
    },

    moveUiNodeOrder: (nodeId, direction) => {
      const { activeUiScreenId } = useEditorStore.getState();
      let moved = false;

      const moveInList = (nodes: UiNode[]): boolean => {
        const idx = nodes.findIndex((n) => n.id === nodeId);
        if (idx >= 0) {
          const targetIdx = direction === 'up' ? idx - 1 : idx + 1;
          if (targetIdx < 0 || targetIdx >= nodes.length) return false;
          const a = nodes[idx];
          const b = nodes[targetIdx];
          if (a.layout.zIndex !== b.layout.zIndex) {
            const tmpZ = a.layout.zIndex;
            a.layout.zIndex = b.layout.zIndex;
            b.layout.zIndex = tmpZ;
          }
          nodes[idx] = b;
          nodes[targetIdx] = a;
          return true;
        }
        for (const n of nodes) {
          if (moveInList(n.children)) return true;
        }
        return false;
      };

      mutateBundle((draft) => {
        const screen = draft.uiScreens[activeUiScreenId];
        if (!screen) return;
        moved = moveInList(screen.nodes);
      });

      if (moved) {
        set({ statusMessage: direction === 'up' ? '已上移 UI 圖層' : '已下移 UI 圖層' });
      }
    },
  };
});
