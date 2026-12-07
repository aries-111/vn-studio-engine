import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { open } from '@tauri-apps/plugin-dialog';
import {
  createSampleProject,
  type AudioCategory,
  type StoryBlock,
  type VnProjectBundle,
} from '@vn-engine/schema';

export type AssetCategory = 'bg' | 'char' | 'ui';

export interface ImportedAssetResult {
  label: string;
  /** Renderable URL (Tauri asset:// URL or Data URL) */
  assetUrl: string;
  /** Portable path stored when saving to a project directory */
  relativePath?: string;
}

export function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function normalizeSep(p: string): string {
  return p.replaceAll('\\', '/');
}

function joinPath(base: string, rel: string): string {
  const cleanBase = base.replace(/[\\/]+$/, '');
  const cleanRel = rel.replace(/^[\\/]+/, '');
  return `${cleanBase}/${cleanRel}`;
}

function mapUiNodeAssets(
  nodes: VnProjectBundle['uiScreens']['dialogue']['nodes'],
  mapper: (asset: string) => string
): VnProjectBundle['uiScreens']['dialogue']['nodes'] {
  return nodes.map((node) => {
    const bg = node.style.background;
    const nextBg =
      bg.type === 'image' || bg.type === 'nine-slice'
        ? { ...bg, asset: mapper(bg.asset) }
        : bg;
    return {
      ...node,
      asset: node.asset ? mapper(node.asset) : node.asset,
      style: { ...node.style, background: nextBg },
      children: mapUiNodeAssets(node.children, mapper),
    };
  });
}

function mapStoryBlockAssets(block: StoryBlock, mapper: (asset: string) => string): StoryBlock {
  if (block.type === 'scene_setup') {
    return {
      ...block,
      bg: block.bg ? { ...block.bg, asset: mapper(block.bg.asset) } : undefined,
      bgm:
        block.bgm !== undefined
          ? { ...block.bgm, asset: block.bgm.asset ? mapper(block.bgm.asset) : null }
          : undefined,
    };
  }
  if (block.type === 'dialogue') {
    return {
      ...block,
      voice: block.voice ? mapper(block.voice) : block.voice,
      se: block.se ? mapper(block.se) : block.se,
    };
  }
  return block;
}

function mapBundleAssets(bundle: VnProjectBundle, mapper: (asset: string) => string): VnProjectBundle {
  return {
    ...bundle,
    backgrounds: (bundle.backgrounds ?? []).map((bg) => ({
      ...bg,
      asset: mapper(bg.asset),
    })),
    audioAssets: (bundle.audioAssets ?? []).map((a) => ({
      ...a,
      asset: mapper(a.asset),
    })),
    characters: bundle.characters.map((ch) => ({
      ...ch,
      poses: Object.fromEntries(
        Object.entries(ch.poses).map(([key, pose]) => [
          key,
          pose.type === 'single'
            ? { ...pose, asset: mapper(pose.asset) }
            : {
                ...pose,
                layers: pose.layers.map((l) => ({ ...l, asset: mapper(l.asset) })),
              },
        ])
      ),
    })),
    uiScreens: Object.fromEntries(
      Object.entries(bundle.uiScreens).map(([id, screen]) => [
        id,
        { ...screen, nodes: mapUiNodeAssets(screen.nodes, mapper) },
      ])
    ) as VnProjectBundle['uiScreens'],
    scenes: Object.fromEntries(
      Object.entries(bundle.scenes).map(([id, scene]) => [
        id,
        {
          ...scene,
          blocks: scene.blocks.map((b) => mapStoryBlockAssets(b, mapper)),
        },
      ])
    ),
  };
}

function hydrateAssetUrls(bundle: VnProjectBundle, projectDir: string): VnProjectBundle {
  const toUrl = (asset: string): string => {
    if (!asset || asset.startsWith('data:') || asset.startsWith('http') || asset.startsWith('asset:')) {
      return asset;
    }
    return convertFileSrc(joinPath(projectDir, asset));
  };
  return mapBundleAssets(bundle, toUrl);
}

function dehydrateAssetUrls(bundle: VnProjectBundle, projectDir: string): VnProjectBundle {
  const normalizedBase = normalizeSep(projectDir).replace(/\/+$/, '');
  const toRel = (asset: string): string => {
    if (!asset || asset.startsWith('data:') || asset.startsWith('assets/')) return asset;
    try {
      const decoded = decodeURIComponent(asset);
      const idx = decoded.indexOf(`${normalizedBase}/assets/`);
      if (idx >= 0) {
        return decoded.slice(idx + normalizedBase.length + 1);
      }
      const assetsIdx = decoded.indexOf('/assets/');
      if (assetsIdx >= 0) {
        return decoded.slice(assetsIdx + 1);
      }
    } catch {
      // Keep original if decoding fails
    }
    return asset;
  };
  return mapBundleAssets(bundle, toRel);
}

function pickBrowserFile(accept: string): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('讀取檔案失敗'));
    reader.readAsDataURL(file);
  });
}

export async function openProjectFromDisk(): Promise<{
  bundle: VnProjectBundle;
  projectDir: string | null;
} | null> {
  if (isTauriEnv()) {
    const selected = await open({
      directory: true,
      multiple: false,
      title: '選擇視覺小說專案資料夾',
    });
    if (!selected || typeof selected !== 'string') return null;

    const rawJson = await invoke<string>('load_project_dir', { dirPath: selected });
    const parsed = JSON.parse(rawJson) as Partial<VnProjectBundle>;
    const fallback = createSampleProject();
    const merged: VnProjectBundle = {
      project: parsed.project ?? fallback.project,
      characters: parsed.characters ?? [],
      backgrounds: parsed.backgrounds ?? [],
      audioAssets: parsed.audioAssets ?? [],
      scenes: parsed.scenes ?? fallback.scenes,
      uiTheme: parsed.uiTheme ?? fallback.uiTheme,
      uiScreens: { ...fallback.uiScreens, ...(parsed.uiScreens ?? {}) },
    };

    return {
      bundle: hydrateAssetUrls(merged, selected),
      projectDir: selected,
    };
  }

  const file = await pickBrowserFile('.json,.vnproject.json');
  if (!file) return null;
  const text = await file.text();
  const parsed = JSON.parse(text) as Partial<VnProjectBundle>;
  const fallback = createSampleProject();
  return {
    bundle: {
      ...fallback,
      ...parsed,
      audioAssets: parsed.audioAssets ?? [],
      backgrounds: parsed.backgrounds ?? [],
    },
    projectDir: null,
  };
}

export async function saveProjectToDisk(
  bundle: VnProjectBundle,
  currentProjectDir: string | null
): Promise<{ projectDir: string | null; savedLabel: string } | null> {
  if (isTauriEnv()) {
    let targetDir = currentProjectDir;
    if (!targetDir) {
      const selected = await open({
        directory: true,
        multiple: false,
        title: '選擇要儲存專案的目標資料夾',
      });
      if (!selected || typeof selected !== 'string') return null;
      targetDir = selected;
    }

    const portable = dehydrateAssetUrls(bundle, targetDir);
    await invoke('save_project_dir', {
      dirPath: targetDir,
      bundleJson: JSON.stringify(portable),
    });

    return { projectDir: targetDir, savedLabel: targetDir };
  }

  const json = JSON.stringify(bundle, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${bundle.project.id}.vnproject.json`;
  a.click();
  URL.revokeObjectURL(url);
  return { projectDir: null, savedLabel: `${bundle.project.id}.vnproject.json` };
}

export async function importLocalImage(
  category: AssetCategory,
  currentProjectDir: string | null
): Promise<ImportedAssetResult | null> {
  if (isTauriEnv()) {
    const selected = await open({
      multiple: false,
      title: category === 'bg' ? '選擇背景圖片' : '選擇圖片資源',
      filters: [{ name: 'Images', extensions: ['png', 'webp', 'jpg', 'jpeg', 'gif', 'svg'] }],
    });
    if (!selected || typeof selected !== 'string') return null;

    if (currentProjectDir) {
      const res = await invoke<{
        relativePath: string;
        absolutePath: string;
        label: string;
      }>('import_image_asset', {
        projectDir: currentProjectDir,
        category,
        sourcePath: selected,
      });
      return {
        label: res.label,
        assetUrl: convertFileSrc(res.absolutePath),
        relativePath: res.relativePath,
      };
    }

    const fileName = selected.split(/[\\/]/).pop() ?? 'image';
    return {
      label: fileName.replace(/\.[^.]+$/, ''),
      assetUrl: convertFileSrc(selected),
    };
  }

  const file = await pickBrowserFile('image/png,image/webp,image/jpeg,image/gif,image/svg+xml');
  if (!file) return null;
  return {
    label: file.name.replace(/\.[^.]+$/, ''),
    assetUrl: await readFileAsDataUrl(file),
  };
}

export async function importLocalAudio(
  channel: AudioCategory,
  currentProjectDir: string | null
): Promise<ImportedAssetResult | null> {
  if (isTauriEnv()) {
    const selected = await open({
      multiple: false,
      title: channel === 'bgm' ? '選擇 BGM 音樂檔' : channel === 'voice' ? '選擇角色語音檔' : '選擇音效檔',
      filters: [{ name: 'Audio', extensions: ['mp3', 'ogg', 'wav', 'm4a', 'flac'] }],
    });
    if (!selected || typeof selected !== 'string') return null;

    if (currentProjectDir) {
      const res = await invoke<{
        relativePath: string;
        absolutePath: string;
        label: string;
      }>('import_audio_asset', {
        projectDir: currentProjectDir,
        channel,
        sourcePath: selected,
      });
      return {
        label: res.label,
        assetUrl: convertFileSrc(res.absolutePath),
        relativePath: res.relativePath,
      };
    }

    const fileName = selected.split(/[\\/]/).pop() ?? 'audio';
    return {
      label: fileName.replace(/\.[^.]+$/, ''),
      assetUrl: convertFileSrc(selected),
    };
  }

  const file = await pickBrowserFile('audio/mpeg,audio/ogg,audio/wav,audio/mp4,audio/*');
  if (!file) return null;
  return {
    label: file.name.replace(/\.[^.]+$/, ''),
    assetUrl: await readFileAsDataUrl(file),
  };
}
