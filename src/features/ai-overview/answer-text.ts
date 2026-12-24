import { mentionsName } from "./read";

export type AnswerPiece = { text: string; strong: boolean };
export type AnswerParagraph = { pieces: AnswerPiece[]; you: boolean };

const CITATION = /\[\[?\d+\]?\](?:\([^)\s]*\))?/g;
const IMAGE = /!\[[^\]]*\]\([^)]*\)/g;
const LINK = /\[([^\]]+)\]\([^)]*\)/g;
const HEADING = /^#{1,6}\s+/;
const BULLET = /^[*-]\s+/;

function plain(line: string): string {
  return line.replace(IMAGE, "").replace(CITATION, "").replace(LINK, "$1").trim().replace(HEADING, "").replace(BULLET, "• ");
}

function piecesOf(line: string): AnswerPiece[] {
  return line
    .split(/\*\*(.+?)\*\*/)
    .map((text, index) => ({ text: text.replaceAll("**", ""), strong: index % 2 === 1 }))
    .filter((piece) => piece.text);
}

export function answerParagraphs(text: string, business: string): AnswerParagraph[] {
  return text
    .split(/\n+/)
    .map(plain)
    .filter(Boolean)
    .map((line) => ({ pieces: piecesOf(line), you: mentionsName(line, business) }));
}
