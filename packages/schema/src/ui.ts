import { z } from 'zod';
import { CURRENT_SCHEMA_VERSION } from './project.js';

export const UiScreenIdSchema = z.enum([
  'dialogue',
  'choice',
  'title',
  'save_load',
  'backlog',
  'settings',
]);

export const UiAnchorSchema = z.enum([
  'top-left',
  'top-center',
  'top-right',
  'center-left',
  'center',
  'center-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
]);

export const UiBackgroundSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('none') }),
  z.object({ type: z.literal('solid'), color: z.string() }),
  z.object({
    type: z.literal('image'),
    asset: z.string(),
    fit: z.enum(['cover', 'contain', 'fill']).default('fill'),
  }),
  z.object({
    type: z.literal('nine-slice'),
    asset: z.string(),
    slice: z.tuple([z.number(), z.number(), z.number(), z.number()]),
  }),
]);

export const UiLayoutSchema = z.object({
  anchor: UiAnchorSchema.default('top-left'),
  x: z.number().default(0),
  y: z.number().default(0),
  width: z.number().positive().default(300),
  height: z.number().positive().default(100),
  zIndex: z.number().int().default(10),
});

export const UiStyleSchema = z.object({
  background: UiBackgroundSchema.default({ type: 'none' }),
  opacity: z.number().min(0).max(1).default(1),
  borderRadius: z.number().nonnegative().default(0),
  borderColor: z.string().optional(),
  borderWidth: z.number().nonnegative().default(0),
  backdropBlur: z.number().nonnegative().default(0),
  padding: z.tuple([z.number(), z.number(), z.number(), z.number()]).default([0, 0, 0, 0]),
  fontFamily: z.string().optional(),
  fontSize: z.number().positive().optional(),
  fontWeight: z.union([z.number(), z.string()]).optional(),
  lineHeight: z.number().positive().optional(),
  color: z.string().optional(),
  textAlign: z.enum(['left', 'center', 'right']).optional(),
  textShadow: z.string().optional(),
});

export const UiActionSchema = z.object({
  type: z.enum([
    'none',
    'next_line',
    'toggle_auto_play',
    'toggle_skip',
    'quick_save',
    'quick_load',
    'open_save_load',
    'open_settings',
    'open_story_tree',
    'open_screen',
    'close_screen',
    'start_game',
    'quit_game',
  ]),
  target: z.string().optional(),
});

export const UiWidgetTypeSchema = z.enum([
  'Panel',
  'Image',
  'Text',
  'Button',
  'DialogueBox',
  'ChoiceList',
]);

export const UiNodeSchema: z.ZodType<UiNode, z.ZodTypeDef, unknown> = z.lazy(() =>
  z.object({
    id: z.string().min(1),
    type: UiWidgetTypeSchema,
    name: z.string().min(1),
    locked: z.boolean().default(false),
    hidden: z.boolean().default(false),
    layout: UiLayoutSchema,
    style: UiStyleSchema.default({}),
    visibleWhen: z.enum(['always', 'speaker.hasName', 'hasChoices']).default('always'),
    text: z.string().optional(),
    binding: z.string().optional(),
    asset: z.string().optional(),
    action: UiActionSchema.optional(),
    hoverStyle: z
      .object({
        color: z.string().optional(),
        backgroundColor: z.string().optional(),
        scale: z.number().positive().optional(),
      })
      .optional(),
    children: z.array(UiNodeSchema).default([]),
  })
);

export interface UiNode {
  id: string;
  type: z.infer<typeof UiWidgetTypeSchema>;
  name: string;
  locked: boolean;
  hidden: boolean;
  layout: z.infer<typeof UiLayoutSchema>;
  style: z.infer<typeof UiStyleSchema>;
  visibleWhen: 'always' | 'speaker.hasName' | 'hasChoices';
  text?: string;
  binding?: string;
  asset?: string;
  action?: z.infer<typeof UiActionSchema>;
  hoverStyle?: {
    color?: string;
    backgroundColor?: string;
    scale?: number;
  };
  children: UiNode[];
}

export const UiScreenSchema = z.object({
  schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
  screenId: UiScreenIdSchema,
  title: z.string().min(1),
  nodes: z.array(UiNodeSchema),
});

export const UiThemeSchema = z.object({
  schemaVersion: z.number().int().positive().default(CURRENT_SCHEMA_VERSION),
  primaryFont: z.string().default('"Noto Sans TC", "Microsoft JhengHei", sans-serif'),
  accentColor: z.string().default('#FF8FA3'),
  surfaceColor: z.string().default('rgba(15, 23, 42, 0.82)'),
  textColor: z.string().default('#F8FAFC'),
  buttonClickSe: z.string().nullable().optional(),
});

export type UiScreenId = z.infer<typeof UiScreenIdSchema>;
export type UiAnchor = z.infer<typeof UiAnchorSchema>;
export type UiStyle = z.infer<typeof UiStyleSchema>;
export type UiScreen = z.infer<typeof UiScreenSchema>;
export type UiTheme = z.infer<typeof UiThemeSchema>;
