// Interactive embeds in Markdown content. A paragraph that holds nothing but
// `![Name]`, for a name in EMBED_NAMES, becomes an <site-embed name="name">
// element, which MarkdownRenderer renders as that embed. Anywhere else (inline
// in a sentence, in code, or with an unknown name) the text is left alone, and
// other Markdown renderers (Folio's preview) show it as plain text.
//
// `![Name]` isn't image syntax on its own (that needs `(url)` or a reference
// definition), so CommonMark parses it as text, which is what this matches.

/** Embed names, lowercase. The renderer maps each to a component. */
export const EMBED_NAMES = ['swiftnes'] as const;
export type EmbedName = (typeof EMBED_NAMES)[number];

/** The element name embeds turn into. Not a real HTML element, so nothing else produces it. */
export const EMBED_TAG = 'site-embed';

const MARKER = /^!\[([A-Za-z][A-Za-z0-9-]*)\]$/;

/** The embed `text` names, or null. Case doesn't matter: `![SwiftNES]` and `![swiftnes]` match. */
export function embedNameFor(text: string): EmbedName | null {
  const match = MARKER.exec(text.trim());
  if (!match) return null;
  const name = match[1].toLowerCase();
  return (EMBED_NAMES as readonly string[]).includes(name) ? (name as EmbedName) : null;
}

// Just enough of mdast for this, so it doesn't depend on react-markdown's types.
interface MdNode {
  type: string;
  value?: string;
  children?: MdNode[];
  data?: { hName?: string; hProperties?: Record<string, unknown> };
}

function paragraphEmbed(node: MdNode): EmbedName | null {
  if (node.type !== 'paragraph' || !node.children?.length) return null;
  // The parser can split one run of text into several nodes, so join them.
  if (!node.children.every((child) => child.type === 'text')) return null;
  return embedNameFor(node.children.map((child) => child.value ?? '').join(''));
}

function transform(node: MdNode) {
  for (const child of node.children ?? []) {
    const name = paragraphEmbed(child);
    if (name) {
      // Still a paragraph, so mdast-util-to-hast handles it; `hName` renames the element.
      child.children = [];
      child.data = { hName: EMBED_TAG, hProperties: { name } };
    } else {
      transform(child);
    }
  }
}

/** The remark plugin. */
export default function remarkEmbeds() {
  return (tree: MdNode) => transform(tree);
}
