import type { CharacterDef, DialogueBlock } from '@vn-engine/schema';

export interface ParsedScriptLine {
  lineNumber: number;
  speakerName: string | null;
  matchedCharacterId: string | null;
  matchedPoseKey?: string;
  matchedPoseLabel?: string;
  text: string;
}

export interface ParsedScriptResult {
  lines: ParsedScriptLine[];
  unknownSpeakers: string[];
  dialogueCount: number;
  narrationCount: number;
  matchedPoseCount: number;
}

const SPEAKER_LINE_REGEX = /^([^：:（(]{1,24})(?:[（(]([^）)]+)[）)])?\s*[：:]\s*(.+)$/;

/**
 * Parse plain-text or Markdown VN script drafts into structured dialogue lines.
 * Supports:
 * - `林小夏：早安！` / `林小夏: 早安！`
 * - `林小夏（開心）：早安！` / `林小夏(happy): 早安！`
 * - `旁白：夕陽西下。` or plain lines without colon -> narration
 * - Ignores blank lines, `#` headings, and `//` comments
 */
export function parsePlainTextScript(
  rawText: string,
  characters: CharacterDef[]
): ParsedScriptResult {
  const charByName = new Map(characters.map((c) => [c.name.trim(), c]));
  const lines: ParsedScriptLine[] = [];
  const unknownSet = new Set<string>();
  let dialogueCount = 0;
  let narrationCount = 0;
  let matchedPoseCount = 0;

  const rawLines = rawText.split(/\r?\n/);

  rawLines.forEach((rawLine, index) => {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      return;
    }

    const match = trimmed.match(SPEAKER_LINE_REGEX);
    if (match) {
      const rawSpeaker = match[1].trim();
      const rawPose = match[2]?.trim();
      const text = match[3].trim();
      if (!text) return;

      if (rawSpeaker === '旁白' || rawSpeaker.toLowerCase() === 'narrator') {
        narrationCount++;
        lines.push({
          lineNumber: index + 1,
          speakerName: null,
          matchedCharacterId: null,
          text,
        });
        return;
      }

      const matchedChar = charByName.get(rawSpeaker) ?? null;
      let matchedPoseKey: string | undefined;
      let matchedPoseLabel: string | undefined;

      if (matchedChar && rawPose) {
        const found = Object.entries(matchedChar.poses).find(
          ([key, pose]) =>
            key.toLowerCase() === rawPose.toLowerCase() || pose.label.trim() === rawPose
        );
        if (found) {
          matchedPoseKey = found[0];
          matchedPoseLabel = found[1].label;
          matchedPoseCount++;
        }
      }

      if (!matchedChar) {
        unknownSet.add(rawSpeaker);
      }

      dialogueCount++;
      lines.push({
        lineNumber: index + 1,
        speakerName: rawSpeaker,
        matchedCharacterId: matchedChar?.id ?? null,
        matchedPoseKey,
        matchedPoseLabel,
        text,
      });
    } else {
      narrationCount++;
      lines.push({
        lineNumber: index + 1,
        speakerName: null,
        matchedCharacterId: null,
        text: trimmed,
      });
    }
  });

  return {
    lines,
    unknownSpeakers: Array.from(unknownSet),
    dialogueCount,
    narrationCount,
    matchedPoseCount,
  };
}

export function buildDialogueBlocksFromParsed(
  parsed: ParsedScriptLine[],
  speakerNameToId: Map<string, string>
): DialogueBlock[] {
  const baseTs = Date.now().toString(36);
  return parsed.map((line, i) => {
    const resolvedId =
      line.matchedCharacterId ??
      (line.speakerName ? speakerNameToId.get(line.speakerName) ?? null : null);

    return {
      id: `b_imp_${baseTs}_${i}`,
      type: 'dialogue',
      speakerId: resolvedId,
      speakerOverride: !resolvedId && line.speakerName ? line.speakerName : undefined,
      pose: line.matchedPoseKey,
      text: line.text,
    };
  });
}
