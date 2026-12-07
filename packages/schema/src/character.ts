import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION } from './project.js';

export const AnchorSchema = z.object({
  x: z.number().min(0).max(1).default(0.5),
  y: z.number().min(0).max(1).default(1.0),
});

export const SinglePoseSchema = z.object({
  type: z.literal('single'),
  label: z.string().min(1),
  asset: z.string().min(1),
});

export const LayeredPoseSchema = z.object({
  type: z.literal('layered'),
  label: z.string().min(1),
  layers: z.array(
    z.object({
      name: z.string().min(1),
      asset: z.string().min(1),
      offsetX: z.number().default(0),
      offsetY: z.number().default(0),
    })
  ),
});

export const CharacterPoseSchema = z.discriminatedUnion('type', [
  SinglePoseSchema,
  LayeredPoseSchema,
]);

export const CharacterDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  nameColor: z.string().default('#FFFFFF'),
  defaultAnchor: AnchorSchema.default({ x: 0.5, y: 1.0 }),
  defaultScale: z.number().positive().default(1.0),
  defaultOffsetY: z.number().default(0),
  poses: z.record(z.string(), CharacterPoseSchema),
});

export const CharactersFileSchema = z.object({
  schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
  characters: z.array(CharacterDefSchema),
});

export type CharacterPose = z.infer<typeof CharacterPoseSchema>;
export type CharacterDef = z.infer<typeof CharacterDefSchema>;
export type CharactersFile = z.infer<typeof CharactersFileSchema>;
