import type { Skill } from "@earendil-works/pi-coding-agent";
import { formatSkillsForPrompt } from "./skill-block.js";

const SKILL_SECTION_HEADING =
  "The following skills provide specialized instructions for specific tasks.";
const PI_SKILL_LOAD_INSTRUCTION =
  "Use the read tool to load a skill's file when the task matches its description.";
const FABRIC_SKILL_LOAD_INSTRUCTION =
  "Use `pi.read` inside `fabric_exec` to load a skill's file when the task matches its description.";
const CWD_MARKER = "\nCurrent working directory:";
// A whole line holding a loader sentence Pi or Fabric renders: read, bash,
// indirect, pi.read or a host reader.
const GENERATED_LOADER_LINE =
  /^(?:Use the read tool|Use bash|Use `[^`\n]+` inside `fabric_exec`) to load a skill's file when the task matches its description\.$|^Load a skill's file when the task matches its description\.$/;

// Drops every generated loader line from a catalog's prologue and puts back
// at most one, right after the heading; the skill list itself is untouched.
// Lines keep their own LF or CRLF ending; the prologue ends at the line that
// holds only the opening tag, not at a prose mention of it.
const normalizeLoader = (catalog: string, loadInstruction: string): string => {
  const lines = catalog.split(/(?<=\n)/);
  const body = (line: string) => line.replace(/\r?\n$/, "");
  let listLine = lines.findIndex((line) => body(line).trim() === "<available_skills>");
  if (listLine < 0) listLine = lines.length;
  const prologue = lines.slice(0, listLine).filter((line) => !GENERATED_LOADER_LINE.test(body(line)));
  if (loadInstruction) {
    const headed = prologue.length > 0 && body(prologue[0]!) === SKILL_SECTION_HEADING;
    const eol = prologue[0]?.endsWith("\r\n") ? "\r\n" : "\n";
    if (headed && !prologue[0]!.endsWith("\n")) prologue[0] += eol;
    prologue.splice(headed ? 1 : 0, 0, `${loadInstruction}${eol}`);
  }
  return prologue.join("") + lines.slice(listLine).join("");
};

export const restoreSkillsForFullCodePrompt = (
  systemPrompt: string,
  skills: readonly Skill[],
  fullCodeMode = true,
  skillReader: string | null | undefined = undefined,
): string => {
  const loadInstruction = skillReader === null ? "" : skillReader !== undefined
    ? `Use \`${skillReader}\` inside \`fabric_exec\` to load a skill's file when the task matches its description.`
    : fullCodeMode ? FABRIC_SKILL_LOAD_INSTRUCTION : PI_SKILL_LOAD_INSTRUCTION;
  const section = formatSkillsForPrompt([...skills]).replace(PI_SKILL_LOAD_INSTRUCTION, loadInstruction);
  // Replace the catalog, not just its loader sentence: a previous catalog may
  // advertise skills for a different kernel, including in native-tool mode.
  const start = systemPrompt.indexOf(SKILL_SECTION_HEADING);
  const end = start < 0 ? -1 : systemPrompt.indexOf("</available_skills>", start);
  if (start >= 0 && end >= 0 && skills.length === 0) {
    // No skill metadata arrived, but an earlier handler forced a prompt that
    // already renders a catalog; a later handler may clear the structured
    // list it rendered from. A missing list carries no evidence that the
    // catalog is stale, so keep it and adapt only its loader line. A
    // nonempty list, even one with only manual skills, stays authoritative.
    const catalog = normalizeLoader(systemPrompt.slice(start, end), loadInstruction);
    return systemPrompt.slice(0, start) + catalog + systemPrompt.slice(end);
  }
  if (start >= 0 && end >= 0) {
    return systemPrompt.slice(0, start) + section.trimStart() +
      systemPrompt.slice(end + "</available_skills>".length);
  }
  if (!section) return systemPrompt;

  const cwdIndex = systemPrompt.lastIndexOf(CWD_MARKER);
  if (cwdIndex < 0) return `${systemPrompt}${section}`;
  return `${systemPrompt.slice(0, cwdIndex)}${section}${systemPrompt.slice(cwdIndex)}`;
};
