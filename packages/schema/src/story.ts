import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION } from './project.js';

export const StageSlotSchema = z.enum([
  'far-left',
  'left',
  'center',
  'right',
  'far-right',
]);

export const STAGE_SLOT_X_RATIO: Record<z.infer<typeof StageSlotSchema>, number> = {
  'far-left': 0.15,
  left: 0.3,
  center: 0.5,
  right: 0.7,
  'far-right': 0.85,
};

export const SpriteTransformSchema = z.object({
  slot: StageSlotSchema.default('center'),
  offsetX: z.number().default(0),
  offsetY: z.number().default(0),
  scale: z.number().positive().default(1.0),
  flipX: z.boolean().default(false),
});

export const AnimationSpecSchema = z.object({
  type: z.enum(['none', 'fade', 'fade-slide-up', 'fade-slide-left', 'fade-slide-right']).default('fade'),
  durationMs: z.number().int().nonnegative().default(300),
});

export const SceneSetupBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('scene_setup'),
  bg: z
    .object({
      asset: z.string().min(1),
      transition: z.enum(['none', 'fade', 'dissolve']).default('fade'),
      durationMs: z.number().int().nonnegative().default(500),
    })
    .optional(),
  bgm: z
    .object({
      asset: z.string().nullable(),
      volume: z.number().min(0).max(1).default(0.6),
      fadeInMs: z.number().int().nonnegative().default(500),
    })
    .optional(),
});

export const CharacterBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('character'),
  action: z.enum(['enter', 'update', 'exit']),
  characterId: z.string().min(1),
  pose: z.string().optional(),
  position: SpriteTransformSchema.optional(),
  animation: AnimationSpecSchema.optional(),
});

export const DialogueBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('dialogue'),
  speakerId: z.string().nullable(),
  speakerOverride: z.string().optional(),
  pose: z.string().optional(),
  text: z.string(),
  voice: z.string().nullable().optional(),
  se: z.string().nullable().optional(),
});

export const ChoiceOptionSchema = z.object({
  id: z.string().min(1),
  text: z.string().min(1),
  condition: z.string().optional(),
  setVars: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
  jumpToSceneId: z.string().min(1),
});

export const ChoiceBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('choice'),
  prompt: z.string().optional(),
  options: z.array(ChoiceOptionSchema).min(1),
});

export const JumpBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('jump'),
  targetSceneId: z.string().min(1),
});

export const TransitionEffectSchema = z.enum([
  'fade_black',
  'fade_white',
  'flash_white',
  'wipe_left',
  'wipe_right',
  'zoom_in',
  'shake',
]);

export const TransitionBlockSchema = z.object({
  id: z.string().min(1),
  type: z.literal('transition'),
  effect: TransitionEffectSchema.default('fade_black'),
  durationMs: z.number().int().min(100).max(5000).default(700),
});

export const StoryBlockSchema = z.discriminatedUnion('type', [
  SceneSetupBlockSchema,
  CharacterBlockSchema,
  DialogueBlockSchema,
  ChoiceBlockSchema,
  JumpBlockSchema,
  TransitionBlockSchema,
]);

export const SceneFileSchema = z.object({
  schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
  sceneId: z.string().min(1),
  title: z.string().min(1),
  blocks: z.array(StoryBlockSchema),
});

export type StageSlot = z.infer<typeof StageSlotSchema>;
export type SpriteTransform = z.infer<typeof SpriteTransformSchema>;
export type SceneSetupBlock = z.infer<typeof SceneSetupBlockSchema>;
export type CharacterBlock = z.infer<typeof CharacterBlockSchema>;
export type DialogueBlock = z.infer<typeof DialogueBlockSchema>;
export type ChoiceOption = z.infer<typeof ChoiceOptionSchema>;
export type ChoiceBlock = z.infer<typeof ChoiceBlockSchema>;
export type JumpBlock = z.infer<typeof JumpBlockSchema>;
export type TransitionEffect = z.infer<typeof TransitionEffectSchema>;
export type TransitionBlock = z.infer<typeof TransitionBlockSchema>;
export type StoryBlock = z.infer<typeof StoryBlockSchema>;
export type SceneFile = z.infer<typeof SceneFileSchema>;
