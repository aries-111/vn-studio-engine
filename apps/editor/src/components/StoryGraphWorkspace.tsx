import React, { useMemo } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { Edit3, GitBranch, GitFork, Info, MessageSquare, Plus, Star, Trash2 } from 'lucide-react';
import { useEditorStore } from '../store/editorStore';

interface SceneNodeData extends Record<string, unknown> {
  sceneId: string;
  title: string;
  dialogueCount: number;
  choiceCount: number;
  isStart: boolean;
  isActive: boolean;
  canDelete: boolean;
  onEdit: (sceneId: string) => void;
  onSetStart: (sceneId: string) => void;
  onDelete: (sceneId: string) => void;
}

const SceneNode: React.FC<NodeProps<Node<SceneNodeData>>> = ({ data }) => {
  return (
    <div
      className={`w-60 rounded-xl border shadow-xl transition ${
        data.isStart
          ? 'bg-slate-900 border-amber-400/70 ring-1 ring-amber-400/25'
          : data.isActive
            ? 'bg-slate-900 border-rose-400/80 ring-1 ring-rose-400/30'
            : 'bg-slate-900/95 border-slate-700 hover:border-slate-500'
      }`}
    >
      <Handle
        type="target"
        position={Position.Top}
        className="!w-3 !h-3 !bg-sky-400 !border-2 !border-slate-950"
      />

      <div className="px-3 py-2 border-b border-slate-800 flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-1.5">
          {data.isStart && (
            <Star className="w-3.5 h-3.5 text-amber-400 fill-amber-400 shrink-0" />
          )}
          <span className="text-xs font-semibold text-slate-100 truncate" title={data.title}>
            {data.title}
          </span>
        </div>
      </div>

      <div className="px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-3 text-[11px] text-slate-400">
          <span className="flex items-center gap-1" title={`對白 ${data.dialogueCount} 句`}>
            <MessageSquare className="w-3 h-3 text-slate-500" />
            {data.dialogueCount}
          </span>
          <span className="flex items-center gap-1" title={`分支選項 ${data.choiceCount} 組`}>
            <GitFork className="w-3 h-3 text-emerald-400/80" />
            {data.choiceCount}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => data.onEdit(data.sceneId)}
            title="編輯劇本"
            className="p-1.5 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 transition"
          >
            <Edit3 className="w-3.5 h-3.5" />
          </button>
          {!data.isStart && (
            <button
              type="button"
              onClick={() => data.onSetStart(data.sceneId)}
              title="設為起始場景"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-amber-300 transition"
            >
              <Star className="w-3.5 h-3.5" />
            </button>
          )}
          {data.canDelete && (
            <button
              type="button"
              onClick={() => data.onDelete(data.sceneId)}
              title="刪除場景"
              className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-400 hover:text-rose-400 transition"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      <Handle
        type="source"
        position={Position.Bottom}
        className="!w-3 !h-3 !bg-emerald-400 !border-2 !border-slate-950"
      />
    </div>
  );
};

const nodeTypes = { sceneNode: SceneNode };

export const StoryGraphWorkspace: React.FC = () => {
  const {
    bundle,
    activeSceneId,
    setActiveScene,
    setMode,
    addScene,
    deleteScene,
    setStartScene,
    updateSceneGraphPosition,
    connectScenes,
  } = useEditorStore();

  const scenesList = Object.values(bundle.scenes);

  const nodes: Node<SceneNodeData>[] = useMemo(
    () =>
      scenesList.map((sc, idx) => {
        const savedPos = bundle.graphPositions?.[sc.sceneId];
        const fallbackPos = { x: 120 + (idx % 3) * 320, y: 80 + Math.floor(idx / 3) * 230 };
        const dialogueCount = sc.blocks.filter((b) => b.type === 'dialogue').length;
        const choiceCount = sc.blocks.filter((b) => b.type === 'choice').length;
        return {
          id: sc.sceneId,
          type: 'sceneNode',
          position: savedPos ?? fallbackPos,
          data: {
            sceneId: sc.sceneId,
            title: sc.title,
            dialogueCount,
            choiceCount,
            isStart: bundle.project.startSceneId === sc.sceneId,
            isActive: activeSceneId === sc.sceneId,
            canDelete: scenesList.length > 1,
            onEdit: (id) => {
              setActiveScene(id);
              setMode('story');
            },
            onSetStart: setStartScene,
            onDelete: deleteScene,
          },
        };
      }),
    [scenesList, bundle.graphPositions, bundle.project.startSceneId, activeSceneId]
  );

  const edges: Edge[] = useMemo(() => {
    const result: Edge[] = [];
    for (const sc of scenesList) {
      for (const block of sc.blocks) {
        if (block.type === 'choice') {
          block.options.forEach((opt) => {
            if (!bundle.scenes[opt.jumpToSceneId]) return;
            result.push({
              id: `e_choice_${sc.sceneId}_${block.id}_${opt.id}`,
              source: sc.sceneId,
              target: opt.jumpToSceneId,
              label: opt.text,
              animated: true,
              style: { stroke: '#34d399', strokeWidth: 2 },
              labelStyle: { fill: '#e2e8f0', fontSize: 11, fontWeight: 500 },
              labelBgStyle: { fill: '#0f172a', fillOpacity: 0.9 },
              markerEnd: { type: MarkerType.ArrowClosed, color: '#34d399' },
            });
          });
        } else if (block.type === 'jump') {
          if (!bundle.scenes[block.targetSceneId]) continue;
          result.push({
            id: `e_jump_${sc.sceneId}_${block.id}`,
            source: sc.sceneId,
            target: block.targetSceneId,
            label: '跳轉',
            style: { stroke: '#38bdf8', strokeWidth: 2 },
            labelStyle: { fill: '#bae6fd', fontSize: 11 },
            labelBgStyle: { fill: '#0f172a', fillOpacity: 0.9 },
            markerEnd: { type: MarkerType.ArrowClosed, color: '#38bdf8' },
          });
        }
      }
    }
    return result;
  }, [scenesList, bundle.scenes]);

  const handleConnect = (conn: Connection) => {
    if (conn.source && conn.target && conn.source !== conn.target) {
      connectScenes(conn.source, conn.target);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-slate-950">
      <div className="px-3 py-1.5 bg-slate-900/80 border-b border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs text-slate-300">
          <GitBranch className="w-3.5 h-3.5 text-emerald-400" />
          <span className="font-medium">分支節點圖</span>
          <span
            title="拖曳節點整理章節脈絡；從節點底部綠點拉線至另一節點頂部即可建立跳轉連線"
            className="text-slate-500 hover:text-slate-300 cursor-help"
          >
            <Info className="w-3.5 h-3.5" />
          </span>
        </div>
        <button
          type="button"
          onClick={() => addScene()}
          title="新增場景"
          className="p-1.5 rounded bg-rose-500 hover:bg-rose-400 text-slate-950 transition"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 min-h-0">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodeDragStop={(_e, node) => {
            updateSceneGraphPosition(
              node.id,
              Math.round(node.position.x),
              Math.round(node.position.y)
            );
          }}
          onConnect={handleConnect}
          fitView
          colorMode="dark"
        >
          <Background color="#1e293b" gap={20} />
          <Controls />
          <MiniMap
            nodeColor="#334155"
            maskColor="rgba(2, 6, 23, 0.7)"
            style={{ backgroundColor: '#0f172a' }}
          />
        </ReactFlow>
      </div>
    </div>
  );
};
