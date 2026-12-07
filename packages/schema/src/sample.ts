import type { CharacterDef } from './character.js';
import {
  CURRENT_SCHEMA_VERSION,
  type AudioAssetDef,
  type BackgroundDef,
  type FontAssetDef,
  type ProjectConfig,
} from './project.js';
import type { SceneFile } from './story.js';
import type { UiScreen, UiScreenId, UiTheme } from './ui.js';

export interface VnProjectBundle {
  project: ProjectConfig;
  characters: CharacterDef[];
  backgrounds: BackgroundDef[];
  audioAssets: AudioAssetDef[];
  fonts: FontAssetDef[];
  scenes: Record<string, SceneFile>;
  graphPositions?: Record<string, { x: number; y: number }>;
  uiTheme: UiTheme;
  uiScreens: Record<UiScreenId, UiScreen>;
}

const makeSvgBg = (c1: string, c2: string, label: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${c1}"/>
          <stop offset="100%" stop-color="${c2}"/>
        </linearGradient>
      </defs>
      <rect width="1920" height="1080" fill="url(#g)"/>
      <circle cx="1520" cy="240" r="110" fill="rgba(255,245,210,0.35)"/>
      <rect x="0" y="760" width="1920" height="320" fill="rgba(15,23,42,0.28)"/>
      <text x="64" y="96" font-family="sans-serif" font-size="34" fill="rgba(255,255,255,0.45)">${label}</text>
    </svg>`
  )}`;

const makeSvgChar = (accent: string, hair: string, expression: string, name: string) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="960" viewBox="0 0 600 960">
      <g>
        <ellipse cx="300" cy="210" rx="112" ry="125" fill="${hair}"/>
        <rect x="200" y="210" width="200" height="230" rx="50" fill="${hair}"/>
        <circle cx="300" cy="235" r="88" fill="#FFE6D5"/>
        <text x="300" y="255" text-anchor="middle" font-family="sans-serif" font-size="44" fill="#334155">${expression}</text>
        <path d="M165 440 C175 340 230 325 300 325 C370 325 425 340 435 440 L465 960 L135 960 Z" fill="${accent}"/>
        <path d="M250 335 L300 410 L350 335 Z" fill="#FFFFFF"/>
        <text x="300" y="610" text-anchor="middle" font-family="sans-serif" font-size="30" fill="rgba(255,255,255,0.85)">${name}</text>
      </g>
    </svg>`
  )}`;

export const SAMPLE_BACKGROUNDS = [
  {
    id: 'bg_classroom_sunset',
    label: '黃昏教室',
    asset: makeSvgBg('#2c1e4a', '#e88d67', 'BG: 黃昏教室'),
  },
  {
    id: 'bg_rooftop_day',
    label: '晴空天台',
    asset: makeSvgBg('#2563eb', '#93c5fd', 'BG: 晴空天台'),
  },
];

export function createSampleProject(): VnProjectBundle {
  return {
    project: {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      id: 'sample_vn_01',
      title: '午後社團室的約定（範例專案）',
      author: 'Studio Demo',
      resolution: { width: 1920, height: 1080 },
      startSceneId: 'ch1_01',
      autoFocusSpeaker: true,
      variables: [
        { id: 'affection_lin', name: '林小夏好感度', type: 'number', defaultValue: 0 },
      ],
    },
    backgrounds: [...SAMPLE_BACKGROUNDS],
    audioAssets: [],
    fonts: [],
    characters: [
      {
        id: 'char_lin',
        name: '林小夏',
        nameColor: '#FF8FA3',
        defaultAnchor: { x: 0.5, y: 1.0 },
        defaultScale: 0.92,
        defaultOffsetY: 30,
        poses: {
          normal: {
            type: 'single',
            label: '微笑',
            asset: makeSvgChar('#ec4899', '#4c1d95', '• ‿ •', '林小夏 / 微笑'),
          },
          happy: {
            type: 'single',
            label: '開心',
            asset: makeSvgChar('#f43f5e', '#4c1d95', '^ ▽ ^', '林小夏 / 開心'),
          },
          surprised: {
            type: 'single',
            label: '驚訝',
            asset: makeSvgChar('#db2777', '#4c1d95', 'O ﾛ O', '林小夏 / 驚訝'),
          },
        },
      },
      {
        id: 'char_chen',
        name: '陳柏宇',
        nameColor: '#60A5FA',
        defaultAnchor: { x: 0.5, y: 1.0 },
        defaultScale: 0.96,
        defaultOffsetY: 20,
        poses: {
          normal: {
            type: 'single',
            label: '平靜',
            asset: makeSvgChar('#2563eb', '#1e293b', '- _ -', '陳柏宇 / 平靜'),
          },
          smile: {
            type: 'single',
            label: '苦笑',
            asset: makeSvgChar('#3b82f6', '#1e293b', '• ᴗ •', '陳柏宇 / 苦笑'),
          },
        },
      },
    ],
    scenes: {
      ch1_01: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        sceneId: 'ch1_01',
        title: '第一章：午後教室',
        blocks: [
          {
            id: 'b_001',
            type: 'scene_setup',
            bg: {
              asset: SAMPLE_BACKGROUNDS[0].asset,
              transition: 'fade',
              durationMs: 500,
            },
          },
          {
            id: 'b_002',
            type: 'character',
            action: 'enter',
            characterId: 'char_lin',
            pose: 'normal',
            position: { slot: 'left', offsetX: 0, offsetY: 0, scale: 1.0, flipX: false },
            animation: { type: 'fade-slide-up', durationMs: 300 },
          },
          {
            id: 'b_003',
            type: 'dialogue',
            speakerId: 'char_lin',
            pose: 'happy',
            text: '你終於來了！再不快點，社團活動就要開始囉。',
          },
          {
            id: 'b_004',
            type: 'character',
            action: 'enter',
            characterId: 'char_chen',
            pose: 'normal',
            position: { slot: 'right', offsetX: 0, offsetY: 0, scale: 1.0, flipX: false },
            animation: { type: 'fade', durationMs: 300 },
          },
          {
            id: 'b_005',
            type: 'dialogue',
            speakerId: 'char_chen',
            pose: 'smile',
            text: '抱歉，路上順便去買了大家的飲料。你可以直接拖曳舞台上的立繪調整站位喔！',
          },
          {
            id: 'b_006',
            type: 'dialogue',
            speakerId: null,
            text: '夕陽斜照進教室，窗外的微風輕輕吹動了窗簾。（這是一句旁白，名字框會自動隱藏）',
          },
          {
            id: 'b_007',
            type: 'choice',
            prompt: '接下來要做什麼？',
            options: [
              { id: 'opt_1', text: '把冰紅茶遞給林小夏', setVars: { affection_lin: '+1' }, jumpToSceneId: 'ch1_02a' },
              { id: 'opt_2', text: '先去天台透透氣', jumpToSceneId: 'ch1_02b' },
            ],
          },
        ],
      },
      ch1_02a: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        sceneId: 'ch1_02a',
        title: '分支 A：遞出冰紅茶',
        blocks: [
          {
            id: 'b_2a_01',
            type: 'scene_setup',
            bg: { asset: SAMPLE_BACKGROUNDS[0].asset, transition: 'fade', durationMs: 400 },
          },
          {
            id: 'b_2a_02',
            type: 'character',
            action: 'enter',
            characterId: 'char_lin',
            pose: 'happy',
            position: { slot: 'center', offsetX: 0, offsetY: 0, scale: 1.0, flipX: false },
          },
          {
            id: 'b_2a_03',
            type: 'dialogue',
            speakerId: 'char_lin',
            pose: 'happy',
            text: '哇，剛好是我最喜歡的微糖紅茶！謝謝你！',
          },
        ],
      },
      ch1_02b: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        sceneId: 'ch1_02b',
        title: '分支 B：晴空天台',
        blocks: [
          {
            id: 'b_2b_01',
            type: 'scene_setup',
            bg: { asset: SAMPLE_BACKGROUNDS[1].asset, transition: 'fade', durationMs: 500 },
          },
          {
            id: 'b_2b_02',
            type: 'character',
            action: 'enter',
            characterId: 'char_chen',
            pose: 'normal',
            position: { slot: 'center', offsetX: 0, offsetY: 0, scale: 1.0, flipX: false },
          },
          {
            id: 'b_2b_03',
            type: 'dialogue',
            speakerId: 'char_chen',
            pose: 'smile',
            text: '天台的風真舒服啊。等一下我們再回教室討論分鏡吧。',
          },
        ],
      },
    },
    graphPositions: {
      ch1_01: { x: 320, y: 60 },
      ch1_02a: { x: 110, y: 310 },
      ch1_02b: { x: 530, y: 310 },
    },
    uiTheme: {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      primaryFont: '"Noto Sans TC", "Microsoft JhengHei", system-ui, sans-serif',
      accentColor: '#FF8FA3',
      surfaceColor: 'rgba(15, 23, 42, 0.84)',
      textColor: '#F8FAFC',
    },
    uiScreens: {
      dialogue: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        screenId: 'dialogue',
        title: '對話介面',
        nodes: [
          {
            id: 'name_plate',
            type: 'Panel',
            name: '角色名字框',
            locked: false,
            hidden: false,
            layout: { anchor: 'bottom-left', x: 160, y: -306, width: 300, height: 58, zIndex: 20 },
            visibleWhen: 'speaker.hasName',
            style: {
              background: { type: 'solid', color: 'rgba(30, 41, 59, 0.92)' },
              opacity: 1,
              borderRadius: 12,
              borderColor: 'rgba(255, 143, 163, 0.65)',
              borderWidth: 2,
              backdropBlur: 10,
              padding: [8, 20, 8, 20],
            },
            children: [
              {
                id: 'speaker_name_text',
                type: 'Text',
                name: '角色名稱文字',
                locked: false,
                hidden: false,
                layout: { anchor: 'top-left', x: 0, y: 0, width: 260, height: 42, zIndex: 21 },
                visibleWhen: 'always',
                binding: '{{speaker.name}}',
                style: {
                  background: { type: 'none' },
                  opacity: 1,
                  borderRadius: 0,
                  borderWidth: 0,
                  backdropBlur: 0,
                  padding: [0, 0, 0, 0],
                  fontSize: 28,
                  fontWeight: 700,
                  color: '#FF8FA3',
                  textAlign: 'left',
                },
                children: [],
              },
            ],
          },
          {
            id: 'dialogue_panel',
            type: 'DialogueBox',
            name: '主對話框',
            locked: false,
            hidden: false,
            layout: { anchor: 'bottom-center', x: 0, y: -40, width: 1600, height: 250, zIndex: 10 },
            visibleWhen: 'always',
            style: {
              background: { type: 'solid', color: 'rgba(15, 23, 42, 0.84)' },
              opacity: 1,
              borderRadius: 18,
              borderColor: 'rgba(148, 163, 184, 0.35)',
              borderWidth: 2,
              backdropBlur: 12,
              padding: [36, 48, 36, 48],
              fontSize: 32,
              lineHeight: 1.6,
              color: '#F8FAFC',
              textAlign: 'left',
              textShadow: '0 2px 6px rgba(0,0,0,0.45)',
            },
            children: [],
          },
          {
            id: 'btn_quick_save',
            type: 'Button',
            name: '快速存檔按鈕',
            locked: false,
            hidden: false,
            layout: { anchor: 'bottom-right', x: -290, y: -56, width: 110, height: 38, zIndex: 30 },
            visibleWhen: 'always',
            text: 'Q.SAVE',
            action: { type: 'quick_save' },
            style: {
              background: { type: 'solid', color: 'rgba(51, 65, 85, 0.7)' },
              opacity: 0.9,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: 'rgba(148, 163, 184, 0.3)',
              backdropBlur: 0,
              padding: [4, 12, 4, 12],
              fontSize: 18,
              color: '#CBD5E1',
              textAlign: 'center',
            },
            hoverStyle: { color: '#FFFFFF', backgroundColor: 'rgba(255, 143, 163, 0.35)', scale: 1.04 },
            children: [],
          },
          {
            id: 'btn_auto_play',
            type: 'Button',
            name: '自動播放按鈕',
            locked: false,
            hidden: false,
            layout: { anchor: 'bottom-right', x: -170, y: -56, width: 100, height: 38, zIndex: 30 },
            visibleWhen: 'always',
            text: 'AUTO',
            action: { type: 'toggle_auto_play' },
            style: {
              background: { type: 'solid', color: 'rgba(51, 65, 85, 0.7)' },
              opacity: 0.9,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: 'rgba(148, 163, 184, 0.3)',
              backdropBlur: 0,
              padding: [4, 12, 4, 12],
              fontSize: 18,
              color: '#CBD5E1',
              textAlign: 'center',
            },
            hoverStyle: { color: '#FFFFFF', backgroundColor: 'rgba(255, 143, 163, 0.35)', scale: 1.04 },
            children: [],
          },
        ],
      },
      choice: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        screenId: 'choice',
        title: '選項介面',
        nodes: [
          {
            id: 'choice_list',
            type: 'ChoiceList',
            name: '選項列表容器',
            locked: false,
            hidden: false,
            layout: { anchor: 'center', x: 0, y: -40, width: 920, height: 320, zIndex: 40 },
            visibleWhen: 'hasChoices',
            style: {
              background: { type: 'solid', color: 'rgba(15, 23, 42, 0.88)' },
              opacity: 1,
              borderRadius: 14,
              borderColor: 'rgba(255, 143, 163, 0.6)',
              borderWidth: 2,
              backdropBlur: 10,
              padding: [18, 32, 18, 32],
              fontSize: 28,
              color: '#F8FAFC',
              textAlign: 'center',
            },
            children: [],
          },
        ],
      },
      title: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        screenId: 'title',
        title: '標題主選單',
        nodes: [
          {
            id: 'title_logo',
            type: 'Text',
            name: '遊戲標題文字',
            locked: false,
            hidden: false,
            layout: { anchor: 'center', x: 0, y: -140, width: 1200, height: 120, zIndex: 20 },
            visibleWhen: 'always',
            text: '午後社團室的約定',
            style: {
              background: { type: 'none' },
              opacity: 1,
              borderRadius: 0,
              borderWidth: 0,
              backdropBlur: 0,
              padding: [0, 0, 0, 0],
              fontSize: 72,
              fontWeight: 800,
              color: '#FFFFFF',
              textAlign: 'center',
              textShadow: '0 6px 24px rgba(0,0,0,0.6)',
            },
            children: [],
          },
          {
            id: 'btn_start',
            type: 'Button',
            name: '開始遊戲按鈕',
            locked: false,
            hidden: false,
            layout: { anchor: 'center', x: 0, y: 60, width: 320, height: 68, zIndex: 25 },
            visibleWhen: 'always',
            text: '開始遊戲',
            action: { type: 'start_game' },
            style: {
              background: { type: 'solid', color: 'rgba(255, 143, 163, 0.9)' },
              opacity: 1,
              borderRadius: 34,
              borderWidth: 0,
              backdropBlur: 0,
              padding: [12, 24, 12, 24],
              fontSize: 28,
              fontWeight: 700,
              color: '#0F172A',
              textAlign: 'center',
            },
            children: [],
          },
          {
            id: 'btn_title_load',
            type: 'Button',
            name: '讀取存檔按鈕',
            locked: false,
            hidden: false,
            layout: { anchor: 'center', x: 0, y: 148, width: 320, height: 64, zIndex: 25 },
            visibleWhen: 'always',
            text: '讀取存檔',
            action: { type: 'open_screen', target: 'save_load' },
            style: {
              background: { type: 'solid', color: 'rgba(30, 41, 59, 0.88)' },
              opacity: 1,
              borderRadius: 32,
              borderWidth: 2,
              borderColor: 'rgba(148, 163, 184, 0.45)',
              backdropBlur: 8,
              padding: [12, 24, 12, 24],
              fontSize: 26,
              fontWeight: 600,
              color: '#F8FAFC',
              textAlign: 'center',
            },
            children: [],
          },
          {
            id: 'btn_title_quit',
            type: 'Button',
            name: '離開遊戲按鈕',
            locked: false,
            hidden: false,
            layout: { anchor: 'center', x: 0, y: 230, width: 320, height: 58, zIndex: 25 },
            visibleWhen: 'always',
            text: '離開遊戲',
            action: { type: 'quit_game' },
            style: {
              background: { type: 'solid', color: 'rgba(15, 23, 42, 0.72)' },
              opacity: 0.9,
              borderRadius: 29,
              borderWidth: 1,
              borderColor: 'rgba(148, 163, 184, 0.3)',
              backdropBlur: 6,
              padding: [10, 24, 10, 24],
              fontSize: 24,
              fontWeight: 500,
              color: '#CBD5E1',
              textAlign: 'center',
            },
            children: [],
          },
        ],
      },
      save_load: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        screenId: 'save_load',
        title: '存讀檔介面',
        nodes: [],
      },
      backlog: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        screenId: 'backlog',
        title: '對話紀錄',
        nodes: [],
      },
      settings: {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        screenId: 'settings',
        title: '系統設定',
        nodes: [],
      },
    },
  };
}
