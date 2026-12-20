import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLinksValidator from 'starlight-links-validator';

/** Keeps the sitemap URLs slashless, like every canonical URL on the site. */
const trimSitemapTrailingSlashes = {
  name: 'maglev:trim-sitemap-trailing-slashes',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const { readFile, writeFile } = await import('node:fs/promises');
      const base = dir.href.endsWith('/') ? dir : new URL(`${dir.href}/`);
      const file = new URL('sitemap-0.xml', base);
      let xml;
      try {
        xml = await readFile(file, 'utf8');
      } catch {
        return; // no site configured, so no sitemap
      }
      await writeFile(file, xml.replace(/<loc>([^<]*?)\/<\/loc>/g, '<loc>$1</loc>'));
    },
  },
};

export default defineConfig({
  site: 'https://harshdayal.dev',
  base: '/maglev/docs',
  trailingSlash: 'never',
  outDir: './dist',
  build: {
    format: 'directory',
  },
  integrations: [
    starlight({
      title: 'Maglev Docs',
      description: 'User guide, settings reference, troubleshooting and error messages for Maglev on Android.',
      favicon: '/favicon.svg',
      social: [
        { icon: 'github', label: 'GitHub', href: 'https://github.com/Kaos599/Maglev' },
      ],
      editLink: {
        baseUrl: 'https://github.com/Kaos599/Maglev/edit/dev/docs-site/',
      },
      lastUpdated: true,
      customCss: [
        './src/styles/custom.css',
      ],
      components: {
        Head: './src/components/Head.astro',
        SiteTitle: './src/components/SiteTitle.astro',
        Footer: './src/components/Footer.astro',
      },
      sidebar: [
        {
          label: 'Start here',
          items: [{ autogenerate: { directory: 'start' } }],
        },
        {
          label: 'Guides',
          collapsed: true,
          items: [{ autogenerate: { directory: 'guides' } }],
        },
        {
          label: 'Troubleshooting',
          items: [{ autogenerate: { directory: 'troubleshooting' } }],
        },
        {
          label: 'Error messages',
          collapsed: true,
          items: [{ autogenerate: { directory: 'errors' } }],
        },
        {
          label: 'FAQ',
          items: [{ autogenerate: { directory: 'faq' } }],
        },
        {
          label: 'Reference',
          items: [
            { autogenerate: { directory: 'reference' } },
            { label: 'All settings', link: '/settings' },
          ],
        },
        {
          label: 'Release notes',
          link: '/changelog',
        },
        {
          label: 'For AI assistants',
          link: '/for-ai',
        },
        {
          label: 'Contribute',
          link: '/contribute',
        },
      ],
      plugins: [
        starlightLinksValidator({
          errorOnRelativeLinks: false,
          errorOnLocalLinks: true,
        }),
      ],
    }),
    // After Starlight, because the sitemap integration it brings writes the file in its own build hook.
    trimSitemapTrailingSlashes,
  ],
});
