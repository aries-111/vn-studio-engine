import React, { useState } from 'react';
import type { UiAnchor, UiNode, UiScreen, UiTheme } from '@vn-engine/schema';
import type { StageSnapshot } from './state.js';

export interface UiLayerRendererProps {
  screen: UiScreen;
  theme: UiTheme;
  snapshot: StageSnapshot;
  designWidth?: number;
  designHeight?: number;
  /** Optional editor mode props */
  selectedNodeId?: string | null;
  onSelectNode?: (nodeId: string) => void;
  onStartDragNode?: (e: React.PointerEvent, node: UiNode) => void;
  onStartResizeNode?: (e: React.PointerEvent, node: UiNode) => void;
  onAction?: (actionType: string, target?: string) => void;
  onButtonClickSe?: () => void;
  forceShowHiddenConditions?: boolean;
}

function computeAnchorPosition(
  anchor: UiAnchor,
  x: number,
  y: number,
  width: number,
  height: number,
  parentW: number,
  parentH: number
): { left: number; top: number } {
  let baseX = 0;
  let baseY = 0;

  if (anchor.endsWith('center') || anchor === 'center') {
    baseX = (parentW - width) / 2;
  } else if (anchor.endsWith('right')) {
    baseX = parentW - width;
  }

  if (anchor.startsWith('center')) {
    baseY = (parentH - height) / 2;
  } else if (anchor.startsWith('bottom')) {
    baseY = parentH - height;
  }

  return { left: baseX + x, top: baseY + y };
}

function resolveBinding(text: string | undefined, binding: string | undefined, snapshot: StageSnapshot): string {
  const raw = binding ?? text ?? '';
  return raw
    .replaceAll('{{speaker.name}}', snapshot.dialogue?.speakerName ?? '')
    .replaceAll('{{dialogue.text}}', snapshot.dialogue?.text ?? '');
}

function checkVisible(node: UiNode, snapshot: StageSnapshot, forceShow: boolean): boolean {
  if (node.hidden) return false;
  if (forceShow) return true;
  if (node.visibleWhen === 'speaker.hasName') {
    return Boolean(snapshot.dialogue?.speakerName);
  }
  if (node.visibleWhen === 'hasChoices') {
    return Boolean(snapshot.choices && snapshot.choices.length > 0);
  }
  return true;
}

function buildBackgroundCss(node: UiNode): React.CSSProperties {
  const bg = node.style.background;
  if (bg.type === 'solid') {
    return { backgroundColor: bg.color };
  }
  if (bg.type === 'image') {
    return {
      backgroundImage: `url("${bg.asset}")`,
      backgroundSize: bg.fit === 'fill' ? '100% 100%' : bg.fit,
      backgroundRepeat: 'no-repeat',
      backgroundPosition: 'center',
    };
  }
  if (bg.type === 'nine-slice') {
    const [t, r, b, l] = bg.slice;
    return {
      borderImageSource: `url("${bg.asset}")`,
      borderImageSlice: `${t} ${r} ${b} ${l} fill`,
      borderImageWidth: `${t}px ${r}px ${b}px ${l}px`,
      borderStyle: 'solid',
    };
  }
  return {};
}

export const UiLayerRenderer: React.FC<UiLayerRendererProps> = ({
  screen,
  theme,
  snapshot,
  designWidth = 1920,
  designHeight = 1080,
  selectedNodeId,
  onSelectNode,
  onStartDragNode,
  onStartResizeNode,
  onAction,
  onButtonClickSe,
  forceShowHiddenConditions = false,
}) => {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [pressedId, setPressedId] = useState<string | null>(null);
  const isInteractive = !onStartDragNode;

  const renderNode = (node: UiNode, parentW: number, parentH: number) => {
    if (!checkVisible(node, snapshot, forceShowHiddenConditions)) return null;

    const { left, top } = computeAnchorPosition(
      node.layout.anchor,
      node.layout.x,
      node.layout.y,
      node.layout.width,
      node.layout.height,
      parentW,
      parentH
    );

    const isSelected = selectedNodeId === node.id;
    const [pt, pr, pb, pl] = node.style.padding;

    const baseStyle: React.CSSProperties = {
      position: 'absolute',
      left,
      top,
      width: node.layout.width,
      height: node.layout.height,
      zIndex: node.layout.zIndex,
      opacity: node.style.opacity,
      borderRadius: node.style.borderRadius,
      border:
        node.style.borderWidth > 0
          ? `${node.style.borderWidth}px solid ${node.style.borderColor ?? 'transparent'}`
          : undefined,
      backdropFilter: node.style.backdropBlur > 0 ? `blur(${node.style.backdropBlur}px)` : undefined,
      padding: `${pt}px ${pr}px ${pb}px ${pl}px`,
      fontFamily: node.style.fontFamily ?? theme.primaryFont,
      fontSize: node.style.fontSize,
      fontWeight: node.style.fontWeight,
      lineHeight: node.style.lineHeight,
      color: node.style.color ?? theme.textColor,
      textAlign: node.style.textAlign,
      textShadow: node.style.textShadow,
      boxSizing: 'border-box',
      outline: isSelected ? '3px solid #38bdf8' : undefined,
      outlineOffset: isSelected ? '2px' : undefined,
      cursor: onStartDragNode && !node.locked ? 'move' : node.type === 'Button' ? 'pointer' : 'default',
      userSelect: 'none',
      ...buildBackgroundCss(node),
    };

    const handlePointerDown = (e: React.PointerEvent) => {
      if (onSelectNode) {
        e.stopPropagation();
        onSelectNode(node.id);
      }
      if (onStartDragNode && !node.locked) {
        onStartDragNode(e, node);
      }
    };

    const resizeHandle =
      isSelected && onStartResizeNode && !node.locked ? (
        <div
          onPointerDown={(e) => {
            e.stopPropagation();
            onStartResizeNode(e, node);
          }}
          style={{
            position: 'absolute',
            right: -9,
            bottom: -9,
            width: 18,
            height: 18,
            borderRadius: 4,
            backgroundColor: '#38bdf8',
            border: '2px solid #0f172a',
            cursor: 'nwse-resize',
            zIndex: 999,
          }}
        />
      ) : null;

    if (node.type === 'Image') {
      return (
        <div key={node.id} style={baseStyle} onPointerDown={handlePointerDown}>
          {node.asset ? (
            <img
              src={node.asset}
              alt={node.name}
              draggable={false}
              style={{ width: '100%', height: '100%', objectFit: 'contain', pointerEvents: 'none' }}
            />
          ) : (
            <div
              style={{
                width: '100%',
                height: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: 22,
                color: '#94a3b8',
              }}
            >
              （請在右側匯入圖片）
            </div>
          )}
          {resizeHandle}
        </div>
      );
    }

    if (node.type === 'DialogueBox') {
      return (
        <div key={node.id} style={baseStyle} onPointerDown={handlePointerDown}>
          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
            {snapshot.dialogue?.text ?? '（預覽對話文字區）'}
          </div>
          {node.children.map((child) => renderNode(child, node.layout.width, node.layout.height))}
          {resizeHandle}
        </div>
      );
    }

    if (node.type === 'ChoiceList') {
      const options = snapshot.choices ?? [
        { id: 'mock_1', text: '範例選項一：繼續探索教室', jumpToSceneId: '' },
        { id: 'mock_2', text: '範例選項二：前往天台透透氣', jumpToSceneId: '' },
      ];
      return (
        <div
          key={node.id}
          style={{
            position: 'absolute',
            left,
            top,
            width: node.layout.width,
            minHeight: node.layout.height,
            zIndex: node.layout.zIndex,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            gap: 20,
            outline: isSelected ? '3px solid #38bdf8' : undefined,
            cursor: onStartDragNode && !node.locked ? 'move' : 'default',
          }}
          onPointerDown={handlePointerDown}
        >
          {options.map((opt) => {
            const optKey = `${node.id}_${opt.id}`;
            const isOptHovered = isInteractive && hoveredId === optKey;
            const isOptPressed = isInteractive && pressedId === optKey;
            return (
              <button
                key={opt.id}
                type="button"
                onPointerEnter={() => isInteractive && setHoveredId(optKey)}
                onPointerLeave={() => {
                  if (!isInteractive) return;
                  setHoveredId((cur) => (cur === optKey ? null : cur));
                  setPressedId((cur) => (cur === optKey ? null : cur));
                }}
                onPointerDown={() => isInteractive && setPressedId(optKey)}
                onPointerUp={() => isInteractive && setPressedId(null)}
                onClick={(e) => {
                  if (!isInteractive) return;
                  e.stopPropagation();
                  onButtonClickSe?.();
                  onAction?.('select_choice', opt.jumpToSceneId);
                }}
                style={{
                  width: '100%',
                  borderRadius: node.style.borderRadius,
                  border:
                    node.style.borderWidth > 0
                      ? `${node.style.borderWidth}px solid ${node.style.borderColor ?? 'transparent'}`
                      : 'none',
                  backdropFilter:
                    node.style.backdropBlur > 0 ? `blur(${node.style.backdropBlur}px)` : undefined,
                  padding: `${pt}px ${pr}px ${pb}px ${pl}px`,
                  fontFamily: node.style.fontFamily ?? theme.primaryFont,
                  fontSize: node.style.fontSize ?? 28,
                  color: node.style.color ?? theme.textColor,
                  textAlign: node.style.textAlign ?? 'center',
                  cursor: 'pointer',
                  transition: 'transform 110ms ease, filter 110ms ease, box-shadow 140ms ease',
                  transform: isOptPressed
                    ? 'scale(0.97)'
                    : isOptHovered
                      ? 'scale(1.02)'
                      : 'scale(1)',
                  filter: isOptPressed
                    ? 'brightness(0.92)'
                    : isOptHovered
                      ? 'brightness(1.14)'
                      : undefined,
                  boxShadow: isOptHovered
                    ? '0 8px 24px rgba(0, 0, 0, 0.35), 0 0 0 2px rgba(255, 255, 255, 0.22)'
                    : undefined,
                  ...buildBackgroundCss(node),
                }}
              >
                {opt.text}
              </button>
            );
          })}
          {resizeHandle}
        </div>
      );
    }

    if (node.type === 'Button') {
      const isHovered = isInteractive && hoveredId === node.id;
      const isPressed = isInteractive && pressedId === node.id;
      const hoverScale = node.hoverStyle?.scale ?? 1.04;
      return (
        <div
          key={node.id}
          role="button"
          style={{
            ...baseStyle,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition:
              'transform 110ms ease, filter 110ms ease, background-color 140ms ease, color 140ms ease, box-shadow 140ms ease',
            color: isHovered && node.hoverStyle?.color ? node.hoverStyle.color : baseStyle.color,
            backgroundColor:
              isHovered && node.hoverStyle?.backgroundColor
                ? node.hoverStyle.backgroundColor
                : baseStyle.backgroundColor,
            transform: isPressed
              ? 'scale(0.96)'
              : isHovered
                ? `scale(${hoverScale})`
                : 'scale(1)',
            filter: isPressed
              ? 'brightness(0.92)'
              : isHovered
                ? 'brightness(1.12)'
                : undefined,
            boxShadow: isHovered
              ? '0 8px 24px rgba(0, 0, 0, 0.35), 0 0 0 2px rgba(255, 255, 255, 0.2)'
              : undefined,
          }}
          onPointerEnter={() => isInteractive && setHoveredId(node.id)}
          onPointerLeave={() => {
            if (!isInteractive) return;
            setHoveredId((cur) => (cur === node.id ? null : cur));
            setPressedId((cur) => (cur === node.id ? null : cur));
          }}
          onPointerDown={(e) => {
            if (isInteractive) {
              e.stopPropagation();
              setPressedId(node.id);
            }
            handlePointerDown(e);
          }}
          onPointerUp={() => isInteractive && setPressedId(null)}
          onClick={(e) => {
            if (isInteractive) {
              e.stopPropagation();
              onButtonClickSe?.();
              if (node.action) {
                onAction?.(node.action.type, node.action.target);
              }
            }
          }}
        >
          {resolveBinding(node.text, node.binding, snapshot)}
          {resizeHandle}
        </div>
      );
    }

    if (node.type === 'Text') {
      const displayText = resolveBinding(node.text, node.binding, snapshot);
      const colorOverride =
        node.binding === '{{speaker.name}}' && snapshot.dialogue?.speakerColor
          ? snapshot.dialogue.speakerColor
          : baseStyle.color;
      return (
        <div
          key={node.id}
          style={{
            ...baseStyle,
            color: colorOverride,
            display: 'flex',
            alignItems: 'center',
            justifyContent:
              node.style.textAlign === 'center'
                ? 'center'
                : node.style.textAlign === 'right'
                  ? 'flex-end'
                  : 'flex-start',
          }}
          onPointerDown={handlePointerDown}
        >
          {displayText}
          {resizeHandle}
        </div>
      );
    }

    return (
      <div key={node.id} style={baseStyle} onPointerDown={handlePointerDown}>
        {node.children.map((child) => renderNode(child, node.layout.width, node.layout.height))}
        {resizeHandle}
      </div>
    );
  };

  return (
    <div
      style={{
        position: 'relative',
        width: designWidth,
        height: designHeight,
        pointerEvents: 'auto',
      }}
    >
      {screen.nodes.map((node) => renderNode(node, designWidth, designHeight))}
    </div>
  );
};
