import { invoke } from '@tauri-apps/api/core';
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
  /** Renderable same-origin URL (blob: URL in Tauri, or Data URL in browser) */
  assetUrl: string;
  /** Portable relative path stored when saving to a project directory */
  relativePath?: string;
}

/**
 * Tracks `blob:` URLs created in Tauri back to their portable relative path (e.g. `assets/bg/foo.png`)
 * so saving a project directory always persists clean, portable relative paths.
 */
const runtimeBlobToRelative = new Map<string, string>();
const absPathToBlobCache = new Map<string, string>();

export function isTauriEnv(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function joinPath(base: string, rel: string): string {
  const cleanBase = base.replace(/[\\/]+$/, '');
  const cleanRel = rel.replace(/^[\\/]+/, '');
  return `${cleanBase}/${cleanRel}`;
}

function guessMimeType(filePath: string): string {
  const ext = filePath.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    png: 'image/png',
    webp: 'image/webp',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    gif: 'image/gif',
    svg: 'image/svg+xml',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    flac: 'audio/flac',
    ttf: 'font/ttf',
    otf: 'font/otf',
    woff: 'font/woff',
    woff2: 'font/woff2',
  };
  return map[ext] ?? 'application/octet-stream';
}

/**
 * Load a local Windows/macOS/Linux file via Tauri 2 binary IPC into a same-origin `blob:` URL.
 * This completely avoids WebView2 WebGL CORS errors and Windows path / CJK encoding quirks.
 */
async function loadTauriFileAsBlobUrl(
  absolutePath: string,
  relativePath?: string
): Promise<string> {
  const cached = absPathToBlobCache.get(absolutePath);
  if (cached) {
    if (relativePath) runtimeBlobToRelative.set(cached, relativePath);
    return cached;
  }

  const raw = await invoke<ArrayBuffer>('read_local_file_bytes', {
    filePath: absolutePath,
  });
  const blob = new Blob([raw], { type: guessMimeType(absolutePath) });
  const blobUrl = URL.createObjectURL(blob);
  absPathToBlobCache.set(absolutePath, blobUrl);
  if (relativePath) {
    runtimeBlobToRelative.set(blobUrl, relativePath);
  }
  return blobUrl;
}

async function mapUiNodeAssetsAsync(
  nodes: VnProjectBundle['uiScreens']['dialogue']['nodes'],
  mapper: (asset: string) => Promise<string>
): Promise<VnProjectBundle['uiScreens']['dialogue']['nodes']> {
  return Promise.all(
    nodes.map(async (node) => {
      const bg = node.style.background;
      const nextBg =
        bg.type === 'image' || bg.type === 'nine-slice'
          ? { ...bg, asset: await mapper(bg.asset) }
          : bg;
      return {
        ...node,
        asset: node.asset ? await mapper(node.asset) : node.asset,
        style: { ...node.style, background: nextBg },
        children: await mapUiNodeAssetsAsync(node.children, mapper),
      };
    })
  );
}

async function mapStoryBlockAssetsAsync(
  block: StoryBlock,
  mapper: (asset: string) => Promise<string>
): Promise<StoryBlock> {
  if (block.type === 'scene_setup') {
    return {
      ...block,
      bg: block.bg ? { ...block.bg, asset: await mapper(block.bg.asset) } : undefined,
      bgm:
        block.bgm !== undefined
          ? { ...block.bgm, asset: block.bgm.asset ? await mapper(block.bgm.asset) : null }
          : undefined,
    };
  }
  if (block.type === 'dialogue') {
    return {
      ...block,
      voice: block.voice ? await mapper(block.voice) : block.voice,
      se: block.se ? await mapper(block.se) : block.se,
    };
  }
  return block;
}

async function mapBundleAssetsAsync(
  bundle: VnProjectBundle,
  mapper: (asset: string) => Promise<string>
): Promise<VnProjectBundle> {
  const backgrounds = await Promise.all(
    (bundle.backgrounds ?? []).map(async (bg) => ({
      ...bg,
      asset: await mapper(bg.asset),
    }))
  );
  const audioAssets = await Promise.all(
    (bundle.audioAssets ?? []).map(async (a) => ({
      ...a,
      asset: await mapper(a.asset),
    }))
  );
  const fonts = await Promise.all(
    (bundle.fonts ?? []).map(async (f) => ({
      ...f,
      asset: await mapper(f.asset),
    }))
  );
  const characters = await Promise.all(
    bundle.characters.map(async (ch) => ({
      ...ch,
      poses: Object.fromEntries(
        await Promise.all(
          Object.entries(ch.poses).map(async ([key, pose]) => [
            key,
            pose.type === 'single'
              ? { ...pose, asset: await mapper(pose.asset) }
              : {
                  ...pose,
                  layers: await Promise.all(
                    pose.layers.map(async (l) => ({ ...l, asset: await mapper(l.asset) }))
                  ),
                },
          ])
        )
      ),
    }))
  );
  const uiScreens = Object.fromEntries(
    await Promise.all(
      Object.entries(bundle.uiScreens).map(async ([id, screen]) => [
        id,
        { ...screen, nodes: await mapUiNodeAssetsAsync(screen.nodes, mapper) },
      ])
    )
  ) as VnProjectBundle['uiScreens'];
  const scenes = Object.fromEntries(
    await Promise.all(
      Object.entries(bundle.scenes).map(async ([id, scene]) => [
        id,
        {
          ...scene,
          blocks: await Promise.all(
            scene.blocks.map((b) => mapStoryBlockAssetsAsync(b, mapper))
          ),
        },
      ])
    )
  );

  const uiTheme = bundle.uiTheme.buttonClickSe
    ? { ...bundle.uiTheme, buttonClickSe: await mapper(bundle.uiTheme.buttonClickSe) }
    : bundle.uiTheme;

  return {
    ...bundle,
    backgrounds,
    audioAssets,
    fonts,
    characters,
    uiTheme,
    uiScreens,
    scenes,
  };
}

async function hydrateAssetUrls(
  bundle: VnProjectBundle,
  projectDir: string
): Promise<VnProjectBundle> {
  return mapBundleAssetsAsync(bundle, async (asset) => {
    if (
      !asset ||
      asset.startsWith('data:') ||
      asset.startsWith('blob:') ||
      asset.startsWith('http://') ||
      asset.startsWith('https://')
    ) {
      return asset;
    }
    try {
      const absPath = joinPath(projectDir, asset);
      return await loadTauriFileAsBlobUrl(absPath, asset);
    } catch {
      return asset;
    }
  });
}

async function dehydrateAssetUrls(bundle: VnProjectBundle): Promise<VnProjectBundle> {
  return mapBundleAssetsAsync(bundle, async (asset) => {
    if (!asset) return asset;
    const rel = runtimeBlobToRelative.get(asset);
    if (rel) return rel;
    return asset;
  });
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
      fonts: parsed.fonts ?? [],
      scenes: parsed.scenes ?? fallback.scenes,
      graphPositions: parsed.graphPositions ?? {},
      uiTheme: parsed.uiTheme ?? fallback.uiTheme,
      uiScreens: { ...fallback.uiScreens, ...(parsed.uiScreens ?? {}) },
    };

    return {
      bundle: await hydrateAssetUrls(merged, selected),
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
      fonts: parsed.fonts ?? [],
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

    const portable = await dehydrateAssetUrls(bundle);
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
      const blobUrl = await loadTauriFileAsBlobUrl(res.absolutePath, res.relativePath);
      return {
        label: res.label,
        assetUrl: blobUrl,
        relativePath: res.relativePath,
      };
    }

    const fileName = selected.split(/[\\/]/).pop() ?? 'image';
    const blobUrl = await loadTauriFileAsBlobUrl(selected);
    return {
      label: fileName.replace(/\.[^.]+$/, ''),
      assetUrl: blobUrl,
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
      title:
        channel === 'bgm'
          ? '選擇 BGM 音樂檔'
          : channel === 'voice'
            ? '選擇角色語音檔'
            : '選擇音效檔',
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
      const blobUrl = await loadTauriFileAsBlobUrl(res.absolutePath, res.relativePath);
      return {
        label: res.label,
        assetUrl: blobUrl,
        relativePath: res.relativePath,
      };
    }

    const fileName = selected.split(/[\\/]/).pop() ?? 'audio';
    const blobUrl = await loadTauriFileAsBlobUrl(selected);
    return {
      label: fileName.replace(/\.[^.]+$/, ''),
      assetUrl: blobUrl,
    };
  }

  const file = await pickBrowserFile('audio/mpeg,audio/ogg,audio/wav,audio/mp4,audio/*');
  if (!file) return null;
  return {
    label: file.name.replace(/\.[^.]+$/, ''),
    assetUrl: await readFileAsDataUrl(file),
  };
}

export async function importLocalFont(
  currentProjectDir: string | null
): Promise<ImportedAssetResult | null> {
  if (isTauriEnv()) {
    const selected = await open({
      multiple: false,
      title: '選擇自訂字型檔 (.ttf / .otf / .woff / .woff2)',
      filters: [{ name: 'Fonts', extensions: ['ttf', 'otf', 'woff', 'woff2'] }],
    });
    if (!selected || typeof selected !== 'string') return null;

    if (currentProjectDir) {
      const res = await invoke<{
        relativePath: string;
        absolutePath: string;
        label: string;
      }>('import_font_asset', {
        projectDir: currentProjectDir,
        sourcePath: selected,
      });
      const blobUrl = await loadTauriFileAsBlobUrl(res.absolutePath, res.relativePath);
      return {
        label: res.label,
        assetUrl: blobUrl,
        relativePath: res.relativePath,
      };
    }

    const fileName = selected.split(/[\\/]/).pop() ?? 'font';
    const blobUrl = await loadTauriFileAsBlobUrl(selected);
    return {
      label: fileName.replace(/\.[^.]+$/, ''),
      assetUrl: blobUrl,
    };
  }

  const file = await pickBrowserFile('.ttf,.otf,.woff,.woff2,font/*');
  if (!file) return null;
  return {
    label: file.name.replace(/\.[^.]+$/, ''),
    assetUrl: await readFileAsDataUrl(file),
  };
}
