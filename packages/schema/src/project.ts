import { z } from 'zod';

export const CURRENT_SCHEMA_VERSION = 1;

export const ResolutionSchema = z.object({
  width: z.number().int().positive().default(1920),
  height: z.number().int().positive().default(1080),
});

export const VariableDefSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(['number', 'boolean', 'string']),
  defaultValue: z.union([z.number(), z.boolean(), z.string()]),
});

export const ProjectConfigSchema = z.object({
  schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
  id: z.string().min(1),
  title: z.string().min(1),
  author: z.string().default(''),
  resolution: ResolutionSchema.default({ width: 1920, height: 1080 }),
  startSceneId: z.string().min(1),
  autoFocusSpeaker: z.boolean().default(true),
  variables: z.array(VariableDefSchema).default([]),
});

export const BackgroundDefSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  asset: z.string().min(1),
});

export const AudioCategorySchema = z.enum(['bgm', 'voice', 'se']);

export const AudioAssetDefSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  category: AudioCategorySchema,
  asset: z.string().min(1),
});

export const FontAssetDefSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  family: z.string().min(1),
  asset: z.string().min(1),
});

export type Resolution = z.infer<typeof ResolutionSchema>;
export type VariableDef = z.infer<typeof VariableDefSchema>;
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;
export type BackgroundDef = z.infer<typeof BackgroundDefSchema>;
export type AudioCategory = z.infer<typeof AudioCategorySchema>;
export type AudioAssetDef = z.infer<typeof AudioAssetDefSchema>;
export type FontAssetDef = z.infer<typeof FontAssetDefSchema>;
