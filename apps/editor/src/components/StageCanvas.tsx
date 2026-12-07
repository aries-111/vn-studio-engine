import React, { useEffect, useRef, useState } from 'react';
import {
  PixiStageRenderer,
  UiLayerRenderer,
  type ActiveCharacterState,
  type StageSnapshot,
} from '@vn-engine/runtime';
import type { UiNode, UiScreen, UiTheme } from '@vn-engine/schema';

interface StageCanvasProps {
  snapshot: StageSnapshot;
  uiScreen: UiScreen;
  uiTheme: UiTheme;
  designWidth?: number;
  designHeight?: number;
  interactionMode: 'sprite' | 'ui';
  selectedCharacterId?: string | null;
  onSelectCharacter?: (characterId: string) => void;
  onDragCharacter?: (characterId: string, deltaX: number, deltaY: number) => void;
  selectedUiNodeId?: string | null;
  onSelectUiNode?: (nodeId: string) => void;
  onMoveUiNode?: (nodeId: string, nextX: number, nextY: number) => void;
  onResizeUiNode?: (nodeId: string, nextW: number, nextH: number) => void;
}

const SNAP_THRESHOLD = 10;

export const StageCanvas: React.FC<StageCanvasProps> = ({
  snapshot,
  uiScreen,
  uiTheme,
  designWidth = 1920,
  designHeight = 1080,
  interactionMode,
  selectedCharacterId,
  onSelectCharacter,
  onDragCharacter,
  selectedUiNodeId,
  onSelectUiNode,
  onMoveUiNode,
  onResizeUiNode,
}) => {
  const outerRef = useRef<HTMLDivElement>(null);
  const pixiHostRef = useRef<HTMLDivElement>(null);
  const rendererRef = useRef<PixiStageRenderer | null>(null);
  const [scale, setScale] = useState(0.5);
  const [snapGuides, setSnapGuides] = useState<{ vertical: boolean; horizontal: boolean }>({
    vertical: false,
    horizontal: false,
  });

  useEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (!rect) return;
      const s = Math.min(rect.width / designWidth, rect.height / designHeight);
      setScale(Math.max(0.1, s));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [designWidth, designHeight]);

  useEffect(() => {
    const host = pixiHostRef.current;
    if (!host) return;
    const renderer = new PixiStageRenderer(designWidth, designHeight);
    rendererRef.current = renderer;
    let mounted = true;

    renderer.mount(host).then(() => {
      if (mounted) renderer.renderSnapshot(snapshot);
    });

    return () => {
      mounted = false;
      renderer.destroy();
      rendererRef.current = null;
    };
  }, [designWidth, designHeight]);

  useEffect(() => {
    rendererRef.current?.renderSnapshot(snapshot);
  }, [snapshot]);

  const startSpriteDrag = (e: React.PointerEvent, char: ActiveCharacterState) => {
    e.stopPropagation();
    onSelectCharacter?.(char.characterId);
    let lastX = e.clientX;
    let lastY = e.clientY;

    const handleMove = (ev: PointerEvent) => {
      const dx = Math.round((ev.clientX - lastX) / scale);
      const dy = Math.round((ev.clientY - lastY) / scale);
      if (dx !== 0 || dy !== 0) {
        lastX = ev.clientX;
        lastY = ev.clientY;
        onDragCharacter?.(char.characterId, dx, dy);
      }
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const startUiNodeDrag = (e: React.PointerEvent, node: UiNode) => {
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origX = node.layout.x;
    const origY = node.layout.y;
    const isCenterAnchorX = node.layout.anchor.endsWith('center') || node.layout.anchor === 'center';
    const isCenterAnchorY = node.layout.anchor.startsWith('center');

    const handleMove = (ev: PointerEvent) => {
      let nextX = origX + Math.round((ev.clientX - startClientX) / scale);
      let nextY = origY + Math.round((ev.clientY - startClientY) / scale);

      let snapV = false;
      let snapH = false;
      if (isCenterAnchorX && Math.abs(nextX) <= SNAP_THRESHOLD) {
        nextX = 0;
        snapV = true;
      }
      if (isCenterAnchorY && Math.abs(nextY) <= SNAP_THRESHOLD) {
        nextY = 0;
        snapH = true;
      }

      setSnapGuides({ vertical: snapV, horizontal: snapH });
      onMoveUiNode?.(node.id, nextX, nextY);
    };

    const handleUp = () => {
      setSnapGuides({ vertical: false, horizontal: false });
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  const startUiNodeResize = (e: React.PointerEvent, node: UiNode) => {
    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const origW = node.layout.width;
    const origH = node.layout.height;

    const handleMove = (ev: PointerEvent) => {
      const nextW = Math.max(40, origW + Math.round((ev.clientX - startClientX) / scale));
      const nextH = Math.max(24, origH + Math.round((ev.clientY - startClientY) / scale));
      onResizeUiNode?.(node.id, nextW, nextH);
    };

    const handleUp = () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
  };

  return (
    <div
      ref={outerRef}
      className="relative w-full h-full flex items-center justify-center bg-slate-950 overflow-hidden p-3"
    >
      <div
        className="relative shadow-2xl ring-1 ring-slate-700/80 overflow-hidden bg-black"
        style={{
          width: designWidth * scale,
          height: designHeight * scale,
        }}
      >
        <div
          style={{
            width: designWidth,
            height: designHeight,
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            position: 'relative',
          }}
        >
          {/* Layer 1: PixiJS 2D Stage */}
          <div ref={pixiHostRef} className="absolute inset-0" />

          {/* Layer 2: Interactive Sprite Gizmo Overlay (Story Mode) */}
          {interactionMode === 'sprite' && (
            <div className="absolute inset-0 z-10 pointer-events-none">
              {snapshot.characters.map((char) => {
                const boxW = 460 * char.resolvedScale;
                const boxH = 860 * char.resolvedScale;
                const left = char.resolvedX - boxW * char.anchor.x;
                const top = char.resolvedY - boxH * char.anchor.y;
                const isSelected = selectedCharacterId === char.characterId;
                return (
                  <div
                    key={char.characterId}
                    onPointerDown={(e) => startSpriteDrag(e, char)}
                    style={{ left, top, width: boxW, height: boxH }}
                    className={`absolute pointer-events-auto cursor-move transition-colors ${
                      isSelected
                        ? 'outline outline-4 outline-sky-400 bg-sky-400/5'
                        : 'hover:outline hover:outline-2 hover:outline-dashed hover:outline-slate-200/70'
                    }`}
                  >
                    <span className="absolute -top-9 left-0 px-2.5 py-1 rounded bg-slate-900/90 text-sky-300 text-xl font-medium whitespace-nowrap">
                      {char.name} ({char.transform.slot})
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          {/* Layer 3: Controlled HTML/CSS UI Layer */}
          <div
            className={`absolute inset-0 z-20 ${
              interactionMode === 'sprite' ? 'pointer-events-none' : 'pointer-events-auto'
            }`}
          >
            <UiLayerRenderer
              screen={uiScreen}
              theme={uiTheme}
              snapshot={snapshot}
              designWidth={designWidth}
              designHeight={designHeight}
              selectedNodeId={interactionMode === 'ui' ? selectedUiNodeId : null}
              onSelectNode={interactionMode === 'ui' ? onSelectUiNode : undefined}
              onStartDragNode={interactionMode === 'ui' ? startUiNodeDrag : undefined}
              onStartResizeNode={interactionMode === 'ui' ? startUiNodeResize : undefined}
            />
          </div>

          {/* Layer 4: Smart Center Snap Guides */}
          {interactionMode === 'ui' && (
            <div className="absolute inset-0 z-30 pointer-events-none">
              {snapGuides.vertical && (
                <div
                  style={{ left: designWidth / 2 - 1, top: 0, width: 2, height: designHeight }}
                  className="absolute bg-rose-400/90"
                />
              )}
              {snapGuides.horizontal && (
                <div
                  style={{ left: 0, top: designHeight / 2 - 1, width: designWidth, height: 2 }}
                  className="absolute bg-rose-400/90"
                />
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
