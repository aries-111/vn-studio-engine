import React, { useMemo, useRef, useState } from 'react';
import type { VnProjectBundle } from '@vn-engine/schema';

export interface StoryTreeModalProps {
  bundle: VnProjectBundle;
  isOnTitle: boolean;
  currentSceneId: string | null;
  currentBlockId: string | null;
  history: { sceneId: string; blockId: string }[];
  unlockedSceneIds: string[];
  onClose: () => void;
}

interface TreeNodeLayout {
  sceneId: string;
  title: string;
  x: number;
  y: number;
  dialogueCount: number;
  choiceCount: number;
  isStart: boolean;
  status: 'current' | 'visited' | 'unlocked' | 'unexplored';
  currentStepIndex?: number;
  totalStopCount: number;
}

interface TreeEdgeLayout {
  id: string;
  source: string;
  target: string;
  label: string;
  kind: 'choice' | 'jump';
  isTaken: boolean;
}

const NODE_W = 240;
const NODE_H = 104;

export const StoryTreeModal: React.FC<StoryTreeModalProps> = ({
  bundle,
  isOnTitle,
  currentSceneId,
  currentBlockId,
  history,
  unlockedSceneIds,
  onClose,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(
    null
  );

  const visitedSet = useMemo(() => new Set(history.map((h) => h.sceneId)), [history]);
  const unlockedSet = useMemo(() => {
    const s = new Set(unlockedSceneIds);
    for (const id of visitedSet) s.add(id);
    if (!isOnTitle && currentSceneId) s.add(currentSceneId);
    return s;
  }, [unlockedSceneIds, visitedSet, isOnTitle, currentSceneId]);

  // Track scene-to-scene transitions taken during this playthrough
  const takenTransitions = useMemo(() => {
    const pairs = new Set<string>();
    for (let i = 1; i < history.length; i++) {
      const prev = history[i - 1].sceneId;
      const next = history[i].sceneId;
      if (prev !== next) {
        pairs.add(`${prev}->${next}`);
      }
    }
    return pairs;
  }, [history]);

  const { nodes, edges, bounds } = useMemo(() => {
    const scenesList = Object.values(bundle.scenes);
    const nodeMap = new Map<string, TreeNodeLayout>();

    // Compute BFS depth fallback for scenes without saved graphPositions
    const depthMap = new Map<string, number>();
    const queue: string[] = [];
    if (bundle.scenes[bundle.project.startSceneId]) {
      depthMap.set(bundle.project.startSceneId, 0);
      queue.push(bundle.project.startSceneId);
    }
    while (queue.length > 0) {
      const id = queue.shift()!;
      const d = depthMap.get(id) ?? 0;
      const sc = bundle.scenes[id];
      if (!sc) continue;
      for (const b of sc.blocks) {
        if (b.type === 'choice') {
          for (const opt of b.options) {
            if (bundle.scenes[opt.jumpToSceneId] && !depthMap.has(opt.jumpToSceneId)) {
              depthMap.set(opt.jumpToSceneId, d + 1);
              queue.push(opt.jumpToSceneId);
            }
          }
        } else if (b.type === 'jump') {
          if (bundle.scenes[b.targetSceneId] && !depthMap.has(b.targetSceneId)) {
            depthMap.set(b.targetSceneId, d + 1);
            queue.push(b.targetSceneId);
          }
        }
      }
    }

    const rowCounts = new Map<number, number>();
    const computedNodes: TreeNodeLayout[] = scenesList.map((sc, idx) => {
      const savedPos = bundle.graphPositions?.[sc.sceneId];
      let x: number;
      let y: number;
      if (savedPos) {
        x = savedPos.x;
        y = savedPos.y;
      } else {
        const depth = depthMap.get(sc.sceneId) ?? Math.floor(idx / 3);
        const col = rowCounts.get(depth) ?? 0;
        rowCounts.set(depth, col + 1);
        x = 80 + col * 300;
        y = 60 + depth * 210;
      }

      const stopBlocks = sc.blocks.filter((b) => b.type === 'dialogue' || b.type === 'choice');
      const dialogueCount = sc.blocks.filter((b) => b.type === 'dialogue').length;
      const choiceCount = sc.blocks.filter((b) => b.type === 'choice').length;

      const isCurrent = !isOnTitle && currentSceneId === sc.sceneId;
      let status: TreeNodeLayout['status'] = 'unexplored';
      if (isCurrent) status = 'current';
      else if (visitedSet.has(sc.sceneId)) status = 'visited';
      else if (unlockedSet.has(sc.sceneId)) status = 'unlocked';

      let currentStepIndex: number | undefined;
      if (isCurrent && currentBlockId) {
        const idxInStops = stopBlocks.findIndex((b) => b.id === currentBlockId);
        if (idxInStops >= 0) currentStepIndex = idxInStops + 1;
      }

      const item: TreeNodeLayout = {
        sceneId: sc.sceneId,
        title: sc.title,
        x,
        y,
        dialogueCount,
        choiceCount,
        isStart: bundle.project.startSceneId === sc.sceneId,
        status,
        currentStepIndex,
        totalStopCount: stopBlocks.length,
      };
      nodeMap.set(sc.sceneId, item);
      return item;
    });

    const computedEdges: TreeEdgeLayout[] = [];
    for (const sc of scenesList) {
      for (const block of sc.blocks) {
        if (block.type === 'choice') {
          for (const opt of block.options) {
            if (!nodeMap.has(opt.jumpToSceneId)) continue;
            computedEdges.push({
              id: `e_choice_${sc.sceneId}_${block.id}_${opt.id}`,
              source: sc.sceneId,
              target: opt.jumpToSceneId,
              label: opt.text,
              kind: 'choice',
              isTaken: takenTransitions.has(`${sc.sceneId}->${opt.jumpToSceneId}`),
            });
          }
        } else if (block.type === 'jump') {
          if (!nodeMap.has(block.targetSceneId)) continue;
          computedEdges.push({
            id: `e_jump_${sc.sceneId}_${block.id}`,
            source: sc.sceneId,
            target: block.targetSceneId,
            label: '跳轉',
            kind: 'jump',
            isTaken: takenTransitions.has(`${sc.sceneId}->${block.targetSceneId}`),
          });
        }
      }
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const n of computedNodes) {
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + NODE_W);
      maxY = Math.max(maxY, n.y + NODE_H);
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 800;
      maxY = 500;
    }

    const pad = 80;
    return {
      nodes: computedNodes,
      edges: computedEdges,
      bounds: {
        offsetX: minX - pad,
        offsetY: minY - pad,
        width: Math.max(640, maxX - minX + pad * 2),
        height: Math.max(420, maxY - minY + pad * 2),
      },
    };
  }, [bundle, isOnTitle, currentSceneId, currentBlockId, visitedSet, unlockedSet, takenTransitions]);

  const nodeLookup = useMemo(() => {
    const map = new Map<string, TreeNodeLayout>();
    for (const n of nodes) map.set(n.sceneId, n);
    return map;
  }, [nodes]);

  const totalScenes = nodes.length;
  const exploredCount = nodes.filter((n) => n.status !== 'unexplored').length;
  const exploredPercent = totalScenes > 0 ? Math.round((exploredCount / totalScenes) * 100) : 0;
  const currentSceneTitle =
    !isOnTitle && currentSceneId ? (bundle.scenes[currentSceneId]?.title ?? currentSceneId) : null;

  const handlePointerDown = (e: React.PointerEvent) => {
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: pan.x,
      origY: pan.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    setPan({
      x: dragRef.current.origX + (e.clientX - dragRef.current.startX),
      y: dragRef.current.origY + (e.clientY - dragRef.current.startY),
    });
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
  };

  return (
    <div
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
      style={{
        position: 'absolute',
        inset: 24,
        backgroundColor: 'rgba(15, 23, 42, 0.96)',
        border: '1px solid #334155',
        borderRadius: 16,
        padding: 20,
        zIndex: 78,
        display: 'flex',
        flexDirection: 'column',
        color: '#f8fafc',
        cursor: 'default',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
          marginBottom: 14,
          paddingBottom: 12,
          borderBottom: '1px solid #1e293b',
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <strong style={{ fontSize: 18 }}>🌳 劇情樹狀圖 (Story Flowchart)</strong>
          <span
            style={{
              padding: '3px 10px',
              borderRadius: 999,
              backgroundColor: 'rgba(56, 189, 248, 0.15)',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              color: '#7dd3fc',
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            探索進度：{exploredCount} / {totalScenes} ({exploredPercent}%)
          </span>
          <span style={{ fontSize: 12, color: '#94a3b8' }}>
            {currentSceneTitle ? `目前場景：${currentSceneTitle}` : '目前位於標題畫面'}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.45, Number((z - 0.15).toFixed(2))))}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              backgroundColor: '#1e293b',
              color: '#e2e8f0',
              border: '1px solid #334155',
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            －
          </button>
          <span style={{ fontSize: 12, color: '#94a3b8', minWidth: 42, textAlign: 'center' }}>
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(1.8, Number((z + 0.15).toFixed(2))))}
            style={{
              padding: '4px 10px',
              borderRadius: 6,
              backgroundColor: '#1e293b',
              color: '#e2e8f0',
              border: '1px solid #334155',
              cursor: 'pointer',
              fontSize: 13,
            }}
          >
            ＋
          </button>
          <button
            type="button"
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            style={{
              padding: '5px 10px',
              borderRadius: 6,
              backgroundColor: '#1e293b',
              color: '#cbd5e1',
              border: '1px solid #334155',
              cursor: 'pointer',
              fontSize: 12,
            }}
          >
            重置視角
          </button>
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '6px 14px',
              borderRadius: 8,
              backgroundColor: '#334155',
              color: '#f8fafc',
              border: 'none',
              cursor: 'pointer',
              fontSize: 13,
              marginLeft: 4,
            }}
          >
            關閉 (Esc)
          </button>
        </div>
      </div>

      {/* Legend */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          marginBottom: 12,
          fontSize: 12,
          color: '#cbd5e1',
          flexWrap: 'wrap',
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: '#f43f5e',
              boxShadow: '0 0 8px #f43f5e',
            }}
          />
          目前位置
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: '#34d399',
            }}
          />
          本次已通過
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: '#38bdf8',
            }}
          />
          已解鎖（其他路線）
        </span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <span
            style={{
              width: 10,
              height: 10,
              borderRadius: 999,
              backgroundColor: '#475569',
            }}
          />
          未探索
        </span>
        <span style={{ marginLeft: 'auto', fontSize: 11, color: '#64748b' }}>
          可拖曳畫布移動視角
        </span>
      </div>

      {/* Interactive Flowchart Canvas */}
      <div
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        style={{
          flex: 1,
          position: 'relative',
          overflow: 'hidden',
          borderRadius: 12,
          border: '1px solid #1e293b',
          backgroundColor: '#020617',
          backgroundImage: 'radial-gradient(rgba(51, 65, 85, 0.55) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
          cursor: 'grab',
          userSelect: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: bounds.width,
            height: bounds.height,
            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            transformOrigin: 'center center',
            flexShrink: 0,
          }}
        >
          {/* SVG Edges Layer */}
          <svg
            width={bounds.width}
            height={bounds.height}
            style={{ position: 'absolute', inset: 0, overflow: 'visible', pointerEvents: 'none' }}
          >
            <defs>
              <marker
                id="vn-tree-arrow-taken"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#34d399" />
              </marker>
              <marker
                id="vn-tree-arrow-choice"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
              </marker>
              <marker
                id="vn-tree-arrow-jump"
                viewBox="0 0 10 10"
                refX="8"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto-start-reverse"
              >
                <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
              </marker>
            </defs>

            {edges.map((edge) => {
              const src = nodeLookup.get(edge.source);
              const dst = nodeLookup.get(edge.target);
              if (!src || !dst) return null;

              const x1 = src.x - bounds.offsetX + NODE_W / 2;
              const y1 = src.y - bounds.offsetY + NODE_H;
              const x2 = dst.x - bounds.offsetX + NODE_W / 2;
              const y2 = dst.y - bounds.offsetY;
              const dy = Math.max(48, Math.abs(y2 - y1) * 0.5);
              const pathD = `M ${x1} ${y1} C ${x1} ${y1 + dy}, ${x2} ${y2 - dy}, ${x2} ${y2}`;

              const strokeColor = edge.isTaken
                ? '#34d399'
                : edge.kind === 'jump'
                  ? 'rgba(56, 189, 248, 0.55)'
                  : 'rgba(100, 116, 139, 0.6)';
              const markerId = edge.isTaken
                ? 'url(#vn-tree-arrow-taken)'
                : edge.kind === 'jump'
                  ? 'url(#vn-tree-arrow-jump)'
                  : 'url(#vn-tree-arrow-choice)';

              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;
              const shortLabel =
                edge.label.length > 16 ? `${edge.label.slice(0, 15)}…` : edge.label;

              return (
                <g key={edge.id}>
                  <path
                    d={pathD}
                    fill="none"
                    stroke={strokeColor}
                    strokeWidth={edge.isTaken ? 3 : 2}
                    strokeDasharray={edge.isTaken ? undefined : '6 4'}
                    markerEnd={markerId}
                  />
                  <g transform={`translate(${midX}, ${midY})`}>
                    <rect
                      x={-Math.max(36, shortLabel.length * 6.5 + 12)}
                      y={-11}
                      width={Math.max(72, shortLabel.length * 13 + 24)}
                      height={22}
                      rx={11}
                      fill={edge.isTaken ? 'rgba(6, 78, 59, 0.92)' : 'rgba(15, 23, 42, 0.92)'}
                      stroke={edge.isTaken ? '#34d399' : '#334155'}
                      strokeWidth={1}
                    />
                    <text
                      x={0}
                      y={4}
                      textAnchor="middle"
                      fill={edge.isTaken ? '#d1fae5' : '#94a3b8'}
                      fontSize={11}
                      fontWeight={edge.isTaken ? 600 : 400}
                    >
                      {shortLabel}
                    </text>
                  </g>
                </g>
              );
            })}
          </svg>

          {/* Scene Nodes Layer */}
          {nodes.map((node) => {
            const left = node.x - bounds.offsetX;
            const top = node.y - bounds.offsetY;

            const borderColor =
              node.status === 'current'
                ? '#f43f5e'
                : node.status === 'visited'
                  ? '#34d399'
                  : node.status === 'unlocked'
                    ? '#38bdf8'
                    : '#334155';

            const bgColor =
              node.status === 'current'
                ? 'rgba(30, 41, 59, 0.98)'
                : node.status === 'unexplored'
                  ? 'rgba(15, 23, 42, 0.72)'
                  : 'rgba(15, 23, 42, 0.95)';

            const badge =
              node.status === 'current'
                ? { text: '📍 目前位置', bg: 'rgba(244, 63, 94, 0.22)', color: '#fda4af' }
                : node.status === 'visited'
                  ? { text: '✓ 已通過', bg: 'rgba(52, 211, 153, 0.18)', color: '#6ee7b7' }
                  : node.status === 'unlocked'
                    ? { text: '★ 已解鎖', bg: 'rgba(56, 189, 248, 0.18)', color: '#7dd3fc' }
                    : { text: '未探索', bg: 'rgba(51, 65, 85, 0.45)', color: '#94a3b8' };

            const progressPct =
              node.status === 'current' &&
              node.currentStepIndex !== undefined &&
              node.totalStopCount > 0
                ? Math.round((node.currentStepIndex / node.totalStopCount) * 100)
                : node.status === 'visited'
                  ? 100
                  : 0;

            return (
              <div
                key={node.sceneId}
                style={{
                  position: 'absolute',
                  left,
                  top,
                  width: NODE_W,
                  height: NODE_H,
                  borderRadius: 12,
                  border: `2px solid ${borderColor}`,
                  backgroundColor: bgColor,
                  boxShadow:
                    node.status === 'current'
                      ? '0 0 24px rgba(244, 63, 94, 0.38)'
                      : '0 8px 20px rgba(0, 0, 0, 0.45)',
                  opacity: node.status === 'unexplored' ? 0.68 : 1,
                  padding: '10px 12px',
                  boxSizing: 'border-box',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
                    {node.isStart && (
                      <span
                        style={{
                          padding: '1px 5px',
                          borderRadius: 4,
                          backgroundColor: 'rgba(251, 191, 36, 0.2)',
                          color: '#fcd34d',
                          fontSize: 10,
                          fontWeight: 700,
                          flexShrink: 0,
                        }}
                      >
                        ★起始
                      </span>
                    )}
                    <span
                      style={{
                        fontSize: 13,
                        fontWeight: 700,
                        color: node.status === 'unexplored' ? '#94a3b8' : '#f8fafc',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                      title={node.title}
                    >
                      {node.title}
                    </span>
                  </div>
                  <span
                    style={{
                      padding: '2px 6px',
                      borderRadius: 6,
                      backgroundColor: badge.bg,
                      color: badge.color,
                      fontSize: 10,
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {badge.text}
                  </span>
                </div>

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: 11,
                    color: '#94a3b8',
                  }}
                >
                  <span>
                    對白 {node.dialogueCount} 句 · 選項 {node.choiceCount} 組
                  </span>
                  {node.status === 'current' && node.currentStepIndex !== undefined && (
                    <span style={{ color: '#fda4af', fontWeight: 600 }}>
                      {node.currentStepIndex}/{node.totalStopCount}
                    </span>
                  )}
                </div>

                {/* Mini progress bar */}
                <div
                  style={{
                    width: '100%',
                    height: 5,
                    borderRadius: 999,
                    backgroundColor: '#1e293b',
                    overflow: 'hidden',
                  }}
                >
                  <div
                    style={{
                      width: `${progressPct}%`,
                      height: '100%',
                      borderRadius: 999,
                      backgroundColor:
                        node.status === 'current'
                          ? '#f43f5e'
                          : node.status === 'visited'
                            ? '#34d399'
                            : '#38bdf8',
                      transition: 'width 200ms ease',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
