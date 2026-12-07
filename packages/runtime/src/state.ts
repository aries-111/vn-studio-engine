import {
  type CharacterDef,
  type ChoiceOption,
  type SceneFile,
  type SpriteTransform,
  STAGE_SLOT_X_RATIO,
} from '@vn-engine/schema';

export interface ActiveCharacterState {
  characterId: string;
  name: string;
  pose: string;
  asset: string;
  anchor: { x: number; y: number };
  transform: SpriteTransform;
  /** Resolved logical X in design resolution */
  resolvedX: number;
  /** Resolved logical Y in design resolution */
  resolvedY: number;
  /** Combined character defaultScale * block scale */
  resolvedScale: number;
  isSpeaking: boolean;
  dimmed: boolean;
}

export interface StageSnapshot {
  backgroundAsset: string | null;
  bgmAsset: string | null;
  bgmVolume?: number;
  bgmFadeMs?: number;
  characters: ActiveCharacterState[];
  dialogue: {
    speakerId: string | null;
    speakerName: string;
    speakerColor: string;
    text: string;
    voice?: string | null;
    se?: string | null;
  } | null;
  choices: ChoiceOption[] | null;
}

function resolvePoseAsset(charDef: CharacterDef, poseKey: string): string {
  const pose = charDef.poses[poseKey] ?? Object.values(charDef.poses)[0];
  if (!pose) return '';
  if (pose.type === 'single') return pose.asset;
  return pose.layers[0]?.asset ?? '';
}

/**
 * Pure dry-run state reconstructor.
 * Evaluates a scene from block 0 up to `targetBlockId` in <1ms to guarantee
 * instant editor preview, deterministic save/load, and rollback.
 */
export function reconstructStageState(
  scene: SceneFile,
  targetBlockId: string | null,
  characters: CharacterDef[],
  resolution: { width: number; height: number } = { width: 1920, height: 1080 },
  autoFocusSpeaker = true
): StageSnapshot {
  const charMap = new Map(characters.map((c) => [c.id, c]));
  const onStage = new Map<
    string,
    {
      characterId: string;
      pose: string;
      transform: SpriteTransform;
    }
  >();

  let backgroundAsset: string | null = null;
  let bgmAsset: string | null = null;
  let bgmVolume = 0.7;
  let bgmFadeMs = 600;
  let dialogue: StageSnapshot['dialogue'] = null;
  let choices: ChoiceOption[] | null = null;

  for (const block of scene.blocks) {
    // Clear transient choices when stepping past them
    choices = null;

    if (block.type === 'scene_setup') {
      if (block.bg) backgroundAsset = block.bg.asset;
      if (block.bgm !== undefined) {
        bgmAsset = block.bgm.asset;
        bgmVolume = block.bgm.volume;
        bgmFadeMs = block.bgm.fadeInMs;
      }
    } else if (block.type === 'character') {
      if (block.action === 'exit') {
        onStage.delete(block.characterId);
      } else {
        const existing = onStage.get(block.characterId);
        const charDef = charMap.get(block.characterId);
        const fallbackPose = charDef ? Object.keys(charDef.poses)[0] ?? 'normal' : 'normal';
        onStage.set(block.characterId, {
          characterId: block.characterId,
          pose: block.pose ?? existing?.pose ?? fallbackPose,
          transform: block.position ??
            existing?.transform ?? {
              slot: 'center',
              offsetX: 0,
              offsetY: 0,
              scale: 1.0,
              flipX: false,
            },
        });
      }
    } else if (block.type === 'dialogue') {
      const charDef = block.speakerId ? charMap.get(block.speakerId) : undefined;
      if (block.speakerId && block.pose && onStage.has(block.speakerId)) {
        const existing = onStage.get(block.speakerId)!;
        onStage.set(block.speakerId, { ...existing, pose: block.pose });
      }
      dialogue = {
        speakerId: block.speakerId,
        speakerName: block.speakerOverride ?? charDef?.name ?? '',
        speakerColor: charDef?.nameColor ?? '#FFFFFF',
        text: block.text,
        voice: block.voice ?? null,
        se: block.se ?? null,
      };
    } else if (block.type === 'choice') {
      choices = block.options;
    }

    if (targetBlockId && block.id === targetBlockId) {
      break;
    }
  }

  const activeSpeakerId = dialogue?.speakerId ?? null;
  const activeCharacters: ActiveCharacterState[] = [];

  for (const entry of onStage.values()) {
    const charDef = charMap.get(entry.characterId);
    if (!charDef) continue;

    const slotRatio = STAGE_SLOT_X_RATIO[entry.transform.slot] ?? 0.5;
    const resolvedX = resolution.width * slotRatio + entry.transform.offsetX;
    const resolvedY = resolution.height + charDef.defaultOffsetY + entry.transform.offsetY;
    const resolvedScale = charDef.defaultScale * entry.transform.scale;
    const isSpeaking = activeSpeakerId === entry.characterId;
    const dimmed = Boolean(autoFocusSpeaker && activeSpeakerId && !isSpeaking);

    activeCharacters.push({
      characterId: entry.characterId,
      name: charDef.name,
      pose: entry.pose,
      asset: resolvePoseAsset(charDef, entry.pose),
      anchor: charDef.defaultAnchor,
      transform: entry.transform,
      resolvedX,
      resolvedY,
      resolvedScale,
      isSpeaking,
      dimmed,
    });
  }

  return {
    backgroundAsset,
    bgmAsset,
    bgmVolume,
    bgmFadeMs,
    characters: activeCharacters,
    dialogue,
    choices,
  };
}
