// What both pictures have: links and images of a text that anybody may have written.
import { Component } from "react";
import type { ReactNode } from "react";
import { isLinkable } from "../../src/adf/adf.ts";

const isAddress = (address: string | undefined): address is string => !!address && isLinkable(address);

/** An address that is not complete leads to a page of GitHub or Jira, which is not here. So it only looks like a link. */
export function Link({ href, children }: { href?: string; children?: ReactNode }) {
  return isAddress(href) ? <a href={href} target="_blank" rel="noreferrer">{children}</a> : <a title={href}>{children}</a>;
}

export function Image({ src, alt, width }: { src?: string; alt?: string; width?: number | string }) {
  if (!isAddress(src) || !/^http/i.test(src)) return <span className="mk-file">{alt || src || "Image"}</span>;
  return <img src={src} alt={alt ?? ""} width={width} referrerPolicy="no-referrer" loading="lazy" />;
}

/** The browser itself crashes at some thousand elements in each other, such as `<b><b><b>…`. */
export function checkDepth(nodes: { type: string; children?: unknown; content?: unknown }[], left = 500): void {
  if (left === 0) throw new Error("Too many blocks in each other");
  for (const { children, content } of nodes) {
    const inside = children ?? content;
    if (Array.isArray(inside)) checkDepth(inside, left - 1);
  }
}

type Drawn = { text: string; children: ReactNode };

/** Somebody may paste JSON that only looks like ADF. Without this, an error in a picture takes the whole page away. The next text gets a new try. */
export class Guard extends Component<Drawn, { text?: string; hasFailed: boolean }> {
  override state = { hasFailed: false };
  static getDerivedStateFromError = () => ({ hasFailed: true });
  static getDerivedStateFromProps = ({ text }: Drawn, before: { text?: string }) => (text === before.text ? null : { text, hasFailed: false });
  override render() {
    return this.state.hasFailed ? <p className="mk-error">This page cannot draw this text.</p> : this.props.children;
  }
}
