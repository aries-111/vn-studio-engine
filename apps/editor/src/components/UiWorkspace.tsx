import React, { useEffect, useMemo } from 'react';
import {
  Copy,
  Eye,
  EyeOff,
  ImagePlus,
  Lock,
  Plus,
  Trash2,
  Type,
  Unlock,
} from 'lucide-react';
import { reconstructStageState, type StageSnapshot } from '@vn-engine/runtime';
import type { UiAnchor, UiNode, UiScreenId } from '@vn-engine/schema';
import { importLocalFont, importLocalImage } from '../services/projectIo';
import { useEditorStore, type UiMockPreset } from '../store/editorStore';
import { StageCanvas } from './StageCanvas';

const ANCHORS: { key: UiAnchor; label: string }[] = [
  { key: 'top-left', label: '左上' },
  { key: 'top-center', label: '中上' },
  { key: 'top-right', label: '右上' },
  { key: 'center-left', label: '左中' },
  { key: 'center', label: '正中' },
  { key: 'center-right', label: '右中' },
  { key: 'bottom-left', label: '左下' },
  { key: 'bottom-center', label: '中下' },
  { key: 'bottom-right', label: '右下' },
];

const MOCK_PRESETS: { key: UiMockPreset; label: string }[] = [
  { key: 'live', label: '即時劇本資料' },
  { key: 'long_text', label: '超長爆字測試' },
  { key: 'narration', label: '無名字旁白' },
  { key: 'choices', label: '分支選項預覽' },
];

const WIDGET_BUTTONS: { type: UiNode['type']; label: string }[] = [
  { type: 'Panel', label: '面板' },
  { type: 'Image', label: '圖片' },
  { type: 'Text', label: '文字' },
  { type: 'Button', label: '按鈕' },
  { type: 'DialogueBox', label: '對話框' },
  { type: 'ChoiceList', label: '選項列' },
];

const ACTION_OPTIONS: { value: NonNullable<UiNode['action']>['type']; label: string }[] = [
  { value: 'none', label: '無動作' },
  { value: 'next_line', label: '推進下一句' },
  { value: 'toggle_auto_play', label: '切換自動播放 (AUTO)' },
  { value: 'toggle_skip', label: '切換快進 (SKIP)' },
  { value: 'quick_save', label: '快速存檔 (Q.SAVE)' },
  { value: 'quick_load', label: '快速讀檔 (Q.LOAD)' },
  { value: 'open_save_load', label: '開啟一般存檔介面 (SAVE / LOAD)' },
  { value: 'open_settings', label: '開啟系統設定 (SETTINGS)' },
  { value: 'open_story_tree', label: '開啟劇情樹狀圖 (FLOWCHART)' },
  { value: 'open_screen', label: '開啟其他畫面' },
  { value: 'close_screen', label: '關閉當前畫面' },
  { value: 'start_game', label: '開始遊戲' },
  { value: 'quit_game', label: '離開遊戲' },
];

function findNode(nodes: UiNode[], id: string | null): UiNode | null {
  if (!id) return null;
  for (const n of nodes) {
    if (n.id === id) return n;
    const c = findNode(n.children, id);
    if (c) return c;
  }
  return null;
}

export const UiWorkspace: React.FC = () => {
  const {
    bundle,
    projectDir,
    activeSceneId,
    selectedBlockId,
    activeUiScreenId,
    selectedUiNodeId,
    uiMockPreset,
    setActiveUiScreen,
    selectUiNode,
    setUiMockPreset,
    updateUiNode,
    addUiNode,
    duplicateUiNode,
    deleteUiNode,
    addImportedFont,
    deleteFontAsset,
    setPrimaryFont,
    setStatusMessage,
  } = useEditorStore();

  const handleImportFont = async () => {
    try {
      const f = await importLocalFont(projectDir);
      if (f) {
        addImportedFont(f.label, f.assetUrl);
      }
    } catch (err) {
      setStatusMessage(`匯入字型失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const screen = bundle.uiScreens[activeUiScreenId];
  const selectedNode = findNode(screen.nodes, selectedUiNodeId);

  // Arrow key nudging (1px / Shift+10px) for selected UI node
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!selectedNode || selectedNode.locked) return;

      const step = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        updateUiNode(selectedNode.id, (n) => {
          n.layout.x -= step;
        });
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        updateUiNode(selectedNode.id, (n) => {
          n.layout.x += step;
        });
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        updateUiNode(selectedNode.id, (n) => {
          n.layout.y -= step;
        });
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        updateUiNode(selectedNode.id, (n) => {
          n.layout.y += step;
        });
      } else if (e.key === 'Delete') {
        e.preventDefault();
        deleteUiNode(selectedNode.id);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedNode, updateUiNode, deleteUiNode]);

  const previewSnapshot: StageSnapshot = useMemo(() => {
    const scene = bundle.scenes[activeSceneId];
    const base = scene
      ? reconstructStageState(
          scene,
          selectedBlockId,
          bundle.characters,
          bundle.project.resolution,
          bundle.project.autoFocusSpeaker
        )
      : { backgroundAsset: null, bgmAsset: null, characters: [], dialogue: null, choices: null };

    if (uiMockPreset === 'long_text') {
      return {
        ...base,
        dialogue: {
          speakerId: 'char_lin',
          speakerName: '林小夏',
          speakerColor: '#FF8FA3',
          text: '這是一段專門用來測試對話框寬度、行高與自動換行的超長測試文字。當劇本寫手寫出三行以上的長篇獨白時，你可以立即在畫布上確認文字會不會超出邊界或與右下角快捷按鈕重疊。',
        },
      };
    }
    if (uiMockPreset === 'narration') {
      return {
        ...base,
        dialogue: {
          speakerId: null,
          speakerName: '',
          speakerColor: '#FFFFFF',
          text: '無說話者旁白測試：觀察角色名字框是否依 visibleWhen 規則自動隱藏。',
        },
      };
    }
    if (uiMockPreset === 'choices') {
      return {
        ...base,
        choices: [
          { id: 'm1', text: '選項一：把冰紅茶遞給她', jumpToSceneId: '' },
          { id: 'm2', text: '選項二：先去天台吹吹風', jumpToSceneId: '' },
          { id: 'm3', text: '選項三：留在教室整理社團資料', jumpToSceneId: '' },
        ],
      };
    }
    return base;
  }, [bundle, activeSceneId, selectedBlockId, uiMockPreset]);

  const handleImportUiAsset = async (mode: 'image' | 'nine-slice' | 'node-asset') => {
    if (!selectedNode) return;
    try {
      const img = await importLocalImage('ui', projectDir);
      if (!img) return;
      updateUiNode(selectedNode.id, (n) => {
        if (mode === 'node-asset') {
          n.asset = img.assetUrl;
        } else if (mode === 'image') {
          n.style.background = { type: 'image', asset: img.assetUrl, fit: 'fill' };
        } else {
          const prevSlice =
            n.style.background.type === 'nine-slice'
              ? n.style.background.slice
              : ([24, 24, 24, 24] as [number, number, number, number]);
          n.style.background = { type: 'nine-slice', asset: img.assetUrl, slice: prevSlice };
        }
      });
      setStatusMessage(`已匯入 UI 圖片：${img.label}`);
    } catch (err) {
      setStatusMessage(`匯入 UI 圖片失敗：${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const renderLayerRow = (node: UiNode, depth = 0) => (
    <React.Fragment key={node.id}>
      <div
        onClick={() => selectUiNode(node.id)}
        style={{ paddingLeft: 10 + depth * 14 }}
        className={`group flex items-center justify-between pr-1.5 py-1.5 rounded text-xs cursor-pointer ${
          node.id === selectedUiNodeId
            ? 'bg-sky-500/20 text-sky-200 font-medium'
            : 'text-slate-300 hover:bg-slate-800'
        }`}
      >
        <span className="truncate">
          <span className="text-[10px] text-slate-500 mr-1.5">{node.type}</span>
          {node.name}
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              duplicateUiNode(node.id);
            }}
            title="複製元件"
            className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-slate-100"
          >
            <Copy className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              updateUiNode(node.id, (n) => {
                n.hidden = !n.hidden;
              });
            }}
            title="顯示／隱藏"
            className="p-0.5 text-slate-400 hover:text-slate-100"
          >
            {node.hidden ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              updateUiNode(node.id, (n) => {
                n.locked = !n.locked;
              });
            }}
            title="鎖定／解鎖"
            className="p-0.5 text-slate-400 hover:text-slate-100"
          >
            {node.locked ? (
              <Lock className="w-3.5 h-3.5 text-amber-400" />
            ) : (
              <Unlock className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              deleteUiNode(node.id);
            }}
            title="刪除元件"
            className="opacity-0 group-hover:opacity-100 p-0.5 text-slate-400 hover:text-rose-400"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>
      </div>
      {node.children.map((c) => renderLayerRow(c, depth + 1))}
    </React.Fragment>
  );

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden">
      {/* Left Sidebar: Screens + Add Widget + Layer Tree */}
      <aside className="w-64 bg-slate-900 border-r border-slate-800 flex flex-col shrink-0 overflow-y-auto">
        <div className="p-3 border-b border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            標準畫面 (Screens)
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {(Object.keys(bundle.uiScreens) as UiScreenId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveUiScreen(id)}
                className={`px-2 py-1.5 rounded text-xs text-left transition ${
                  id === activeUiScreenId
                    ? 'bg-rose-500/20 text-rose-300 font-medium border border-rose-500/40'
                    : 'bg-slate-800/60 text-slate-300 hover:bg-slate-800 border border-transparent'
                }`}
              >
                {bundle.uiScreens[id].title}
              </button>
            ))}
          </div>
        </div>

        <div className="p-3 border-b border-slate-800">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            新增元件
          </div>
          <div className="grid grid-cols-3 gap-1">
            {WIDGET_BUTTONS.map((w) => (
              <button
                key={w.type}
                type="button"
                onClick={() => addUiNode(w.type)}
                className="flex items-center justify-center gap-0.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-slate-200 transition"
              >
                <Plus className="w-3 h-3 text-sky-400" />
                {w.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-3 flex-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-2">
            圖層樹 (Widget Tree)
          </div>
          {screen.nodes.length === 0 ? (
            <div className="text-xs text-slate-500">點擊上方按鈕新增第一個 UI 元件</div>
          ) : (
            <div className="space-y-0.5">{screen.nodes.map((n) => renderLayerRow(n))}</div>
          )}
        </div>

        {/* Custom Font Library */}
        <div className="p-3 border-t border-slate-800">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              自訂字型庫 (Fonts)
            </span>
            <button
              type="button"
              onClick={handleImportFont}
              className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[11px] text-violet-300 transition"
              title="匯入 .ttf / .otf / .woff / .woff2 字型檔"
            >
              <Type className="w-3 h-3" />
              匯入字型
            </button>
          </div>
          {(bundle.fonts ?? []).length === 0 ? (
            <div className="text-[11px] text-slate-500">
              支援匯入 TTF / OTF / WOFF2，匯入後自動套用為全域字型
            </div>
          ) : (
            <div className="space-y-1.5">
              {(bundle.fonts ?? []).map((f) => {
                const isPrimary = bundle.uiTheme.primaryFont.includes(f.family);
                return (
                  <div
                    key={f.id}
                    className="flex items-center justify-between gap-1 rounded bg-slate-800/70 px-2 py-1.5 text-xs text-slate-200"
                  >
                    <span
                      className="truncate flex-1"
                      style={{ fontFamily: `"${f.family}", sans-serif` }}
                      title={f.label}
                    >
                      {f.label}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setPrimaryFont(`"${f.family}", "Noto Sans TC", "Microsoft JhengHei", sans-serif`)
                      }
                      className={`px-1.5 py-0.5 rounded text-[10px] shrink-0 transition ${
                        isPrimary
                          ? 'bg-violet-500/25 text-violet-200 border border-violet-400/40'
                          : 'bg-slate-900 hover:bg-slate-700 text-slate-300'
                      }`}
                    >
                      {isPrimary ? '全域中' : '設全域'}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteFontAsset(f.id)}
                      title="刪除此字型"
                      className="p-0.5 rounded text-slate-500 hover:text-rose-400 shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Center: Mock Data Test Bar + Live 1920x1080 UI Canvas */}
      <main className="flex-1 flex flex-col min-w-0 min-h-0">
        <div className="px-4 py-2 bg-slate-900/70 border-b border-slate-800 flex items-center justify-between gap-2">
          <span className="text-xs text-slate-400 truncate">
            拖曳移動、右下角拉縮放、方向鍵微調（Shift+方向鍵 10px）
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            {MOCK_PRESETS.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => setUiMockPreset(p.key)}
                className={`px-2.5 py-1 rounded text-xs transition ${
                  uiMockPreset === p.key
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    : 'bg-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 min-h-0">
          <StageCanvas
            snapshot={previewSnapshot}
            uiScreen={screen}
            uiTheme={bundle.uiTheme}
            designWidth={bundle.project.resolution.width}
            designHeight={bundle.project.resolution.height}
            interactionMode="ui"
            selectedUiNodeId={selectedUiNodeId}
            onSelectUiNode={selectUiNode}
            onMoveUiNode={(nodeId, nextX, nextY) =>
              updateUiNode(
                nodeId,
                (n) => {
                  n.layout.x = nextX;
                  n.layout.y = nextY;
                },
                false
              )
            }
            onResizeUiNode={(nodeId, nextW, nextH) =>
              updateUiNode(
                nodeId,
                (n) => {
                  n.layout.width = nextW;
                  n.layout.height = nextH;
                },
                false
              )
            }
          />
        </div>
      </main>

      {/* Right Sidebar: Rich UI Node Inspector */}
      <aside className="w-80 bg-slate-900 border-l border-slate-800 p-4 overflow-y-auto shrink-0">
        <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
          UI 元件屬性檢查器
        </div>

        {selectedNode ? (
          <div className="space-y-4">
            {/* Name & ID */}
            <div className="pb-3 border-b border-slate-800 space-y-1.5">
              <input
                type="text"
                value={selectedNode.name}
                onChange={(e) =>
                  updateUiNode(selectedNode.id, (n) => {
                    n.name = e.target.value;
                  })
                }
                className="w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-sm font-semibold text-sky-300"
              />
              <div className="text-[11px] text-slate-500">
                {selectedNode.type} · #{selectedNode.id}
              </div>
            </div>

            {/* Image Widget Asset */}
            {selectedNode.type === 'Image' && (
              <div className="space-y-2 pb-3 border-b border-slate-800">
                <div className="text-xs text-slate-400">圖片內容</div>
                <button
                  type="button"
                  onClick={() => handleImportUiAsset('node-asset')}
                  className="w-full flex items-center justify-center gap-1.5 py-2 rounded bg-slate-800 hover:bg-slate-700 text-xs text-sky-300 transition"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  從本機匯入圖片
                </button>
              </div>
            )}

            {/* Text & Binding */}
            {(selectedNode.type === 'Text' || selectedNode.type === 'Button') && (
              <div className="space-y-2 pb-3 border-b border-slate-800">
                <label className="block text-xs text-slate-400">
                  顯示文字／資料綁定
                  <input
                    type="text"
                    value={selectedNode.binding ?? selectedNode.text ?? ''}
                    onChange={(e) =>
                      updateUiNode(selectedNode.id, (n) => {
                        const val = e.target.value;
                        if (val.includes('{{')) {
                          n.binding = val;
                          n.text = undefined;
                        } else {
                          n.text = val;
                          n.binding = undefined;
                        }
                      })
                    }
                    className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                  />
                </label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      updateUiNode(selectedNode.id, (n) => {
                        n.binding = '{{speaker.name}}';
                        n.text = undefined;
                      })
                    }
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-rose-300"
                  >
                    + 說話者名稱
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateUiNode(selectedNode.id, (n) => {
                        n.binding = '{{dialogue.text}}';
                        n.text = undefined;
                      })
                    }
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[10px] text-sky-300"
                  >
                    + 當前對白
                  </button>
                </div>
              </div>
            )}

            {/* Anchor & Geometry */}
            <div className="space-y-2.5 pb-3 border-b border-slate-800">
              <div>
                <div className="text-xs text-slate-400 mb-1.5">基準錨點 (Anchor)</div>
                <div className="grid grid-cols-3 gap-1">
                  {ANCHORS.map((a) => (
                    <button
                      key={a.key}
                      type="button"
                      onClick={() =>
                        updateUiNode(selectedNode.id, (n) => {
                          n.layout.anchor = a.key;
                        })
                      }
                      className={`py-1 rounded text-[11px] border ${
                        selectedNode.layout.anchor === a.key
                          ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                          : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {a.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(['x', 'y', 'width', 'height'] as const).map((field) => (
                  <label key={field} className="text-xs text-slate-400">
                    {field.toUpperCase()}
                    <input
                      type="number"
                      value={selectedNode.layout[field]}
                      onChange={(e) =>
                        updateUiNode(selectedNode.id, (n) => {
                          n.layout[field] = Number(e.target.value) || 0;
                        })
                      }
                      className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                    />
                  </label>
                ))}
              </div>

              <label className="block text-xs text-slate-400">
                層級 (zIndex)
                <input
                  type="number"
                  value={selectedNode.layout.zIndex}
                  onChange={(e) =>
                    updateUiNode(selectedNode.id, (n) => {
                      n.layout.zIndex = Number(e.target.value) || 0;
                    })
                  }
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                />
              </label>
            </div>

            {/* Background & 9-Slice Editor */}
            <div className="space-y-2.5 pb-3 border-b border-slate-800">
              <div className="text-xs text-slate-400">底圖與九宮格設定</div>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { key: 'none', label: '透明' },
                    { key: 'solid', label: '純色' },
                    { key: 'image', label: '圖片' },
                    { key: 'nine-slice', label: '九宮格' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() =>
                      updateUiNode(selectedNode.id, (n) => {
                        if (m.key === 'none') n.style.background = { type: 'none' };
                        else if (m.key === 'solid')
                          n.style.background = { type: 'solid', color: 'rgba(15, 23, 42, 0.85)' };
                        else if (m.key === 'image')
                          n.style.background = {
                            type: 'image',
                            asset:
                              n.style.background.type === 'nine-slice'
                                ? n.style.background.asset
                                : '',
                            fit: 'fill',
                          };
                        else
                          n.style.background = {
                            type: 'nine-slice',
                            asset:
                              n.style.background.type === 'image' ? n.style.background.asset : '',
                            slice: [24, 24, 24, 24],
                          };
                      })
                    }
                    className={`py-1 rounded text-[11px] border ${
                      selectedNode.style.background.type === m.key
                        ? 'bg-rose-500/20 border-rose-400 text-rose-200'
                        : 'bg-slate-800 border-slate-700 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {selectedNode.style.background.type === 'solid' && (
                <label className="block text-xs text-slate-400">
                  背景顏色 (Hex / RGBA)
                  <input
                    type="text"
                    value={selectedNode.style.background.color}
                    onChange={(e) =>
                      updateUiNode(selectedNode.id, (n) => {
                        if (n.style.background.type === 'solid') {
                          n.style.background.color = e.target.value;
                        }
                      })
                    }
                    className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
                  />
                </label>
              )}

              {selectedNode.style.background.type === 'image' && (
                <button
                  type="button"
                  onClick={() => handleImportUiAsset('image')}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-amber-300"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  匯入底圖圖片
                </button>
              )}

              {selectedNode.style.background.type === 'nine-slice' && (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={() => handleImportUiAsset('nine-slice')}
                    className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-amber-300"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                    匯入九宮格邊框圖
                  </button>

                  {/* Visual 9-Slice Guide Preview */}
                  <div className="relative h-28 rounded bg-slate-950 border border-slate-700 overflow-hidden flex items-center justify-center">
                    {selectedNode.style.background.asset ? (
                      <img
                        src={selectedNode.style.background.asset}
                        alt="9-slice preview"
                        className="max-w-full max-h-full object-contain opacity-80"
                      />
                    ) : (
                      <span className="text-[11px] text-slate-600">尚未匯入邊框圖</span>
                    )}
                    {/* 4 dashed cut lines */}
                    <div
                      style={{ top: `${Math.min(45, selectedNode.style.background.slice[0] / 2)}%` }}
                      className="absolute inset-x-0 border-t border-dashed border-rose-400/90 pointer-events-none"
                    />
                    <div
                      style={{ bottom: `${Math.min(45, selectedNode.style.background.slice[2] / 2)}%` }}
                      className="absolute inset-x-0 border-t border-dashed border-rose-400/90 pointer-events-none"
                    />
                    <div
                      style={{ left: `${Math.min(45, selectedNode.style.background.slice[3] / 2)}%` }}
                      className="absolute inset-y-0 border-l border-dashed border-sky-400/90 pointer-events-none"
                    />
                    <div
                      style={{ right: `${Math.min(45, selectedNode.style.background.slice[1] / 2)}%` }}
                      className="absolute inset-y-0 border-l border-dashed border-sky-400/90 pointer-events-none"
                    />
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {(['上', '右', '下', '左'] as const).map((lbl, idx) => (
                      <label key={lbl} className="text-[11px] text-slate-400 text-center">
                        {lbl}
                        <input
                          type="number"
                          min={0}
                          value={
                            selectedNode.style.background.type === 'nine-slice'
                              ? selectedNode.style.background.slice[idx]
                              : 0
                          }
                          onChange={(e) =>
                            updateUiNode(selectedNode.id, (n) => {
                              if (n.style.background.type === 'nine-slice') {
                                n.style.background.slice[idx] = Math.max(
                                  0,
                                  Number(e.target.value) || 0
                                );
                              }
                            })
                          }
                          className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-1 py-0.5 text-center text-slate-100"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  圓角 (px)
                  <input
                    type="number"
                    min={0}
                    value={selectedNode.style.borderRadius}
                    onChange={(e) =>
                      updateUiNode(selectedNode.id, (n) => {
                        n.style.borderRadius = Math.max(0, Number(e.target.value) || 0);
                      })
                    }
                    className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                  />
                </label>
                <label className="text-xs text-slate-400">
                  毛玻璃 (px)
                  <input
                    type="number"
                    min={0}
                    value={selectedNode.style.backdropBlur}
                    onChange={(e) =>
                      updateUiNode(selectedNode.id, (n) => {
                        n.style.backdropBlur = Math.max(0, Number(e.target.value) || 0);
                      })
                    }
                    className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                  />
                </label>
              </div>

              <label className="block text-xs text-slate-400">
                不透明度 ({Math.round(selectedNode.style.opacity * 100)}%)
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={selectedNode.style.opacity}
                  onChange={(e) =>
                    updateUiNode(
                      selectedNode.id,
                      (n) => {
                        n.style.opacity = Number(e.target.value);
                      },
                      false
                    )
                  }
                  className="mt-1.5 w-full accent-sky-400"
                />
              </label>
            </div>

            {/* Typography */}
            <div className="space-y-2 pb-3 border-b border-slate-800">
              <div className="text-xs text-slate-400">字體排版</div>
              <label className="block text-xs text-slate-400">
                字型 (Font Family)
                <select
                  value={selectedNode.style.fontFamily ?? ''}
                  onChange={(e) =>
                    updateUiNode(selectedNode.id, (n) => {
                      n.style.fontFamily = e.target.value || undefined;
                    })
                  }
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-xs text-slate-100"
                >
                  <option value="">（跟隨全域主題字型）</option>
                  <option value='"Noto Sans TC", "Microsoft JhengHei", sans-serif'>
                    系統預設黑體
                  </option>
                  <option value='"Noto Serif TC", "PMingLiU", serif'>
                    系統明體 / 襯線體
                  </option>
                  {(bundle.fonts ?? []).map((f) => (
                    <option key={f.id} value={`"${f.family}", sans-serif`}>
                      自訂：{f.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs text-slate-400">
                  字號 (px)
                  <input
                    type="number"
                    min={10}
                    value={selectedNode.style.fontSize ?? 28}
                    onChange={(e) =>
                      updateUiNode(selectedNode.id, (n) => {
                        n.style.fontSize = Math.max(10, Number(e.target.value) || 24);
                      })
                    }
                    className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1 text-slate-100"
                  />
                </label>
                <label className="text-xs text-slate-400">
                  文字顏色
                  <input
                    type="color"
                    value={
                      selectedNode.style.color?.startsWith('#')
                        ? selectedNode.style.color
                        : '#F8FAFC'
                    }
                    onChange={(e) =>
                      updateUiNode(selectedNode.id, (n) => {
                        n.style.color = e.target.value;
                      })
                    }
                    className="mt-1 w-full h-7 bg-slate-950 border border-slate-700 rounded px-1 cursor-pointer"
                  />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {(['left', 'center', 'right'] as const).map((align) => (
                  <button
                    key={align}
                    type="button"
                    onClick={() =>
                      updateUiNode(selectedNode.id, (n) => {
                        n.style.textAlign = align;
                      })
                    }
                    className={`py-1 rounded text-[11px] border ${
                      (selectedNode.style.textAlign ?? 'left') === align
                        ? 'bg-sky-500/20 border-sky-400 text-sky-200'
                        : 'bg-slate-800 border-slate-700 text-slate-400'
                    }`}
                  >
                    {align === 'left' ? '靠左' : align === 'center' ? '置中' : '靠右'}
                  </button>
                ))}
              </div>
            </div>

            {/* Action & Visibility */}
            <div className="space-y-2.5">
              {selectedNode.type === 'Button' && (
                <>
                  <label className="block text-xs text-slate-400">
                    按鈕點擊動作 (Action)
                    <select
                      value={selectedNode.action?.type ?? 'none'}
                      onChange={(e) =>
                        updateUiNode(selectedNode.id, (n) => {
                          const nextType = e.target.value as NonNullable<UiNode['action']>['type'];
                          n.action =
                            nextType === 'open_screen'
                              ? { type: nextType, target: n.action?.target ?? 'save_load' }
                              : { type: nextType };
                        })
                      }
                      className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                    >
                      {ACTION_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  {selectedNode.action?.type === 'open_screen' && (
                    <label className="block text-xs text-slate-400">
                      目標畫面 (Target Screen)
                      <select
                        value={selectedNode.action.target ?? 'save_load'}
                        onChange={(e) =>
                          updateUiNode(selectedNode.id, (n) => {
                            n.action = {
                              type: 'open_screen',
                              target: e.target.value,
                            };
                          })
                        }
                        className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                      >
                        {(Object.keys(bundle.uiScreens) as UiScreenId[]).map((id) => (
                          <option key={id} value={id}>
                            {bundle.uiScreens[id].title} ({id})
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </>
              )}

              <label className="block text-xs text-slate-400">
                條件顯示 (visibleWhen)
                <select
                  value={selectedNode.visibleWhen}
                  onChange={(e) =>
                    updateUiNode(selectedNode.id, (n) => {
                      n.visibleWhen = e.target.value as UiNode['visibleWhen'];
                    })
                  }
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded px-2 py-1.5 text-slate-100"
                >
                  <option value="always">永遠顯示</option>
                  <option value="speaker.hasName">有說話者名字時顯示</option>
                  <option value="hasChoices">出現分支選項時顯示</option>
                </select>
              </label>
            </div>
          </div>
        ) : (
          <div className="text-xs text-slate-500">
            請在左側圖層樹或畫布上選擇一個 UI 元件，或點「新增元件」建立新的介面元素。
          </div>
        )}
      </aside>
    </div>
  );
};
