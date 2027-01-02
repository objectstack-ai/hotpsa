import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { DocsBody, DocsDescription, DocsPage, DocsTitle } from 'fumadocs-ui/layouts/docs/page';
import defaultMdxComponents from 'fumadocs-ui/mdx';
import { day } from '@/.collected/home.json';
import { source } from '@/lib/source';

type Props = { params: Promise<{ slug?: string[] }> };

export const dynamicParams = false;
export const generateStaticParams = () => source.generateParams();

const pageOf = async ({ params }: Props) => source.getPage((await params).slug) ?? notFound();

export default async function Page(props: Props) {
  const page = await pageOf(props);
  const Content = page.data.body;
  return (
    <DocsPage toc={page.data.toc}>
      <DocsTitle>{page.data.title}</DocsTitle>
      <DocsDescription>{page.data.description}</DocsDescription>
      {/* Goes when a version is released and the documentation is that of its tag. */}
      <p className="border-s-2 border-brand ps-4 text-sm text-fd-muted-foreground">
        Written for HotPSA as it was on {day}, before its first release. Screens can still change.
      </p>
      <DocsBody>
        <Content components={defaultMdxComponents} />
      </DocsBody>
    </DocsPage>
  );
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await pageOf(props);
  return { title: page.data.title, description: page.data.description, alternates: { canonical: page.url } };
}
