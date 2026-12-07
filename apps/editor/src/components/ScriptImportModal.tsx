import React, { useMemo, useState } from 'react';
import { FileText, Sparkles, X } from 'lucide-react';
import { parsePlainTextScript } from '../services/scriptImporter';
import { useEditorStore } from '../store/editorStore';

interface ScriptImportModalProps {
  open: boolean;
  onClose: () => void;
}

const SAMPLE_DRAFT = `// 支援「角色名：對白」、「角色名（表情）：對白」與純旁白行
林小夏（開心）：社團教室的空調終於修好了！
陳柏宇（苦笑）：太好了，昨天熱到連劇本都寫不下去。
窗外傳來操場社團練習的哨聲，午後的微風吹起桌上的稿紙。
林小夏（驚訝）：對了，新成員等一下是不是就要來報到了？
神祕轉學生：打擾了，請問這裡是視覺小說研究社嗎？`;

export const ScriptImportModal: React.FC<ScriptImportModalProps> = ({ open, onClose }) => {
  const { bundle, selectedBlockId, importPlainTextLines } = useEditorStore();
  const [rawText, setRawText] = useState('');
  const [insertMode, setInsertMode] = useState<'after' | 'append' | 'replace'>('after');
  const [autoCreateChars, setAutoCreateChars] = useState(true);

  const parsed = useMemo(
    () => parsePlainTextScript(rawText, bundle.characters),
    [rawText, bundle.characters]
  );

  if (!open) return null;

  const handleConfirm = () => {
    if (parsed.lines.length === 0) return;
    importPlainTextLines({
      lines: parsed.lines,
      unknownSpeakers: parsed.unknownSpeakers,
      insertMode,
      afterBlockId: selectedBlockId,
      autoCreateCharacters: autoCreateChars,
    });
    setRawText('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl h-[78vh] bg-slate-900 border border-slate-700 rounded-xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-rose-300" />
            <h2 className="text-sm font-semibold text-slate-100">純文字劇本批次匯入</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setRawText(SAMPLE_DRAFT)}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-xs text-amber-300 transition"
            >
              <Sparkles className="w-3.5 h-3.5" />
              填入範例初稿
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Input + Right Live Preview */}
        <div className="flex-1 grid grid-cols-2 min-h-0 divide-x divide-slate-800">
          <div className="flex flex-col p-4 min-h-0">
            <div className="text-xs text-slate-400 mb-2">
              貼上劇本文字（格式：<code className="text-rose-300">角色名（表情）：對白</code>，無冒號自動視為旁白）
            </div>
            <textarea
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="在此貼上 Word / Notion 劇本初稿…"
              className="flex-1 w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs text-slate-100 font-mono leading-relaxed resize-none focus:outline-none focus:border-rose-400/60"
            />
          </div>

          <div className="flex flex-col p-4 min-h-0">
            <div className="flex items-center justify-between text-xs text-slate-400 mb-2">
              <span>即時解析預覽（共 {parsed.lines.length} 句）</span>
              <span>
                對白 {parsed.dialogueCount} · 旁白 {parsed.narrationCount} · 匹配表情{' '}
                {parsed.matchedPoseCount}
              </span>
            </div>

            {parsed.unknownSpeakers.length > 0 && (
              <div className="mb-2 px-2.5 py-1.5 rounded bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200">
                偵測到 {parsed.unknownSpeakers.length} 位新角色：
                {parsed.unknownSpeakers.join('、')}
              </div>
            )}

            <div className="flex-1 overflow-y-auto space-y-1.5 bg-slate-950 border border-slate-800 rounded-lg p-2.5">
              {parsed.lines.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-600">
                  在左側貼上劇本即可即時預覽卡片解析結果
                </div>
              ) : (
                parsed.lines.map((line, i) => (
                  <div
                    key={`${line.lineNumber}_${i}`}
                    className="rounded bg-slate-900 border border-slate-800 px-2.5 py-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 mb-1">
                      {line.speakerName ? (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                            line.matchedCharacterId
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-amber-500/15 text-amber-300'
                          }`}
                        >
                          {line.speakerName}
                          {!line.matchedCharacterId && ' (新)'}
                        </span>
                      ) : (
                        <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">
                          旁白
                        </span>
                      )}
                      {line.matchedPoseLabel && (
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-300 text-[10px]">
                          表情：{line.matchedPoseLabel}
                        </span>
                      )}
                    </div>
                    <div className="text-slate-200 leading-relaxed">{line.text}</div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Footer Controls */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-900/90 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4 text-xs text-slate-300">
            <label className="flex items-center gap-1.5">
              插入位置：
              <select
                value={insertMode}
                onChange={(e) => setInsertMode(e.target.value as 'after' | 'append' | 'replace')}
                className="bg-slate-950 border border-slate-700 rounded px-2 py-1 text-xs text-slate-100"
              >
                <option value="after">插入到當前選中句之後</option>
                <option value="append">附加到本場景結尾</option>
                <option value="replace">覆蓋本場景所有對白</option>
              </select>
            </label>

            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoCreateChars}
                onChange={(e) => setAutoCreateChars(e.target.checked)}
                className="accent-rose-400"
              />
              自動為新角色建立角色庫條目
            </label>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
            >
              取消
            </button>
            <button
              type="button"
              onClick={handleConfirm}
              disabled={parsed.lines.length === 0}
              className="px-4 py-1.5 rounded bg-rose-500 hover:bg-rose-400 disabled:opacity-40 text-xs font-semibold text-slate-950 transition"
            >
              匯入 {parsed.lines.length} 句對白
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
