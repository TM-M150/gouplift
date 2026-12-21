import fs from "node:fs";
import path from "node:path";
import { marked, Renderer } from "marked";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

import { PageBanner, READING_STYLES } from "./info-page";
import { LegalContents, type LegalHeading } from "./legal-contents";

function slugify(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/--+/g, "-");
}

// The same text a reader sees, without the markdown around it. Anchors are
// made from this, so a link to a section keeps working.
function plainHeading(text: string) {
  return text
    .replace(/\*\*/g, "")
    .replace(/\*/g, "")
    .replace(/`/g, "")
    .replace(/\[(.*?)\]\(.*?\)/g, "$1")
    .trim();
}

// Sections and sub-sections go in the contents list. The document's own title
// (a single #) doesn't: the page already has it in the banner.
function getHeadings(markdown: string): LegalHeading[] {
  const headings: LegalHeading[] = [];
  for (const line of markdown.split(/\r?\n/)) {
    const match = line.match(/^(#{2,3})\s+(.+)$/);
    if (!match) continue;
    const text = plainHeading(match[2]);
    headings.push({ id: slugify(text), text, level: match[1].length });
  }
  return headings;
}

// Headings sit below the banner's <h1>, so a "#" in the text becomes an <h2>
// and the levels under it follow.
const ARTICLE_STYLES = cn(
  "min-w-0",
  READING_STYLES,
  "[&_h2]:mb-4 [&_h2]:mt-12 [&_h2]:scroll-mt-24 [&_h2]:text-balance [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-primary sm:[&_h2]:scroll-mt-28 sm:[&_h2]:text-2xl",
  "[&_h3]:mb-3 [&_h3]:mt-9 [&_h3]:scroll-mt-24 [&_h3]:text-balance [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:text-foreground sm:[&_h3]:scroll-mt-28",
  "[&_h4]:mb-2 [&_h4]:mt-7 [&_h4]:scroll-mt-24 [&_h4]:text-base [&_h4]:font-semibold [&_h4]:text-foreground sm:[&_h4]:scroll-mt-28",
  "[&>:first-child]:mt-0",
  "[&_p]:mb-4 [&_ul]:my-5 [&_ol]:my-5",
);

/**
 * A long legal text kept as markdown in `content/`, shown under the green page
 * banner with a "jump to" list: a drop-down on phones, a panel beside the
 * text on wide screens.
 */
export function LegalDocument({
  file,
  title,
  updated,
}: {
  /** The markdown file in `content/`, such as "terms.md". */
  file: string;
  title: string;
  /** When the text last changed, as it is written on the page. */
  updated: string;
}) {
  const markdown = fs.readFileSync(
    path.join(process.cwd(), "content", file),
    "utf8",
  );
  const headings = getHeadings(markdown);

  const renderer = new Renderer();
  renderer.heading = ({ text, depth }) => {
    const plain = plainHeading(text);
    // The text's own title repeats the banner, so it isn't shown twice.
    if (depth === 1 && plain.toLowerCase() === title.toLowerCase()) return "";
    const id = slugify(plain);
    const tag = depth <= 2 ? "h2" : depth === 3 ? "h3" : "h4";
    return `<${tag} id="${id}">${plain}</${tag}>`;
  };

  const html = marked.parse(markdown, {
    renderer,
    gfm: true,
    breaks: false,
  });

  return (
    <>
      <PageBanner
        title={title}
        lead={`Last updated: ${updated}`}
        className="max-w-5xl"
      />
      <div className="mx-auto w-full max-w-5xl px-4 pb-16 pt-6 sm:px-6 sm:pb-20 sm:pt-10 lg:grid lg:grid-cols-[minmax(0,42rem)_16rem] lg:justify-between lg:gap-12">
        <div className="min-w-0">
          <LegalContents headings={headings} />
          <article
            className={cn(ARTICLE_STYLES, "mt-6 lg:mt-0")}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-28">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="text-base">On this page</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <Separator className="mb-3" />
                <ScrollArea className="h-[calc(100vh-14rem)] pr-4">
                  <nav aria-label="On this page">
                    <ul className="space-y-1">
                      {headings.map((heading) => (
                        <li key={heading.id}>
                          <a
                            href={`#${heading.id}`}
                            className={cn(
                              "block rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-mint hover:text-foreground",
                              heading.level === 3 && "ml-3",
                            )}
                          >
                            {heading.text}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </nav>
                </ScrollArea>
              </CardContent>
            </Card>
          </div>
        </aside>
      </div>
    </>
  );
}
