import { defineConfig } from 'astro/config';
import starlight from '@astrojs/starlight';
import starlightLinksValidator from 'starlight-links-validator';

/**
 * Normalizes built HTML and sitemap URLs to clean slashless paths without `.html`.
 * Combined with `build.format: 'file'`, GitHub Pages serves `/docs/page` from
 * `page.html` with 200 OK instead of 301-redirecting to `kaos599.github.io/Maglev/docs/page/`.
 */
const cleanExtensionlessUrls = {
  name: 'maglev:clean-extensionless-urls',
  hooks: {
    'astro:build:done': async ({ dir }) => {
      const { readdir, readFile, writeFile } = await import('node:fs/promises');
      const path = await import('node:path');
      const { fileURLToPath } = await import('node:url');
      const distDir = fileURLToPath(dir);

      const walkHtml = async (d) => {
        const out = [];
        for (const entry of await readdir(d, { withFileTypes: true })) {
          const full = path.join(d, entry.name);
          if (entry.isDirectory()) {
            if (entry.name === '_astro' || entry.name === 'pagefind') continue;
            out.push(...(await walkHtml(full)));
          } else if (entry.name.endsWith('.html')) {
            out.push(full);
          }
        }
        return out;
      };

      const htmlFiles = await walkHtml(distDir);
      await Promise.all(
        htmlFiles.map(async (file) => {
          const html = await readFile(file, 'utf8');
          const cleaned = html
            .replace(/https:\/\/harshdayal\.dev\/maglev\/docs\/index\.html/g, 'https://harshdayal.dev/maglev/docs')
            .replace(/(https:\/\/harshdayal\.dev\/maglev\/docs\/[^"'#?\s>]*?)\.html(?=[#?"'\s>])/g, '$1')
            .replace(/\/maglev\/docs\/index\.html(?=[#?"'\s>])/g, '/maglev/docs')
            .replace(/(\/maglev\/docs\/[^"'#?\s>]*?)\.html(?=[#?"'\s>])/g, '$1');
          if (cleaned !== html) await writeFile(file, cleaned);
        }),
      );

      const sitemapFile = path.join(distDir, 'sitemap-0.xml');
      try {
        const xml = await readFile(sitemapFile, 'utf8');
        const cleanedXml = xml
          .replace(/<loc>([^<]*?)\/index\.html<\/loc>/g, '<loc>$1</loc>')
          .replace(/<loc>([^<]*?)\.html<\/loc>/g, '<loc>$1</loc>')
          .replace(/<loc>([^<]*?)\/<\/loc>/g, '<loc>$1</loc>');
        await writeFile(sitemapFile, cleanedXml);
      } catch {
        // no site configured, so no sitemap
      }
    },
  },
};

export default defineConfig({
  site: 'https://harshdayal.dev',
  base: '/maglev/docs',
  trailingSlash: 'never',
  outDir: './dist',
  build: {
    format: 'file',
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
    cleanExtensionlessUrls,
  ],
});
